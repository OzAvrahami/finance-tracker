-- Migration 069: monthly Budget funding evidence. Requires proposed 068.
BEGIN;

-- Append-only economic evidence keyed to canonical operations. Money is posted only
-- to budget_funding_entries. There is no writable month balance or second ledger.
CREATE TABLE public.budget_funding_adjustment_evidence (
  operation_id bigint PRIMARY KEY REFERENCES public.budget_operations(id),
  origin_operation_id bigint REFERENCES public.budget_operations(id),
  kind text NOT NULL CHECK (kind IN ('add','deduct','set_total','source','settle')),
  funding_before numeric(18,2) NOT NULL CHECK (funding_before >= 0),
  funding_after numeric(18,2) NOT NULL CHECK (funding_after >= 0),
  economic_delta numeric NOT NULL,
  obligation_change numeric NOT NULL,
  signed_target numeric NOT NULL,
  source_ref text,
  source_revision bigint CHECK (source_revision > 0),
  source_target numeric(18,2),
  CHECK ((kind='source') = (source_ref IS NOT NULL AND source_target IS NOT NULL AND source_revision IS NOT NULL)),
  CHECK (source_target IS NULL OR source_target >= 0),
  CHECK (funding_after - funding_before - economic_delta = obligation_change),
  CHECK (funding_after >= signed_target)
);
ALTER TABLE public.budget_funding_adjustment_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_funding_adjustment_evidence FROM PUBLIC,anon,authenticated,service_role;
-- Preserve all accepted operation types from 068, then add the new funding families.
ALTER TABLE public.budget_operations DROP CONSTRAINT budget_operations_operation_type_check;
ALTER TABLE public.budget_operations ADD CONSTRAINT budget_operations_operation_type_check CHECK (operation_type IN (
  'legacy_import','manual_funding','establish_budget','adjustment','removal','reactivation','copy','reversal',
  'month_initialization','carryover_out','carryover_in','monthly_override_set','monthly_override_remove','unused_return_out',
  'unused_return_in','unused_to_savings','unused_disposition_reversal','budget_reallocation','deficit_resolution',
  'funding_action_reversal','unbudgeted_resolution','unbudgeted_resolution_reversal','month_close','savings_account_transfer',
  'savings_account_transfer_reversal','savings_reserve_retirement','savings_reserve_retirement_reversal',
  'funding_reduction','funding_total_correction','funding_source_reconciliation','funding_obligation_settlement'
));
ALTER TABLE public.budget_funding_entries DROP CONSTRAINT budget_funding_entries_source_kind_check;
ALTER TABLE public.budget_funding_entries ADD CONSTRAINT budget_funding_entries_source_kind_check CHECK (
  source_kind IN ('manual_available_funds','legacy_import','carryover_transfer','unused_disposition_transfer',
    'savings_transfer','savings_withdrawal','manual_reduction','total_correction','source_reconciliation','obligation_settlement')
);

CREATE FUNCTION public.budget_funding_management_facts(p_month text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH m AS (
    SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month)
  )
  SELECT jsonb_build_object(
    'month',p_month,
    'posted',coalesce(s.available::text,'0.00'),
    'allocated',coalesce(s.total_allocated::text,'0.00'),
    'closed',EXISTS(SELECT FROM public.budget_operations o JOIN m ON m.id=o.budget_month_id
      WHERE o.operation_type='month_close'),
    'obligation_events',coalesce((SELECT jsonb_agg(jsonb_build_object('operation_id',a.operation_id::text,
      'kind',a.kind,'source',a.source_ref,'revision',a.source_revision::text,'source_target',a.source_target::text,'change',a.obligation_change::text,
      'signed_target',a.signed_target::text,'economic_delta',a.economic_delta::text,'posted_before',a.funding_before::text,
      'posted_after',a.funding_after::text,'reason',o.reason,'recorded_at',o.created_at) ORDER BY o.id)
      FROM public.budget_funding_adjustment_evidence a JOIN public.budget_operations o ON o.id=a.operation_id JOIN m ON m.id=o.budget_month_id),'[]'::jsonb),
    'allocations',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',c.budget_id::text,'category_id',c.category_id::text,'amount',c.final_funded_text,
      'state',c.lifecycle_state) ORDER BY c.budget_id)
      FROM public.budget_category_state c JOIN m ON m.id=c.budget_month_id),'[]'::jsonb),
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',e.id::text,'operation_id',o.id::text,'parent_id',o.parent_operation_id::text,'origin_operation_id',audit.origin_operation_id::text,
      'month',p_month,'effective_date',o.effective_date,'recorded_at',e.created_at,
      'amount',e.amount_delta::text,'source_kind',e.source_kind,'operation_type',o.operation_type,
      'label',e.source_label,'reason',o.reason,'reverses_entry_id',e.reverses_funding_entry_id::text,
      'reversed_by_entry_id',undo.id::text,'reversed_by_operation_id',undo.operation_id::text,'reverses_operation_id',o.reverses_operation_id::text,
      'links',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id::text,'kind',i.item_kind,
        'source_month',to_char(src.month_start,'YYYY-MM'),'destination_month',to_char(dst.month_start,'YYYY-MM'),
        'related_item_id',i.linked_item_id::text,'reversed_item_id',i.reversed_item_id::text,
        'savings_event_id',i.savings_event_id::text) ORDER BY i.id)
        FROM public.budget_operation_items i
        LEFT JOIN public.budget_months src ON i.budget_month_id=src.id
        LEFT JOIN public.budget_months dst ON i.destination_budget_month_id=dst.id
        WHERE i.source_funding_entry_id=e.id OR i.destination_funding_entry_id=e.id
           OR i.source_operation_id=o.id OR i.destination_operation_id=o.id),'[]'::jsonb)
    ) ORDER BY e.created_at,e.id)
    FROM m JOIN public.budget_operations o ON o.budget_month_id=m.id
    JOIN public.budget_funding_entries e ON e.operation_id=o.id
    LEFT JOIN public.budget_funding_adjustment_evidence audit ON audit.operation_id=o.id
    LEFT JOIN public.budget_funding_entries undo ON undo.reverses_funding_entry_id=e.id),'[]'::jsonb)
  )
  FROM (VALUES(1)) AS singleton(n) LEFT JOIN public.budget_month_funding_state s ON s.month=p_month;
