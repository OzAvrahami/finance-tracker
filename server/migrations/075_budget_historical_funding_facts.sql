-- Migration 075: expose verified import lineage to the existing owner-scoped forecast review.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.budget_forecast_facts(uuid,uuid,text,date[])'::regprocedure);
  anchor text := '''funding'',public.budget_funding_management_facts(p_month)';
BEGIN
  IF cardinality(string_to_array(definition,anchor)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected forecast facts projection';
  END IF;
  EXECUTE replace(definition,anchor,$facts$
    'assigned_imports',COALESCE((SELECT jsonb_agg(b.operation_id::text ORDER BY b.operation_id)
      FROM public.budget_legacy_command_bindings b
      JOIN public.budget_operations o ON o.id=b.operation_id
      JOIN public.budget_months m ON m.id=o.budget_month_id
      WHERE m.month_start=public.budget_month_start_from_key(p_month)
        AND b.command_type='legacy_import' AND b.actor_id=p_actor AND b.scope_id=p_scope),'[]'::jsonb),
    'baseline_replacements',COALESCE((SELECT jsonb_agg(jsonb_build_object('revision',r.revision::text,
        'command_key',r.command_key,'replacement',r.snapshot->'legacy_replacement') ORDER BY r.revision)
      FROM public.budget_forecast_reviews r WHERE r.month_start=public.budget_month_start_from_key(p_month)
        AND r.scope_id=p_scope AND r.state='approved' AND r.snapshot ? 'legacy_replacement'),'[]'::jsonb),
    $facts$ || anchor);
END;
$migration$;
-- Read the approval evidence using the canonical funding operation's recorded key.
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.budget_funding_management_facts(text)'::regprocedure);
  anchor text:='''economic_delta'',a.economic_delta::text';
BEGIN
  IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected funding evidence projection'; END IF;
  EXECUTE replace(definition,anchor,$fields$'legacy_replacement',(SELECT r.snapshot->'legacy_replacement'
    FROM public.budget_forecast_reviews r WHERE r.command_key=o.request_key AND r.state='approved'),$fields$||anchor);
END;
$migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
