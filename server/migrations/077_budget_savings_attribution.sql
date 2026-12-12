-- Migration 077: immutable links from a canonical Budget movement to a protected Savings close leg.
BEGIN;
SET LOCAL lock_timeout='5s';

-- Extend the existing operation type constraint while preserving its complete prior domain.
DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_expr(conbin,conrelid) INTO STRICT definition FROM pg_constraint
 WHERE conrelid='public.budget_operations'::regclass AND conname='budget_operations_operation_type_check';
 ALTER TABLE public.budget_operations DROP CONSTRAINT budget_operations_operation_type_check;
 EXECUTE format('ALTER TABLE public.budget_operations ADD CONSTRAINT budget_operations_operation_type_check CHECK ((%s) OR operation_type=%L)',definition,'savings_attribution');
END $migration$;

CREATE TABLE public.budget_savings_attribution_links (
 operation_id bigint PRIMARY KEY REFERENCES public.budget_operations,
 leg_id bigint NOT NULL REFERENCES public.budget_operation_items,
 movement_id bigint UNIQUE NOT NULL REFERENCES public.budget_movements,
 predecessor bigint,
 UNIQUE (leg_id,operation_id),
 FOREIGN KEY (leg_id,predecessor) REFERENCES public.budget_savings_attribution_links(leg_id,operation_id),
 CHECK (predecessor IS NULL OR predecessor < operation_id),
 UNIQUE NULLS NOT DISTINCT (leg_id,predecessor)
);
ALTER TABLE public.budget_savings_attribution_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_savings_attribution_links FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER budget_savings_attribution_immutable BEFORE UPDATE OR DELETE ON public.budget_savings_attribution_links
 FOR EACH ROW EXECUTE FUNCTION public.prevent_budget_history_mutation();

CREATE FUNCTION public.budget_savings_attribution_facts(p_actor uuid,p_scope uuid,p_month text,p_leg bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH owners AS (
   SELECT operation_id FROM public.budget_command_receipts WHERE actor_id=p_actor AND scope_id=p_scope AND result IS NOT NULL
   UNION SELECT operation_id FROM public.budget_legacy_command_bindings WHERE actor_id=p_actor AND scope_id=p_scope
 ), period AS (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month))
 SELECT jsonb_build_object(
   'close',public.budget_close_facts(p_month),'history',public.budget_historical_close_facts(p_actor,p_scope,p_month),
   'work',public.budget_income_work_facts(p_actor,p_scope,p_month),
   'unverified_legacy',EXISTS(SELECT FROM public.budget_operations o JOIN public.budget_command_receipts r USING(request_key)
      WHERE o.budget_month_id=i.budget_month_id AND r.is_legacy AND o.id NOT IN (SELECT operation_id FROM owners WHERE operation_id IS NOT NULL)),
   'owned_budgets',ARRAY(SELECT b.id::text FROM public.budgets b JOIN public.budget_operations o ON o.id=b.created_by_operation_id
      WHERE b.budget_month_id=i.budget_month_id AND coalesce(o.parent_operation_id,o.id) IN (SELECT operation_id FROM owners) ORDER BY b.id),
   'leg',jsonb_build_object('id',i.id::text,'root',i.operation_id::text,'budget',i.source_budget_id::text,'category',i.category_id::text,
      'funded_before',i.funded_before::text,'original',i.amount::text,'deposit',e.amount::text,'entry',e.id::text,
      'event',e.event_kind,'source_kind',e.source_kind,'reversed',e.reversed_by_entry_id::text,'account',e.account_id::text,
      'transaction',t.id::text,'cash_amount',t.total_amount::text,'cash_date',t.transaction_date,'charge_date',t.charge_date,
      'payment_source',t.payment_source_id::text,'cash_type',t.movement_type,'voided',t.voided_at,
      'effective_date',e.effective_date,'entry_payment_source',e.cash_payment_source_id::text,
      'entry_charge_date',e.cash_charge_date,'cash_category',t.category_id::text,'entry_category',e.cash_category_id::text,
      'currency',t.currency,'account_balance',summary.current_balance::text,
      'cash_snapshot',md5(to_jsonb(t)::text),'entry_snapshot',md5(to_jsonb(e)::text)),
   'chain',coalesce((SELECT jsonb_agg(jsonb_build_object('operation',l.operation_id::text,'predecessor',l.predecessor::text,
      'owned',l.operation_id IN (SELECT operation_id FROM owners),'evidence',r.result->'attribution') ORDER BY l.operation_id)
      FROM public.budget_savings_attribution_links l JOIN public.budget_operations o ON o.id=l.operation_id
      JOIN public.budget_command_receipts r ON r.request_key=o.request_key WHERE l.leg_id=i.id),'[]'))
 FROM public.budget_command_authority a JOIN period ON true
 JOIN public.budget_operation_items i ON i.id=p_leg AND i.budget_month_id=period.id AND i.item_kind='savings_transfer' AND i.action_kind='apply'
 JOIN public.savings_entries e ON e.id=i.savings_event_id JOIN public.transactions t ON t.id=e.transaction_id
 JOIN public.savings_account_summary summary ON summary.account_id=e.account_id
 WHERE a.actor_id=p_actor AND a.scope_id=p_scope AND i.operation_id IN (SELECT operation_id FROM owners);
