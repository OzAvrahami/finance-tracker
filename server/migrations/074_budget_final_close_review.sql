-- Migration 074: bind the final income review to the canonical, authorized month-close receipt.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.budget_final_close_facts(p_actor uuid,p_scope uuid,p_month text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH period AS (SELECT public.budget_month_start_from_key(p_month) AS start)
  SELECT jsonb_build_object(
    'work',public.budget_income_work_facts(p_actor,p_scope,p_month),
    'funding',public.budget_funding_management_facts(p_month),
    'approvals',coalesce((SELECT jsonb_agg(jsonb_build_object('revision',r.revision::text,'amount',r.snapshot->>'total',
      'at',r.recorded_at,'key',r.command_key) ORDER BY r.revision) FROM public.budget_forecast_reviews r
      WHERE r.scope_id=p_scope AND r.month_start=period.start AND r.state='approved'),'[]'),
    'history',coalesce((SELECT jsonb_agg(jsonb_build_object('operation',o.id::text,'at',o.created_at,'date',o.effective_date,
      'destination',to_char(d.month_start,'YYYY-MM'),'summary',i.id::text,'finalization',r.result->'income_finalization',
      'reversal',v.operation_id::text) ORDER BY o.id)
      FROM public.budget_months m JOIN public.budget_operations o ON o.budget_month_id=m.id
      LEFT JOIN public.budget_operation_items i ON i.operation_id=o.id AND i.item_kind='month_close' AND i.action_kind='apply'
      LEFT JOIN public.budget_operation_items v ON v.reversed_item_id=i.id AND v.action_kind='reversal'
      LEFT JOIN public.budget_months d ON d.id=i.destination_budget_month_id
      LEFT JOIN public.budget_command_receipts r ON r.operation_id=o.id AND r.scope_id=p_scope AND r.actor_id=p_actor
      WHERE m.month_start=period.start AND o.operation_type='month_close' AND o.parent_operation_id IS NULL AND o.reverses_operation_id IS NULL),'[]'))
  FROM public.budget_command_authority a CROSS JOIN period WHERE a.actor_id=p_actor AND a.scope_id=p_scope;
$$;
REVOKE ALL ON FUNCTION public.budget_final_close_facts(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_final_close_facts(uuid,uuid,text) TO service_role;

DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_close_facts(text)'::regprocedure);
  anchor text:='''source_id'',m.src::text';
BEGIN
  IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected close projection'; END IF;
  EXECUTE replace(definition,anchor,'''final_review_version'',1,'||anchor);
END;
$migration$;

-- Extend the already-scoped pending observation read with immutable evidence coordinates.
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_income_work_facts(uuid,uuid,text)'::regprocedure);
  pending_anchor text:='''movement'',o.movement_type)';
  audit_anchor text:='r.decision-''impact''-''effect'' ORDER BY r.position';
  generation_anchor text:='SELECT jsonb_build_object(''generation'',coalesce(g.generation,0)::text';
BEGIN
  IF cardinality(string_to_array(definition,pending_anchor))<>2 OR cardinality(string_to_array(definition,audit_anchor))<>2 OR cardinality(string_to_array(definition,generation_anchor))<>2 THEN
    RAISE EXCEPTION 'Unexpected scoped income work facts';
  END IF;
  definition:=replace(definition,generation_anchor,$history$SELECT jsonb_build_object('finalized_generation',(
    SELECT r.result#>>'{income_finalization,ending_generation}' FROM public.budget_command_receipts r
    JOIN public.budget_operations o ON o.id=r.operation_id JOIN public.budget_months m ON m.id=o.budget_month_id
    WHERE m.month_start=d AND r.scope_id=p_scope AND r.actor_id=p_actor AND o.operation_type='month_close'
    ORDER BY o.id DESC LIMIT 1),'generation',coalesce(g.generation,0)::text$history$);
  definition:=replace(definition,pending_anchor,$fields$'movement',o.movement_type,'revision',o.decision_revision::text,
    'evidence',encode(sha256(convert_to(to_jsonb(o)::text,'UTF8')),'hex'),'source',o.source_id::text,
    'amount_minor',o.amount_minor::text,'currency',o.currency_code,'reason',o.reason_code)$fields$);
  EXECUTE replace(definition,audit_anchor,$fields$(r.decision-'impact'-'effect') ||
    (CASE WHEN r.decision->>'kind'='observation' THEN jsonb_build_object('recorded_at',r.recorded_at,'actor',r.actor_id,'command',r.command_key)
      ELSE '{}'::jsonb END) ORDER BY r.position$fields$);
END;
$migration$;

ALTER FUNCTION public.budget_income_work_facts(uuid,uuid,text) SET TimeZone='UTC';

-- The dispatcher already checks the actor, scope, registered digest and historical replay before this arm.
-- The final comparison runs in the transaction that writes the close, its transfer legs and the receipt.
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
  anchor text:='saved := public.persist_budget_disposition(p_key,p_args);';
BEGIN
  IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected close persistence dispatcher'; END IF;
  EXECUTE replace(definition,anchor,$persist$
    PERFORM public.lock_budget_close_facts();
    LOCK TABLE public.budget_forecast_reviews,public.budget_income_generations IN SHARE ROW EXCLUSIVE MODE;
    IF public.budget_final_close_facts(p_actor,p_scope,p_args->>'p_source_month') IS DISTINCT FROM p_args->'final_expected'
       OR jsonb_typeof(p_args->'income_finalization') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'MONTH_DISPOSITION_PREVIEW_STALE' USING ERRCODE='40001';
    END IF;
    saved := public.persist_budget_disposition(p_key,p_args);
    -- Also fence reviews prepared before a close with no financial legs.
    IF jsonb_typeof(p_args#>'{final_expected,work,approval}')='object' THEN
      PERFORM public.touch_budget_income_months(ARRAY[public.budget_month_start_from_key(p_args->>'p_source_month')],
        NULL,'budget_operations','finalize');
    END IF;
    saved := saved || jsonb_build_object('income_finalization',(p_args->'income_finalization') ||
      jsonb_build_object('ending_generation',(SELECT generation::text FROM public.budget_income_generations
        WHERE month_start=public.budget_month_start_from_key(p_args->>'p_source_month'))));
  $persist$);
END;
$migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
