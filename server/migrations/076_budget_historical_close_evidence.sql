-- Migration 076: scoped historical close evidence and atomic correction receipt links.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION public.budget_historical_close_facts(p_actor uuid,p_scope uuid,p_month text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH RECURSIVE origin AS (
   SELECT id,month_start FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month)
 ), reachable(id) AS (
   SELECT id FROM origin
   UNION
   SELECT i.destination_budget_month_id FROM reachable parent
   JOIN public.budget_operation_items i ON i.budget_month_id=parent.id
   JOIN public.budget_months s ON s.id=parent.id
   JOIN public.budget_months d ON d.id=i.destination_budget_month_id AND d.month_start>s.month_start
   WHERE i.item_kind IN ('month_close','unused_disposition','carryover','savings_transfer')
 ), owners AS (
   SELECT r.operation_id FROM public.budget_command_receipts r WHERE r.scope_id=p_scope AND r.actor_id=p_actor AND r.result IS NOT NULL
   UNION SELECT b.operation_id FROM public.budget_legacy_command_bindings b WHERE b.scope_id=p_scope AND b.actor_id=p_actor
 )
 SELECT jsonb_build_object(
  'roots',coalesce((SELECT jsonb_agg(jsonb_build_object('operation',o.id::text,'owned',o.id IN (SELECT operation_id FROM owners),
    'reason',o.reason,'reversal_owned',v.operation_id IN (SELECT operation_id FROM owners),
    'destination_id',s.destination_budget_month_id::text,'legs',coalesce((
      SELECT jsonb_agg(jsonb_build_object('item',i.id::text,'kind',i.item_kind,'policy',i.policy,'category',i.category_id::text,
       'source_budget',i.source_budget_id::text,'destination_budget',i.destination_budget_id::text,
       'destination_month',to_char(d.month_start,'YYYY-MM'),'destination_id',d.id::text,'original',i.amount::text,
       'account',CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id::text,'name',a.name,'status',a.status,
         'revision',a.revision::text,'tracking_start_date',a.tracking_start_date) END,
       'entry',e.id::text,'cash',e.transaction_id::text,'reversed_entry',e.reversed_by_entry_id::text,
       'cash_voided',t.voided_at,'payment_source',e.cash_payment_source_id::text)
       ORDER BY i.id) FROM public.budget_operation_items i LEFT JOIN public.budget_months d ON d.id=i.destination_budget_month_id
       LEFT JOIN public.savings_entries e ON e.id=i.savings_event_id LEFT JOIN public.savings_accounts a ON a.id=e.account_id
       LEFT JOIN public.transactions t ON t.id=e.transaction_id
       WHERE i.operation_id=o.id AND i.action_kind='apply' AND i.item_kind IN ('unused_disposition','savings_transfer')),'[]'::jsonb))
     ORDER BY o.id) FROM public.budget_operations o JOIN origin m ON m.id=o.budget_month_id
     LEFT JOIN public.budget_operation_items s ON s.operation_id=o.id AND s.item_kind='month_close' AND s.action_kind='apply'
     LEFT JOIN public.budget_operation_items v ON v.reversed_item_id=s.id AND v.item_kind='month_close' AND v.action_kind='reversal'
     WHERE o.operation_type='month_close' AND o.parent_operation_id IS NULL),'[]'),
  'months',coalesce((SELECT jsonb_agg(jsonb_build_object('month',to_char(m.month_start,'YYYY-MM'),
    'funding',public.budget_funding_management_facts(to_char(m.month_start,'YYYY-MM')),
    'state',public.get_funded_budget_month(to_char(m.month_start,'YYYY-MM')),
    'plans',public.budget_spending_plan_facts(p_actor,p_scope,to_char(m.month_start,'YYYY-MM')),
    'history',public.budget_close_history_facts(m.id)) ORDER BY m.month_start)
    FROM reachable JOIN public.budget_months m USING(id)),'[]'),
  'approved_forecasts',coalesce((SELECT jsonb_agg(jsonb_build_object('revision',r.revision::text,'snapshot',r.snapshot,
    'actor',r.actor_id,'at',r.recorded_at,'command',r.command_key) ORDER BY r.revision)
    FROM public.budget_forecast_reviews r WHERE r.scope_id=p_scope AND r.month_start=public.budget_month_start_from_key(p_month) AND r.state='approved'),'[]'),
  'journal',coalesce((SELECT jsonb_agg(jsonb_build_object('generation',c.generation::text,'relation_name',c.relation_name,
    'at',c.recorded_at,'kind',c.kind,'affected_months',c.affected_months,'coordinates',c.coordinates,'receipt_ids',c.receipt_ids) ORDER BY c.generation)
    FROM public.budget_income_changes c WHERE c.month_start=public.budget_month_start_from_key(p_month)
      AND c.relation_name IN ('transactions','transaction_source_observations','savings_entries','budget_income_revisions')),'[]'),
  'income_corrections',coalesce((SELECT jsonb_agg(r.result->'historical_income'->p_month ORDER BY r.result->'historical_income'->p_month->>'at')
    FROM public.budget_command_receipts r WHERE r.scope_id=p_scope AND r.actor_id=p_actor AND (r.result->'historical_income') ? p_month),'[]'),
  'corrections',coalesce((SELECT jsonb_agg(r.result->'historical_correction' ORDER BY o.id)
    FROM public.budget_command_receipts r JOIN public.budget_operations o ON o.id=r.operation_id JOIN origin m ON m.id=o.budget_month_id
    WHERE r.scope_id=p_scope AND r.actor_id=p_actor AND r.result ? 'historical_correction'),'[]'))
 FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor;
