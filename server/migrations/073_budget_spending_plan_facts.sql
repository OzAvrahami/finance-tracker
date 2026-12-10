-- Migration 073: read existing category plan provenance for the authenticated Budget dashboard.
BEGIN;
CREATE FUNCTION public.budget_spending_plan_facts(p_actor uuid,p_scope uuid,p_month text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH m AS (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month))
  SELECT jsonb_build_object(
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'category',b.category_id::text,'opening',b.starting_amount::text,'kind',b.starting_kind,
      'created',o.id::text,'operation',o.operation_type,
      'lifecycle',coalesce((SELECT jsonb_agg(jsonb_build_object('op',e.operation_id::text,'state',e.state) ORDER BY e.operation_id,e.id)
        FROM public.budget_lifecycle_events e WHERE e.budget_id=b.id),'[]'::jsonb))
      ORDER BY b.category_id) FROM public.budgets b JOIN public.budget_operations o ON o.id=b.created_by_operation_id
      WHERE b.budget_month_id=(SELECT id FROM m)),'[]'::jsonb),
    'overrides',coalesce((SELECT jsonb_agg(jsonb_build_object('category',i.category_id::text,
      'op',i.operation_id::text,'action',i.action_kind,'amount',i.base_after::text,
      'fallback',i.fallback_base_snapshot::text,'fallback_kind',i.source_kind,'mode',i.resolution_mode)
      ORDER BY i.operation_id,i.id) FROM public.budget_operation_items i
      WHERE i.budget_month_id=(SELECT id FROM m) AND i.item_kind='month_override'),'[]'::jsonb),
    'copies',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'op',o.id::text,'fingerprint',o.request_fingerprint,
      'configuration',(r.result->'recurring_initialization_facts_v1')-'unallocated',
      'skipped',r.result->'copy_preserved_overrides') ORDER BY o.id)
      FROM public.budget_operations o LEFT JOIN public.budget_command_receipts r
        ON r.request_key=o.request_key AND r.operation_id=o.id AND r.scope_id=p_scope AND r.actor_id=p_actor
      WHERE o.budget_month_id=(SELECT id FROM m) AND o.operation_type='copy'),'[]'::jsonb))
  FROM public.budget_command_authority WHERE actor_id=p_actor AND scope_id=p_scope;
$$;
REVOKE ALL ON FUNCTION public.budget_spending_plan_facts(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_spending_plan_facts(uuid,uuid,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