$$;
REVOKE ALL ON FUNCTION public.budget_savings_attribution_facts(uuid,uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_savings_attribution_facts(uuid,uuid,text,bigint) TO service_role;

CREATE FUNCTION public.persist_budget_savings_attribution(p_actor uuid,p_scope uuid,p_key uuid,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
 month_key text=p_args->>'month'; leg bigint=(p_args->>'leg')::bigint; expected jsonb=p_args->'expected';
 evidence jsonb=p_args->'evidence'; op bigint; movement bigint; month_id bigint; d date=public.budget_month_start_from_key(month_key);
BEGIN
 PERFORM public.lock_budget_close_facts();
 LOCK TABLE public.budget_forecast_reviews, public.budget_income_generations IN SHARE ROW EXCLUSIVE MODE;
 IF expected IS NULL OR public.budget_savings_attribution_facts(p_actor,p_scope,month_key,leg) IS DISTINCT FROM expected THEN
   RAISE EXCEPTION 'פרטי התיקון השתנו. יש לפתוח סקירה חדשה.' USING ERRCODE='PT409';
 END IF;
 SELECT budget_month_id INTO STRICT month_id FROM public.budget_operation_items WHERE id=leg AND operation_id=(evidence->>'close')::bigint;
 -- The trusted service chooses the attribution. The writer enforces that the canonical movement
 -- conserves the deposited amount and matches the leg, direction and predecessor in the receipt.
 IF ((evidence->>'leg')::bigint=leg AND evidence->>'entry'=expected#>>'{leg,entry}'
      AND evidence->>'transaction'=expected#>>'{leg,transaction}'
      AND evidence->>'account_id'=expected#>>'{leg,account}'
      AND (evidence->>'deposited')::numeric=(expected#>>'{leg,deposit}')::numeric
      AND (evidence->>'category_before')::numeric=coalesce((expected#>>'{chain,-1,evidence,category_after}')::numeric,(evidence->>'deposited')::numeric)
      AND (evidence->>'predecessor') IS NOT DISTINCT FROM expected#>>'{chain,-1,operation}'
      AND (evidence->>'category_after')::numeric BETWEEN 0 AND (evidence->>'deposited')::numeric
      AND (evidence->>'source_after')::numeric >= 0
      AND (evidence->>'source_after')::numeric-(evidence->>'source_before')::numeric =
          (evidence->>'category_before')::numeric-(evidence->>'category_after')::numeric
      AND (evidence->>'movement')::numeric=abs((evidence->>'category_after')::numeric-(evidence->>'category_before')::numeric)
      AND (evidence->>'movement')::numeric=trunc((evidence->>'movement')::numeric,2)
      AND (CASE WHEN (evidence->>'category_after')::numeric < (evidence->>'category_before')::numeric
                THEN evidence->>'to_budget' ELSE evidence->>'from_budget' END)=expected#>>'{leg,budget}') IS NOT TRUE THEN
   RAISE EXCEPTION 'Inconsistent Savings attribution movement or predecessor' USING ERRCODE='23514';
 END IF;
 op:=public.budget_create_action_root(month_id,p_key,p_args->>'fingerprint','savings_attribution',d,evidence->>'reason',NULL);
 INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
 VALUES(op,(evidence->>'from_budget')::bigint,(evidence->>'to_budget')::bigint,(evidence->>'movement')::numeric) RETURNING id INTO movement;
 INSERT INTO public.budget_savings_attribution_links(operation_id,movement_id,leg_id,predecessor)
 VALUES(op,movement,leg,(evidence->>'predecessor')::bigint);
 PERFORM public.budget_assert_reconciled(month_id);
 RETURN jsonb_build_object('operation',op::text,'movement',movement::text,'attribution',evidence);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_savings_attribution(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $migration$
DECLARE definition text:=pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
 anchor text:='    WHEN ''correct_budget_historical_close'' THEN';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected historical dispatcher'; END IF;
 EXECUTE replace(definition,anchor,$arm$    WHEN 'correct_budget_savings_attribution' THEN
      saved:=public.persist_budget_savings_attribution(p_actor,p_scope,p_key,p_args);
$arm$||anchor);
END $migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