$$;

REVOKE ALL ON FUNCTION public.budget_funding_management_facts(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_funding_management_facts(text) TO service_role;
CREATE FUNCTION public.persist_budget_funding_change(p_key uuid, p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  x jsonb := p_args->'effect';
  d date := public.budget_month_start_from_key(p_args->>'p_month');
  m bigint; root bigint; child bigint;
BEGIN
  INSERT INTO public.budget_months(month_start) VALUES(d) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT m FROM public.budget_months WHERE month_start=d FOR UPDATE;
  IF public.budget_funding_management_facts(p_args->>'p_month') IS DISTINCT FROM p_args->'expected' THEN
    RAISE EXCEPTION 'המסגרת השתנתה. יש לרענן את הסקירה ולאשר שוב.' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
    VALUES(m,p_key,p_args->>'fingerprint',x->>'operation_type',d,x->>'reason') RETURNING id INTO root;
  IF (x->>'principal')::numeric <> 0 THEN
    INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      VALUES(root,(x->>'principal')::numeric,x->>'source_kind',x->>'label');
  END IF;
  IF (x->>'settlement')::numeric <> 0 THEN
    INSERT INTO public.budget_operations(budget_month_id,parent_operation_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      VALUES(m,root,public.budget_derived_request_key(p_key,'funding-settlement'),p_args->>'fingerprint'||'|settlement',
        'funding_obligation_settlement',d,x->>'reason') RETURNING id INTO child;
    INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      VALUES(child,(x->>'settlement')::numeric,'obligation_settlement','הסדרת פער מימון');
  END IF;
  INSERT INTO public.budget_funding_adjustment_evidence(operation_id,kind,funding_before,funding_after,economic_delta,
    obligation_change,signed_target,source_ref,source_target,source_revision)
    VALUES(root,x->>'kind',(x->>'before')::numeric,(x->>'after')::numeric,(x->>'independent')::numeric,
      (x->>'obligation_change')::numeric,(x->>'signed_target')::numeric,x->>'source',(x->>'source_target')::numeric,(x->>'revision')::bigint);
  PERFORM public.budget_assert_reconciled(m);
  IF (SELECT available FROM public.budget_month_funding_state WHERE budget_month_id=m) IS DISTINCT FROM (x->>'after')::numeric THEN
    RAISE EXCEPTION 'Funding effect does not reconcile' USING ERRCODE='23514';
  END IF;
  RETURN public.get_funded_budget_month(p_args->>'p_month');
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_funding_change(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Sum only immutable obligation evidence. Transactions that settle a pending month
-- compare the expected values under the same month lock as the primary writer.
CREATE FUNCTION public.budget_pending_funding_facts() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('month',s.month,'posted',s.available::text,
    'allocated',s.total_allocated::text,'outstanding',q.amount::text) ORDER BY s.month),'[]'::jsonb)
  FROM (SELECT o.budget_month_id,sum(a.obligation_change) amount FROM public.budget_funding_adjustment_evidence a
    JOIN public.budget_operations o ON o.id=a.operation_id GROUP BY o.budget_month_id HAVING sum(a.obligation_change)<>0) q
  JOIN public.budget_month_funding_state s ON s.budget_month_id=q.budget_month_id
$$;
REVOKE ALL ON FUNCTION public.budget_pending_funding_facts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_pending_funding_facts() TO service_role;

CREATE FUNCTION public.persist_budget_obligation_settlements(p_key uuid,p_args jsonb,p_states jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE prior jsonb; plan jsonb; m public.budget_month_funding_state%ROWTYPE; child bigint; root public.budget_operations%ROWTYPE;
BEGIN
  FOR prior IN SELECT value FROM jsonb_array_elements(p_states) LOOP
    SELECT * INTO STRICT m FROM public.budget_month_funding_state WHERE month=prior->>'month';
    SELECT value INTO plan FROM jsonb_array_elements(p_args->'funding_settlements') WHERE value->>'month'=m.month;
    IF (m.available,m.total_allocated) IS DISTINCT FROM
      (coalesce((plan->>'posted_before_settlement')::numeric,(prior->>'posted')::numeric),
       coalesce((plan->>'allocated_after')::numeric,(prior->>'allocated')::numeric)) THEN
      RAISE EXCEPTION 'תוצאת הפעולה אינה תואמת לסקירת פער המימון. יש לבדוק את מסגרת התקציב.' USING ERRCODE='40001';
    END IF;
    IF (plan->>'settlement')::numeric > 0 THEN
      SELECT * INTO STRICT root FROM public.budget_operations WHERE request_key=p_key;
      INSERT INTO public.budget_operations(budget_month_id,parent_operation_id,request_key,request_fingerprint,operation_type,effective_date,reason)
        VALUES(m.budget_month_id,CASE WHEN root.budget_month_id=m.budget_month_id THEN root.id END,public.budget_derived_request_key(p_key,'settlement|'||m.month),p_key||'|settlement|'||m.month,
        'funding_obligation_settlement',m.month_start,'הסדרת פער מימון') RETURNING id INTO child;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
        VALUES(child,-(plan->>'settlement')::numeric,'obligation_settlement','הסדרת פער מימון');
      INSERT INTO public.budget_funding_adjustment_evidence(operation_id,origin_operation_id,kind,funding_before,funding_after,economic_delta,
        obligation_change,signed_target) VALUES(child,root.id,'settle',m.available,(plan->>'posted_after')::numeric,0,
          -(plan->>'settlement')::numeric,(plan->>'signed_target')::numeric);
      PERFORM public.budget_assert_reconciled(m.budget_month_id);
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_obligation_settlements(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $migration$
DECLARE old text := pg_get_functiondef('public.budget_close_facts(text)'::regprocedure);
  anchor text := ' SELECT jsonb_build_object(''source'',p_source_month,';
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 close facts'; END IF;
  EXECUTE replace(old,anchor,$new$ SELECT jsonb_build_object('funding_obligations',coalesce((SELECT jsonb_agg(v)
    FROM jsonb_array_elements(public.budget_pending_funding_facts()) v
    WHERE v->>'month' IN (p_source_month,to_char(m.next_start,'YYYY-MM'))),'[]'::jsonb),'source',p_source_month,$new$);
END;
$migration$;

DO $migration$
DECLARE old text := pg_get_functiondef('public.budget_reversal_facts(bigint)'::regprocedure);
  anchor text := 'SELECT jsonb_build_object(''id'',o.id::text,';
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 reversal facts'; END IF;
  IF cardinality(string_to_array(old,$join$e.operation_id=o.id AND o.operation_type='manual_funding'$join$))<>2 THEN
    RAISE EXCEPTION 'Unexpected 068 funding entry join';
  END IF;
  old := replace(old,$join$e.operation_id=o.id AND o.operation_type='manual_funding'$join$,'e.operation_id=o.id');
  EXECUTE replace(old,anchor,$new$SELECT jsonb_build_object('closed',EXISTS(SELECT FROM public.budget_operations h
    WHERE h.budget_month_id=o.budget_month_id AND h.operation_type='month_close'),'id',o.id::text,$new$);
END;
$migration$;

DO $migration$
DECLARE old text := pg_get_functiondef('public.persist_budget_reversal(uuid,jsonb)'::regprocedure);
  anchor text := '  IF public.budget_reversal_facts(orig) IS DISTINCT FROM';
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 reversal precondition'; END IF;
  EXECUTE replace(old,anchor,$new$  IF p_args ? 'funding_preview_expected' AND
      public.budget_funding_management_facts(to_char(m.month_start,'YYYY-MM')) IS DISTINCT FROM p_args->'funding_preview_expected' THEN
    RAISE EXCEPTION 'מסגרת התקציב השתנתה. יש לרענן ולאשר מחדש.' USING ERRCODE='40001';
  END IF;
$new$ || anchor);
END;
$migration$;

DO $migration$
DECLARE old text := pg_get_functiondef('public.budget_close_reversal_facts(text,bigint)'::regprocedure);
  anchor text := '''root'',i.operation_id::text,''destination'',';
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 close reversal facts'; END IF;
  EXECUTE replace(old,anchor,$new$'source',(SELECT to_char(bm.month_start,'YYYY-MM') FROM public.budget_months bm WHERE bm.id=i.budget_month_id),$new$ || anchor);
END;
$migration$;

DO $migration$
DECLARE old text := pg_get_functiondef('public.budget_reallocation_facts(text,bigint,bigint)'::regprocedure);
  anchor text := 'SELECT jsonb_build_object(''current'',to_char(current_start,';
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 reallocation facts'; END IF;
  EXECUTE replace(old,anchor,$new$SELECT jsonb_build_object('outstanding',coalesce((SELECT row->>'outstanding'
    FROM jsonb_array_elements(public.budget_pending_funding_facts()) row WHERE row->>'month'=p_month),'0.00'),'current',to_char(current_start,$new$);
END;
$migration$;

-- Extend the existing receipt transaction without duplicating its authorization or replay logic.
DO $migration$
DECLARE old text := pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
  anchor text := '  CASE p_name' || chr(10);
BEGIN
  IF cardinality(string_to_array(old,anchor)) <> 2 THEN RAISE EXCEPTION 'Unexpected 068 monetary dispatcher'; END IF;
  IF position('result_carry jsonb;' in old)=0 OR position('  -- Match the JavaScript-validated' in old)=0 THEN
    RAISE EXCEPTION 'Unexpected 068 receipt boundaries';
  END IF;
  old := replace(old,'result_carry jsonb;', 'result_carry jsonb; pending_funding jsonb; state_key text;');
  old := replace(old,'  -- Match the JavaScript-validated',$post$
  IF pending_funding <> '[]'::jsonb AND p_name <> 'adjust_budget_funding' THEN
    PERFORM public.persist_budget_obligation_settlements(p_key,p_args,pending_funding);
    IF saved ? 'budget_month_facts_v1' AND EXISTS(SELECT FROM jsonb_array_elements(p_args->'funding_settlements') s
       WHERE (s->>'settlement')::numeric>0 AND s->>'month'=saved->>'month') THEN
      saved := saved || public.get_funded_budget_month(saved->>'month');
    END IF;
    FOREACH state_key IN ARRAY ARRAY['state','source','destination'] LOOP
      IF saved->state_key ? 'budget_month_facts_v1' AND EXISTS(SELECT FROM jsonb_array_elements(p_args->'funding_settlements') s
        WHERE (s->>'settlement')::numeric>0 AND s->>'month'=saved->state_key->>'month') THEN
        saved := jsonb_set(saved,ARRAY[state_key],public.get_funded_budget_month(saved->state_key->>'month'));
      END IF;
    END LOOP;
  END IF;
  -- Match the JavaScript-validated$post$);
  EXECUTE replace(old,anchor,$pre$
  -- Serialize creation against the initial enumeration. Ordinary commands retain shared access.
  IF p_name='adjust_budget_funding' AND p_args->'effect'->>'kind'='source' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('budget-funding-obligations-v1',0));
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('budget-funding-obligations-v1',0));
  END IF;
  pending_funding := public.budget_pending_funding_facts();
  IF pending_funding <> '[]'::jsonb AND p_name<>'adjust_budget_funding' THEN
    IF NOT p_args ? 'funding_expected' THEN
      RAISE EXCEPTION 'Funding facts required' USING ERRCODE='PBF01';
    END IF;
    PERFORM bm.id FROM public.budget_months bm JOIN jsonb_array_elements(pending_funding) s
      ON bm.month_start=public.budget_month_start_from_key(s->>'month') ORDER BY bm.id FOR UPDATE OF bm;
    pending_funding := public.budget_pending_funding_facts();
  END IF;
  IF p_args ? 'funding_expected' AND pending_funding IS DISTINCT FROM p_args->'funding_expected' THEN
    RAISE EXCEPTION 'מצב פער המימון השתנה. יש לרענן את הסקירה.' USING ERRCODE='40001';
  END IF;
$pre$ || anchor || $new$    WHEN 'adjust_budget_funding' THEN
      saved := public.persist_budget_funding_change(p_key,p_args);
$new$);
END;
$migration$;
COMMIT;
