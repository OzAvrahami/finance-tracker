-- Migration 071: immutable monthly forecast reviews. Requires 067–070.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.budget_forecast_reviews (
  scope_id uuid NOT NULL,
  month_start date NOT NULL CHECK (extract(day FROM month_start)=1),
  revision bigint NOT NULL CHECK (revision > 0),
  state text NOT NULL CHECK (state IN ('draft','approved')),
  actor_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  command_key uuid UNIQUE REFERENCES public.budget_command_receipts(request_key),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object'),
  PRIMARY KEY(scope_id,month_start,revision),
  CHECK ((state='approved')=(command_key IS NOT NULL))
);
ALTER TABLE public.budget_forecast_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_forecast_reviews FROM PUBLIC,anon,authenticated,service_role;

-- One statement snapshot, including receipt decisions for every posted income in each requested month.
CREATE FUNCTION public.budget_forecast_facts(p_actor uuid,p_scope uuid,p_month text,p_periods date[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object(
    'periods',(SELECT jsonb_agg(public.budget_income_facts(p_actor,p_scope,
      ARRAY(SELECT t.id FROM public.transactions t WHERE t.transaction_date>=period
        AND t.transaction_date<period+interval '1 month' AND t.movement_type='income'),period) ORDER BY position)
      FROM unnest(p_periods) WITH ORDINALITY AS input(period,position)),
    'revision',coalesce((SELECT max(revision) FROM public.budget_forecast_reviews
      WHERE scope_id=p_scope AND month_start=public.budget_month_start_from_key(p_month)),0)::text,
    'funding',public.budget_funding_management_facts(p_month))
  FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor AND cardinality(p_periods)=4;
$$;

CREATE FUNCTION public.budget_forecast_history(p_actor uuid,p_scope uuid,p_month text,p_before bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_agg(to_jsonb(r)-'sequence' ORDER BY sequence DESC) FROM (
    SELECT revision AS sequence,revision::text,state,actor_id,recorded_at,command_key,snapshot
    FROM public.budget_forecast_reviews WHERE scope_id=p_scope AND month_start=public.budget_month_start_from_key(p_month)
      AND (p_before IS NULL OR revision<p_before) ORDER BY revision DESC LIMIT 10) r),'[]'::jsonb)
  FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor;
$$;

CREATE FUNCTION public.append_budget_forecast_review(p_actor uuid,p_scope uuid,p_month text,p_periods date[],
  p_expected jsonb,p_snapshot jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE next_revision bigint; recorded timestamptz;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE actor_id=p_actor AND scope_id=p_scope FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Scope unavailable' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('budget-forecast:'||p_scope::text||':'||p_month,0));
  -- Only funded confirmation needs to fence external financial writers through receipt commit.
  IF p_key IS NOT NULL THEN
    INSERT INTO public.budget_months(month_start) VALUES(public.budget_month_start_from_key(p_month)) ON CONFLICT DO NOTHING;
    PERFORM id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month) FOR UPDATE;
    LOCK TABLE public.transactions,public.categories,public.savings_entries IN SHARE MODE;
  END IF;
  IF public.budget_forecast_facts(p_actor,p_scope,p_month,p_periods) IS DISTINCT FROM p_expected OR p_expected IS NULL THEN
    RAISE EXCEPTION 'Forecast review changed' USING ERRCODE='PT409';
  END IF;
  next_revision:=(p_expected->>'revision')::bigint+1;
  INSERT INTO public.budget_forecast_reviews(scope_id,month_start,revision,state,actor_id,command_key,snapshot)
    VALUES(p_scope,public.budget_month_start_from_key(p_month),next_revision,
      CASE WHEN p_key IS NULL THEN 'draft' ELSE 'approved' END,p_actor,p_key,p_snapshot)
    RETURNING recorded_at INTO recorded;
  RETURN jsonb_build_object('month',p_month,'revision',next_revision::text,'recorded_at',recorded,'command_key',p_key);
END;
$$;
REVOKE ALL ON FUNCTION public.append_budget_forecast_review(uuid,uuid,text,date[],jsonb,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.save_budget_forecast_draft(p_actor uuid,p_scope uuid,p_month text,p_periods date[],p_expected jsonb,p_snapshot jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT public.append_budget_forecast_review(p_actor,p_scope,p_month,p_periods,p_expected,p_snapshot,NULL)
$$;
REVOKE ALL ON FUNCTION public.budget_forecast_facts(uuid,uuid,text,date[]),public.budget_forecast_history(uuid,uuid,text,bigint),
  public.save_budget_forecast_draft(uuid,uuid,text,date[],jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_forecast_facts(uuid,uuid,text,date[]),public.budget_forecast_history(uuid,uuid,text,bigint),
  public.save_budget_forecast_draft(uuid,uuid,text,date[],jsonb,jsonb) TO service_role;

-- Extend the registered-receipt transaction. The source funding effect is calculated by the existing JS funding service.
DO $migration$
DECLARE old text:=pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
  anchor text:='    WHEN ''adjust_budget_funding'' THEN';
BEGIN
  IF cardinality(string_to_array(old,anchor))<>2 OR position('p_name<>''adjust_budget_funding''' IN old)=0
    OR position('p_name=''adjust_budget_funding'' AND' IN old)=0 THEN RAISE EXCEPTION 'Unexpected 069 dispatcher'; END IF;
  old:=replace(old,'p_name=''adjust_budget_funding'' AND','p_name IN (''adjust_budget_funding'',''approve_budget_forecast'') AND');
  old:=replace(old,'p_name<>''adjust_budget_funding''','p_name NOT IN (''adjust_budget_funding'',''approve_budget_forecast'')');
  EXECUTE replace(old,anchor,$new$    WHEN 'approve_budget_forecast' THEN
      saved:=public.append_budget_forecast_review(p_actor,p_scope,p_args->>'p_month',
        ARRAY(SELECT value::date FROM jsonb_array_elements_text(p_args->'periods')),
        p_args->'review_expected',p_args->'snapshot',p_key);
      PERFORM public.persist_budget_funding_change(p_key,p_args);
$new$ || anchor);
END;
$migration$;
COMMIT;