$$;
REVOKE ALL ON FUNCTION public.budget_historical_close_facts(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_historical_close_facts(uuid,uuid,text) TO service_role;

DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_close_history_facts(bigint)'::regprocedure);
 anchor text:='''summary'',i.id::text';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected close history definition'; END IF;
 EXECUTE replace(definition,anchor,$links$'corrected_close',(SELECT r.result#>>'{historical_correction,original}' FROM public.budget_command_receipts r WHERE r.operation_id=o.id AND r.request_key=o.request_key),
 'corrected_reversal',(SELECT r.result#>>'{historical_correction,reversal}' FROM public.budget_command_receipts r WHERE r.operation_id=o.id AND r.request_key=o.request_key),$links$||anchor);
END $migration$;

-- The ordinary reversal's existing comparison includes the history of its recorded destination.
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_close_reversal_facts(text,bigint)'::regprocedure);
 anchor text:='''root'',i.operation_id::text,''destination'',';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected reversal projection'; END IF;
 EXECUTE replace(definition,anchor,'''destination_history'',public.budget_close_history_facts(i.destination_budget_month_id),'||anchor);
END $migration$;

-- Enumerate durable changes for finalized months, including expense-only and provider changes.
-- The JavaScript processor compares the reporting facts and supplies material impact.
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_income_jobs()'::regprocedure);
 anchor text:='(c.coordinates#>>''{before,movement}''=''income'' OR c.coordinates#>>''{after,movement}''=''income'')';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected historical job enumeration'; END IF;
 EXECUTE replace(definition,anchor,'c.relation_name IN (''transactions'',''savings_entries'',''transaction_source_observations'',''budget_income_revisions'')');
END $migration$;

-- A single registered historical command can record one reviewed decision batch per affected
-- month. The globally unique receipt and each existing review's immutable position are retained.
ALTER TABLE public.budget_income_reviews DROP CONSTRAINT budget_income_reviews_pkey,
  ADD PRIMARY KEY(command_key,month_start);

-- An authorized correction can span the original and new reporting months. Compare every
-- snapshot before posting the first signed delta. The existing receipt owns the entire group.
CREATE FUNCTION public.persist_historical_income_review(p_actor uuid,p_scope uuid,p_key uuid,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE item jsonb; e jsonb; m date; version bigint; effect_key uuid; results jsonb:='{}';
BEGIN
 PERFORM public.lock_budget_close_facts();
 LOCK TABLE public.budget_forecast_reviews,public.budget_income_generations IN SHARE ROW EXCLUSIVE MODE;
 FOR item IN SELECT value FROM jsonb_array_elements(p_args->'items') ORDER BY value->>'month' LOOP
   IF public.budget_historical_close_facts(p_actor,p_scope,item->>'month') IS DISTINCT FROM item->'historical_expected'
      OR public.budget_close_facts(item->>'month') IS DISTINCT FROM item->'close_expected'
      OR public.budget_forecast_facts(p_actor,p_scope,item->>'month',ARRAY(SELECT value::date FROM jsonb_array_elements_text(item->'periods')))
         IS DISTINCT FROM item->'forecast_expected'
      OR EXISTS(SELECT FROM public.budget_income_generations g WHERE g.month_start=public.budget_month_start_from_key(item->>'month')
        AND (g.generation<>(item->>'generation')::bigint OR g.processed<>(item->>'processed')::bigint OR g.lease_until>clock_timestamp())) THEN
     RAISE EXCEPTION 'Historical correction facts changed' USING ERRCODE='40001';
   END IF;
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(p_args->'items') ORDER BY value->>'month' LOOP
   m:=public.budget_month_start_from_key(item->>'month');
   e:=item->'evidence'; effect_key:=NULL;
   IF jsonb_typeof(e->'effect')='object' THEN
     effect_key:=public.budget_derived_request_key(p_key,'historical-income|'||(item->>'month'));
     PERFORM public.persist_budget_funding_change(effect_key,jsonb_build_object('p_month',item->>'month','expected',item->'expected',
       'fingerprint',p_args->>'fingerprint','effect',e->'effect'));
   END IF;
   IF jsonb_array_length(e->'choices')>0 THEN
     INSERT INTO public.budget_income_reviews(scope_id,month_start,command_key,actor_id,decision)
       VALUES(p_scope,m,p_key,p_actor,jsonb_build_object('kind','historical_batch','choices',e->'choices','reason',p_args->>'reason'));
   END IF;
   PERFORM public.touch_budget_income_months(ARRAY[m],NULL,'budget_income_results','historical_correction');
   SELECT generation INTO STRICT version FROM public.budget_income_generations WHERE month_start=m;
   INSERT INTO public.budget_income_results(scope_id,month_start,generation,evidence)
     VALUES(p_scope,m,version,jsonb_build_object('status','reconciled','facts_digest',item->>'identity','projection',e->'projection'||'{"delta":"0.00"}'::jsonb,
       'historical_command',p_key,'historical_identity',item->>'identity','approved_correction_generation',version::text,'changes','[]'::jsonb,'affected_closed_months','[]'::jsonb));
   UPDATE public.budget_income_generations SET processed=version,token=NULL,lease_until=NULL,failure=NULL,retry_after=NULL WHERE month_start=m;
   results:=results||jsonb_build_object(item->>'month',e||jsonb_build_object('command',p_key,'reason',p_args->>'reason','ending_generation',version::text,
     'at',transaction_timestamp(),'effect_operation',(SELECT id::text FROM public.budget_operations WHERE request_key=effect_key)));
 END LOOP;
 RETURN jsonb_build_object('historical_income',results,'month',p_args->>'p_month');
END;
$$;
REVOKE ALL ON FUNCTION public.persist_historical_income_review(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $migration$
DECLARE definition text:=pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
 anchor text:='    WHEN ''apply_budget_month_disposition'' THEN';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected disposition dispatcher'; END IF;
 -- Source adjustments use the exclusive obligation lock and persist their own reconciled effects.
 definition:=replace(definition,'IF p_name IN (''adjust_budget_funding'',''approve_budget_forecast'',''review_budget_income'') AND',
    'IF p_name=''correct_budget_historical_income'' OR p_name IN (''adjust_budget_funding'',''approve_budget_forecast'',''review_budget_income'') AND');
 definition:=replace(definition,'p_name NOT IN (''adjust_budget_funding'',''approve_budget_forecast'',''review_budget_income'')',
    'p_name NOT IN (''adjust_budget_funding'',''approve_budget_forecast'',''review_budget_income'',''correct_budget_historical_income'')');
 definition:=replace(definition,'p_name <> ''adjust_budget_funding'' THEN','p_name NOT IN (''adjust_budget_funding'',''correct_budget_historical_income'') THEN');
 EXECUTE replace(definition,anchor,$arm$    WHEN 'correct_budget_historical_income' THEN
      saved:=public.persist_historical_income_review(p_actor,p_scope,p_key,p_args);
    WHEN 'correct_budget_historical_close' THEN
      PERFORM public.lock_budget_close_facts();
      LOCK TABLE public.budget_forecast_reviews,public.budget_income_generations IN SHARE ROW EXCLUSIVE MODE;
      IF public.budget_historical_close_facts(p_actor,p_scope,p_args->>'p_source_month') IS DISTINCT FROM p_args->'historical_expected'
         OR public.budget_final_close_facts(p_actor,p_scope,p_args->>'p_source_month') IS DISTINCT FROM p_args->'final_expected'
         OR jsonb_typeof(p_args->'historical_correction') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Historical review changed' USING ERRCODE='40001';
      END IF;
      saved:=public.persist_budget_disposition(p_key,p_args);
      PERFORM public.touch_budget_income_months(ARRAY[public.budget_month_start_from_key(p_args->>'p_source_month')],NULL,'budget_operations','finalize');
      IF jsonb_typeof(p_args->'reclose_result')='object' THEN
        INSERT INTO public.budget_income_results(scope_id,month_start,generation,evidence)
        SELECT p_scope,g.month_start,g.generation,p_args->'reclose_result' || jsonb_build_object('approved_correction_generation',g.generation::text)
          FROM public.budget_income_generations g WHERE g.month_start=public.budget_month_start_from_key(p_args->>'p_source_month');
        UPDATE public.budget_income_generations SET processed=generation,token=NULL,lease_until=NULL,failure=NULL,retry_after=NULL
          WHERE month_start=public.budget_month_start_from_key(p_args->>'p_source_month');
      END IF;
      saved:=saved || jsonb_build_object('historical_correction',p_args->'historical_correction',
        'income_finalization',(p_args->'income_finalization') || jsonb_build_object('ending_generation',(
          SELECT generation::text FROM public.budget_income_generations WHERE month_start=public.budget_month_start_from_key(p_args->>'p_source_month'))));
$arm$||anchor);
END $migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
