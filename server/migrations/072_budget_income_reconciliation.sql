-- Migration 072: receipt change coordinates, generation claims and immutable reconciliation evidence.
BEGIN;
SET LOCAL lock_timeout='5s';

-- A linked advance is already posted by its original manual operation. Its offset can exceed
-- current income after a cancellation. Preserve the signed income component and original entry.
DO $constraint$
DECLARE old_name name;
BEGIN
 SELECT conname INTO STRICT old_name FROM pg_constraint WHERE conrelid='public.budget_funding_adjustment_evidence'::regclass
 AND contype='c' AND pg_get_constraintdef(oid) LIKE '%source_target IS NULL)%source_target >=%';
 EXECUTE format('ALTER TABLE public.budget_funding_adjustment_evidence DROP CONSTRAINT %I',old_name);
END;
$constraint$;
ALTER TABLE public.budget_funding_adjustment_evidence ADD CONSTRAINT budget_funding_source_target_signed
 CHECK (source_target IS NULL OR source_target>=0 OR source_ref='monthly_income_forecast');

CREATE TABLE public.budget_income_generations (
  month_start date PRIMARY KEY CHECK (extract(day FROM month_start)=1),
  generation bigint NOT NULL CHECK (generation>0),
  processed bigint NOT NULL DEFAULT 0 CHECK (processed BETWEEN 0 AND generation),
  token uuid, lease_until timestamptz, retry_after timestamptz, failure text,
  CHECK ((token IS NULL)=(lease_until IS NULL))
);
CREATE TABLE public.budget_income_changes (
  month_start date NOT NULL REFERENCES public.budget_income_generations,
  generation bigint NOT NULL, relation_name name NOT NULL, kind text NOT NULL,
  receipt_ids integer[] NOT NULL, affected_months date[] NOT NULL, coordinates jsonb, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(month_start,generation)
);
CREATE TABLE public.budget_income_reviews (
  scope_id uuid NOT NULL, month_start date NOT NULL, command_key uuid PRIMARY KEY REFERENCES public.budget_command_receipts,
  position bigint GENERATED ALWAYS AS IDENTITY UNIQUE, actor_id uuid NOT NULL, decision jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX budget_income_reviews_month ON public.budget_income_reviews(scope_id,month_start,position);
CREATE TABLE public.budget_income_results (
  scope_id uuid NOT NULL, month_start date NOT NULL, generation bigint NOT NULL,
  command_key uuid UNIQUE REFERENCES public.budget_command_receipts, evidence jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(scope_id,month_start,generation)
);
ALTER TABLE public.budget_income_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_income_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_income_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_income_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_income_generations,public.budget_income_changes,public.budget_income_reviews,public.budget_income_results FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.touch_budget_income_months(days date[], ids integer[], rel name, kind text, coordinates jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE months date[]; m date; version bigint;
BEGIN
 SELECT array_agg(DISTINCT date_trunc('month',day)::date ORDER BY date_trunc('month',day)::date)
 INTO months FROM unnest(days) day WHERE day IS NOT NULL;
 FOREACH m IN ARRAY coalesce(months,ARRAY[]::date[]) LOOP
   INSERT INTO public.budget_income_generations AS g(month_start,generation) VALUES(m,1)
   ON CONFLICT(month_start) DO UPDATE SET generation=g.generation+1,retry_after=NULL
   RETURNING generation INTO version;
   INSERT INTO public.budget_income_changes(month_start,generation,relation_name,kind,receipt_ids,affected_months,coordinates)
   VALUES(m,version,rel,kind,ARRAY(SELECT DISTINCT id FROM unnest(ids) id WHERE id IS NOT NULL ORDER BY id),months,coordinates);
 END LOOP;
END;
$$;

-- Capture storage coordinates only. Eligibility, matching, completion and financial effects are decided by JavaScript.
CREATE FUNCTION public.capture_budget_income_coordinates() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE ids integer[]; days date[]; oldrow jsonb; newrow jsonb;
BEGIN
 IF TG_OP<>'INSERT' THEN oldrow:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newrow:=to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME='transactions' THEN
   ids:=ARRAY[(oldrow->>'id')::integer,(newrow->>'id')::integer];
   days:=ARRAY[(oldrow->>'transaction_date')::date,(newrow->>'transaction_date')::date];
 ELSIF TG_TABLE_NAME IN ('savings_entries','transaction_source_observations') THEN
   ids:=ARRAY[(oldrow->>'transaction_id')::integer,(newrow->>'transaction_id')::integer] ||
     ARRAY(SELECT value::integer FROM jsonb_array_elements_text(coalesce(oldrow->'candidate_ids','[]'))) ||
     ARRAY(SELECT value::integer FROM jsonb_array_elements_text(coalesce(newrow->'candidate_ids','[]')));
   days:=ARRAY(SELECT transaction_date FROM public.transactions WHERE id=ANY(ids)) ||
     ARRAY[(oldrow->>'source_transaction_date')::date,(newrow->>'source_transaction_date')::date];
 ELSIF TG_TABLE_NAME='budget_funding_entries' THEN
   days:=ARRAY(SELECT m.month_start FROM public.budget_operations o JOIN public.budget_months m ON m.id=o.budget_month_id
     WHERE o.id IN ((oldrow->>'operation_id')::bigint,(newrow->>'operation_id')::bigint));
 ELSIF TG_TABLE_NAME IN ('budget_forecast_reviews','budget_income_reviews') THEN
   days:=ARRAY[(newrow->>'month_start')::date];
 ELSIF TG_TABLE_NAME='budget_income_revisions' AND newrow->>'kind'='receipt' THEN
   ids:=ARRAY[(newrow->>'subject')::integer];
   days:=ARRAY(SELECT transaction_date FROM public.transactions WHERE id=ANY(ids));
 ELSE
   IF TG_TABLE_NAME='categories' OR (TG_TABLE_NAME='budget_income_revisions' AND newrow->>'kind'='category') THEN
     ids:=ARRAY(SELECT id FROM public.transactions WHERE category_id IN ((oldrow->>'id')::integer,
       CASE WHEN TG_TABLE_NAME='categories' THEN (newrow->>'id')::integer ELSE (newrow->>'subject')::integer END));
   ELSIF newrow->>'kind'='source' THEN
     ids:=ARRAY(SELECT DISTINCT subject::integer FROM public.budget_income_revisions WHERE kind='receipt'
       AND scope_id=(newrow->>'scope_id')::uuid AND value#>>'{association,id}'=newrow->>'subject');
   END IF;
   days:=ARRAY(SELECT DISTINCT month_start FROM public.budget_forecast_reviews UNION
               SELECT DISTINCT month_start FROM public.budget_income_reviews UNION
               SELECT DISTINCT date_trunc('month',transaction_date)::date FROM public.transactions WHERE id=ANY(ids));
 END IF;
 PERFORM public.touch_budget_income_months(days,ids,TG_TABLE_NAME,TG_OP,
   (SELECT jsonb_object_agg(side,jsonb_strip_nulls(jsonb_build_object('id',v->>'id','receipt',v->>'transaction_id',
     'date',v->>'transaction_date','amount',v->>'total_amount','movement',v->>'movement_type','created',v->>'created_at',
     'category',v->>'category_id','voided',v->>'voided_at','subject',v->>'subject','observation_date',v->>'source_transaction_date')))
    FROM (VALUES('before',oldrow),('after',newrow)) facts(side,v) WHERE v IS NOT NULL));
 RETURN NULL;
END;
$$;
CREATE TRIGGER budget_income_change AFTER INSERT OR UPDATE OR DELETE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT OR UPDATE OR DELETE ON public.savings_entries FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT OR UPDATE OR DELETE ON public.transaction_source_observations FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT OR UPDATE OR DELETE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT ON public.budget_income_revisions FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT OR UPDATE OR DELETE ON public.budget_funding_entries FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT ON public.budget_forecast_reviews FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
CREATE TRIGGER budget_income_change AFTER INSERT ON public.budget_income_reviews FOR EACH ROW EXECUTE FUNCTION public.capture_budget_income_coordinates();
SELECT public.touch_budget_income_months(ARRAY(SELECT DISTINCT month_start FROM public.budget_forecast_reviews),NULL,'budget_forecast_reviews','bootstrap');
REVOKE ALL ON FUNCTION public.touch_budget_income_months(date[],integer[],name,text,jsonb), public.capture_budget_income_coordinates() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_income_work_facts(p_actor uuid,p_scope uuid,p_month text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH period AS (SELECT public.budget_month_start_from_key(p_month) AS d)
 SELECT jsonb_build_object('generation',coalesce(g.generation,0)::text,'processed',coalesce(g.processed,0)::text,
 'pending_peers',coalesce((SELECT jsonb_agg(DISTINCT to_char(peer.month_start,'YYYY-MM'))
 FROM public.budget_income_changes c CROSS JOIN unnest(c.affected_months) other JOIN public.budget_income_generations peer ON peer.month_start=other
 WHERE c.month_start=d AND c.generation>coalesce(g.processed,0) AND c.relation_name='transactions' AND other<>d
 AND (c.coordinates#>>'{before,movement}'='income' OR c.coordinates#>>'{after,movement}'='income')
 AND peer.processed<peer.generation AND EXISTS(SELECT FROM public.budget_forecast_reviews r
 WHERE r.month_start=peer.month_start AND r.scope_id=p_scope AND r.state='approved')),'[]'::jsonb),
 'related_closed_months',coalesce((SELECT jsonb_agg(DISTINCT to_char(m.month_start,'YYYY-MM')) FROM public.budget_income_changes c
 CROSS JOIN unnest(c.affected_months) other JOIN public.budget_months m ON m.month_start=other
 WHERE c.month_start=d AND other<>d AND c.relation_name='transactions' AND (c.coordinates#>>'{before,movement}'='income' OR c.coordinates#>>'{after,movement}'='income') AND EXISTS(SELECT FROM public.budget_operations o WHERE o.budget_month_id=m.id AND o.operation_type='month_close')),'[]'::jsonb),
 'failure',g.failure,'last',last_result.evidence,'approval',approval.snapshot,'approval_revision',approval.revision::text,
 'original_total',(SELECT r.snapshot->>'total' FROM public.budget_forecast_reviews r WHERE r.scope_id=p_scope AND r.month_start=d
 AND r.state='approved' ORDER BY r.revision LIMIT 1),
 'decisions',coalesce((SELECT jsonb_agg(r.decision-'impact'-'effect' ORDER BY r.position) FROM public.budget_income_reviews r
  WHERE r.scope_id=p_scope AND r.month_start=d),'[]'::jsonb),
 'pending',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id::text,'date',o.source_transaction_date,'movement',o.movement_type)
  ORDER BY o.id) FROM public.transaction_source_observations o WHERE o.transaction_id IS NULL AND o.review_required
  AND o.source_transaction_date>=d AND o.source_transaction_date<d+interval '1 month'),'[]'::jsonb),
 'changes',coalesce((SELECT jsonb_agg((to_jsonb(c)-'recorded_at')||jsonb_build_object('generation',c.generation::text) ORDER BY c.generation) FROM public.budget_income_changes c
  WHERE c.month_start=d AND c.generation>coalesce(g.processed,0)),'[]'::jsonb))
 FROM public.budget_command_authority a CROSS JOIN period LEFT JOIN public.budget_income_generations g ON g.month_start=d
 LEFT JOIN LATERAL (SELECT snapshot,revision FROM public.budget_forecast_reviews WHERE scope_id=p_scope AND month_start=d
  AND state='approved' ORDER BY revision DESC LIMIT 1) approval ON true
 LEFT JOIN LATERAL (SELECT evidence FROM public.budget_income_results WHERE scope_id=p_scope AND month_start=d ORDER BY generation DESC LIMIT 1) last_result ON true
 WHERE a.scope_id=p_scope AND a.actor_id=p_actor;
$$;
REVOKE ALL ON FUNCTION public.budget_income_work_facts(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_income_work_facts(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.budget_income_write_versions() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('month',to_char(g.month_start,'YYYY-MM'),'generation',g.generation::text,
   'processed',g.processed::text,'status',v.evidence->>'status') ORDER BY g.month_start),'[]'::jsonb)
 FROM public.budget_income_generations g LEFT JOIN public.budget_income_results v ON v.month_start=g.month_start AND v.generation=g.processed
 WHERE EXISTS(SELECT FROM public.budget_forecast_reviews r WHERE r.month_start=g.month_start AND r.state='approved');
$$;
REVOKE ALL ON FUNCTION public.budget_income_write_versions() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_income_write_versions() TO service_role;

-- Preserve the canonical registered receipt transaction for explicit owner decisions.
CREATE FUNCTION public.persist_budget_income_review(p_actor uuid,p_scope uuid,p_key uuid,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE m date:=public.budget_month_start_from_key(p_args->>'p_month');
BEGIN
 PERFORM public.touch_budget_income_months(ARRAY[m],NULL,'budget_income_reviews','review_fence');
 IF (SELECT generation-1 FROM public.budget_income_generations WHERE month_start=m)
    IS DISTINCT FROM (p_args->>'generation')::bigint THEN RAISE EXCEPTION 'Stale income review' USING ERRCODE='PT409'; END IF;
 IF public.budget_funding_management_facts(p_args->>'p_month') IS DISTINCT FROM p_args->'expected' THEN
   RAISE EXCEPTION 'Stale funding review' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.budget_income_reviews(scope_id,month_start,command_key,actor_id,decision)
 VALUES(p_scope,m,p_key,p_actor,p_args->'decision' || jsonb_build_object('impact',p_args->'impact','effect',p_args->'effect'));
 IF p_args ? 'effect' THEN PERFORM public.persist_budget_funding_change(p_key,p_args); END IF;
 RETURN jsonb_build_object('recorded',true,'request_key',p_key,'month',m);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_income_review(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $migration$
DECLARE definition text:=pg_get_functiondef('public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
 anchor text:='    WHEN ''approve_budget_forecast'' THEN';
BEGIN
 IF cardinality(string_to_array(definition,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected forecast dispatcher'; END IF;
 definition:=replace(definition,'  CASE p_name',$version$
  IF p_name NOT IN ('approve_budget_forecast','review_budget_income') AND EXISTS(SELECT FROM public.budget_forecast_reviews WHERE state='approved') THEN
    PERFORM FROM public.budget_income_generations g WHERE EXISTS(SELECT FROM public.budget_forecast_reviews r
      WHERE r.month_start=g.month_start AND r.state='approved') ORDER BY g.month_start FOR UPDATE;
    IF NOT p_args ? 'income_versions' THEN RAISE EXCEPTION 'Income versions required' USING ERRCODE='PBI01'; END IF;
    IF public.budget_income_write_versions() IS DISTINCT FROM p_args->'income_versions' THEN
      RAISE EXCEPTION 'Stale income state' USING ERRCODE='PT409'; END IF;
  END IF;
  CASE p_name$version$);
 definition:=replace(definition,'''adjust_budget_funding'',''approve_budget_forecast'')','''adjust_budget_funding'',''approve_budget_forecast'',''review_budget_income'')');
 definition:=replace(definition,'    WHEN ''approve_budget_forecast'' THEN',$fence$    WHEN 'approve_budget_forecast' THEN
      IF p_args ? 'income_generation' THEN
        PERFORM FROM public.budget_income_generations WHERE month_start=public.budget_month_start_from_key(p_args->>'p_month')
          AND generation=(p_args->>'income_generation')::bigint FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Stale receipt generation' USING ERRCODE='PT409'; END IF;
      END IF;$fence$);
 EXECUTE replace(definition,anchor,$new$    WHEN 'review_budget_income' THEN
      saved:=public.persist_budget_income_review(p_actor,p_scope,p_key,p_args);
$new$ || anchor);
END;
$migration$;
-- Service-only queue operations. A lease authorizes a single version, never a financial decision.
CREATE FUNCTION public.budget_income_jobs() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(job) ORDER BY job.month),'[]'::jsonb) FROM (
 SELECT DISTINCT a.actor_id AS p_actor,a.scope_id AS p_scope,to_char(r.month_start,'YYYY-MM') AS month
 FROM public.budget_command_authority a JOIN public.budget_forecast_reviews r ON r.scope_id=a.scope_id AND r.state='approved'
 UNION SELECT a.actor_id,a.scope_id,to_char(g.month_start,'YYYY-MM') FROM public.budget_command_authority a
 CROSS JOIN public.budget_income_generations g JOIN public.budget_months m ON m.month_start=g.month_start
 WHERE g.generation>g.processed AND EXISTS(SELECT FROM public.budget_operations o WHERE o.budget_month_id=m.id AND o.operation_type='month_close')
 AND EXISTS(SELECT FROM public.budget_income_changes c WHERE c.month_start=g.month_start AND c.generation>g.processed
 AND (c.coordinates#>>'{before,movement}'='income' OR c.coordinates#>>'{after,movement}'='income'))) job;
$$;
CREATE FUNCTION public.claim_budget_income_job(p_actor uuid,p_scope uuid,p_month text,p_generation bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE claimed uuid;
BEGIN
 UPDATE public.budget_income_generations SET token=gen_random_uuid(),lease_until=clock_timestamp()+interval '60 seconds'
 WHERE month_start=public.budget_month_start_from_key(p_month) AND generation=p_generation AND processed<generation
 AND coalesce(lease_until,'-infinity')<=clock_timestamp() AND coalesce(retry_after,'-infinity')<=clock_timestamp()
 AND EXISTS(SELECT FROM public.budget_command_authority WHERE (actor_id,scope_id)=(p_actor,p_scope))
 RETURNING token INTO claimed;
 RETURN claimed;
END;
$$;
CREATE FUNCTION public.release_budget_income_job(p_token uuid,p_error text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 UPDATE public.budget_income_generations SET token=NULL,lease_until=NULL,
 failure=left(p_error,150),retry_after=clock_timestamp()+interval '5 seconds' WHERE token=p_token
$$;
CREATE FUNCTION public.refresh_budget_income_job(p_actor uuid,p_scope uuid,p_month text,p_generation bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE m date:=public.budget_month_start_from_key(p_month);
BEGIN
 IF NOT EXISTS(SELECT FROM public.budget_command_authority WHERE (actor_id,scope_id)=(p_actor,p_scope)) THEN
   RAISE EXCEPTION 'Unknown scope' USING ERRCODE='42501'; END IF;
 PERFORM FROM public.budget_income_generations WHERE month_start=m AND generation=p_generation AND processed=generation FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM public.touch_budget_income_months(ARRAY[m],NULL,'budget_income_results','repair');
 RETURN true;
END;
$$;

CREATE TABLE public.budget_income_system_principals (
 scope_id uuid PRIMARY KEY, principal_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid()
);
ALTER TABLE public.budget_income_system_principals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_income_system_principals FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.finish_budget_income_job(p_actor uuid,p_scope uuid,p_month text,p_generation bigint,p_token uuid,
 p_key uuid,p_digest text,p_evidence jsonb,p_expected jsonb,p_effect jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE m date:=public.budget_month_start_from_key(p_month); prior jsonb; sys_id uuid; root_id bigint;
BEGIN
 PERFORM FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown scope' USING ERRCODE='42501'; END IF;
 SELECT evidence INTO prior FROM public.budget_income_results WHERE scope_id=p_scope AND month_start=m AND generation=p_generation;
 IF FOUND THEN RETURN prior; END IF;
 -- Acquire the funding lock before the change generation, as the canonical close and approval writers do.
 PERFORM pg_advisory_xact_lock(hashtextextended('budget-funding-obligations-v1',0));
 PERFORM id FROM public.budget_months WHERE month_start=m FOR UPDATE;
 PERFORM FROM public.budget_income_generations WHERE month_start=m AND generation=p_generation AND token=p_token AND lease_until>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale income generation or expired claim' USING ERRCODE='PT409'; END IF;
 IF public.budget_funding_management_facts(p_month) IS DISTINCT FROM p_expected THEN
   RAISE EXCEPTION 'Stale funding facts' USING ERRCODE='PT409'; END IF;
 IF p_effect IS NOT NULL THEN
   INSERT INTO public.budget_income_system_principals(scope_id) VALUES(p_scope) ON CONFLICT DO NOTHING;
   SELECT principal_id INTO STRICT sys_id FROM public.budget_income_system_principals WHERE scope_id=p_scope;
   INSERT INTO public.budget_command_receipts(request_key,actor_id,scope_id,registration_nonce,command_type,writers,digest,is_legacy)
   VALUES(p_key,sys_id,p_scope,p_key,'system_income_reconciliation',ARRAY['persist_budget_funding_change'],p_digest,false);
   PERFORM public.persist_budget_funding_change(p_key,jsonb_build_object('p_month',p_month,'effect',p_effect,'fingerprint',p_digest,'expected',p_expected));
   SELECT id INTO STRICT root_id FROM public.budget_operations WHERE request_key=p_key;
   UPDATE public.budget_command_receipts SET operation_id=root_id,result=p_evidence WHERE request_key=p_key;
 END IF;
 INSERT INTO public.budget_income_results(scope_id,month_start,generation,command_key,evidence)
 VALUES(p_scope,m,p_generation,CASE WHEN p_effect IS NOT NULL THEN p_key END,p_evidence);
 UPDATE public.budget_income_generations SET processed=p_generation,token=NULL,lease_until=NULL,retry_after=NULL,failure=NULL WHERE month_start=m;
 RETURN p_evidence;
END;
$$;
REVOKE ALL ON FUNCTION public.budget_income_jobs(),public.claim_budget_income_job(uuid,uuid,text,bigint),public.release_budget_income_job(uuid,text),
 public.refresh_budget_income_job(uuid,uuid,text,bigint),public.finish_budget_income_job(uuid,uuid,text,bigint,uuid,uuid,text,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_income_jobs(),public.claim_budget_income_job(uuid,uuid,text,bigint),public.release_budget_income_job(uuid,text),
 public.refresh_budget_income_job(uuid,uuid,text,bigint),public.finish_budget_income_job(uuid,uuid,text,bigint,uuid,uuid,text,jsonb,jsonb,jsonb) TO service_role;

-- All affected month effects succeed or roll back together; JavaScript supplies the complete sorted set.
CREATE FUNCTION public.finish_budget_income_group(p_jobs jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE job jsonb; result jsonb:='{}'::jsonb; saved jsonb;
BEGIN
 FOR job IN SELECT value FROM jsonb_array_elements(p_jobs) ORDER BY value->>'p_month' LOOP
   saved:=public.finish_budget_income_job((job->>'p_actor')::uuid,(job->>'p_scope')::uuid,job->>'p_month',
     (job->>'p_generation')::bigint,(job->>'p_token')::uuid,(job->>'p_key')::uuid,job->>'p_digest',
     job->'p_evidence',job->'p_expected',nullif(job->'p_effect','null'::jsonb));
   result:=result||jsonb_build_object(job->>'p_month',saved);
 END LOOP;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_budget_income_group(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_budget_income_group(jsonb) TO service_role;
-- Augment the canonical close snapshot so its comparison inside the existing commit also fences the review.
DO $patch$
DECLARE def text:=pg_get_functiondef('public.budget_close_facts(text)'::regprocedure);
 anchor text:='''source_id'',m.src::text';
BEGIN
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'Unexpected close facts'; END IF;
 EXECUTE replace(def,anchor,$fragment$'income_review',(SELECT jsonb_build_object('generation',g.generation::text,'processed',g.processed::text,'result',(SELECT jsonb_build_object('status',v.evidence->>'status','ready',v.evidence->'final_review_ready') FROM public.budget_income_results v WHERE v.month_start=g.month_start AND v.generation=g.processed))
   FROM public.budget_income_generations g WHERE g.month_start=m.start AND EXISTS(SELECT FROM public.budget_forecast_reviews r
   WHERE r.month_start=g.month_start AND r.state='approved')),$fragment$||anchor);
END;
$patch$;
COMMIT;
