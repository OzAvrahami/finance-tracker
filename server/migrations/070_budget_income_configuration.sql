-- Migration 070: versioned nonmonetary income configuration. Requires 068/069.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.budget_income_revisions (
  scope_id uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  kind text NOT NULL CHECK (kind IN ('category','source','receipt','coverage')),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 80),
  actor_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  value jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object'),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
  PRIMARY KEY(scope_id, sequence)
);
CREATE INDEX budget_income_subject_versions ON public.budget_income_revisions(scope_id,kind,subject,sequence DESC);
ALTER TABLE public.budget_income_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_income_revisions FROM PUBLIC,anon,authenticated,service_role;

-- Only posted transaction facts. No joins to pending provider observations.
CREATE FUNCTION public.budget_income_facts(p_actor uuid,p_scope uuid,p_ids integer[],p_month date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object(
    'scope',p_scope,'version',coalesce((SELECT max(sequence) FROM public.budget_income_revisions WHERE scope_id=p_scope),0)::text,
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id::text,'name',c.name,'type',c.type,
      'active',c.is_active,'savings_role',c.savings_role) ORDER BY c.id) FROM public.categories c WHERE c.type='income'),'[]'::jsonb),
    'settings',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY kind,subject) FROM (
      SELECT DISTINCT ON (kind,subject) kind,subject,sequence::text AS revision,value,reason,actor_id,recorded_at
      FROM public.budget_income_revisions WHERE scope_id=p_scope AND (kind IN ('category','source')
        OR (kind='receipt' AND subject=ANY(ARRAY(SELECT unnest(p_ids)::text)))
        OR (kind='coverage' AND subject=to_char(p_month,'YYYY-MM')))
      ORDER BY kind,subject,sequence DESC) v),'[]'::jsonb),
    'cash',coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id::text,'created',t.created_at,'date',t.transaction_date,
      'category',t.category_id::text,'movement',t.movement_type,'amount',t.total_amount::text,'voided',t.voided_at,
      'bank',t.bank_movement,'loan',t.loan_id::text,'savings',e.event_kind,
      'payment',t.payment_source_id::text,'description',t.description,'external_ref',t.external_id) ORDER BY t.id)
      FROM public.transactions t LEFT JOIN public.savings_entries e ON e.transaction_id=t.id AND e.entry_action='post' AND e.reversed_by_entry_id IS NULL
      WHERE t.id=ANY(p_ids) OR (t.transaction_date>=p_month AND t.transaction_date<(p_month+interval '1 month') AND t.movement_type='income')),'[]'::jsonb))
  FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor;
$$;

CREATE FUNCTION public.append_budget_income_revision(p_actor uuid,p_scope uuid,p_ids integer[],p_month date,
  p_expected jsonb,p_kind text,p_subject text,p_value jsonb,p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE facts jsonb; next_version bigint;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Budget scope unavailable' USING ERRCODE='42501'; END IF;
  -- Protect subject facts until the configuration revision is durable. Financial writers keep their existing contracts.
  PERFORM 1 FROM public.transactions WHERE id=ANY(p_ids) ORDER BY id FOR SHARE;
  PERFORM 1 FROM public.categories WHERE id::text=coalesce(p_value->>'category',CASE WHEN p_kind='category' THEN p_subject END) FOR SHARE;
  facts:=public.budget_income_facts(p_actor,p_scope,p_ids,p_month);
  IF facts IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Stale income settings' USING ERRCODE='PT409'; END IF;
  next_version:=(facts->>'version')::bigint+1;
  INSERT INTO public.budget_income_revisions(scope_id,sequence,kind,subject,actor_id,value,reason)
    VALUES(p_scope,next_version,p_kind,p_subject,p_actor,p_value,p_reason);
  RETURN next_version::text;
END;
$$;
REVOKE ALL ON FUNCTION public.budget_income_facts(uuid,uuid,integer[],date),
  public.append_budget_income_revision(uuid,uuid,integer[],date,jsonb,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_income_facts(uuid,uuid,integer[],date),
  public.append_budget_income_revision(uuid,uuid,integer[],date,jsonb,text,text,jsonb,text) TO service_role;
-- Keyset-paged immutable settings history for the authorized scope.
CREATE FUNCTION public.budget_income_history(p_actor uuid,p_scope uuid,p_kind text,p_subject text,p_before bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_agg(to_jsonb(v)-'sequence' ORDER BY v.sequence DESC) FROM (
    SELECT r.sequence, r.sequence::text AS revision,r.actor_id,r.recorded_at,r.reason,r.value
    FROM public.budget_income_revisions r WHERE r.scope_id=p_scope AND r.kind=p_kind AND r.subject=p_subject
      AND (p_before IS NULL OR r.sequence<p_before) ORDER BY r.sequence DESC LIMIT 25) v),'[]'::jsonb)
  FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor;
$$;
REVOKE ALL ON FUNCTION public.budget_income_history(uuid,uuid,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_income_history(uuid,uuid,text,text,bigint) TO service_role;
COMMIT;
