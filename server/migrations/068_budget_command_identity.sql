-- Migration 068: durable actor-bound Budget command receipts.
-- Requires 067. Run under a writer fence. No owner assignment is made by this migration.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.budget_command_authority (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  scope_id uuid UNIQUE NOT NULL,
  actor_id uuid NOT NULL
);
CREATE TABLE public.budget_command_receipts (
  request_key uuid PRIMARY KEY,
  scope_id uuid,
  actor_id uuid,
  operation_id bigint REFERENCES public.budget_operations(id) ON DELETE RESTRICT,
  is_legacy boolean NOT NULL,
  assignment_evidence text,
  assigned_at timestamptz,
  cancelled boolean NOT NULL DEFAULT false,
  digest text CHECK (digest ~ '^[a-f0-9]{64}$'),
  result jsonb,
  registration_nonce uuid,
  command_type text,
  writers text[],
  UNIQUE(scope_id,actor_id,registration_nonce),
  CHECK ((scope_id IS NULL) = (actor_id IS NULL)),
  CHECK (result IS NULL OR (digest IS NOT NULL AND NOT cancelled)),
  CHECK ((is_legacy AND registration_nonce IS NULL) OR
         (NOT is_legacy AND actor_id IS NOT NULL AND registration_nonce IS NOT NULL
          AND (cancelled OR (command_type IS NOT NULL AND digest IS NOT NULL AND cardinality(writers)>0 AND writers IS NOT NULL))))
);
ALTER TABLE public.budget_command_authority ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_command_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_command_authority, public.budget_command_receipts FROM PUBLIC, anon, authenticated, service_role;

-- The single global key reservation also fences every legacy alias. Immutable
-- command coordinates reference existing ledger rows; no financial rows are copied.
LOCK TABLE public.budget_operations,public.savings_entries IN SHARE MODE;
CREATE TABLE public.budget_legacy_command_bindings (
  request_key uuid NOT NULL REFERENCES public.budget_command_receipts(request_key),
  operation_id bigint UNIQUE REFERENCES public.budget_operations(id),
  savings_entry_id bigint UNIQUE REFERENCES public.savings_entries(id),
  command_type text NOT NULL,
  fingerprint text NOT NULL,
  scope_id uuid, actor_id uuid, evidence text, assigned_at timestamptz,
  CHECK (num_nonnulls(operation_id,savings_entry_id)=1),
  CHECK ((scope_id IS NULL AND actor_id IS NULL AND evidence IS NULL AND assigned_at IS NULL)
      OR (scope_id IS NOT NULL AND actor_id IS NOT NULL AND nullif(btrim(evidence),'') IS NOT NULL AND assigned_at IS NOT NULL))
);
CREATE INDEX budget_legacy_command_coordinates ON public.budget_legacy_command_bindings(request_key,command_type,fingerprint);
ALTER TABLE public.budget_legacy_command_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.budget_legacy_command_bindings FROM PUBLIC,anon,authenticated,service_role;
-- Original event and operation foreign keys establish the relationship. Derived UUIDs corroborate it.
CREATE TEMP TABLE budget_cutover_aliases ON COMMIT DROP AS
 SELECT DISTINCT e.command_id FROM public.savings_entries e
 JOIN public.budget_operation_items i ON i.savings_event_id=e.id AND i.item_kind='reserve_retirement'
 JOIN public.budget_operations o ON o.id=i.operation_id
 WHERE e.event_kind='opening' AND (
   (o.operation_type='savings_reserve_retirement' AND i.action_kind='apply' AND o.request_key=public.budget_derived_request_key(e.command_id,'opening-reserve-retirement')) OR
   (o.operation_type='savings_reserve_retirement_reversal' AND i.action_kind='reversal' AND o.request_key=public.budget_derived_request_key(e.command_id,'opening-reserve-reversal')));
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.budget_operations o WHERE o.operation_type IN ('savings_reserve_retirement','savings_reserve_retirement_reversal')
     AND 1<>(SELECT count(*) FROM public.budget_operation_items i JOIN public.savings_entries e ON e.id=i.savings_event_id
       JOIN budget_cutover_aliases a ON a.command_id=e.command_id WHERE i.operation_id=o.id AND i.item_kind='reserve_retirement'
       AND e.event_kind='opening' AND ((o.operation_type='savings_reserve_retirement' AND i.action_kind='apply' AND
         o.request_key=public.budget_derived_request_key(e.command_id,'opening-reserve-retirement')) OR
         (o.operation_type='savings_reserve_retirement_reversal' AND i.action_kind='reversal' AND
         o.request_key=public.budget_derived_request_key(e.command_id,'opening-reserve-reversal'))))) THEN
   RAISE EXCEPTION 'Unverified historical Budget reserve and Savings event relationship' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT FROM budget_cutover_aliases a JOIN public.savings_entries e ON e.command_id=a.command_id GROUP BY a.command_id
   HAVING count(*) FILTER(WHERE e.command_index=0)<>1 OR count(DISTINCT (e.command_kind,e.command_fingerprint))<>1
     OR bool_or(e.command_fingerprint IS NULL OR e.command_kind NOT IN ('create_savings_account','correct_savings_event'))) THEN
   RAISE EXCEPTION 'Unresolved historical Savings command evidence' USING ERRCODE='23514'; END IF;
END $$;
INSERT INTO public.budget_command_receipts(request_key,is_legacy)
 SELECT request_key,true FROM (SELECT request_key FROM public.budget_operations UNION SELECT command_id FROM budget_cutover_aliases) keys;
INSERT INTO public.budget_legacy_command_bindings(request_key,operation_id,command_type,fingerprint)
 SELECT request_key,id,operation_type,request_fingerprint FROM public.budget_operations;
INSERT INTO public.budget_legacy_command_bindings(request_key,savings_entry_id,command_type,fingerprint)
 SELECT a.command_id,e.id,e.command_kind,e.command_fingerprint FROM budget_cutover_aliases a
 JOIN public.savings_entries e ON e.command_id=a.command_id AND e.command_index=0;

CREATE FUNCTION public.budget_savings_reserve_link(p_key uuid,p_entry bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT EXISTS(SELECT FROM public.budget_command_receipts r WHERE r.request_key=p_key AND
    (r.writers && ARRAY['create_savings_account','correct_savings_event']::text[] OR
      EXISTS(SELECT FROM public.budget_legacy_command_bindings l WHERE l.request_key=p_key AND l.savings_entry_id IS NOT NULL)))
      OR EXISTS(SELECT FROM public.budget_operation_items WHERE item_kind='reserve_retirement' AND savings_event_id=p_entry);
$$;
REVOKE ALL ON FUNCTION public.budget_savings_reserve_link(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_savings_reserve_link(uuid,bigint) TO service_role;

ALTER FUNCTION public.create_savings_account(uuid,jsonb,text,text,text) RENAME TO persist_savings_account_opening;
ALTER FUNCTION public.correct_savings_event(uuid,bigint,bigint,jsonb,text) RENAME TO persist_savings_event_correction;
REVOKE ALL ON FUNCTION public.persist_savings_account_opening(uuid,jsonb,text,text,text),public.persist_savings_event_correction(uuid,bigint,bigint,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the ordinary Savings capability. Budget-linked effects and replays require the owned transaction.
CREATE FUNCTION public.create_savings_account(p_request_key uuid,p_account jsonb,p_opening_amount text,p_legacy_overlap_amount text,p_overlap_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF p_legacy_overlap_amount::numeric>0 OR public.budget_savings_reserve_link(p_request_key,NULL) THEN
    RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN public.persist_savings_account_opening(p_request_key,p_account,p_opening_amount,p_legacy_overlap_amount,p_overlap_reason);
END;
$$;
CREATE FUNCTION public.correct_savings_event(p_request_key uuid,p_entry_id bigint,p_expected_revision bigint,p_replacement jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  IF coalesce((p_replacement->>'legacy_overlap_amount')::numeric,0)>0 OR public.budget_savings_reserve_link(p_request_key,p_entry_id) THEN
    RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN public.persist_savings_event_correction(p_request_key,p_entry_id,p_expected_revision,p_replacement,p_reason);
END;
$$;
REVOKE ALL ON FUNCTION public.create_savings_account(uuid,jsonb,text,text,text), public.correct_savings_event(uuid,bigint,bigint,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_savings_account(uuid,jsonb,text,text,text), public.correct_savings_event(uuid,bigint,bigint,jsonb,text) TO service_role;

-- Operator-only provenance assignment. Supply only verified operation keys and an audit reference.
CREATE FUNCTION public.assign_verified_legacy_budget_binding(p_scope uuid,p_actor uuid,p_key uuid,p_type text,p_fingerprint text,p_evidence text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Designated Budget owner required' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(p_evidence),'') IS NULL OR EXISTS(SELECT FROM public.budget_legacy_command_bindings WHERE actor_id IS NOT NULL AND
   (scope_id,actor_id) IS DISTINCT FROM (p_scope,p_actor)) OR 1<>(SELECT count(*) FROM public.budget_legacy_command_bindings
   WHERE request_key=p_key AND command_type=p_type AND fingerprint=p_fingerprint) THEN
   RAISE EXCEPTION 'Conflicting or unknown legacy ownership' USING ERRCODE='23514'; END IF;
 UPDATE public.budget_legacy_command_bindings SET scope_id=p_scope,actor_id=p_actor,evidence=p_evidence,assigned_at=statement_timestamp()
 WHERE request_key=p_key AND command_type=p_type AND fingerprint=p_fingerprint AND actor_id IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.assign_verified_legacy_budget_binding(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.assign_verified_legacy_budget_owner(p_scope uuid,p_actor uuid,p_keys uuid[],p_evidence text)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE k uuid; binding public.budget_legacy_command_bindings%ROWTYPE;
BEGIN
 IF coalesce(cardinality(p_keys),0)=0 THEN RAISE EXCEPTION 'Verified keys required' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY p_keys LOOP
   IF (SELECT count(*) FROM public.budget_legacy_command_bindings WHERE request_key=k)<>1 THEN
     RAISE EXCEPTION 'Ambiguous or unknown historical UUID' USING ERRCODE='23514'; END IF;
   SELECT * INTO STRICT binding FROM public.budget_legacy_command_bindings WHERE request_key=k;
   PERFORM public.assign_verified_legacy_budget_binding(p_scope,p_actor,k,binding.command_type,binding.fingerprint,p_evidence);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.assign_verified_legacy_budget_owner(uuid,uuid,uuid[],text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_legacy_receipt_facts(p_actor uuid,p_scope uuid,p_key uuid,p_type text,p_fingerprint text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('reserved',EXISTS(SELECT FROM public.budget_command_receipts WHERE is_legacy AND request_key=p_key),
   'owned',EXISTS(SELECT FROM public.budget_legacy_command_bindings WHERE request_key=p_key AND (actor_id,scope_id)=(p_actor,p_scope)),
   'candidate_count',(SELECT count(*) FROM public.budget_legacy_command_bindings WHERE request_key=p_key),
   'matching_count',(SELECT count(*) FROM public.budget_legacy_command_bindings WHERE request_key=p_key AND command_type=p_type AND fingerprint=p_fingerprint),
   'matches',coalesce((SELECT jsonb_agg(jsonb_build_object('command_type',l.command_type,'request_fingerprint',l.fingerprint,
     'operation_ids',(SELECT jsonb_agg(o.id::text ORDER BY o.id) FROM public.budget_operations o
       WHERE o.id=l.operation_id OR (l.savings_entry_id IS NOT NULL AND EXISTS(SELECT FROM public.budget_operation_items link JOIN public.savings_entries event ON event.id=link.savings_event_id
         WHERE link.operation_id=o.id AND link.item_kind='reserve_retirement' AND event.command_id=l.request_key))),
     'savings_entry_ids',CASE WHEN l.savings_entry_id IS NOT NULL THEN (SELECT jsonb_agg(e.id::text ORDER BY e.command_index)
       FROM public.savings_entries e WHERE e.command_id=p_key) ELSE '[]'::jsonb END,
     'savings_entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id::text,'amount',e.amount::text,'account_id',e.account_id::text,
       'transaction_id',e.transaction_id::text,'event_kind',e.event_kind,'entry_action',e.entry_action) ORDER BY e.command_index)
       FROM public.savings_entries e WHERE l.savings_entry_id IS NOT NULL AND e.command_id=p_key),'[]'::jsonb),
     'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id::text,'operation_id',o.id::text,'amount',m.amount::text,
       'source_budget_id',m.source_budget_id::text,'destination_budget_id',m.destination_budget_id::text) ORDER BY m.id)
       FROM public.budget_movements m JOIN public.budget_operations o ON o.id=m.operation_id WHERE l.operation_id IN(o.id,o.parent_operation_id)),'[]'::jsonb),
     'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id::text,'item_kind',i.item_kind,'action_kind',i.action_kind,
       'amount',i.amount::text,'savings_event_id',i.savings_event_id::text,'linked_item_id',i.linked_item_id::text,'reversed_item_id',i.reversed_item_id::text) ORDER BY i.id)
       FROM public.budget_operation_items i JOIN public.budget_operations o ON o.id=i.operation_id WHERE l.operation_id IN(o.id,o.parent_operation_id)),'[]'::jsonb),
     'funding_entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id::text,'amount_delta',f.amount_delta::text,'source_kind',f.source_kind) ORDER BY f.id)
       FROM public.budget_funding_entries f JOIN public.budget_operations o ON o.id=f.operation_id WHERE l.operation_id IN(o.id,o.parent_operation_id)),'[]'::jsonb),
     'reserve_entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id::text,'amount_delta',r.amount_delta::text) ORDER BY r.id)
       FROM public.budget_savings_entries r JOIN public.budget_operations o ON o.id=r.operation_id WHERE l.operation_id IN(o.id,o.parent_operation_id)
       OR (l.savings_entry_id IS NOT NULL AND EXISTS(SELECT FROM public.budget_operation_items link JOIN public.savings_entries event ON event.id=link.savings_event_id
         WHERE link.operation_id=o.id AND link.item_kind='reserve_retirement' AND event.command_id=l.request_key))),'[]'::jsonb)))
    FROM public.budget_legacy_command_bindings l WHERE l.request_key=p_key AND l.actor_id=p_actor AND l.scope_id=p_scope
      AND l.command_type=p_type AND l.fingerprint=p_fingerprint),'[]'::jsonb))
 FROM public.budget_command_authority a WHERE (a.actor_id,a.scope_id)=(p_actor,p_scope);
$$;
REVOKE ALL ON FUNCTION public.budget_legacy_receipt_facts(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_legacy_receipt_facts(uuid,uuid,uuid,text,text) TO service_role;

CREATE FUNCTION public.budget_command_scope(p_actor uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT scope_id FROM public.budget_command_authority WHERE actor_id=p_actor;
$$;

CREATE FUNCTION public.register_budget_intent(p_actor uuid,p_scope uuid,p_nonce uuid,p_command text,p_hash text,p_writers text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r public.budget_command_receipts%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE actor_id=p_actor AND scope_id=p_scope FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501'; END IF;
  IF p_nonce IS NULL OR nullif(p_command,'') IS NULL OR coalesce(cardinality(p_writers),0)=0 OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid intent registration' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('budget-registration|'||p_scope||'|'||p_actor||'|'||p_nonce,0));
  IF EXISTS(SELECT FROM public.budget_command_receipts WHERE is_legacy AND request_key=p_nonce) THEN
    RAISE EXCEPTION 'BUDGET_HISTORICAL_KEY_RESERVED' USING ERRCODE='23505'; END IF;
  SELECT * INTO r FROM public.budget_command_receipts WHERE actor_id=p_actor AND scope_id=p_scope AND registration_nonce=p_nonce FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.budget_command_receipts(request_key,actor_id,scope_id,registration_nonce,command_type,writers,digest,is_legacy)
      VALUES(gen_random_uuid(),p_actor,p_scope,p_nonce,p_command,p_writers,p_hash,false) RETURNING * INTO r;
  ELSIF r.cancelled THEN
    RAISE EXCEPTION 'BUDGET_COMMAND_CANCELLED: registration cancelled' USING ERRCODE='23505';
  ELSIF (r.command_type,r.digest,r.writers) IS DISTINCT FROM (p_command,p_hash,p_writers) THEN
    RAISE EXCEPTION 'BUDGET_IDENTITY_CONFLICT: registration nonce already bound' USING ERRCODE='23505';
  END IF;
  RETURN jsonb_build_object('state',CASE WHEN r.result IS NULL THEN 'registered' ELSE 'committed' END,
    'request_key','bi1.'||r.request_key,'digest',r.digest);
END;
$$;
REVOKE ALL ON FUNCTION public.register_budget_intent(uuid,uuid,uuid,text,text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.register_budget_intent(uuid,uuid,uuid,text,text,text[]) TO service_role;

CREATE FUNCTION public.budget_registration_status(p_actor uuid,p_scope uuid,p_nonce uuid,p_cancel boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r public.budget_command_receipts%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE actor_id=p_actor AND scope_id=p_scope FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('budget-registration|'||p_scope||'|'||p_actor||'|'||p_nonce,0));
  IF EXISTS(SELECT FROM public.budget_command_receipts WHERE is_legacy AND request_key=p_nonce) THEN
    RAISE EXCEPTION 'BUDGET_HISTORICAL_KEY_RESERVED' USING ERRCODE='23505'; END IF;
  SELECT * INTO r FROM public.budget_command_receipts WHERE actor_id=p_actor AND scope_id=p_scope AND registration_nonce=p_nonce FOR UPDATE;
  IF NOT FOUND THEN
    IF NOT p_cancel THEN RETURN NULL; END IF;
    INSERT INTO public.budget_command_receipts(request_key,actor_id,scope_id,registration_nonce,is_legacy,cancelled)
      VALUES(gen_random_uuid(),p_actor,p_scope,p_nonce,false,true) RETURNING * INTO r;
  ELSIF p_cancel AND NOT r.cancelled AND r.result IS NULL THEN
    UPDATE public.budget_command_receipts SET cancelled=true WHERE request_key=r.request_key RETURNING * INTO r;
  END IF;
  RETURN jsonb_build_object('state',CASE WHEN r.cancelled THEN 'cancelled' WHEN r.result IS NULL THEN 'registered' ELSE 'committed' END,
    'request_key','bi1.'||r.request_key,'digest',r.digest,'result',r.result);
END;
$$;
REVOKE ALL ON FUNCTION public.budget_registration_status(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_registration_status(uuid,uuid,uuid,boolean) TO service_role;

CREATE FUNCTION public.owned_budget_receipt(p_actor uuid,p_scope uuid,p_key uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object('state',CASE WHEN r.cancelled THEN 'cancelled' WHEN r.is_legacy THEN 'historical' WHEN r.result IS NULL THEN 'registered' ELSE 'committed' END,
      'request_key',CASE WHEN r.is_legacy THEN r.request_key::text ELSE 'bi1.'||r.request_key END,'operation_id',r.operation_id::text,'operation_type',o.operation_type, 'fingerprint',o.request_fingerprint,
      'operation_ids',CASE WHEN r.operation_id IS NOT NULL THEN jsonb_build_array(r.operation_id::text)
        ELSE coalesce((SELECT jsonb_agg(i.operation_id::text ORDER BY i.operation_id)
          FROM public.budget_operation_items i JOIN public.savings_entries e ON e.id=i.savings_event_id
          WHERE e.command_id=r.request_key AND i.item_kind='reserve_retirement' AND r.result IS NOT NULL
            AND r.writers && ARRAY['create_savings_account','correct_savings_event']::text[]),'[]'::jsonb) END,
      'digest',r.digest,'result',r.result)
  FROM public.budget_command_receipts r
  JOIN public.budget_command_authority a ON a.scope_id=r.scope_id AND a.actor_id=r.actor_id
  LEFT JOIN public.budget_operations o ON o.id=r.operation_id
  WHERE NOT r.is_legacy AND r.request_key=p_key AND r.scope_id=p_scope AND r.actor_id=p_actor UNION ALL
  SELECT jsonb_build_object('state','historical','request_key',p_key::text,'result',NULL)
  FROM public.budget_command_authority a WHERE a.actor_id=p_actor AND a.scope_id=p_scope AND EXISTS(
    SELECT FROM public.budget_legacy_command_bindings l WHERE l.request_key=p_key AND (l.actor_id,l.scope_id)=(p_actor,p_scope));
$$;

CREATE FUNCTION public.fence_unconfirmed_budget_command(p_actor uuid,p_scope uuid,p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE prior public.budget_command_receipts%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE actor_id=p_actor AND scope_id=p_scope FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text,0));
  SELECT * INTO prior FROM public.budget_command_receipts WHERE request_key=p_key FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF (prior.actor_id,prior.scope_id) IS DISTINCT FROM (p_actor,p_scope) THEN
    RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF NOT prior.is_legacy AND prior.result IS NULL THEN
    UPDATE public.budget_command_receipts SET cancelled=true WHERE request_key=p_key;
  END IF;
  RETURN public.owned_budget_receipt(p_actor,p_scope,p_key);
END;
$$;
REVOKE ALL ON FUNCTION public.fence_unconfirmed_budget_command(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fence_unconfirmed_budget_command(uuid,uuid,uuid) TO service_role;

CREATE FUNCTION public.budget_recurring_initialization_facts(p_month text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH m AS (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month)),
  keys AS (SELECT category_id FROM public.budget_recurring_defaults
    UNION SELECT category_id FROM public.budget_month_overrides WHERE budget_month_id=(SELECT id FROM m))
  SELECT jsonb_build_object('month',p_month,'current_month',to_char(timezone('Asia/Jerusalem',statement_timestamp()),'YYYY-MM'),
    'initialized',EXISTS(SELECT FROM public.budget_operations WHERE budget_month_id=(SELECT id FROM m) AND operation_type='month_initialization'),
    'unallocated',coalesce((SELECT unallocated FROM public.budget_month_funding_state WHERE budget_month_id=(SELECT id FROM m)),0)::numeric(18,2)::text,
    'configured',coalesce((SELECT jsonb_agg(jsonb_build_object('category_id',c.id::text,'name',c.name,'icon',c.icon,'type',c.type,'is_active',c.is_active,
      'budget_id',b.id::text,'recurring',rd.amount::numeric(18,2)::text,'override',mo.amount::numeric(18,2)::text) ORDER BY c.name,c.id)
      FROM keys k JOIN public.categories c ON c.id=k.category_id
      LEFT JOIN public.budgets b ON b.budget_month_id=(SELECT id FROM m) AND b.category_id=c.id
      LEFT JOIN public.budget_recurring_defaults rd ON rd.category_id=c.id
      LEFT JOIN public.budget_month_overrides mo ON mo.budget_month_id=(SELECT id FROM m) AND mo.category_id=c.id),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.budget_recurring_initialization_facts(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_recurring_initialization_facts(text) TO service_role;

CREATE FUNCTION public.persist_budget_recurring_initialization(p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE month_key text=p_args->>'p_month'; d date=public.budget_month_start_from_key(month_key);
  m bigint; op bigint; budget bigint; lifecycle bigint; x record; old public.budget_operations%ROWTYPE;
BEGIN
  -- Lock the configuration set against phantom inserts before comparing the JavaScript plan.
  LOCK TABLE public.budget_recurring_defaults IN SHARE MODE;
  INSERT INTO public.budget_months(month_start) VALUES(d) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT m FROM public.budget_months WHERE month_start=d FOR UPDATE;
  PERFORM c.id FROM public.categories c JOIN jsonb_array_elements(p_args->'expected'->'configured') cfg
    ON c.id=(cfg->>'category_id')::bigint ORDER BY c.id FOR SHARE OF c;
  IF public.budget_recurring_initialization_facts(month_key) IS DISTINCT FROM p_args->'expected' THEN
    RAISE EXCEPTION 'Initialization facts changed' USING ERRCODE='40001';
  END IF;
  SELECT * INTO old FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF (old.budget_month_id,old.operation_type,old.request_fingerprint) IS DISTINCT FROM
      (m,'month_initialization'::text,p_args->>'fingerprint') THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
  ELSIF (p_args->>'create_root')::boolean THEN
    op:=public.budget_create_action_root(m,p_key,p_args->>'fingerprint','month_initialization',d,p_args->>'p_reason',NULL);
    FOR x IN SELECT * FROM jsonb_to_recordset(p_args->'openings') AS t(category_id bigint,amount numeric,starting_kind text,fallback_base numeric,fallback_source text)
      ORDER BY category_id LOOP
      INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
        VALUES(x.category_id,month_key,x.amount,m,x.amount,x.starting_kind,op) RETURNING id INTO budget;
      INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state) VALUES(op,budget,'active') RETURNING id INTO lifecycle;
      IF x.starting_kind='monthly_override' THEN
        INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,category_id,destination_budget_id,
          amount,base_before,base_after,fallback_base_snapshot,source_kind,lifecycle_event_id)
          VALUES(op,'month_override','initialize',m,x.category_id,budget,x.amount,x.fallback_base,x.amount,x.fallback_base,x.fallback_source,lifecycle);
      END IF;
    END LOOP;
    PERFORM public.budget_assert_reconciled(m);
  END IF;
  RETURN public.get_funded_budget_month(month_key);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_recurring_initialization(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_close_history_facts(p_month_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('operation',o.id::text,'summary',i.id::text,'reversal',r.operation_id::text,
      'legs',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'reversed',EXISTS(SELECT FROM public.budget_operation_items rev WHERE rev.reversed_item_id=l.id))
        ORDER BY l.id) FROM public.budget_operation_items l WHERE l.operation_id=o.id AND l.action_kind='apply'
         AND l.category_id IS NOT NULL AND l.item_kind IN ('carryover','unused_disposition','savings_transfer')),'[]'::jsonb))
      ORDER BY o.id) FROM public.budget_operations o LEFT JOIN public.budget_operation_items i ON i.operation_id=o.id AND i.item_kind='month_close' AND i.action_kind='apply'
      LEFT JOIN public.budget_operation_items r ON r.reversed_item_id=i.id AND r.item_kind='month_close' AND r.action_kind='reversal'
      WHERE o.budget_month_id=p_month_id AND o.parent_operation_id IS NULL AND o.operation_type='month_close' AND o.reverses_operation_id IS NULL),'[]'::jsonb);
$$;
REVOKE ALL ON FUNCTION public.budget_close_history_facts(bigint) FROM PUBLIC,anon,authenticated,service_role;

-- Integrity evidence is projected once. JavaScript decides which rows enter the envelope.
CREATE FUNCTION public.budget_funded_cash_link(p_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM public.savings_entries e JOIN public.budget_operation_items i ON i.savings_event_id=e.id
   JOIN public.budget_funding_entries f ON f.id=i.source_funding_entry_id JOIN public.budget_movements m ON m.id=i.source_movement_id
   WHERE e.transaction_id=p_id AND e.source_kind='budget_surplus' AND e.event_kind='deposit' AND e.entry_action='post' AND e.reversed_by_entry_id IS NULL
     AND i.item_kind='savings_transfer' AND i.action_kind='apply' AND i.amount=e.amount AND f.amount_delta=-e.amount AND m.amount=e.amount
     AND NOT EXISTS(SELECT 1 FROM public.budget_operation_items ri WHERE ri.reversed_item_id=i.id));
$$;
CREATE FUNCTION public.budget_expense_sources(p_from date,p_to date)
RETURNS TABLE(id bigint,category_id bigint,transaction_date date,total_amount numeric,voided boolean,funded boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT t.id::bigint,t.category_id::bigint,t.transaction_date,t.total_amount,t.voided_at IS NOT NULL,public.budget_funded_cash_link(t.id)
 FROM public.transactions t WHERE t.movement_type='expense' AND (p_from IS NULL OR t.transaction_date>=p_from) AND (p_to IS NULL OR t.transaction_date<=p_to);
$$;
REVOKE ALL ON FUNCTION public.budget_funded_cash_link(bigint),public.budget_expense_sources(date,date) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.budget_actual_transactions(p_from date,p_to date) RETURNS SETOF public.transactions
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT t.* FROM public.transactions t WHERE t.movement_type='expense' AND t.voided_at IS NULL AND (p_from IS NULL OR t.transaction_date>=p_from)
   AND (p_to IS NULL OR t.transaction_date<=p_to) AND NOT public.budget_funded_cash_link(t.id);
$$;
CREATE OR REPLACE FUNCTION public.budget_report_facts(p_year integer, p_with_cash boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH bounds AS (
    SELECT make_date(p_year,1,1) AS first_day, make_date(p_year,12,31) AS last_day
  )
  SELECT jsonb_build_object(
    'budgets', coalesce((
      SELECT jsonb_agg(jsonb_build_object('category_id', s.category_id::text, 'month', s.month,
        'amount', s.final_funded_text, 'lifecycle_state', s.lifecycle_state,
        'categories', jsonb_build_object('name', s.category_name, 'icon', s.category_icon)))
      FROM public.budget_category_state s
      WHERE s.month BETWEEN to_char(b.first_day,'YYYY-MM') AND to_char(b.last_day,'YYYY-MM')
    ), '[]'::jsonb),
    'expenses', coalesce((
      SELECT jsonb_agg(jsonb_build_object('voided',t.voided,'funded',t.funded,'date', t.transaction_date, 'amount', t.total_amount::text,
        'category_id', t.category_id::text, 'category_name', c.name, 'category_icon', c.icon))
      FROM public.budget_expense_sources(b.first_day, b.last_day) t
      LEFT JOIN public.categories c ON c.id = t.category_id
    ), '[]'::jsonb),
    'cash', CASE WHEN p_with_cash THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object('total_amount', t.total_amount::text,
        'savings', jsonb_build_object('active', t.row_json #> '{savings,active}',
          'source_kind', t.row_json #>> '{savings,source_kind}', 'event_kind', t.row_json #>> '{savings,event_kind}')))
      FROM public.transactions_filtered(b.first_day, b.last_day) t WHERE t.movement_type = 'expense'
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  ) FROM bounds b;
$$;

CREATE FUNCTION public.budget_category_movement_facts(p_budget bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('budget_id',b.id::text,'opening_base',b.starting_amount::text,'starting_kind',b.starting_kind,
   'initial_base',first_override.fallback_base_snapshot::text,'initial_source',first_override.source_kind,
   'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id::text,'operation',m.operation_id::text,
     'amount',m.amount::text,'source',m.source_budget_id::text,'destination',m.destination_budget_id::text,
     'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id::text,'kind',i.item_kind,'policy',i.policy,
       'root',o.operation_type,'reversed',i.reversed_item_id::text,'source',i.source_budget_id::text,'destination',i.destination_budget_id::text,
       'source_op',i.source_operation_id::text,'destination_op',i.destination_operation_id::text) ORDER BY i.id)
       FROM public.budget_operation_items i JOIN public.budget_operations o ON o.id=i.operation_id
       WHERE m.id IN(i.movement_id,i.source_movement_id,i.destination_movement_id)
        OR (i.item_kind IN ('carryover','unused_disposition','savings_transfer') AND m.operation_id IN(i.source_operation_id,i.destination_operation_id))),'[]'::jsonb))
     ORDER BY m.id) FROM public.budget_movements m WHERE b.id IN(m.source_budget_id,m.destination_budget_id)),'[]'::jsonb))
 FROM public.budgets b LEFT JOIN LATERAL (SELECT i.fallback_base_snapshot,i.source_kind FROM public.budget_operation_items i
   WHERE i.item_kind='month_override' AND i.action_kind='initialize' AND coalesce(i.destination_budget_id,i.source_budget_id)=b.id
   ORDER BY i.id LIMIT 1) first_override ON true WHERE b.id=p_budget;
$$;
REVOKE ALL ON FUNCTION public.budget_category_movement_facts(bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_override_list_facts(p_month_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('category_id',mo.category_id::text,'category',jsonb_build_object('name',c.name,'icon',c.icon,'type',c.type),
   'amount',mo.amount::text,'recurring',rd.amount::text,'budget',public.budget_category_movement_facts(b.id)) ORDER BY c.name,mo.category_id),'[]'::jsonb)
 FROM public.budget_month_overrides mo JOIN public.categories c ON c.id=mo.category_id LEFT JOIN public.budgets b
   ON b.budget_month_id=mo.budget_month_id AND b.category_id=mo.category_id LEFT JOIN public.budget_recurring_defaults rd ON rd.category_id=mo.category_id
 WHERE mo.budget_month_id=p_month_id;
$$;
REVOKE ALL ON FUNCTION public.budget_override_list_facts(bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_funded_budget_month(p_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_month_start DATE:=public.budget_month_start_from_key(p_month);
  v_month_id BIGINT;
  v_entries JSONB; v_expenses JSONB; v_cash TEXT; v_transfers TEXT; v_categories JSONB; v_history JSONB;
  v_carryover_history JSONB; v_disposition_history JSONB;
  v_action_history JSONB; v_resolution_history JSONB;
  v_cash_rows jsonb; v_transfer_rows jsonb;
  v_check_total NUMERIC(18,2); v_check_active NUMERIC(18,2); v_check_deposits NUMERIC(18,2);
BEGIN
  SELECT id INTO v_month_id FROM public.budget_months WHERE month_start=v_month_start;
  IF EXISTS(
    SELECT 1 FROM public.budget_actual_transactions(NULL,NULL)
    WHERE movement_type='expense' AND transaction_date>=v_month_start
      AND transaction_date<(v_month_start+interval '1 month')::date
      AND total_amount::text IN ('NaN','Infinity','-Infinity')
  ) THEN
    RAISE EXCEPTION 'Budget actual spending contains a non-finite amount' USING ERRCODE='22003';
  END IF;

  SELECT coalesce(jsonb_agg(fe.amount_delta::text),'[]'::jsonb) INTO v_entries
  FROM public.budget_funding_entries fe JOIN public.budget_operations o ON o.id=fe.operation_id WHERE o.budget_month_id=v_month_id;

  WITH expenses AS MATERIALIZED (
    SELECT t.category_id,t.total_amount,t.funded,t.voided,c.savings_role='deposit' AS deposit
    FROM public.budget_expense_sources(v_month_start,(v_month_start+interval '1 month - 1 day')::date) t
    LEFT JOIN public.categories c ON c.id=t.category_id
  ), keys AS (
    SELECT category_id FROM public.budgets WHERE budget_month_id=v_month_id UNION SELECT category_id FROM expenses
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'budget_id',c.budget_id::text,'category_id',k.category_id::text,'categories',CASE WHEN k.category_id IS NOT NULL
      THEN jsonb_build_object('name',cat.name,'icon',cat.icon,'type',cat.type) END,
    'lifecycle_state',c.lifecycle_state,'opening_base',c.starting_amount::text,'starting_kind',c.starting_kind,
    'movement_facts',public.budget_category_movement_facts(c.budget_id),'recurring_default',rd.amount::text,
    'current_override',mo.amount::text,'policy',p.policy) ORDER BY coalesce(cat.name,''),k.category_id),'[]'::jsonb),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('category_id',category_id::text,'amount',total_amount::text,'deposit',deposit,'voided',voided,'funded',funded)),'[]'::jsonb) FROM expenses)
  INTO v_categories,v_expenses
  FROM keys k LEFT JOIN public.budget_category_state c ON c.budget_month_id=v_month_id AND c.category_id=k.category_id
    LEFT JOIN public.budget_month_overrides mo ON mo.category_id=k.category_id AND mo.budget_month_id=v_month_id
    LEFT JOIN public.categories cat ON cat.id=k.category_id LEFT JOIN public.budget_recurring_defaults rd ON rd.category_id=k.category_id
    LEFT JOIN public.budget_unused_balance_policies p ON p.category_id=k.category_id;

  -- These bounded reads preserve the old numeric(18,2) failure/rollback boundary before a command can commit.
  SELECT coalesce(sum(t.total_amount),0)::numeric(18,2),coalesce(sum(t.total_amount) FILTER (WHERE cs.lifecycle_state='active'),0)::numeric(18,2),
    coalesce(sum(t.total_amount) FILTER (WHERE cat.savings_role='deposit'),0)::numeric(18,2)
  INTO v_check_total,v_check_active,v_check_deposits
  FROM public.budget_actual_transactions(v_month_start,(v_month_start+interval '1 month - 1 day')::date) t
  LEFT JOIN public.categories cat ON cat.id=t.category_id
  LEFT JOIN public.budget_category_state cs ON cs.category_id=t.category_id AND cs.budget_month_id=v_month_id;
  PERFORM (v_check_total-v_check_active)::numeric(18,2);
  PERFORM sum(total_amount)::numeric(18,2) FROM public.budget_actual_transactions(v_month_start,(v_month_start+interval '1 month - 1 day')::date)
    GROUP BY category_id;
  SELECT coalesce(sum(total_amount),0)::numeric(18,2)::text,coalesce(jsonb_agg(total_amount::text ORDER BY id),'[]'::jsonb) INTO v_cash,v_cash_rows FROM public.transactions
  WHERE movement_type='expense' AND voided_at IS NULL AND transaction_date>=v_month_start AND transaction_date<v_month_start+interval '1 month';
  SELECT coalesce(sum(e.amount),0)::numeric(18,2)::text,coalesce(jsonb_agg(e.amount::text ORDER BY e.id),'[]'::jsonb) INTO v_transfers,v_transfer_rows FROM public.savings_entries e
    JOIN public.budget_operation_items i ON i.savings_event_id=e.id WHERE e.source_kind='budget_surplus' AND e.entry_action='post'
    AND e.reversed_by_entry_id IS NULL AND i.item_kind='savings_transfer' AND i.action_kind='apply'
    AND e.effective_date>=v_month_start AND e.effective_date<v_month_start+interval '1 month';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',o.id,'parent_operation_id',o.parent_operation_id,
    'root_operation_id',coalesce(o.parent_operation_id,o.id),
    'operation_type',o.operation_type,'effective_date',o.effective_date,
    'created_at',o.created_at,'reason',o.reason,'reverses_operation_id',o.reverses_operation_id,
    'funding_entries',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',fe.id,'amount_delta',fe.amount_delta::numeric(18,2)::text,
      'source_kind',fe.source_kind,'source_label',fe.source_label,
      'reverses_funding_entry_id',fe.reverses_funding_entry_id) ORDER BY fe.id)
      FROM public.budget_funding_entries fe WHERE fe.operation_id=o.id),'[]'::jsonb),
    'movements',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',m.id,'source_budget_id',m.source_budget_id,
      'destination_budget_id',m.destination_budget_id,'amount',m.amount::numeric(18,2)::text
      ) ORDER BY m.id) FROM public.budget_movements m WHERE m.operation_id=o.id),'[]'::jsonb),
    'lifecycle_events',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',le.id,'budget_id',le.budget_id,'state',le.state,
      'actual_spent_snapshot',CASE WHEN le.actual_spent_snapshot IS NULL THEN NULL
        ELSE le.actual_spent_snapshot::numeric(18,2)::text END) ORDER BY le.id)
      FROM public.budget_lifecycle_events le WHERE le.operation_id=o.id),'[]'::jsonb)
  ) ORDER BY o.id),'[]'::jsonb) INTO v_history
  FROM public.budget_operations o WHERE o.budget_month_id=v_month_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'transfer_id',i.id,'batch_id',i.operation_id,
    'source_month',to_char(sm.month_start,'YYYY-MM'),
    'destination_month',to_char(dm.month_start,'YYYY-MM'),
    'category_id',i.category_id,'amount',i.amount::text,
    'source_final_funded_snapshot',i.funded_before::text,
    'source_raw_actual_spent_snapshot',i.raw_actual_snapshot::text,
    'source_effective_actual_spent_snapshot',greatest(i.raw_actual_snapshot,0)::numeric(18,2)::text,
    'reverses_transfer_id',i.reversed_item_id,'created_at',i.created_at
  ) ORDER BY i.id),'[]'::jsonb) INTO v_carryover_history
  FROM public.budget_operation_items i
  JOIN public.budget_months sm ON sm.id=i.budget_month_id
  JOIN public.budget_months dm ON dm.id=i.destination_budget_month_id
  WHERE i.item_kind='carryover' AND i.category_id IS NOT NULL
    AND (i.budget_month_id=v_month_id OR i.destination_budget_month_id=v_month_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'event_id',i.id,'batch_id',i.operation_id,'event_kind',i.action_kind,'policy',i.policy,
    'category_id',i.category_id,'category_name',cat.name,'source_budget_id',i.source_budget_id,
    'source_month',to_char(sm.month_start,'YYYY-MM'),
    'destination_month',to_char(dm.month_start,'YYYY-MM'),'amount',i.amount::text,
    'source_final_funded_snapshot',i.funded_before::text,
    'source_raw_actual_snapshot',i.raw_actual_snapshot::text,
    'source_effective_actual_snapshot',greatest(i.raw_actual_snapshot,0)::numeric(18,2)::text,
    'source_operation_id',i.source_operation_id,'destination_operation_id',i.destination_operation_id,
    'carryover_transfer_id',CASE WHEN i.policy='carry_forward' THEN i.linked_item_id END,
    'savings_entry_id',i.savings_entry_id,'reverses_event_id',i.reversed_item_id,
    'created_at',i.created_at
  ) ORDER BY i.id),'[]'::jsonb) INTO v_disposition_history
  FROM public.budget_operation_items i
  JOIN public.budget_months sm ON sm.id=i.budget_month_id
  JOIN public.budget_months dm ON dm.id=i.destination_budget_month_id
  JOIN public.categories cat ON cat.id=i.category_id
  WHERE i.item_kind='unused_disposition'
    AND (i.budget_month_id=v_month_id OR i.destination_budget_month_id=v_month_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'action_id',a.id,'action_kind',CASE WHEN a.reversed_item_id IS NOT NULL THEN 'reversal'
      WHEN a.item_kind='reallocation' THEN 'planned_reallocation'
      WHEN a.item_kind='deficit_resolution' THEN 'deficit_resolution' ELSE a.action_kind END,
    'month',p_month,'destination_budget_id',a.destination_budget_id,
    'requested_amount',a.amount::text,'applied_amount',a.amount::text,
    'destination_final_funded_snapshot',CASE WHEN a.funded_before IS NULL THEN NULL ELSE a.funded_before::text END,
    'destination_raw_actual_snapshot',CASE WHEN a.raw_actual_snapshot IS NULL THEN NULL ELSE a.raw_actual_snapshot::text END,
    'deficit_before',CASE WHEN a.deficit_before IS NULL THEN NULL ELSE a.deficit_before::text END,
    'deficit_after',CASE WHEN a.deficit_after IS NULL THEN NULL ELSE a.deficit_after::text END,
    'reversed_action_id',a.reversed_item_id,'created_at',a.created_at,
    'legs',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',l.id,'source_kind',l.source_kind,'source_budget_id',l.source_budget_id,
      'amount',l.amount::text,'source_capacity_snapshot',l.source_capacity_snapshot::text,
      'source_final_funded_snapshot',CASE WHEN l.funded_before IS NULL THEN NULL ELSE l.funded_before::text END,
      'source_raw_actual_snapshot',CASE WHEN l.raw_actual_snapshot IS NULL THEN NULL ELSE l.raw_actual_snapshot::text END,
      'source_effective_actual_snapshot',CASE WHEN l.raw_actual_snapshot IS NULL THEN NULL
        ELSE greatest(l.raw_actual_snapshot,0)::numeric(18,2)::text END,
      'movement_id',l.movement_id,'savings_entry_id',l.savings_entry_id) ORDER BY l.id)
      FROM public.budget_operation_items l WHERE l.item_kind='allocation_leg' AND l.linked_item_id=a.id),'[]'::jsonb)
  ) ORDER BY a.id),'[]'::jsonb) INTO v_action_history
  FROM public.budget_operation_items a
  WHERE a.budget_month_id=v_month_id AND a.item_kind IN ('reallocation','funding_action','deficit_resolution');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'event_id',i.id,'event_kind',i.action_kind,'resolution_mode',i.resolution_mode,
    'month',p_month,'category_id',i.category_id,'budget_id',i.destination_budget_id,
    'raw_actual_snapshot',i.raw_actual_snapshot::text,
    'existing_funded_snapshot',i.funded_before::text,'applied_funding',i.amount::text,
    'resulting_final_funded',i.funded_after::text,'resulting_deficit',i.deficit_after::text,
    'funding_action_id',i.linked_item_id,'reverses_event_id',i.reversed_item_id,
    'created_at',i.created_at
  ) ORDER BY i.id),'[]'::jsonb) INTO v_resolution_history
  FROM public.budget_operation_items i
  WHERE i.item_kind='unbudgeted_resolution' AND i.budget_month_id=v_month_id;

  RETURN jsonb_build_object(
    'month',p_month,'currency','ILS','budget_month_facts_v1',jsonb_build_object('entries',v_entries,'expenses',v_expenses,'categories',v_categories,
      'cash_rows',v_cash_rows,'transfer_rows',v_transfer_rows),
    'history',v_history,
    'recurring_initialization_facts_v1',public.budget_recurring_initialization_facts(p_month),
    'close_history_facts_v1',public.budget_close_history_facts(v_month_id),
    'carry_facts_v1',public.budget_close_facts(to_char(v_month_start-interval '1 month','YYYY-MM')),
    'carryover_history',v_carryover_history,
    'override_list_facts_v1',public.budget_override_list_facts(v_month_id),
    'unused_disposition_history',v_disposition_history,
    'savings',jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state)),
    'funding_action_history',v_action_history,
    'unbudgeted_resolution_history',v_resolution_history,
    'current_month_v1',to_char(timezone('Asia/Jerusalem',statement_timestamp()),'YYYY-MM'),
    'savings_reversal_facts_v1',coalesce((SELECT jsonb_agg(public.budget_savings_reversal_facts(i.source_operation_id) ORDER BY i.id DESC) FROM public.budget_operation_items i WHERE i.item_kind='savings_transfer' AND i.action_kind='apply' AND (i.budget_month_id=v_month_id OR i.destination_budget_month_id=v_month_id)),'[]'::jsonb)
  );
END; $function$;

CREATE FUNCTION public.persist_manual_budget_funding(p_month text, p_amount numeric, p_source_label text,
  p_request_key uuid, p_reason text, p_fingerprint text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE month_start_date date := public.budget_month_start_from_key(p_month);
  month_id bigint; op public.budget_operations%ROWTYPE;
BEGIN
  INSERT INTO public.budget_months(month_start) VALUES(month_start_date) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT month_id FROM public.budget_months WHERE month_start=month_start_date FOR UPDATE;
  SELECT * INTO op FROM public.budget_operations WHERE request_key=p_request_key;
  IF FOUND THEN
    IF (op.budget_month_id, op.operation_type, op.request_fingerprint) IS DISTINCT FROM
       (month_id, 'manual_funding'::text, p_fingerprint) THEN
      RAISE EXCEPTION 'BUDGET_IDENTITY_CONFLICT: מזהה הפעולה כבר בשימוש' USING ERRCODE='23505';
    END IF;
  ELSE
    INSERT INTO public.budget_operations(budget_month_id, request_key, request_fingerprint, operation_type, effective_date, reason)
      VALUES(month_id,p_request_key,p_fingerprint,'manual_funding',month_start_date,p_reason) RETURNING * INTO op;
    INSERT INTO public.budget_funding_entries(operation_id, amount_delta, source_kind, source_label)
      VALUES(op.id,p_amount,'manual_available_funds',p_source_label);
    PERFORM public.budget_assert_reconciled(month_id);
  END IF;
  RETURN public.get_funded_budget_month(p_month);
END;
$$;

CREATE FUNCTION public.budget_category_command_facts(p_month text,p_category bigint,p_budget bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH input AS (SELECT coalesce(p_month,b.month) AS month, coalesce(p_category,b.category_id) AS category_id
    FROM (SELECT 1) seed LEFT JOIN public.budgets b ON b.id=p_budget)
  SELECT jsonb_build_object('month',i.month,'category_id',i.category_id::text,'category_type',c.type,'category_name',c.name,
    'budget_id',s.budget_id::text,'funded',s.final_funded_text,'lifecycle',s.lifecycle_state,
    'unallocated',coalesce(f.unallocated,0)::numeric(18,2)::text,
    'expenses',CASE WHEN p_budget IS NULL OR i.month IS NULL THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id)
      FROM public.budget_expense_sources(public.budget_month_start_from_key(i.month),
        (public.budget_month_start_from_key(i.month)+interval '1 month - 1 day')::date) t
      WHERE t.category_id=i.category_id), '[]'::jsonb) END)
  FROM input i
  LEFT JOIN public.categories c ON c.id=i.category_id
  LEFT JOIN public.budget_month_funding_state f ON f.month=i.month
  LEFT JOIN public.budget_category_state s ON s.month=i.month AND s.category_id=i.category_id;
$$;

CREATE FUNCTION public.persist_budget_category_effect(p_type text,p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE effect jsonb=p_args->'effect'; expected jsonb=p_args->'expected'; month_key text=expected->>'month';
  m bigint; b bigint=(expected->>'budget_id')::bigint; category bigint=(expected->>'category_id')::bigint;
  d date=public.budget_month_start_from_key(month_key); op public.budget_operations%ROWTYPE;
  movement numeric=(effect->>'movement')::numeric;
BEGIN
  IF effect->>'type' IS DISTINCT FROM p_type THEN RAISE EXCEPTION 'Invalid category effect' USING ERRCODE='22023'; END IF;
  LOCK TABLE public.transactions IN SHARE ROW EXCLUSIVE MODE;
  INSERT INTO public.budget_months(month_start) VALUES(d) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT m FROM public.budget_months WHERE month_start=d FOR UPDATE;
  PERFORM id FROM public.categories WHERE id=category FOR SHARE;
  PERFORM id FROM public.budgets WHERE id=b FOR UPDATE;
  IF public.budget_category_command_facts(p_args->>'p_month',(p_args->>'p_category_id')::bigint,
      (p_args->>'p_budget_id')::bigint) IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Budget facts changed before persistence' USING ERRCODE='40001';
  END IF;
  SELECT * INTO op FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF (op.budget_month_id,op.operation_type,op.request_fingerprint) IS DISTINCT FROM
       (m,effect->>'type',effect->>'fingerprint') THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
    RETURN public.get_funded_budget_month(month_key);
  END IF;
  INSERT INTO public.budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
    VALUES(m,p_key,effect->>'fingerprint',effect->>'type',d,p_args->>'p_reason') RETURNING * INTO op;
  IF effect ? 'opening' THEN
    INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
      VALUES(category,month_key,(effect->>'opening')::numeric,m,(effect->>'opening')::numeric,effect->>'kind',op.id) RETURNING id INTO b;
  END IF;
  IF movement<>0 THEN
    INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
      VALUES(op.id,CASE WHEN movement<0 THEN b END,CASE WHEN movement>0 THEN b END,abs(movement));
  END IF;
  IF effect->>'lifecycle' IS NOT NULL THEN
    INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state,actual_spent_snapshot)
      VALUES(op.id,b,effect->>'lifecycle',(effect->>'actual')::numeric);
  END IF;
  PERFORM public.budget_assert_reconciled(m);
  RETURN public.get_funded_budget_month(month_key);
END;
$$;
REVOKE ALL ON FUNCTION public.budget_category_command_facts(text,bigint,bigint),public.persist_budget_category_effect(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.budget_category_command_facts(text,bigint,bigint) TO service_role;

CREATE FUNCTION public.budget_month_copy_facts(p_from text,p_to text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH months AS (
    SELECT (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_from)) src,
      (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_to)) dst
  )
  SELECT jsonb_build_object('to_month',p_to,'source_exists',src IS NOT NULL,
    'unallocated',coalesce((SELECT unallocated FROM public.budget_month_funding_state WHERE budget_month_id=dst),0)::numeric(18,2)::text,
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('category_id',s.category_id::text,'source_state',s.lifecycle_state,
      'source_funded',s.final_funded_text,'target_id',t.budget_id::text,'target_state',t.lifecycle_state,'target_funded',t.final_funded_text,
      'override',mo.amount::numeric(18,2)::text,'expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',x.total_amount::text,'funded',x.funded,'voided',x.voided) ORDER BY x.id)
        FROM public.budget_expense_sources(public.budget_month_start_from_key(p_to),(public.budget_month_start_from_key(p_to)+interval '1 month - 1 day')::date) x
        WHERE x.category_id=s.category_id),'[]'::jsonb)) ORDER BY s.category_id)
      FROM public.budget_category_state s LEFT JOIN public.budget_category_state t ON t.budget_month_id=dst AND t.category_id=s.category_id
      LEFT JOIN public.budget_month_overrides mo ON mo.budget_month_id=dst AND mo.category_id=s.category_id WHERE s.budget_month_id=src),'[]'::jsonb))
  FROM months
$$;
REVOKE ALL ON FUNCTION public.budget_month_copy_facts(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_month_copy_facts(text,text) TO service_role;

CREATE FUNCTION public.persist_budget_month_copy(p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE src_key text=p_args->>'p_from_month'; dst_key text=p_args->>'p_to_month';
  src bigint; dst bigint; d date=public.budget_month_start_from_key(dst_key); op bigint; b bigint; item record;
  old public.budget_operations%ROWTYPE; preserved jsonb;
BEGIN
  LOCK TABLE public.transactions IN SHARE MODE;
  INSERT INTO public.budget_months(month_start) VALUES(d) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT src FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(src_key);
  SELECT id INTO STRICT dst FROM public.budget_months WHERE month_start=d;
  PERFORM id FROM public.budget_months WHERE id IN (src,dst) ORDER BY id FOR UPDATE;
  PERFORM id FROM public.budgets WHERE budget_month_id IN (src,dst) ORDER BY id FOR UPDATE;
  IF public.budget_month_copy_facts(src_key,dst_key) IS DISTINCT FROM p_args->'expected' THEN
    RAISE EXCEPTION 'Copy facts changed' USING ERRCODE='40001';
  END IF;
  PERFORM public.budget_assert_reconciled(src);
  PERFORM public.budget_assert_reconciled(dst);
  SELECT * INTO old FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF (old.budget_month_id,old.operation_type,old.request_fingerprint) IS DISTINCT FROM
      (dst,'copy'::text,p_args->>'fingerprint') THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
  ELSE
    INSERT INTO public.budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      VALUES(dst,p_key,p_args->>'fingerprint','copy',d,p_args->>'p_reason') RETURNING id INTO op;
    FOR item IN SELECT * FROM jsonb_to_recordset(p_args->'effects') AS e(category_id bigint,budget_id bigint,opening numeric,movement numeric,activate boolean)
      ORDER BY category_id LOOP
      b:=item.budget_id;
      IF item.opening IS NOT NULL THEN
        INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
          VALUES(item.category_id,dst_key,item.opening,dst,item.opening,'copied',op) RETURNING id INTO b;
      END IF;
      IF item.movement<>0 THEN
        INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
          VALUES(op,CASE WHEN item.movement<0 THEN b END,CASE WHEN item.movement>0 THEN b END,abs(item.movement));
      END IF;
      IF item.activate THEN INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state) VALUES(op,b,'active'); END IF;
    END LOOP;
    PERFORM public.budget_assert_reconciled(dst);
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.category_id),'[]'::jsonb) INTO preserved
    FROM jsonb_to_recordset(p_args->'skipped') AS s(category_id bigint,amount text,reason text);
  RETURN public.get_funded_budget_month(dst_key)||jsonb_build_object('copy_preserved_overrides',preserved);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_month_copy(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_reversal_facts(p_operation bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object('id',o.id::text,'parent',o.parent_operation_id::text,'type',o.operation_type,'month',to_char(m.month_start,'YYYY-MM'),
    'reversed',EXISTS(SELECT FROM public.budget_operations r WHERE r.reverses_operation_id=o.id),
    'unallocated',f.unallocated::numeric(18,2)::text,'entry',e.id::text,'amount',e.amount_delta::text,
    'label',e.source_label,'source_kind',e.source_kind,'movement',mv.id::text,
    'source',mv.source_budget_id::text,'destination',mv.destination_budget_id::text,'moved',mv.amount::text,
    'funded',b.final_funded_text,'category_name',(SELECT name FROM public.categories WHERE id=b.category_id),'expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id)
      FROM public.budget_expense_sources(m.month_start,(m.month_start+interval '1 month - 1 day')::date) t
      WHERE t.category_id=b.category_id),'[]'::jsonb))
  FROM public.budget_operations o JOIN public.budget_months m ON m.id=o.budget_month_id
  JOIN public.budget_month_funding_state f ON f.budget_month_id=m.id
  LEFT JOIN public.budget_funding_entries e ON e.operation_id=o.id AND o.operation_type='manual_funding'
  LEFT JOIN public.budget_movements mv ON mv.operation_id=o.id AND o.operation_type='adjustment'
  LEFT JOIN public.budget_category_state b ON b.budget_id=mv.destination_budget_id WHERE o.id=p_operation
$$;
REVOKE ALL ON FUNCTION public.budget_reversal_facts(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_reversal_facts(bigint) TO service_role;
CREATE FUNCTION public.persist_budget_reversal(p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE orig bigint=(p_args->>'p_operation_id')::bigint; m public.budget_months%ROWTYPE; r public.budget_operations%ROWTYPE;
  effect jsonb=p_args->'effect'; op bigint; parent bigint; posting_key uuid=p_key; posting_fp text=p_args->>'fingerprint';
BEGIN
  LOCK TABLE public.transactions IN SHARE MODE;
  SELECT bm.* INTO STRICT m FROM public.budget_months bm JOIN public.budget_operations o ON o.budget_month_id=bm.id WHERE o.id=orig FOR UPDATE OF bm;
  PERFORM id FROM public.budgets WHERE id IN ((effect->>'source')::bigint,(effect->>'destination')::bigint) ORDER BY id FOR UPDATE;
  IF public.budget_reversal_facts(orig) IS DISTINCT FROM p_args->'expected' THEN RAISE EXCEPTION 'Reversal facts changed' USING ERRCODE='40001'; END IF;
  SELECT * INTO r FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF r.operation_type<>'reversal' OR r.request_fingerprint IS DISTINCT FROM p_args->>'fingerprint' OR
       (r.reverses_operation_id IS DISTINCT FROM orig AND NOT EXISTS(SELECT FROM public.budget_operations child WHERE child.parent_operation_id=r.id AND child.reverses_operation_id=orig)) THEN
      RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
  ELSE
    IF effect->>'reverse_parent' IS NOT NULL THEN
      parent:=public.budget_create_action_root(m.id,p_key,posting_fp,'reversal',m.month_start,p_args->>'p_reason',(effect->>'reverse_parent')::bigint);
      posting_key:=public.budget_derived_request_key(p_key,'posting|'||m.id||'|reversal|'||orig);
      posting_fp:=posting_fp||'|posting|'||orig;
    END IF;
    INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason,reverses_operation_id)
      VALUES(parent,m.id,posting_key,posting_fp,'reversal',m.month_start,p_args->>'p_reason',orig) RETURNING id INTO op;
    IF effect ? 'entry' THEN
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
        VALUES(op,(effect->>'amount')::numeric,'manual_available_funds',effect->>'label',(effect->>'entry')::bigint);
    ELSE
      INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
        VALUES(op,(effect->>'source')::bigint,(effect->>'destination')::bigint,(effect->>'amount')::numeric);
    END IF;
    PERFORM public.budget_assert_reconciled(m.id);
  END IF;
  RETURN public.get_funded_budget_month(to_char(m.month_start,'YYYY-MM'));
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_reversal(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_reallocation_facts(p_month text,p_source bigint,p_destination bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH m AS (SELECT id FROM public.budget_months WHERE month_start=public.budget_month_start_from_key(p_month)),
  clock AS (SELECT date_trunc('month',timezone('Asia/Jerusalem',statement_timestamp())) AS current_start)
  SELECT jsonb_build_object('current',to_char(current_start,'YYYY-MM'),'previous',to_char(current_start-interval '1 month','YYYY-MM'),
    'closed',EXISTS(SELECT FROM public.budget_operations WHERE budget_month_id=(SELECT id FROM m) AND parent_operation_id IS NULL AND operation_type='month_close' AND reverses_operation_id IS NULL),
    'unallocated',coalesce((SELECT unallocated FROM public.budget_month_funding_state WHERE budget_month_id=(SELECT id FROM m)),0)::numeric(18,2)::text,
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id::text,'budget',b.budget_id::text,'name',c.name,
      'funded',b.final_funded_text,'lifecycle',b.lifecycle_state,'type',c.type,'active',c.is_active,
      'expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id) FROM public.budget_expense_sources(public.budget_month_start_from_key(p_month),
        (public.budget_month_start_from_key(p_month)+interval '1 month - 1 day')::date) t WHERE t.category_id=c.id),'[]'::jsonb)) ORDER BY c.id)
      FROM public.budget_category_state b JOIN public.categories c ON c.id=b.category_id
      WHERE b.budget_month_id=(SELECT id FROM m) AND c.id IN(p_source,p_destination)),'[]'::jsonb))
  FROM clock
$$;
REVOKE ALL ON FUNCTION public.budget_reallocation_facts(text,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_reallocation_facts(text,bigint,bigint) TO service_role;
CREATE FUNCTION public.persist_budget_reallocation(p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE month_key text=p_args->>'p_month'; d date=public.budget_month_start_from_key(month_key); m bigint;
  src bigint=(p_args->>'p_source_category_id')::bigint; dst bigint=(p_args->>'p_destination_category_id')::bigint;
  e jsonb=p_args->'effect'; source_budget bigint=(e->>'source_budget_id')::bigint; dest_budget bigint=(e->>'destination_budget_id')::bigint;
  amount numeric=(p_args->>'p_amount')::numeric; r public.budget_operations%ROWTYPE; op bigint; action bigint; mv bigint;
BEGIN
  LOCK TABLE public.transactions IN SHARE MODE;
  SELECT id INTO STRICT m FROM public.budget_months WHERE month_start=d FOR UPDATE;
  PERFORM id FROM public.budgets WHERE budget_month_id=m AND category_id IN(src,dst) ORDER BY id FOR UPDATE;
  PERFORM id FROM public.categories WHERE id IN(src,dst) ORDER BY id FOR UPDATE;
  IF public.budget_reallocation_facts(month_key,src,dst) IS DISTINCT FROM p_args->'expected' THEN
    RAISE EXCEPTION 'BUDGET_REALLOCATION_PREVIEW_STALE: refresh the preview before applying' USING ERRCODE='40001'; END IF;
  SELECT * INTO r FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF (r.operation_type,r.request_fingerprint,r.budget_month_id) IS DISTINCT FROM ('budget_reallocation'::text,p_args->>'p_preview_fingerprint',m) THEN
      RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
    SELECT id INTO STRICT action FROM public.budget_operation_items WHERE operation_id=r.id AND item_kind='reallocation';
  ELSE
    op:=public.budget_create_action_root(m,p_key,p_args->>'p_preview_fingerprint','budget_reallocation',d,p_args->>'p_reason',NULL);
    INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
      VALUES(op,source_budget,dest_budget,amount) RETURNING id INTO mv;
    INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_id,amount,
      funded_before,raw_actual_snapshot,deficit_before,deficit_after) VALUES(op,'reallocation','planned_reallocation',m,dest_budget,amount,
      CASE WHEN dst IS NOT NULL THEN (e->>'destination_before')::numeric END,CASE WHEN dst IS NOT NULL THEN (e->>'destination_raw_actual')::numeric END,
      (e->>'deficit_before')::numeric,(e->>'deficit_after')::numeric) RETURNING id INTO action;
    INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,source_kind,source_budget_id,
      destination_budget_id,amount,funded_before,raw_actual_snapshot,source_capacity_snapshot,movement_id,linked_item_id)
      VALUES(op,'allocation_leg','apply',m,p_args->>'p_source_kind',source_budget,dest_budget,amount,
        CASE WHEN src IS NOT NULL THEN (e->>'source_funded')::numeric END,CASE WHEN src IS NOT NULL THEN (e->>'source_raw_actual')::numeric END,
        (e->>'source_capacity')::numeric,mv,action);
    PERFORM public.budget_assert_reconciled(m);
  END IF;
  RETURN jsonb_build_object('action_id',action,'state',public.get_funded_budget_month(month_key));
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_reallocation(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_recurring_change_facts(p_month text,p_category bigint,p_future boolean) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object('current',to_char(timezone('Asia/Jerusalem',statement_timestamp()),'YYYY-MM'),
    'category_id',p_category::text,'category_name',cat.name,'category_active',cat.is_active,'category_type',cat.type,
    'recurring',def.amount::text,'rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'month',to_char(m.month_start,'YYYY-MM'),'month_id',m.id::text,'budget_id',c.budget_id::text,
      'lifecycle',c.lifecycle_state,'starting_kind',c.starting_kind,'override',o.amount::text,
      'initialized',EXISTS(SELECT FROM public.budget_operations WHERE budget_month_id=m.id AND operation_type='month_initialization'),
      'movement_facts',public.budget_category_movement_facts(c.budget_id),'unallocated',f.unallocated::numeric(18,2)::text,
      'last_action',latest.action_kind,'last_mode',latest.resolution_mode,
      'expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id) FROM public.budget_expense_sources(
        m.month_start,(m.month_start+interval '1 month - 1 day')::date) t WHERE t.category_id=p_category),'[]'::jsonb)
    ) ORDER BY m.month_start) FROM public.budget_months m
    LEFT JOIN public.budget_category_state c ON c.budget_month_id=m.id AND c.category_id=p_category
    LEFT JOIN public.budget_month_funding_state f ON f.budget_month_id=m.id
    LEFT JOIN public.budget_month_overrides o ON o.budget_month_id=m.id AND o.category_id=p_category
    LEFT JOIN LATERAL (SELECT action_kind,resolution_mode FROM public.budget_operation_items
      WHERE budget_month_id=m.id AND category_id=p_category AND item_kind='month_override' ORDER BY id DESC LIMIT 1) latest ON true
    WHERE m.month_start=public.budget_month_start_from_key(p_month)
      OR (p_future AND m.month_start>public.budget_month_start_from_key(p_month) AND c.budget_id IS NOT NULL)),'[]'::jsonb))
    FROM (SELECT 1) seed LEFT JOIN public.categories cat ON cat.id=p_category
    LEFT JOIN public.budget_recurring_defaults def ON def.category_id=p_category;
$$;
REVOKE ALL ON FUNCTION public.budget_recurring_change_facts(text,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_recurring_change_facts(text,bigint,boolean) TO service_role;

CREATE FUNCTION public.budget_default_facts(p_category bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT jsonb_build_object('category_type',c.type,'amount',d.amount::text)
    FROM public.categories c LEFT JOIN public.budget_recurring_defaults d ON d.category_id=c.id WHERE c.id=p_category;
$$;
CREATE FUNCTION public.persist_budget_default(p_category bigint,p_amount numeric,p_expected jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  PERFORM id FROM public.categories WHERE id=p_category FOR UPDATE;
  IF public.budget_default_facts(p_category) IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Recurring setting changed' USING ERRCODE='40001'; END IF;
  IF p_amount IS NULL THEN DELETE FROM public.budget_recurring_defaults WHERE category_id=p_category;
  ELSE INSERT INTO public.budget_recurring_defaults(category_id,amount) VALUES(p_category,p_amount)
    ON CONFLICT(category_id) DO UPDATE SET amount=excluded.amount,updated_at=timezone('utc',now());
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.budget_default_facts(bigint),public.persist_budget_default(bigint,numeric,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_default_facts(bigint),public.persist_budget_default(bigint,numeric,jsonb) TO service_role;

CREATE FUNCTION public.persist_budget_override(p_mode text,p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e jsonb=p_args->'effect'; month_key text=p_args->>'p_month'; category bigint=(p_args->>'p_category_id')::bigint;
 d date=public.budget_month_start_from_key(month_key); m bigint; root_id bigint; movement bigint; child bigint; lifecycle bigint;
 b bigint=(e->>'budget_id')::bigint; delta numeric=(e->>'delta')::numeric; next_row jsonb; child_delta numeric;
 target numeric=(e->>'target')::numeric; old_op public.budget_operations%ROWTYPE;
BEGIN
 IF p_mode IS DISTINCT FROM e->>'mode' THEN RAISE EXCEPTION 'Invalid override effect' USING ERRCODE='22023'; END IF;
 LOCK TABLE public.transactions IN SHARE MODE;
 LOCK TABLE public.budget_months,public.budgets IN SHARE ROW EXCLUSIVE MODE;
 PERFORM id FROM public.budget_months WHERE month_start=d OR (p_mode='combined' AND month_start>d) ORDER BY month_start FOR UPDATE;
 PERFORM id FROM public.categories WHERE id=category FOR UPDATE;
 SELECT * INTO old_op FROM public.budget_operations WHERE request_key=p_key;
 IF FOUND THEN
   IF old_op.operation_type<>e->>'type' OR old_op.request_fingerprint<>e->>'fingerprint' OR
      NOT EXISTS(SELECT FROM public.budget_operation_items i JOIN public.budget_months bm ON bm.id=i.budget_month_id
       WHERE i.operation_id=old_op.id AND i.item_kind='month_override' AND i.category_id=category AND bm.month_start=d
         AND ((p_mode='combined' AND i.resolution_mode='with_recurring' AND i.amount=(p_args->>'p_amount')::numeric)
           OR (p_mode='remove' AND i.action_kind='remove') OR (p_mode='set' AND i.action_kind IN ('set','initialize') AND i.amount=(p_args->>'p_amount')::numeric))) THEN
     RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505';
   END IF;
   RETURN public.get_funded_budget_month(month_key);
 END IF;
 IF p_args->'historical'='true'::jsonb OR public.budget_recurring_change_facts(month_key,category,p_mode='combined') IS DISTINCT FROM p_args->'expected' THEN
   RAISE EXCEPTION 'BUDGET_MONTH_RECURRING_PREVIEW_STALE: refresh the preview' USING ERRCODE='40001';
 END IF;
 INSERT INTO public.budget_months(month_start) VALUES(d) ON CONFLICT DO NOTHING;
 SELECT id INTO STRICT m FROM public.budget_months WHERE month_start=d;
 root_id:=public.budget_create_action_root(m,p_key,e->>'fingerprint',e->>'type',d,p_args->>'p_reason',NULL);
 IF (e->>'initialize')::boolean THEN
   INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
     VALUES(category,month_key,target,m,target,'monthly_override',root_id) RETURNING id INTO b;
   INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state) VALUES(root_id,b,'active') RETURNING id INTO lifecycle;
 END IF;
 IF delta<>0 THEN
   INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
     VALUES(root_id,CASE WHEN delta<0 THEN b END,CASE WHEN delta>0 THEN b END,abs(delta)) RETURNING id INTO movement;
 END IF;
 IF p_mode='remove' THEN DELETE FROM public.budget_month_overrides WHERE budget_month_id=m AND category_id=category;
 ELSE INSERT INTO public.budget_month_overrides(budget_month_id,category_id,amount) VALUES(m,category,target)
   ON CONFLICT(budget_month_id,category_id) DO UPDATE SET amount=excluded.amount,updated_at=timezone('utc',now());
 END IF;
 INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,category_id,destination_budget_id,amount,
   base_before,base_after,fallback_base_snapshot,source_kind,movement_id,lifecycle_event_id,resolution_mode,recurring_before)
   VALUES(root_id,'month_override',e->>'action',m,category,b,CASE WHEN p_mode<>'remove' THEN target END,
   (e->>'before')::numeric,target,(e->>'fallback')::numeric,e->>'fallback_source',movement,lifecycle,
   CASE WHEN p_mode='combined' THEN 'with_recurring' END,CASE WHEN p_mode='combined' THEN (e->>'recurring_before')::numeric END);
 IF (e->>'deactivate')::boolean THEN INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state,actual_spent_snapshot)
   VALUES(root_id,b,'inactive',0); END IF;
 FOR next_row IN SELECT value FROM jsonb_array_elements(e->'future') LOOP
   child_delta:=(next_row->>'delta')::numeric;
   INSERT INTO public.budget_operations(budget_month_id,parent_operation_id,request_key,request_fingerprint,operation_type,effective_date,reason)
     VALUES((next_row->>'budget_month_id')::bigint,root_id,public.budget_derived_request_key(p_key,'recurring-propagation|'||(next_row->>'budget_month_id')||'|'||category),
     (e->>'fingerprint')||'|recurring-propagation|'||(next_row->>'month'),'monthly_override_set',public.budget_month_start_from_key(next_row->>'month'),p_args->>'p_reason')
     RETURNING id INTO child;
   INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
     VALUES(child,CASE WHEN child_delta<0 THEN (next_row->>'budget_id')::bigint END,CASE WHEN child_delta>0 THEN (next_row->>'budget_id')::bigint END,abs(child_delta))
     RETURNING id INTO movement;
   INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,category_id,destination_budget_id,amount,
    raw_actual_snapshot,source_capacity_snapshot,funded_before,funded_after,base_before,base_after,fallback_base_snapshot,source_kind,resolution_mode,movement_id)
    VALUES(root_id,'month_override','set',(next_row->>'budget_month_id')::bigint,category,(next_row->>'budget_id')::bigint,target,
      (next_row->>'raw_actual')::numeric,(CASE WHEN child_delta<0 THEN next_row->>'eligible_release' ELSE next_row->>'unallocated' END)::numeric,
      (next_row->>'final_funded_before')::numeric,(next_row->>'final_funded_after')::numeric,(next_row->>'effective_base_before')::numeric,target,
      (next_row->>'fallback_base')::numeric,next_row->>'fallback_source','recurring_propagation',movement);
 END LOOP;
 IF p_mode='combined' THEN
   PERFORM public.persist_budget_default(category,target,jsonb_build_object('category_type',p_args->'expected'->'category_type','amount',p_args->'expected'->'recurring'));
 END IF;
 PERFORM public.budget_assert_reconciled(m);
 PERFORM public.budget_assert_reconciled((value->>'budget_month_id')::bigint) FROM jsonb_array_elements(e->'future');
 RETURN public.get_funded_budget_month(month_key);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_override(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_resolution_facts(p_month text,p_category bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH dates AS (SELECT public.budget_month_start_from_key(p_month) AS start,timezone('Asia/Jerusalem',statement_timestamp())::date AS today),
  months AS (SELECT dates.*,bm.id FROM dates LEFT JOIN public.budget_months bm ON bm.month_start=dates.start),
  expenses AS (SELECT t.category_id,jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id) AS amounts FROM months m
    CROSS JOIN LATERAL public.budget_expense_sources(m.start,(m.start+interval '1 month - 1 day')::date) t GROUP BY t.category_id)
  SELECT jsonb_build_object('today',m.today::text,'current',to_char(m.today,'YYYY-MM'),
    'previous',to_char(m.today-interval '1 month','YYYY-MM'),'end_date',(m.start+interval '1 month - 1 day')::date::text,
    'closed',EXISTS(SELECT FROM public.budget_operations WHERE budget_month_id=m.id AND parent_operation_id IS NULL AND operation_type='month_close' AND reverses_operation_id IS NULL),
    'pending_override',EXISTS(SELECT FROM public.budget_month_overrides WHERE budget_month_id=m.id AND category_id=p_category),
    'unallocated',coalesce(f.unallocated,0)::numeric(18,2)::text,
    'savings',(SELECT balance_text FROM public.budget_savings_state),
    'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id::text,'budget',b.budget_id::text,
      'name',c.name,'icon',c.icon,'type',c.type,'active',c.is_active,'funded',b.final_funded_text,
      'lifecycle',b.lifecycle_state,'expenses',coalesce(e.amounts,'[]'::jsonb)) ORDER BY c.name,c.id)
      FROM public.categories c LEFT JOIN public.budget_category_state b ON b.budget_month_id=m.id AND b.category_id=c.id
      LEFT JOIN expenses e ON e.category_id=c.id WHERE b.budget_id IS NOT NULL OR c.id=p_category),'[]'::jsonb))
  FROM months m LEFT JOIN public.budget_month_funding_state f ON f.budget_month_id=m.id;
$$;
REVOKE ALL ON FUNCTION public.budget_resolution_facts(text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_resolution_facts(text,bigint) TO service_role;

CREATE FUNCTION public.persist_budget_expense_resolution(p_mode text,p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE month_key text=p_args->>'p_month'; d date=public.budget_month_start_from_key(month_key);
 category bigint=coalesce(p_args->>'p_category_id',p_args->>'p_destination_category_id')::bigint;
 fingerprint text=p_args->>'p_preview_fingerprint'; plan jsonb=p_args->'plan'; expected jsonb=p_args->'expected';
 reserve numeric=(p_args->>'reserve')::numeric; leg jsonb; m bigint; op bigint; b bigint;
 original public.budget_operations%ROWTYPE; action_id bigint; event_id bigint; life_id bigint; mv bigint; se bigint;
 amount numeric=coalesce(plan->>'requested_resolution',plan->>'requested_allocation')::numeric;
 result jsonb;
BEGIN
  LOCK TABLE public.transactions IN SHARE MODE;
  PERFORM pg_advisory_xact_lock(hashtext('finance_tracker_budget_savings'));
  LOCK TABLE public.budget_months IN SHARE ROW EXCLUSIVE MODE;
  SELECT id INTO m FROM public.budget_months WHERE month_start=d FOR UPDATE;
  PERFORM c.id FROM public.categories c WHERE c.id=category OR c.id IN
    (SELECT b.category_id FROM public.budgets b WHERE b.budget_month_id=m) ORDER BY c.id FOR SHARE;
  SELECT * INTO original FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF (original.operation_type,original.request_fingerprint,original.budget_month_id) IS DISTINCT FROM
      (p_mode||'_resolution',fingerprint,m) THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
    SELECT i.id INTO action_id FROM public.budget_operation_items i WHERE i.operation_id=original.id
      AND i.item_kind=CASE WHEN p_mode='deficit' THEN 'deficit_resolution' ELSE 'funding_action' END;
    result:=jsonb_build_object('action_id',action_id,'state',public.get_funded_budget_month(month_key));
    IF p_mode='unbudgeted' THEN SELECT i.id INTO event_id FROM public.budget_operation_items i
      WHERE i.operation_id=original.id AND i.item_kind='unbudgeted_resolution'; result:=result||jsonb_build_object('event_id',event_id); END IF;
    RETURN result;
  END IF;
  IF p_args->'historical'='true'::jsonb OR public.budget_resolution_facts(month_key,category) IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Resolution facts changed; refresh the preview' USING ERRCODE='40001'; END IF;
  IF m IS NULL THEN INSERT INTO public.budget_months(month_start) VALUES(d) RETURNING id INTO m; END IF;
  op:=public.budget_create_action_root(m,p_key,fingerprint,p_mode||'_resolution',(p_args->>'effective_date')::date,p_args->>'p_reason',NULL);
  b:=coalesce(plan->>'destination_budget_id',plan->>'budget_id')::bigint;
  IF p_mode='unbudgeted' THEN
    IF plan->>'resolution_mode'='created' THEN INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
      VALUES(category,month_key,0,m,0,'unbudgeted_resolution',op) RETURNING id INTO b; END IF;
    INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state) VALUES(op,b,'active') RETURNING id INTO life_id;
  END IF;
  IF amount>0 THEN
    INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_id,amount,funded_before,raw_actual_snapshot,deficit_before,deficit_after)
      VALUES(op,CASE WHEN p_mode='deficit' THEN 'deficit_resolution' ELSE 'funding_action' END,p_mode||'_resolution',m,b,amount,
        coalesce(plan->>'current_funded',plan->>'existing_funded')::numeric,coalesce(plan->>'actual',plan->>'raw_actual')::numeric,
        (plan->>'deficit')::numeric,(plan->>'remaining_deficit')::numeric) RETURNING id INTO action_id;
  END IF;
  IF reserve>0 THEN INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
     VALUES(op,reserve,'savings_withdrawal','Explicit Savings-funded '||p_mode||' resolution'); END IF;
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'selected_legs') LOOP
    INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
      VALUES(op,(leg->>'source_budget_id')::bigint,b,(leg->>'amount')::numeric) RETURNING id INTO mv;
    se:=NULL;
    IF leg->>'source_kind'='savings' THEN INSERT INTO public.budget_savings_entries(operation_id,category_id,amount_delta,entry_kind,destination_budget_month_id,destination_budget_id,movement_id)
      VALUES(op,category,-(leg->>'amount')::numeric,'withdrawal',m,b,mv) RETURNING id INTO se; END IF;
    INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,source_kind,source_budget_id,destination_budget_id,amount,
      funded_before,raw_actual_snapshot,source_capacity_snapshot,movement_id,savings_entry_id,linked_item_id)
      VALUES(op,'allocation_leg','apply',m,leg->>'source_kind',(leg->>'source_budget_id')::bigint,b,(leg->>'amount')::numeric,(leg->>'source_final_funded')::numeric,
      (leg->>'source_raw_actual')::numeric,(leg->>'source_capacity')::numeric,mv,se,action_id);
  END LOOP;
  IF p_mode='unbudgeted' THEN
    INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,category_id,destination_budget_id,resolution_mode,
      raw_actual_snapshot,funded_before,amount,funded_after,deficit_after,lifecycle_event_id,linked_item_id)
      VALUES(op,'unbudgeted_resolution','apply',m,category,b,plan->>'resolution_mode',(plan->>'raw_actual')::numeric,(plan->>'existing_funded')::numeric,
      amount,(plan->>'resulting_funded')::numeric,(plan->>'remaining_deficit')::numeric,life_id,action_id) RETURNING id INTO event_id;
  END IF;
  PERFORM public.budget_assert_reconciled(m);
  IF (SELECT balance FROM public.budget_savings_state)<0 THEN RAISE EXCEPTION 'Savings balance is negative' USING ERRCODE='23514'; END IF;
  result:=jsonb_build_object('action_id',action_id,'applied_amount',amount::numeric(18,2)::text,'remaining_deficit',plan->>'remaining_deficit','state',public.get_funded_budget_month(month_key));
  IF p_mode='unbudgeted' THEN result:=result||jsonb_build_object('event_id',event_id); END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_expense_resolution(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_resolution_reversal_facts(p_item bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('id',i.id::text,'kind',i.item_kind,'action',i.action_kind,'operation',i.operation_id::text,
   'reverses',i.reversed_item_id::text,'month',to_char(m.month_start,'YYYY-MM'),'amount',i.amount::text,
   'category',b.category_id::text,'budget',i.destination_budget_id::text,'linked',i.linked_item_id::text,
   'reversed',EXISTS(SELECT FROM public.budget_operation_items r WHERE r.reversed_item_id=i.id AND r.item_kind=i.item_kind),
   'state',public.budget_resolution_facts(to_char(m.month_start,'YYYY-MM'),b.category_id),
   'legs',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'kind',l.source_kind,'amount',l.amount::text,
      'source',v.source_budget_id::text,'destination',v.destination_budget_id::text) ORDER BY l.id)
     FROM public.budget_operation_items l JOIN public.budget_movements v ON v.id=l.movement_id
     WHERE l.item_kind='allocation_leg' AND l.linked_item_id=CASE WHEN i.item_kind='unbudgeted_resolution' THEN i.linked_item_id ELSE i.id END),'[]'::jsonb))
 FROM public.budget_operation_items i JOIN public.budget_months m ON m.id=i.budget_month_id
 LEFT JOIN public.budgets b ON b.id=i.destination_budget_id WHERE i.id=p_item;
$$;
REVOKE ALL ON FUNCTION public.budget_resolution_reversal_facts(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_resolution_reversal_facts(bigint) TO service_role;

CREATE FUNCTION public.persist_funding_action_reversal(p_request_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  p_action_id bigint=(p_args->>'p_action_id')::bigint; p_reason text=p_args->>'p_reason';
  v_original public.budget_operation_items%ROWTYPE; v_original_operation public.budget_operations%ROWTYPE;
  v_existing public.budget_operations%ROWTYPE; v_month public.budget_months%ROWTYPE;
  v_operation_id BIGINT; v_action_id BIGINT; v_fingerprint TEXT:='funding_action_reverse|'||coalesce(p_action_id::text,'');
  v_required_unallocated NUMERIC(18,2):=0; v_unallocated NUMERIC(18,2):=0;
  v_savings_total NUMERIC(18,2):=0; v_original_funding public.budget_funding_entries%ROWTYPE;
  v_destination_release NUMERIC(18,2):=0; v_destination_raw NUMERIC(18,2):=0;
  v_destination_effective NUMERIC(18,2):=0; v_destination_final NUMERIC(18,2):=0;
  v_movement_id BIGINT; v_savings_entry_id BIGINT; original_leg RECORD;
BEGIN
  SELECT * INTO v_original FROM public.budget_operation_items
  WHERE id=p_action_id AND item_kind IN('reallocation','deficit_resolution') AND reversed_item_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Funding action does not exist' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_original_operation FROM public.budget_operations WHERE id=v_original.operation_id;
  SELECT * INTO v_existing FROM public.budget_operations WHERE request_key=p_request_key;
  IF FOUND THEN
    IF v_existing.operation_type<>'funding_action_reversal' OR v_existing.request_fingerprint<>v_fingerprint THEN
      RAISE EXCEPTION 'request_key was already used for a different budget operation' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('action_id',(SELECT id FROM public.budget_operation_items
      WHERE operation_id=coalesce(v_existing.parent_operation_id,v_existing.id)
        AND reversed_item_id=p_action_id LIMIT 1),
      'state',public.get_funded_budget_month(to_char((SELECT month_start FROM public.budget_months
        WHERE id=v_original.budget_month_id),'YYYY-MM')));
  END IF;
  LOCK TABLE public.transactions IN SHARE MODE;
  PERFORM pg_advisory_xact_lock(hashtext('finance_tracker_budget_savings'));
  SELECT * INTO STRICT v_month FROM public.budget_months WHERE id=v_original.budget_month_id FOR UPDATE;
  PERFORM b.id FROM public.budgets b WHERE b.budget_month_id=v_month.id ORDER BY b.id FOR UPDATE;
  IF public.budget_resolution_reversal_facts(p_action_id) IS DISTINCT FROM p_args->'expected'
     OR p_args->'effect'='null'::jsonb THEN RAISE EXCEPTION 'Reversal facts changed' USING ERRCODE='40001'; END IF;
  v_savings_total:=(p_args->'effect'->>'reserve')::numeric;
  v_operation_id:=public.budget_create_action_root(v_original.budget_month_id,p_request_key,v_fingerprint,
    'funding_action_reversal',v_month.month_start,p_reason,v_original.operation_id);
  INSERT INTO public.budget_operation_items(
    operation_id,item_kind,action_kind,budget_month_id,destination_budget_id,amount,
    funded_before,raw_actual_snapshot,deficit_before,deficit_after,reversed_item_id
  ) VALUES(v_operation_id,v_original.item_kind,'reversal',v_original.budget_month_id,
    v_original.destination_budget_id,v_original.amount,v_original.funded_before,
    v_original.raw_actual_snapshot,v_original.deficit_before,v_original.deficit_after,p_action_id)
  RETURNING id INTO v_action_id;

  IF v_savings_total>0 THEN
    SELECT * INTO v_original_funding FROM public.budget_funding_entries
    WHERE operation_id=v_original.operation_id AND source_kind='savings_withdrawal';
    INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
    VALUES(v_operation_id,-v_savings_total,'savings_withdrawal',
      'Reverse Savings-funded deficit resolution',v_original_funding.id);
  END IF;
  FOR original_leg IN
    SELECT l.*,m.source_budget_id original_source,m.destination_budget_id original_destination
    FROM public.budget_operation_items l JOIN public.budget_movements m ON m.id=l.movement_id
    WHERE l.item_kind='allocation_leg' AND l.linked_item_id=p_action_id ORDER BY l.id
  LOOP
    INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
    VALUES(v_operation_id,original_leg.original_destination,original_leg.original_source,original_leg.amount)
    RETURNING id INTO v_movement_id;
    v_savings_entry_id:=NULL;
    IF original_leg.source_kind='savings' THEN
      INSERT INTO public.budget_savings_entries(operation_id,category_id,amount_delta,entry_kind,
        reverses_entry_id,destination_budget_month_id,destination_budget_id,movement_id)
      VALUES(v_operation_id,(SELECT category_id FROM public.budgets WHERE id=v_original.destination_budget_id),
        original_leg.amount,'withdrawal_reversal',original_leg.savings_entry_id,
        v_original.budget_month_id,v_original.destination_budget_id,v_movement_id)
      RETURNING id INTO v_savings_entry_id;
    END IF;
    INSERT INTO public.budget_operation_items(
      operation_id,item_kind,action_kind,budget_month_id,source_kind,source_budget_id,
      destination_budget_id,amount,funded_before,raw_actual_snapshot,source_capacity_snapshot,
      movement_id,savings_entry_id,linked_item_id,reversed_item_id
    ) VALUES(v_operation_id,'allocation_leg','reversal',v_original.budget_month_id,
      original_leg.source_kind,original_leg.source_budget_id,v_original.destination_budget_id,
      original_leg.amount,original_leg.funded_before,original_leg.raw_actual_snapshot,
      original_leg.source_capacity_snapshot,v_movement_id,v_savings_entry_id,v_action_id,original_leg.id);
  END LOOP;
  PERFORM public.budget_assert_reconciled(v_original.budget_month_id);
  IF (SELECT balance FROM public.budget_savings_state)<0 THEN
    RAISE EXCEPTION 'Savings ledger cannot have a negative balance' USING ERRCODE='23514';
  END IF;
  RETURN jsonb_build_object('action_id',v_action_id,
    'state',public.get_funded_budget_month(to_char(v_month.month_start,'YYYY-MM')));
END;
$$;
REVOKE ALL ON FUNCTION public.persist_funding_action_reversal(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.persist_unbudgeted_reversal(p_request_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  p_event_id bigint=(p_args->>'p_event_id')::bigint; p_reason text=p_args->>'p_reason';
  v_original public.budget_operation_items%ROWTYPE; v_existing public.budget_operations%ROWTYPE;
  v_month public.budget_months%ROWTYPE; v_operation_id BIGINT; v_action_id BIGINT;
  v_event_id BIGINT; v_fingerprint TEXT; v_current_final NUMERIC(18,2);
  v_current_raw NUMERIC(18,2); v_movement_id BIGINT; v_savings_entry_id BIGINT;
  v_lifecycle_id BIGINT; v_savings_total NUMERIC(18,2):=0;
  v_original_funding public.budget_funding_entries%ROWTYPE; original_leg RECORD;
BEGIN
  SELECT * INTO v_original FROM public.budget_operation_items
  WHERE id=p_event_id AND item_kind='unbudgeted_resolution' AND action_kind='apply'
    AND reversed_item_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unbudgeted resolution does not exist' USING ERRCODE='P0002'; END IF;
  v_fingerprint:='unbudgeted_resolution_reverse|'||p_event_id::text;
  SELECT * INTO v_existing FROM public.budget_operations WHERE request_key=p_request_key;
  IF FOUND THEN
    IF v_existing.operation_type<>'unbudgeted_resolution_reversal'
       OR v_existing.request_fingerprint<>v_fingerprint THEN
      RAISE EXCEPTION 'request_key was already used for a different budget operation' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object(
      'event_id',(SELECT id FROM public.budget_operation_items
        WHERE operation_id=coalesce(v_existing.parent_operation_id,v_existing.id)
          AND item_kind='unbudgeted_resolution' AND reversed_item_id=p_event_id LIMIT 1),
      'action_id',(SELECT id FROM public.budget_operation_items
        WHERE operation_id=coalesce(v_existing.parent_operation_id,v_existing.id)
          AND item_kind='funding_action' AND reversed_item_id=v_original.linked_item_id LIMIT 1),
      'state',public.get_funded_budget_month(to_char((SELECT month_start FROM public.budget_months
        WHERE id=v_original.budget_month_id),'YYYY-MM')));
  END IF;
  LOCK TABLE public.transactions IN SHARE MODE;
  PERFORM pg_advisory_xact_lock(hashtext('finance_tracker_budget_savings'));
  SELECT * INTO STRICT v_month FROM public.budget_months WHERE id=v_original.budget_month_id FOR UPDATE;
  PERFORM b.id FROM public.budgets b WHERE b.budget_month_id=v_month.id ORDER BY b.id FOR UPDATE;
  IF public.budget_resolution_reversal_facts(p_event_id) IS DISTINCT FROM p_args->'expected'
     OR p_args->'effect'='null'::jsonb THEN RAISE EXCEPTION 'Reversal facts changed' USING ERRCODE='40001'; END IF;
  v_savings_total:=(p_args->'effect'->>'reserve')::numeric;
  v_current_raw:=(p_args->'effect'->>'actual')::numeric; v_current_final:=(p_args->'effect'->>'funded')::numeric;
  v_operation_id:=public.budget_create_action_root(v_month.id,p_request_key,v_fingerprint,
    'unbudgeted_resolution_reversal',(p_args->'effect'->>'date')::date,
    p_reason,v_original.operation_id);
  IF v_original.linked_item_id IS NOT NULL THEN
    INSERT INTO public.budget_operation_items(
      operation_id,item_kind,action_kind,budget_month_id,destination_budget_id,amount,
      funded_before,raw_actual_snapshot,deficit_after,reversed_item_id
    ) VALUES(v_operation_id,'funding_action','reversal',v_month.id,v_original.destination_budget_id,
      v_original.amount,v_current_final,v_original.raw_actual_snapshot,NULL,v_original.linked_item_id)
    RETURNING id INTO v_action_id;

    IF v_savings_total>0 THEN
      SELECT * INTO v_original_funding FROM public.budget_funding_entries
      WHERE operation_id=v_original.operation_id AND source_kind='savings_withdrawal';
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
      VALUES(v_operation_id,-v_savings_total,'savings_withdrawal',
        'Reverse Savings-funded unbudgeted resolution',v_original_funding.id);
    END IF;
    FOR original_leg IN
      SELECT l.*,m.source_budget_id original_source,m.destination_budget_id original_destination
      FROM public.budget_operation_items l JOIN public.budget_movements m ON m.id=l.movement_id
      WHERE l.item_kind='allocation_leg' AND l.linked_item_id=v_original.linked_item_id ORDER BY l.id
    LOOP
      INSERT INTO public.budget_movements(operation_id,source_budget_id,destination_budget_id,amount)
      VALUES(v_operation_id,original_leg.original_destination,original_leg.original_source,original_leg.amount)
      RETURNING id INTO v_movement_id;
      v_savings_entry_id:=NULL;
      IF original_leg.source_kind='savings' THEN
        INSERT INTO public.budget_savings_entries(operation_id,category_id,amount_delta,entry_kind,
          reverses_entry_id,destination_budget_month_id,destination_budget_id,movement_id)
        VALUES(v_operation_id,v_original.category_id,original_leg.amount,'withdrawal_reversal',
          original_leg.savings_entry_id,v_month.id,v_original.destination_budget_id,v_movement_id)
        RETURNING id INTO v_savings_entry_id;
      END IF;
      INSERT INTO public.budget_operation_items(
        operation_id,item_kind,action_kind,budget_month_id,source_kind,source_budget_id,
        destination_budget_id,amount,funded_before,raw_actual_snapshot,source_capacity_snapshot,
        movement_id,savings_entry_id,linked_item_id,reversed_item_id
      ) VALUES(v_operation_id,'allocation_leg','reversal',v_month.id,original_leg.source_kind,
        original_leg.source_budget_id,v_original.destination_budget_id,original_leg.amount,
        original_leg.funded_before,original_leg.raw_actual_snapshot,original_leg.source_capacity_snapshot,
        v_movement_id,v_savings_entry_id,v_action_id,original_leg.id);
    END LOOP;
  END IF;
  INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state,actual_spent_snapshot)
  VALUES(v_operation_id,v_original.destination_budget_id,'inactive',(p_args->'effect'->>'retained')::numeric)
  RETURNING id INTO v_lifecycle_id;
  INSERT INTO public.budget_operation_items(
    operation_id,item_kind,action_kind,budget_month_id,category_id,destination_budget_id,
    resolution_mode,raw_actual_snapshot,funded_before,amount,funded_after,deficit_after,
    lifecycle_event_id,linked_item_id,reversed_item_id
  ) VALUES(v_operation_id,'unbudgeted_resolution','reversal',v_month.id,v_original.category_id,
    v_original.destination_budget_id,v_original.resolution_mode,v_current_raw,v_current_final,
    v_original.amount,(p_args->'effect'->>'after')::numeric,
    (p_args->'effect'->>'deficit_after')::numeric,v_lifecycle_id,v_action_id,p_event_id)
  RETURNING id INTO v_event_id;
  PERFORM public.budget_assert_reconciled(v_month.id);
  IF (SELECT balance FROM public.budget_savings_state)<0 THEN
    RAISE EXCEPTION 'Savings ledger cannot have a negative balance' USING ERRCODE='23514';
  END IF;
  RETURN jsonb_build_object('event_id',v_event_id,'action_id',v_action_id,
    'state',public.get_funded_budget_month(to_char(v_month.month_start,'YYYY-MM')));
END;
$$;
REVOKE ALL ON FUNCTION public.persist_unbudgeted_reversal(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_close_expense_groups(p_start date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('category',category_id::text,'month',month,'amounts',amounts)
   ORDER BY category_id NULLS FIRST,month),'[]'::jsonb) FROM (
   SELECT t.category_id,to_char(t.transaction_date,'YYYY-MM') AS month,jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id) AS amounts
   FROM public.budget_expense_sources(p_start,(p_start+interval '2 months - 1 day')::date)t GROUP BY 1,2) raw;
$$;
REVOKE ALL ON FUNCTION public.budget_close_expense_groups(date) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.budget_carry_actual_facts(p_start date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('category',category_id::text,'month',month,'amounts',amounts)
   ORDER BY category_id NULLS FIRST,month),'[]'::jsonb) FROM (
   SELECT t.category_id,to_char(t.transaction_date,'YYYY-MM') AS month,jsonb_agg(t.total_amount::text ORDER BY t.id) AS amounts
   FROM public.budget_actual_transactions(p_start,(p_start+interval '2 months - 1 day')::date)t GROUP BY 1,2) raw;
$$;
REVOKE ALL ON FUNCTION public.budget_carry_actual_facts(date) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.budget_current_carry_actual_facts() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.budget_carry_actual_facts((date_trunc('month',timezone('Asia/Jerusalem',statement_timestamp()))-interval '1 month')::date);
$$;
REVOKE ALL ON FUNCTION public.budget_current_carry_actual_facts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_current_carry_actual_facts() TO service_role;

CREATE FUNCTION public.budget_close_facts(p_source_month text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH src AS (SELECT public.budget_month_start_from_key(p_source_month) AS start),
 dates AS (SELECT start,(start+interval '1 month')::date AS next_start,timezone('Asia/Jerusalem',statement_timestamp())::date AS today FROM src),
 months AS (SELECT d.*,a.id AS src,b.id AS dst FROM dates d LEFT JOIN public.budget_months a ON a.month_start=d.start LEFT JOIN public.budget_months b ON b.month_start=d.next_start)
 SELECT jsonb_build_object('source',p_source_month,'destination',to_char(m.next_start,'YYYY-MM'),'today',m.today::text,'current',to_char(m.today,'YYYY-MM'),
  'source_id',m.src::text,'destination_id',m.dst::text,'source_available',coalesce(sf.available,0)::numeric(18,2)::text,'source_free',coalesce(sf.unallocated,0)::numeric(18,2)::text,
  'destination_available',coalesce(df.available,0)::numeric(18,2)::text,'destination_free',coalesce(df.unallocated,0)::numeric(18,2)::text,
  'savings',(SELECT balance_text FROM public.budget_savings_state),'initialized',EXISTS(SELECT FROM public.budget_operations WHERE budget_month_id=m.dst AND operation_type='month_initialization'),
  'actuals',public.budget_close_expense_groups(m.start),'receipt_precision',public.budget_carry_actual_facts(m.start),
  'closes',public.budget_close_history_facts(m.src),
  'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id::text,'name',c.name,'icon',c.icon,'type',c.type,'active',c.is_active,'role',c.savings_role,
    'policy',p.policy,'account',CASE WHEN sa.id IS NOT NULL THEN jsonb_build_object('id',sa.id::text,'name',sa.name,'status',sa.status,'revision',sa.revision::text,'tracking_start_date',sa.tracking_start_date) END,
    'src',s.budget_id::text,'dst',b.budget_id::text,'src_status',s.lifecycle_state,'dst_status',b.lifecycle_state,'src_funded',s.final_funded_text,
    'dst_funded',b.final_funded_text,'override',mo.category_id IS NOT NULL,'recurring',rd.category_id IS NOT NULL,
    'applied',EXISTS(SELECT FROM public.budget_operation_items i WHERE i.item_kind='carryover' AND i.category_id IS NOT NULL AND i.source_budget_id=s.budget_id
      AND i.reversed_item_id IS NULL AND NOT EXISTS(SELECT FROM public.budget_operation_items r WHERE r.item_kind='carryover' AND r.reversed_item_id=i.id)),
    'disposed',EXISTS(SELECT FROM public.budget_operation_items i WHERE i.item_kind='unused_disposition' AND i.source_budget_id=s.budget_id AND i.action_kind='apply'
      AND i.reversed_item_id IS NULL AND NOT EXISTS(SELECT FROM public.budget_operation_items r WHERE r.item_kind='unused_disposition' AND r.reversed_item_id=i.id)))
    ORDER BY c.name,c.id) FROM public.categories c LEFT JOIN public.budget_category_state s ON s.budget_month_id=m.src AND s.category_id=c.id
    LEFT JOIN public.budget_category_state b ON b.budget_month_id=m.dst AND b.category_id=c.id
    LEFT JOIN public.budget_unused_balance_policies p ON p.category_id=c.id LEFT JOIN public.savings_accounts sa ON sa.id=p.savings_account_id
    LEFT JOIN public.budget_month_overrides mo ON mo.budget_month_id=m.dst AND mo.category_id=c.id LEFT JOIN public.budget_recurring_defaults rd ON rd.category_id=c.id
    WHERE s.budget_id IS NOT NULL OR p.category_id IS NOT NULL),'[]'::jsonb))
 FROM months m LEFT JOIN public.budget_month_funding_state sf ON sf.budget_month_id=m.src LEFT JOIN public.budget_month_funding_state df ON df.budget_month_id=m.dst;
$$;
REVOKE ALL ON FUNCTION public.budget_close_facts(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_close_facts(text) TO service_role;

CREATE FUNCTION public.budget_savings_transfer_facts(p_month text,p_category bigint,p_account bigint,p_payment bigint,p_date date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  WITH dates AS (SELECT public.budget_month_start_from_key(p_month) AS start)
  SELECT jsonb_build_object('account',to_jsonb(a)::text,'category',to_jsonb(c)::text,'payment_source',to_jsonb(ps)::text,'budget',to_jsonb(b)::text,'policy',to_jsonb(pol)::text,
    'account_name',a.name,'account_status',a.status,'tracking',a.tracking_start_date,'revision',a.revision::text,'payment_name',ps.name,'payment_active',ps.is_active,
    'deposit_category',(SELECT id::text FROM public.categories WHERE savings_role='deposit' AND is_active),
    'balance',summary.current_balance,'category_name',c.name,'category_type',c.type,'category_active',c.is_active,'role',c.savings_role,
    'budget_id',b.budget_id::text,'month_id',b.budget_month_id::text,'funded',b.final_funded_text,'lifecycle',b.lifecycle_state,
    'close',public.budget_close_facts(p_month),
    'touched',EXISTS(SELECT FROM public.budget_operation_items i WHERE i.budget_month_id=m.id AND i.item_kind IN ('carryover','unused_disposition')),
    'cash_closed',EXISTS(SELECT FROM public.budget_operations o JOIN public.budget_months bm ON bm.id=o.budget_month_id
        WHERE bm.month_start IN (d.start,date_trunc('month',p_date)::date) AND o.operation_type='month_close'),
    'cash', (SELECT md5(coalesce(jsonb_agg((CASE WHEN t.bank_movement IS NULL THEN to_jsonb(t)-'bank_movement' ELSE to_jsonb(t) END) ORDER BY t.id),'[]')::text)
      FROM public.transactions t WHERE t.transaction_date>=d.start AND t.transaction_date<(d.start+interval '1 month')))
  FROM dates d LEFT JOIN public.budget_months m ON m.month_start=d.start LEFT JOIN public.categories c ON c.id=p_category
   LEFT JOIN public.budget_category_state b ON b.budget_month_id=m.id AND b.category_id=c.id
   LEFT JOIN public.savings_accounts a ON a.id=p_account LEFT JOIN public.savings_account_summary summary ON summary.account_id=a.id
   LEFT JOIN public.payment_sources ps ON ps.id=p_payment LEFT JOIN public.budget_unused_balance_policies pol ON pol.category_id=p_category;
$$;
REVOKE ALL ON FUNCTION public.budget_savings_transfer_facts(text,bigint,bigint,bigint,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_savings_transfer_facts(text,bigint,bigint,bigint,date) TO service_role;

CREATE FUNCTION public.lock_budget_close_facts() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN
  LOCK TABLE public.transactions,public.budget_unused_balance_policies IN SHARE ROW EXCLUSIVE MODE;
  PERFORM pg_advisory_xact_lock(hashtext('finance_tracker_budget_savings'));
  LOCK TABLE public.budget_months,public.budgets IN SHARE ROW EXCLUSIVE MODE;
  PERFORM id FROM public.budget_months ORDER BY id FOR UPDATE;
  PERFORM id FROM public.budgets ORDER BY id FOR UPDATE;
  PERFORM id FROM public.categories ORDER BY id FOR UPDATE;
  PERFORM id FROM public.payment_sources ORDER BY id FOR UPDATE;
  PERFORM id FROM public.savings_accounts ORDER BY id FOR UPDATE;
END; $$;
REVOKE ALL ON FUNCTION public.lock_budget_close_facts() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_savings_reversal_facts(p_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('header',jsonb_build_object('operation_id',o.id::text,'source_month',to_char(m.month_start,'YYYY-MM'),
  'category_id',i.category_id::text,'category_name',c.name,'account_id',a.id::text,'account_name',a.name,'amount',e.amount::text,
  'cash_date',e.effective_date,'transaction_id',t.id::text),'records',jsonb_build_object('operation',to_jsonb(o)::text,'item',to_jsonb(i)::text,
  'entry',to_jsonb(e)::text,'account',to_jsonb(a)::text,'cash',(CASE WHEN t.bank_movement IS NULL THEN to_jsonb(t)-'bank_movement' ELSE to_jsonb(t) END)::text,
  'source',to_jsonb(cs)::text),'parent',o.parent_operation_id::text,'reversed',e.reversed_by_entry_id::text,'voided',t.voided_at,
  'current',to_char(timezone('Asia/Jerusalem',statement_timestamp()),'YYYY-MM'),
  'previous',to_char(timezone('Asia/Jerusalem',statement_timestamp())-interval '1 month','YYYY-MM'),
  'active',cs.lifecycle_state='active','close',EXISTS(SELECT FROM public.budget_operations op JOIN public.budget_months bm ON bm.id=op.budget_month_id
    WHERE bm.month_start IN (m.month_start,date_trunc('month',t.transaction_date)::date) AND op.operation_type='month_close'),
  'transfer',EXISTS(SELECT FROM public.budget_operation_items bi JOIN public.budget_months bm ON bm.id=bi.budget_month_id
    WHERE bm.month_start IN (m.month_start,date_trunc('month',t.transaction_date)::date) AND bi.item_kind IN ('carryover','unused_disposition')))
 FROM public.budget_operations o JOIN public.budget_operation_items i ON i.source_operation_id=o.id AND i.item_kind='savings_transfer' AND i.action_kind='apply'
 JOIN public.savings_entries e ON e.id=i.savings_event_id JOIN public.savings_accounts a ON a.id=e.account_id
 JOIN public.transactions t ON t.id=e.transaction_id JOIN public.budget_months m ON m.id=o.budget_month_id
 LEFT JOIN public.categories c ON c.id=i.category_id LEFT JOIN public.budget_category_state cs ON cs.budget_id=i.source_budget_id WHERE o.id=p_id;
$$;
REVOKE ALL ON FUNCTION public.budget_savings_reversal_facts(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_savings_reversal_facts(bigint) TO service_role;

CREATE FUNCTION public.persist_savings_surplus_reversal(p_request_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE o public.budget_operations%ROWTYPE; i public.budget_operation_items%ROWTYPE;
 e public.savings_entries%ROWTYPE; a public.savings_accounts%ROWTYPE; t public.transactions%ROWTYPE; m public.budget_months%ROWTYPE;
 root_id BIGINT; posting_id BIGINT; funding_id BIGINT; movement_id BIGINT; cash_month_id BIGINT; cash_id INTEGER; entry_id BIGINT; ledger_key UUID; result JSONB; blocked BOOLEAN; fp TEXT;
BEGIN
 PERFORM public.lock_budget_close_facts();
 SELECT * INTO o FROM public.budget_operations WHERE request_key=p_request_key;
 IF FOUND THEN
   IF o.operation_type<>'savings_account_transfer_reversal' OR o.request_fingerprint IS DISTINCT FROM p_args->>'fingerprint' THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
   RETURN jsonb_build_object('reversal_operation_id',o.id::text,'replayed',true);
 END IF;
 IF p_args->'historical'='true'::jsonb OR public.budget_savings_reversal_facts((p_args->>'p_operation_id')::bigint) IS DISTINCT FROM p_args->'expected' THEN
   RAISE EXCEPTION 'Savings reversal facts changed' USING ERRCODE='40001'; END IF;
 result:=p_args->'result';
  SELECT * INTO o FROM public.budget_operations WHERE id=(p_args->>'p_operation_id')::bigint;
  SELECT * INTO i FROM public.budget_operation_items WHERE source_operation_id=o.id AND item_kind='savings_transfer' AND action_kind='apply';
  SELECT * INTO e FROM public.savings_entries WHERE id=i.savings_event_id;
  SELECT * INTO a FROM public.savings_accounts WHERE id=e.account_id;
  SELECT * INTO t FROM public.transactions WHERE id=e.transaction_id;
  SELECT * INTO m FROM public.budget_months WHERE id=o.budget_month_id;
  root_id=public.budget_create_action_root(o.budget_month_id,p_request_key,p_args->>'fingerprint','savings_account_transfer_reversal',m.month_start,p_args->>'p_reason',o.id);
  ledger_key=public.budget_derived_request_key(p_request_key,'savings-surplus-event');
  INSERT INTO public.savings_entries(account_id,command_id,command_index,command_kind,command_fingerprint,event_kind,entry_action,amount,effective_date,source_kind,transaction_id,cash_movement_type,cash_category_id,cash_payment_source_id,cash_charge_date,reverses_entry_id,reason)
   VALUES(e.account_id,ledger_key,0,'reverse_savings_surplus',p_args->>'fingerprint','deposit','reverse',e.amount,e.effective_date,'budget_surplus',e.transaction_id,e.cash_movement_type,e.cash_category_id,e.cash_payment_source_id,e.cash_charge_date,e.id,p_args->>'p_reason') RETURNING id INTO entry_id;
  UPDATE public.savings_entries SET reversed_by_entry_id=entry_id WHERE id=e.id;
  INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id) VALUES(root_id,e.amount,'savings_transfer','ביטול העברת עודף לחיסכון',i.source_funding_entry_id) RETURNING id INTO funding_id;
  INSERT INTO public.budget_movements(operation_id,destination_budget_id,amount) VALUES(root_id,i.source_budget_id,e.amount) RETURNING id INTO movement_id;
  INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,source_budget_id,source_operation_id,source_funding_entry_id,source_movement_id,savings_event_id,amount,raw_actual_snapshot,funded_before,reversed_item_id)
   VALUES(root_id,'savings_transfer','reversal',o.budget_month_id,i.destination_budget_month_id,i.category_id,i.source_budget_id,root_id,funding_id,movement_id,entry_id,e.amount,i.raw_actual_snapshot,i.funded_before,i.id);
  UPDATE public.transactions SET voided_at=now(),void_request_key=public.budget_derived_request_key(p_request_key,'savings-void-'||t.id),void_fingerprint=p_args->>'fingerprint',void_reason=p_args->>'p_reason' WHERE id=t.id;
  UPDATE public.savings_accounts SET revision=revision+1 WHERE id=a.id;
  PERFORM public.savings_assert_account(a.id);PERFORM public.budget_assert_reconciled(o.budget_month_id);
  RETURN result||jsonb_build_object('reversal_operation_id',root_id::text,'affected_account_ids',jsonb_build_array(a.id::text),'affected_transaction_ids',jsonb_build_array(t.id::text),'affected_months',jsonb_build_array(to_char(m.month_start,'YYYY-MM'),to_char(e.effective_date,'YYYY-MM')));
END $$;
REVOKE ALL ON FUNCTION public.persist_savings_surplus_reversal(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.persist_savings_surplus_post(p_request_key uuid,p_command jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE mode TEXT=p_command->>'mode'; v JSONB=p_command->'preview'; o public.budget_operations%ROWTYPE; i public.budget_operation_items%ROWTYPE;
 e public.savings_entries%ROWTYPE; a public.savings_accounts%ROWTYPE; t public.transactions%ROWTYPE; m public.budget_months%ROWTYPE;
 root_id BIGINT; posting_id BIGINT; funding_id BIGINT; movement_id BIGINT; cash_month_id BIGINT; cash_id INTEGER; entry_id BIGINT; ledger_key UUID; result JSONB; blocked BOOLEAN; fp TEXT;
BEGIN
 root_id=(p_command->>'root_id')::bigint;
 IF root_id IS NULL THEN
  root_id=public.budget_create_action_root((v->>'source_month_id')::bigint,p_request_key,p_command->>'request_fingerprint','savings_account_transfer',public.budget_month_start_from_key(v->>'source_month'),'העברת עודף ממומן לחיסכון',NULL);posting_id=root_id;
 ELSE
  INSERT INTO public.budget_operations(budget_month_id,parent_operation_id,request_key,request_fingerprint,operation_type,effective_date,reason)
   VALUES((v->>'source_month_id')::bigint,root_id,p_request_key,p_command->>'request_fingerprint','savings_account_transfer',public.budget_month_start_from_key(v->>'source_month'),'סגירת חודש: הפקדה לחיסכון') RETURNING id INTO posting_id;
 END IF;
 INSERT INTO public.budget_months(month_start) VALUES(date_trunc('month',(v->>'cash_date')::date)::date) ON CONFLICT DO NOTHING;
 SELECT id INTO cash_month_id FROM public.budget_months WHERE month_start=date_trunc('month',(v->>'cash_date')::date)::date;
 INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label) VALUES(posting_id,-(v->>'amount')::numeric,'savings_transfer','עודף ממומן לחשבון '||(v->>'account_name')) RETURNING id INTO funding_id;
 INSERT INTO public.budget_movements(operation_id,source_budget_id,amount) VALUES(posting_id,(v->>'source_budget_id')::bigint,(v->>'amount')::numeric) RETURNING id INTO movement_id;
 INSERT INTO public.transactions(description,movement_type,total_amount,transaction_date,charge_date,category_id,payment_source_id,currency)
  VALUES('העברת עודף: '||(v->>'category_name')||' → '||(v->>'account_name'),'expense',(v->>'amount')::numeric,(v->>'cash_date')::date,(v->>'cash_date')::date,(v->>'deposit_category_id')::bigint,(v->>'payment_source_id')::bigint,'ILS') RETURNING id INTO cash_id;
 ledger_key=public.budget_derived_request_key(p_request_key,'savings-surplus-event');
 INSERT INTO public.savings_entries(account_id,command_id,command_index,command_kind,command_fingerprint,event_kind,amount,effective_date,source_kind,transaction_id,cash_movement_type,cash_category_id,cash_payment_source_id,cash_charge_date)
  VALUES((v->>'account_id')::bigint,ledger_key,0,'apply_savings_surplus',p_command->>'request_fingerprint','deposit',(v->>'amount')::numeric,(v->>'cash_date')::date,'budget_surplus',cash_id,'expense',(v->>'deposit_category_id')::bigint,(v->>'payment_source_id')::bigint,(v->>'cash_date')::date) RETURNING id INTO entry_id;
 INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,source_budget_id,source_operation_id,source_funding_entry_id,source_movement_id,savings_event_id,amount,raw_actual_snapshot,funded_before)
 VALUES(root_id,'savings_transfer','apply',(v->>'source_month_id')::bigint,cash_month_id,(v->>'category_id')::bigint,(v->>'source_budget_id')::bigint,posting_id,funding_id,movement_id,entry_id,(v->>'amount')::numeric,(v->>'raw_actual')::numeric,(v->>'funded_before')::numeric);
 UPDATE public.savings_accounts SET revision=revision+1 WHERE id=(v->>'account_id')::bigint;
 PERFORM public.savings_assert_account((v->>'account_id')::bigint);PERFORM public.budget_assert_reconciled((v->>'source_month_id')::bigint);
 RETURN jsonb_build_object('operation_id',posting_id::text,'entry_id',entry_id::text,'transaction_id',cash_id::text,'affected_account_ids',jsonb_build_array(v->>'account_id'),'affected_transaction_ids',jsonb_build_array(cash_id::text),'affected_months',jsonb_build_array(v->>'source_month',to_char((v->>'cash_date')::date,'YYYY-MM')));
END $$;
REVOKE ALL ON FUNCTION public.persist_savings_surplus_post(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.persist_budget_savings_transfer(p_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE c jsonb=p_args->'p_command'; old public.budget_operations%ROWTYPE;
BEGIN
  PERFORM public.lock_budget_close_facts();
  SELECT * INTO old FROM public.budget_operations WHERE request_key=p_key;
  IF FOUND THEN
    IF old.operation_type<>'savings_account_transfer' OR old.request_fingerprint<>p_args->>'fingerprint' THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('operation_id',old.id::text,'replayed',true,'affected_months',jsonb_build_array(c->>'source_month'),'affected_account_ids',jsonb_build_array(c->>'account_id'));
  END IF;
  IF p_args->'historical'='true'::jsonb OR public.budget_savings_transfer_facts(c->>'source_month',(c->>'category_id')::bigint,(c->>'account_id')::bigint,
    (c->>'payment_source_id')::bigint,(c->>'cash_date')::date) IS DISTINCT FROM p_args->'expected' THEN RAISE EXCEPTION 'Savings transfer facts changed' USING ERRCODE='40001'; END IF;
  RETURN public.persist_savings_surplus_post(p_key,jsonb_build_object('mode','post_locked','preview',p_args->'preview','request_fingerprint',p_args->>'fingerprint'));
END; $$;
REVOKE ALL ON FUNCTION public.persist_budget_savings_transfer(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.persist_budget_carryover(p_request_key uuid,p_args jsonb,p_parent bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p_destination_month text=p_args->>'p_destination_month'; p_reason text=p_args->>'p_reason';
  v_destination_start DATE:=public.budget_month_start_from_key(p_destination_month);
  v_source_start DATE:=(v_destination_start-interval '1 month')::date;
  v_current_start DATE:=date_trunc('month',timezone('Asia/Jerusalem',statement_timestamp()))::date;
  v_source_month_id BIGINT; v_destination_month_id BIGINT; v_root_id BIGINT;
  v_existing public.budget_operations%ROWTYPE; v_preview JSONB; v_fingerprint TEXT;
  v_source_operation_id BIGINT; v_destination_operation_id BIGINT; v_destination_budget_id BIGINT;
  v_source_movement_id BIGINT; v_destination_movement_id BIGINT;
  v_source_funding_id BIGINT; v_destination_funding_id BIGINT; v_lifecycle_id BIGINT;
  candidate RECORD;
BEGIN
  PERFORM public.lock_budget_close_facts();
  v_fingerprint:=p_args->>'fingerprint'; v_preview:=p_args->'plan';
  SELECT id INTO v_source_month_id FROM public.budget_months WHERE month_start=v_source_start;
  IF p_parent IS NULL THEN
    SELECT * INTO v_existing FROM public.budget_operations WHERE request_key=p_request_key;
    IF FOUND THEN
      IF v_existing.operation_type<>'carryover_out' OR v_existing.request_fingerprint<>v_fingerprint THEN RAISE EXCEPTION 'Request key conflict' USING ERRCODE='23505'; END IF;
      RETURN jsonb_build_object('source',public.get_funded_budget_month(to_char(v_source_start,'YYYY-MM')),'destination',public.get_funded_budget_month(p_destination_month));
    END IF;
    IF p_args->'historical'='true'::jsonb OR public.budget_close_facts(to_char(v_source_start,'YYYY-MM')) IS DISTINCT FROM p_args->'expected' THEN
      RAISE EXCEPTION 'CARRYOVER_PREVIEW_STALE: refresh before confirming' USING ERRCODE='40001'; END IF;
  END IF;
  INSERT INTO public.budget_months(month_start) VALUES(v_destination_start) ON CONFLICT DO NOTHING;
  SELECT id INTO v_destination_month_id FROM public.budget_months WHERE month_start=v_destination_start;
  v_root_id:=p_parent;
  IF v_root_id IS NULL THEN v_root_id:=public.budget_create_action_root(v_source_month_id,p_request_key,v_fingerprint,'carryover_out',v_source_start,p_reason,NULL); END IF;
  INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id)
  VALUES(v_root_id,'carryover','apply',v_source_month_id,v_destination_month_id);
  FOR candidate IN SELECT item FROM jsonb_array_elements(v_preview->'ready_categories') captured(item)
    ORDER BY (item->>'category_id')::bigint
  LOOP
    INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
    VALUES(v_root_id,v_source_month_id,public.budget_derived_request_key(p_request_key,'source|'||(candidate.item->>'category_id')),
      'carryover_out|'||v_root_id||'|'||(candidate.item->>'category_id')||'|'||(candidate.item->>'amount'),
      'carryover_out',v_source_start,p_reason) RETURNING id INTO v_source_operation_id;
    INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
    VALUES(v_source_operation_id,-(candidate.item->>'amount')::numeric(18,2),'carryover_transfer',
      'Carryover to '||p_destination_month) RETURNING id INTO v_source_funding_id;
    INSERT INTO public.budget_movements(operation_id,source_budget_id,amount)
    VALUES(v_source_operation_id,(candidate.item->>'source_budget_id')::bigint,
      (candidate.item->>'amount')::numeric(18,2)) RETURNING id INTO v_source_movement_id;
    INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
    VALUES(v_root_id,v_destination_month_id,public.budget_derived_request_key(p_request_key,'destination|'||(candidate.item->>'category_id')),
      'carryover_in|'||v_root_id||'|'||(candidate.item->>'category_id')||'|'||(candidate.item->>'amount'),
      'carryover_in',v_destination_start,p_reason) RETURNING id INTO v_destination_operation_id;
    v_lifecycle_id:=NULL;
    IF candidate.item->>'destination_budget_id' IS NULL THEN
      INSERT INTO public.budgets(category_id,month,amount,budget_month_id,starting_amount,starting_kind,created_by_operation_id)
      VALUES((candidate.item->>'category_id')::bigint,p_destination_month,0,v_destination_month_id,0,
        'carryover_only',v_destination_operation_id) RETURNING id INTO v_destination_budget_id;
      INSERT INTO public.budget_lifecycle_events(operation_id,budget_id,state)
      VALUES(v_destination_operation_id,v_destination_budget_id,'active') RETURNING id INTO v_lifecycle_id;
    ELSE v_destination_budget_id:=(candidate.item->>'destination_budget_id')::bigint; END IF;
    INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
    VALUES(v_destination_operation_id,(candidate.item->>'amount')::numeric(18,2),'carryover_transfer',
      'Carryover from '||to_char(v_source_start,'YYYY-MM')) RETURNING id INTO v_destination_funding_id;
    INSERT INTO public.budget_movements(operation_id,destination_budget_id,amount)
    VALUES(v_destination_operation_id,v_destination_budget_id,(candidate.item->>'amount')::numeric(18,2))
    RETURNING id INTO v_destination_movement_id;
    INSERT INTO public.budget_operation_items(
      operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,
      source_budget_id,destination_budget_id,source_operation_id,destination_operation_id,
      amount,raw_actual_snapshot,funded_before,source_movement_id,destination_movement_id,
      source_funding_entry_id,destination_funding_entry_id,lifecycle_event_id
    ) VALUES(v_root_id,'carryover','apply',v_source_month_id,v_destination_month_id,
      (candidate.item->>'category_id')::bigint,(candidate.item->>'source_budget_id')::bigint,
      v_destination_budget_id,v_source_operation_id,v_destination_operation_id,
      (candidate.item->>'amount')::numeric(18,2),(candidate.item->>'source_raw_actual_spent')::numeric(18,2),
      (candidate.item->>'source_final_funded')::numeric(18,2),v_source_movement_id,v_destination_movement_id,
      v_source_funding_id,v_destination_funding_id,v_lifecycle_id);
  END LOOP;
  PERFORM public.budget_assert_reconciled(v_source_month_id);
  PERFORM public.budget_assert_reconciled(v_destination_month_id);
  RETURN jsonb_build_object('source',public.get_funded_budget_month(to_char(v_source_start,'YYYY-MM')),
    'destination',public.get_funded_budget_month(p_destination_month));
END; $$;
REVOKE ALL ON FUNCTION public.persist_budget_carryover(uuid,jsonb,bigint) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.persist_budget_disposition(p_request_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p_source_month text=p_args->>'p_source_month'; p_reason text=p_args->>'p_reason'; p_preview_fingerprint text=p_args->>'p_preview_fingerprint'; x jsonb;
  v_source_start DATE:=public.budget_month_start_from_key(p_source_month);
  v_destination_start DATE:=(v_source_start+interval '1 month')::date;
  v_current_start DATE:=date_trunc('month',timezone('Asia/Jerusalem',statement_timestamp()))::date;
  v_source_month_id BIGINT; v_destination_month_id BIGINT; v_batch_id BIGINT;
  v_existing public.budget_operations%ROWTYPE; v_preview JSONB;
  v_expected TEXT:='month_disposition_apply|'||p_source_month||'|'||coalesce(p_preview_fingerprint,'');
  v_carry_preview JSONB; v_carry_request UUID; v_source_operation_id BIGINT;
  v_destination_operation_id BIGINT; v_carry_item_id BIGINT; v_destination_budget_id BIGINT;
  v_savings_entry_id BIGINT; candidate RECORD; confirmation JSONB; captured JSONB; prepared JSONB='[]';
BEGIN
  PERFORM public.lock_budget_close_facts();
  v_expected:=p_args->>'fingerprint'; v_preview:=p_args->'plan';
  SELECT * INTO v_existing FROM public.budget_operations
  WHERE request_key=p_request_key AND parent_operation_id IS NULL;
  IF FOUND THEN
    IF v_existing.operation_type<>'month_close' OR v_existing.request_fingerprint<>v_expected THEN
      RAISE EXCEPTION 'request_key was already used for a different month disposition request' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('source',public.get_funded_budget_month(p_source_month),
      'destination',public.get_funded_budget_month(to_char(v_destination_start,'YYYY-MM')),
      'savings',jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state)),
      'batch_id',v_existing.id);
  END IF;

  IF p_args->'historical'='true'::jsonb OR public.budget_close_facts(p_source_month) IS DISTINCT FROM p_args->'expected' THEN
    RAISE EXCEPTION 'MONTH_DISPOSITION_PREVIEW_STALE: refresh before confirming' USING ERRCODE='40001'; END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(p_args->'cash') LOOP
    captured:=x->'preview';
    IF public.budget_savings_transfer_facts(p_source_month,(captured->>'category_id')::bigint,(captured->>'account_id')::bigint,(captured->>'payment_source_id')::bigint,
      (captured->>'cash_date')::date) IS DISTINCT FROM x->'facts' THEN RAISE EXCEPTION 'Savings confirmation changed' USING ERRCODE='40001'; END IF;
    prepared:=prepared||jsonb_build_array(captured);
  END LOOP;
  SELECT id INTO STRICT v_source_month_id FROM public.budget_months WHERE month_start=v_source_start;
  INSERT INTO public.budget_months(month_start) VALUES(v_destination_start) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT v_destination_month_id FROM public.budget_months WHERE month_start=v_destination_start;
  v_batch_id:=public.budget_create_action_root(v_source_month_id,p_request_key,v_expected,
    'month_close',v_source_start,p_reason,NULL);
  INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id)
  VALUES(v_batch_id,'month_close','apply',v_source_month_id,v_destination_month_id);
  IF (v_preview->>'carry_forward_total')::numeric>0 THEN
    v_carry_request:=public.budget_derived_request_key(p_request_key,'carry-forward-batch');
    PERFORM public.persist_budget_carryover(v_carry_request,jsonb_build_object('p_destination_month',to_char(v_destination_start,'YYYY-MM'),
      'p_reason',coalesce(p_reason,'Month close: carry forward'),'plan',p_args->'carry'),v_batch_id);
  END IF;
  FOR candidate IN SELECT item FROM jsonb_array_elements(v_preview->'categories') captured(item)
    WHERE item->>'status'='ready' ORDER BY (item->>'category_id')::bigint
  LOOP
    v_source_operation_id:=NULL; v_destination_operation_id:=NULL;
    v_savings_entry_id:=NULL; v_carry_item_id:=NULL; v_destination_budget_id:=NULL;
    IF candidate.item->>'policy'='savings_account' THEN
      SELECT row_data INTO STRICT captured FROM jsonb_array_elements(prepared) AS confirmations(row_data) WHERE row_data->>'category_id'=candidate.item->>'category_id';
      PERFORM public.persist_savings_surplus_post(public.budget_derived_request_key(p_request_key,'named-savings|'||(candidate.item->>'category_id')),
        jsonb_build_object('mode','post_locked','root_id',v_batch_id::text,'preview',captured,'request_fingerprint',v_expected));
      CONTINUE;
    END IF;
    IF candidate.item->>'policy'='carry_forward' THEN
      SELECT id,source_operation_id,destination_operation_id,destination_budget_id
      INTO v_carry_item_id,v_source_operation_id,v_destination_operation_id,v_destination_budget_id
      FROM public.budget_operation_items
      WHERE operation_id=v_batch_id AND item_kind='carryover' AND category_id IS NOT NULL
        AND source_budget_id=(candidate.item->>'source_budget_id')::bigint AND reversed_item_id IS NULL;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Carry-forward orchestration did not create the captured transfer' USING ERRCODE='23514';
      END IF;
    ELSIF candidate.item->>'policy'='return_to_unallocated' THEN
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      VALUES(v_batch_id,v_source_month_id,public.budget_derived_request_key(p_request_key,'return-source|'||(candidate.item->>'category_id')),
        'unused_return_out|'||v_batch_id||'|'||(candidate.item->>'category_id')||'|'||(candidate.item->>'eligible_unused'),
        'unused_return_out',v_source_start,p_reason) RETURNING id INTO v_source_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      VALUES(v_source_operation_id,-(candidate.item->>'eligible_unused')::numeric,'unused_disposition_transfer',
        'Return unused funding to '||to_char(v_destination_start,'YYYY-MM'));
      INSERT INTO public.budget_movements(operation_id,source_budget_id,amount)
      VALUES(v_source_operation_id,(candidate.item->>'source_budget_id')::bigint,
        (candidate.item->>'eligible_unused')::numeric);
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      VALUES(v_batch_id,v_destination_month_id,public.budget_derived_request_key(p_request_key,'return-destination|'||(candidate.item->>'category_id')),
        'unused_return_in|'||v_batch_id||'|'||(candidate.item->>'category_id')||'|'||(candidate.item->>'eligible_unused'),
        'unused_return_in',v_destination_start,p_reason) RETURNING id INTO v_destination_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      VALUES(v_destination_operation_id,(candidate.item->>'eligible_unused')::numeric,'unused_disposition_transfer',
        'Unused funding returned from '||p_source_month);
    ELSE
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason)
      VALUES(v_batch_id,v_source_month_id,public.budget_derived_request_key(p_request_key,'savings|'||(candidate.item->>'category_id')),
        'unused_to_savings|'||v_batch_id||'|'||(candidate.item->>'category_id')||'|'||(candidate.item->>'eligible_unused'),
        'unused_to_savings',v_source_start,p_reason) RETURNING id INTO v_source_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label)
      VALUES(v_source_operation_id,-(candidate.item->>'eligible_unused')::numeric,'savings_transfer',
        'Unused budget retained in Savings');
      INSERT INTO public.budget_movements(operation_id,source_budget_id,amount)
      VALUES(v_source_operation_id,(candidate.item->>'source_budget_id')::bigint,
        (candidate.item->>'eligible_unused')::numeric);
      INSERT INTO public.budget_savings_entries(operation_id,source_budget_month_id,source_budget_id,
        category_id,amount_delta,entry_kind)
      VALUES(v_source_operation_id,v_source_month_id,(candidate.item->>'source_budget_id')::bigint,
        (candidate.item->>'category_id')::bigint,(candidate.item->>'eligible_unused')::numeric,'deposit')
      RETURNING id INTO v_savings_entry_id;
    END IF;
    INSERT INTO public.budget_operation_items(
      operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,
      source_budget_id,destination_budget_id,source_operation_id,destination_operation_id,
      policy,amount,raw_actual_snapshot,funded_before,savings_entry_id,linked_item_id
    ) VALUES(v_batch_id,'unused_disposition','apply',v_source_month_id,v_destination_month_id,
      (candidate.item->>'category_id')::bigint,(candidate.item->>'source_budget_id')::bigint,
      v_destination_budget_id,v_source_operation_id,v_destination_operation_id,candidate.item->>'policy',
      (candidate.item->>'eligible_unused')::numeric,(candidate.item->>'source_raw_actual')::numeric,
      (candidate.item->>'source_final_funded')::numeric,v_savings_entry_id,v_carry_item_id);
  END LOOP;
  PERFORM 1 FROM public.categories ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.payment_sources ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.savings_accounts ORDER BY id FOR UPDATE;
  PERFORM public.budget_assert_reconciled(v_source_month_id);
  PERFORM public.budget_assert_reconciled(v_destination_month_id);
  IF (SELECT balance FROM public.budget_savings_state)<0 THEN
    RAISE EXCEPTION 'Savings ledger cannot have a negative balance' USING ERRCODE='23514';
  END IF;
  RETURN jsonb_build_object('source',public.get_funded_budget_month(p_source_month),
    'destination',public.get_funded_budget_month(to_char(v_destination_start,'YYYY-MM')),
    'savings',jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state)),
    'batch_id',v_batch_id);
END; $$;
REVOKE ALL ON FUNCTION public.persist_budget_disposition(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_close_reversal_facts(p_kind text,p_id bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH original AS (
   SELECT i.* FROM public.budget_operation_items i JOIN public.budget_operations o ON o.id=i.operation_id
   WHERE i.action_kind='apply' AND i.reversed_item_id IS NULL AND
   ((p_kind='close' AND i.operation_id=p_id AND i.item_kind='month_close' AND o.operation_type='month_close'
      AND o.parent_operation_id IS NULL AND o.reverses_operation_id IS NULL)
    OR (p_kind='carry' AND i.id=p_id AND i.item_kind='carryover' AND i.category_id IS NOT NULL))
 )
 SELECT jsonb_build_object('id',i.id::text,'root',i.operation_id::text,'destination',to_char(m.month_start,'YYYY-MM'),
   'reversed',EXISTS(SELECT FROM public.budget_operation_items r WHERE r.reversed_item_id=i.id),
   'named_savings',EXISTS(SELECT FROM public.budget_operation_items a WHERE a.operation_id=i.operation_id AND a.item_kind='savings_transfer'),
   'unallocated',f.unallocated::text,'savings',(SELECT balance_text FROM public.budget_savings_state),
   'items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'kind',l.item_kind,'amount',l.amount::text,'policy',l.policy,
     'category_name',c.name,'reversed',EXISTS(SELECT FROM public.budget_operation_items r WHERE r.reversed_item_id=l.id),
     'source_state',ss.lifecycle_state,'destination_state',ds.lifecycle_state,'funded',ds.final_funded::text,
     'actuals',coalesce((SELECT jsonb_agg(jsonb_build_object('amount',t.total_amount::text,'funded',t.funded,'voided',t.voided) ORDER BY t.id) FROM public.budget_expense_sources(m.month_start,(m.month_start+interval '1 month - 1 day')::date)t
       WHERE t.category_id=l.category_id AND l.item_kind='carryover'),'[]'::jsonb)) ORDER BY l.id)
     FROM public.budget_operation_items l LEFT JOIN public.budget_category_state ss ON ss.budget_id=l.source_budget_id
     LEFT JOIN public.budget_category_state ds ON ds.budget_id=l.destination_budget_id LEFT JOIN public.categories c ON c.id=l.category_id
     WHERE l.operation_id=i.operation_id AND l.action_kind='apply' AND l.category_id IS NOT NULL
       AND ((p_kind='close' AND l.item_kind IN ('unused_disposition','carryover')) OR (p_kind='carry' AND l.id=i.id))),'[]'::jsonb))
 FROM original i JOIN public.budget_months m ON m.id=i.destination_budget_month_id
 LEFT JOIN public.budget_month_funding_state f ON f.budget_month_id=m.id;
$$;
REVOKE ALL ON FUNCTION public.budget_close_reversal_facts(text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_close_reversal_facts(text,bigint) TO service_role;

CREATE FUNCTION public.persist_budget_carry_reversal(p_request_key uuid,p_args jsonb,p_parent bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p_transfer_id bigint=(p_args->>'p_transfer_id')::bigint; p_reason text=p_args->>'p_reason';
  v_original public.budget_operation_items%ROWTYPE; v_original_root public.budget_operations%ROWTYPE;
  v_source public.budget_category_state%ROWTYPE; v_destination public.budget_category_state%ROWTYPE;
  v_source_month public.budget_months%ROWTYPE; v_destination_month public.budget_months%ROWTYPE;
  v_destination_actual NUMERIC(18,2); v_existing public.budget_operations%ROWTYPE;
  v_root_id BIGINT; v_source_operation_id BIGINT; v_destination_operation_id BIGINT;
  v_source_funding public.budget_funding_entries%ROWTYPE;
  v_destination_funding public.budget_funding_entries%ROWTYPE;
  v_source_movement_id BIGINT; v_destination_movement_id BIGINT;
  v_source_funding_id BIGINT; v_destination_funding_id BIGINT;
BEGIN
  PERFORM public.lock_budget_close_facts();
  SELECT * INTO v_original FROM public.budget_operation_items
  WHERE id=p_transfer_id AND item_kind='carryover' AND category_id IS NOT NULL
    AND reversed_item_id IS NULL;
  SELECT * INTO v_existing FROM public.budget_operations WHERE request_key=p_request_key;
  IF FOUND THEN
    IF v_existing.operation_type<>'carryover_out'
       OR v_existing.request_fingerprint<>'carryover_reverse|'||p_transfer_id THEN
      RAISE EXCEPTION 'request_key was already used for a different carryover request' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object(
      'source',public.get_funded_budget_month((SELECT month FROM public.budget_month_funding_state
        WHERE budget_month_id=v_original.budget_month_id)),
      'destination',public.get_funded_budget_month((SELECT month FROM public.budget_month_funding_state
        WHERE budget_month_id=v_original.destination_budget_month_id)));
  END IF;
  IF p_parent IS NULL AND (p_args->'historical'='true'::jsonb OR public.budget_close_reversal_facts('carry',p_transfer_id) IS DISTINCT FROM p_args->'expected') THEN RAISE EXCEPTION 'Reversal facts changed' USING ERRCODE='40001'; END IF;
  SELECT * INTO v_source_month FROM public.budget_months WHERE id=v_original.budget_month_id;
  SELECT * INTO v_destination_month FROM public.budget_months WHERE id=v_original.destination_budget_month_id;
  SELECT * INTO v_source_funding FROM public.budget_funding_entries WHERE id=v_original.source_funding_entry_id;
  SELECT * INTO v_destination_funding FROM public.budget_funding_entries WHERE id=v_original.destination_funding_entry_id;

  v_root_id:=p_parent;
  IF v_root_id IS NULL THEN
    v_root_id:=public.budget_create_action_root(v_original.destination_budget_month_id,p_request_key,
      'carryover_reverse|'||p_transfer_id,'carryover_out',v_destination_month.month_start,
      p_reason,v_original.operation_id);
  END IF;
  INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,
    effective_date,reason,reverses_operation_id)
  VALUES(v_root_id,v_original.destination_budget_month_id,
    public.budget_derived_request_key(p_request_key,'destination-return'),
    'carryover_reverse|'||p_transfer_id,
    'carryover_out',v_destination_month.month_start,p_reason,v_original.destination_operation_id)
  RETURNING id INTO v_destination_operation_id;
  INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
  VALUES(v_destination_operation_id,-v_original.amount,'carryover_transfer',
    'Carryover reversal to '||to_char(v_source_month.month_start,'YYYY-MM'),v_destination_funding.id)
  RETURNING id INTO v_destination_funding_id;
  INSERT INTO public.budget_movements(operation_id,source_budget_id,amount)
  VALUES(v_destination_operation_id,v_original.destination_budget_id,v_original.amount)
  RETURNING id INTO v_destination_movement_id;
  INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,
    effective_date,reason,reverses_operation_id)
  VALUES(v_root_id,v_original.budget_month_id,public.budget_derived_request_key(p_request_key,'source-return'),
    'carryover_reverse_return|'||p_transfer_id,'carryover_in',v_source_month.month_start,p_reason,
    v_original.source_operation_id) RETURNING id INTO v_source_operation_id;
  INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
  VALUES(v_source_operation_id,v_original.amount,'carryover_transfer',
    'Carryover reversal from '||to_char(v_destination_month.month_start,'YYYY-MM'),v_source_funding.id)
  RETURNING id INTO v_source_funding_id;
  INSERT INTO public.budget_movements(operation_id,destination_budget_id,amount)
  VALUES(v_source_operation_id,v_original.source_budget_id,v_original.amount)
  RETURNING id INTO v_source_movement_id;
  INSERT INTO public.budget_operation_items(
    operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,
    source_budget_id,destination_budget_id,source_operation_id,destination_operation_id,
    amount,raw_actual_snapshot,funded_before,source_movement_id,destination_movement_id,
    source_funding_entry_id,destination_funding_entry_id,reversed_item_id
  ) VALUES(v_root_id,'carryover','reversal',v_original.budget_month_id,
    v_original.destination_budget_month_id,v_original.category_id,v_original.source_budget_id,
    v_original.destination_budget_id,v_source_operation_id,v_destination_operation_id,
    v_original.amount,v_original.raw_actual_snapshot,v_original.funded_before,
    v_source_movement_id,v_destination_movement_id,v_source_funding_id,v_destination_funding_id,p_transfer_id);
  PERFORM public.budget_assert_reconciled(v_original.budget_month_id);
  PERFORM public.budget_assert_reconciled(v_original.destination_budget_month_id);
  RETURN jsonb_build_object('source',public.get_funded_budget_month(to_char(v_source_month.month_start,'YYYY-MM')),
    'destination',public.get_funded_budget_month(to_char(v_destination_month.month_start,'YYYY-MM')));
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_carry_reversal(uuid,jsonb,bigint) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.persist_budget_close_reversal(p_request_key uuid,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p_batch_id bigint=(p_args->>'p_batch_id')::bigint; p_reason text=p_args->>'p_reason';
  v_original_root public.budget_operations%ROWTYPE; v_original_summary public.budget_operation_items%ROWTYPE;
  v_reversal_root public.budget_operations%ROWTYPE; v_source_month public.budget_months%ROWTYPE;
  v_destination_month public.budget_months%ROWTYPE; v_fingerprint TEXT:='month_disposition_reverse|'||coalesce(p_batch_id::text,'');
  v_destination_unallocated NUMERIC(18,2); v_savings_balance NUMERIC(18,2);
  v_source_operation_id BIGINT; v_destination_operation_id BIGINT; v_savings_entry_id BIGINT;
  v_carry_item_id BIGINT; v_source_funding_id BIGINT; v_destination_funding_id BIGINT;
  original_event public.budget_operation_items%ROWTYPE;
BEGIN
  PERFORM public.lock_budget_close_facts();
  SELECT * INTO v_original_root FROM public.budget_operations
  WHERE id=p_batch_id AND parent_operation_id IS NULL AND operation_type='month_close'
    AND reverses_operation_id IS NULL;
  SELECT * INTO v_original_summary FROM public.budget_operation_items
  WHERE operation_id=p_batch_id AND item_kind='month_close' AND action_kind='apply'
    AND reversed_item_id IS NULL;
  SELECT * INTO v_reversal_root FROM public.budget_operations
  WHERE request_key=p_request_key AND parent_operation_id IS NULL;
  IF FOUND THEN
    IF v_reversal_root.request_fingerprint<>v_fingerprint
       OR v_reversal_root.reverses_operation_id<>p_batch_id THEN
      RAISE EXCEPTION 'request_key was already used for a different disposition reversal' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object(
      'source',public.get_funded_budget_month((SELECT month FROM public.budget_month_funding_state
        WHERE budget_month_id=v_original_summary.budget_month_id)),
      'destination',public.get_funded_budget_month((SELECT month FROM public.budget_month_funding_state
        WHERE budget_month_id=v_original_summary.destination_budget_month_id)),
      'savings',jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state)),
      'batch_id',v_reversal_root.id);
  END IF;
  IF (p_args->'historical'='true'::jsonb OR public.budget_close_reversal_facts('close',p_batch_id) IS DISTINCT FROM p_args->'expected') THEN RAISE EXCEPTION 'Reversal facts changed' USING ERRCODE='40001'; END IF;
  SELECT * INTO v_source_month FROM public.budget_months WHERE id=v_original_summary.budget_month_id;
  SELECT * INTO v_destination_month FROM public.budget_months WHERE id=v_original_summary.destination_budget_month_id;
  v_reversal_root.id:=public.budget_create_action_root(v_original_summary.budget_month_id,p_request_key,
    v_fingerprint,'unused_disposition_reversal',v_source_month.month_start,p_reason,p_batch_id);
  INSERT INTO public.budget_operation_items(operation_id,item_kind,action_kind,budget_month_id,
    destination_budget_month_id,reversed_item_id)
  VALUES(v_reversal_root.id,'month_close','reversal',v_original_summary.budget_month_id,
    v_original_summary.destination_budget_month_id,v_original_summary.id);
  FOR original_event IN SELECT * FROM public.budget_operation_items
    WHERE operation_id=p_batch_id AND item_kind='unused_disposition' AND action_kind='apply' ORDER BY id
  LOOP
    v_source_operation_id:=NULL; v_destination_operation_id:=NULL; v_savings_entry_id:=NULL; v_carry_item_id:=NULL;
    IF original_event.policy='carry_forward' THEN
      PERFORM public.persist_budget_carry_reversal(public.budget_derived_request_key(p_request_key,'carry-forward|'||original_event.id),
        jsonb_build_object('p_transfer_id',original_event.linked_item_id,'p_reason',coalesce(p_reason,'Month close correction')),v_reversal_root.id);
      SELECT id,source_operation_id,destination_operation_id INTO
        v_carry_item_id,v_source_operation_id,v_destination_operation_id
      FROM public.budget_operation_items
      WHERE item_kind='carryover' AND reversed_item_id=original_event.linked_item_id;
    ELSIF original_event.policy='return_to_unallocated' THEN
      SELECT id INTO v_source_funding_id FROM public.budget_funding_entries
      WHERE operation_id=original_event.source_operation_id;
      SELECT id INTO v_destination_funding_id FROM public.budget_funding_entries
      WHERE operation_id=original_event.destination_operation_id;
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,
        effective_date,reason,reverses_operation_id)
      VALUES(v_reversal_root.id,v_original_summary.destination_budget_month_id,
        public.budget_derived_request_key(p_request_key,'return-destination|'||original_event.id),
        v_fingerprint||'|destination|'||original_event.id,'unused_disposition_reversal',
        v_destination_month.month_start,p_reason,original_event.destination_operation_id)
      RETURNING id INTO v_destination_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
      VALUES(v_destination_operation_id,-original_event.amount,'unused_disposition_transfer',
        'Reverse unused funding returned from '||to_char(v_source_month.month_start,'YYYY-MM'),v_destination_funding_id);
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,
        effective_date,reason,reverses_operation_id)
      VALUES(v_reversal_root.id,v_original_summary.budget_month_id,
        public.budget_derived_request_key(p_request_key,'return-source|'||original_event.id),
        v_fingerprint||'|source|'||original_event.id,'unused_disposition_reversal',
        v_source_month.month_start,p_reason,original_event.source_operation_id)
      RETURNING id INTO v_source_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
      VALUES(v_source_operation_id,original_event.amount,'unused_disposition_transfer',
        'Restore unused funding from '||to_char(v_destination_month.month_start,'YYYY-MM'),v_source_funding_id);
      INSERT INTO public.budget_movements(operation_id,destination_budget_id,amount)
      VALUES(v_source_operation_id,original_event.source_budget_id,original_event.amount);
    ELSE
      SELECT id INTO v_source_funding_id FROM public.budget_funding_entries
      WHERE operation_id=original_event.source_operation_id;
      INSERT INTO public.budget_operations(parent_operation_id,budget_month_id,request_key,request_fingerprint,operation_type,
        effective_date,reason,reverses_operation_id)
      VALUES(v_reversal_root.id,v_original_summary.budget_month_id,
        public.budget_derived_request_key(p_request_key,'savings|'||original_event.id),
        v_fingerprint||'|savings|'||original_event.id,'unused_disposition_reversal',
        v_source_month.month_start,p_reason,original_event.source_operation_id)
      RETURNING id INTO v_source_operation_id;
      INSERT INTO public.budget_funding_entries(operation_id,amount_delta,source_kind,source_label,reverses_funding_entry_id)
      VALUES(v_source_operation_id,original_event.amount,'savings_transfer',
        'Restore retained Savings to source budget',v_source_funding_id);
      INSERT INTO public.budget_movements(operation_id,destination_budget_id,amount)
      VALUES(v_source_operation_id,original_event.source_budget_id,original_event.amount);
      INSERT INTO public.budget_savings_entries(operation_id,source_budget_month_id,source_budget_id,
        category_id,amount_delta,entry_kind,reverses_entry_id)
      VALUES(v_source_operation_id,v_original_summary.budget_month_id,original_event.source_budget_id,
        original_event.category_id,-original_event.amount,'reversal',original_event.savings_entry_id)
      RETURNING id INTO v_savings_entry_id;
    END IF;
    INSERT INTO public.budget_operation_items(
      operation_id,item_kind,action_kind,budget_month_id,destination_budget_month_id,category_id,
      source_budget_id,destination_budget_id,source_operation_id,destination_operation_id,
      policy,amount,raw_actual_snapshot,funded_before,savings_entry_id,linked_item_id,reversed_item_id
    ) VALUES(v_reversal_root.id,'unused_disposition','reversal',v_original_summary.budget_month_id,
      v_original_summary.destination_budget_month_id,original_event.category_id,original_event.source_budget_id,
      original_event.destination_budget_id,v_source_operation_id,v_destination_operation_id,original_event.policy,
      original_event.amount,original_event.raw_actual_snapshot,original_event.funded_before,
      v_savings_entry_id,v_carry_item_id,original_event.id);
  END LOOP;
  PERFORM public.budget_assert_reconciled(v_original_summary.budget_month_id);
  PERFORM public.budget_assert_reconciled(v_original_summary.destination_budget_month_id);
  IF (SELECT balance FROM public.budget_savings_state)<0 THEN
    RAISE EXCEPTION 'Savings ledger cannot have a negative balance' USING ERRCODE='23514';
  END IF;
  RETURN jsonb_build_object('source',public.get_funded_budget_month(to_char(v_source_month.month_start,'YYYY-MM')),
    'destination',public.get_funded_budget_month(to_char(v_destination_month.month_start,'YYYY-MM')),
    'savings',jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state)),
    'batch_id',v_reversal_root.id);
END;
$$;
REVOKE ALL ON FUNCTION public.persist_budget_close_reversal(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.budget_opening_reserve_facts(p_entry bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('balance',(SELECT balance_text FROM public.budget_savings_state),
  'previous',(SELECT amount::text FROM public.budget_operation_items WHERE savings_event_id=p_entry AND item_kind='reserve_retirement'),
  'category',(SELECT id::text FROM public.categories WHERE savings_role='deposit' AND is_active),
  'fingerprint',(SELECT md5(coalesce(jsonb_agg(to_jsonb(b) ORDER BY id),'[]')::text) FROM public.budget_savings_entries b));
$$;
REVOKE ALL ON FUNCTION public.budget_opening_reserve_facts(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_opening_reserve_facts(bigint) TO service_role;


DO $cutover$
DECLARE body text; old_text text; new_text text;
BEGIN
  SELECT replace(prosrc,chr(13),'') INTO STRICT body FROM pg_proc WHERE oid='public.persist_savings_account_opening(uuid,jsonb,text,text,text)'::regprocedure;

  old_text:=$anchor$  IF v_open>9999999999999999.99 OR v_overlap>v_open OR (v_overlap>0 AND (nullif(btrim(p_overlap_reason),'') IS NULL OR length(p_overlap_reason)>2000)) THEN RAISE EXCEPTION 'סכום החפיפה חייב להיות עד יתרת הפתיחה ולכלול הסבר' USING ERRCODE='22023'; END IF;$anchor$; new_text:=$anchor$  IF v_open>9999999999999999.99 THEN RAISE EXCEPTION 'יתרת הפתיחה חורגת מהטווח' USING ERRCODE='22023'; END IF;$anchor$;
  IF (length(body)-length(replace(body,old_text,'')))/length(old_text)<>1 THEN RAISE EXCEPTION '068 Savings reserve anchor mismatch'; END IF;
  body:=replace(body,old_text,new_text);
  old_text:=$anchor$    SELECT coalesce(sum(amount_delta),0) INTO v_reserve FROM public.budget_savings_entries;
    IF v_overlap>v_reserve THEN RAISE EXCEPTION 'אין ברזרבה הישנה סכום מספיק לחפיפה שאושרה' USING ERRCODE='22023'; END IF;$anchor$; new_text:=$anchor$    IF p_reserve IS NULL OR public.budget_opening_reserve_facts(NULL) IS DISTINCT FROM p_reserve THEN
      RAISE EXCEPTION 'Reserve evidence changed' USING ERRCODE='40001'; END IF;$anchor$;
  IF (length(body)-length(replace(body,old_text,'')))/length(old_text)<>1 THEN RAISE EXCEPTION '068 Savings reserve anchor mismatch'; END IF;
  body:=replace(body,old_text,new_text);
  EXECUTE format('CREATE FUNCTION public.persist_savings_opening_effect(p_request_key uuid,p_account jsonb,p_opening_amount text,p_legacy_overlap_amount text,p_overlap_reason text,p_reserve jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS %L',body);
  SELECT replace(prosrc,chr(13),'') INTO STRICT body FROM pg_proc WHERE oid='public.savings_post_event_locked(uuid,jsonb)'::regprocedure;

  old_text:=$anchor$    SELECT coalesce(sum(amount_delta),0) INTO reserve_balance FROM public.budget_savings_entries;
    IF new_overlap IS NULL OR new_overlap>amount OR new_overlap>reserve_balance+old_overlap OR c->>'expected_reserve_fingerprint' IS DISTINCT FROM
      (SELECT md5(coalesce(jsonb_agg(to_jsonb(b) ORDER BY id),'[]')::text) FROM public.budget_savings_entries b) THEN RAISE EXCEPTION 'יש לרענן ולאשר יתרת פתיחה וחפיפה לרזרבה לפני התיקון' USING ERRCODE='40001'; END IF;
    IF (old_overlap>0 OR new_overlap>0) AND nullif(btrim(c->>'overlap_reason'),'') IS NULL THEN RAISE EXCEPTION 'יש לאשר שהרזרבה המשוחררת זמינה מחוץ לחיסכון' USING ERRCODE='22023'; END IF;$anchor$; new_text:=$anchor$    IF old_overlap>0 OR new_overlap>0 THEN
      IF p_reserve IS NULL OR public.budget_opening_reserve_facts(e.id) IS DISTINCT FROM p_reserve THEN
        RAISE EXCEPTION 'Reserve evidence changed' USING ERRCODE='40001'; END IF;
    ELSIF new_overlap IS DISTINCT FROM 0 OR c->>'expected_reserve_fingerprint' IS DISTINCT FROM (public.budget_opening_reserve_facts(e.id)->>'fingerprint') THEN
      RAISE EXCEPTION 'יש לרענן ולאשר יתרת פתיחה' USING ERRCODE='40001';
    END IF;$anchor$;
  IF (length(body)-length(replace(body,old_text,'')))/length(old_text)<>1 THEN RAISE EXCEPTION '068 Savings reserve anchor mismatch'; END IF;
  body:=replace(body,old_text,new_text);
  EXECUTE format('CREATE FUNCTION public.persist_savings_event_effect(p_request_key uuid,p_command jsonb,p_reserve jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS %L',body);
END $cutover$;
REVOKE ALL ON FUNCTION public.persist_savings_opening_effect(uuid,jsonb,text,text,text,jsonb), public.persist_savings_event_effect(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.persist_savings_account_opening(p_request_key uuid,p_account jsonb,p_opening_amount text,p_legacy_overlap_amount text,p_overlap_reason text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.persist_savings_opening_effect(p_request_key,p_account,p_opening_amount,p_legacy_overlap_amount,p_overlap_reason,NULL);
$$;
CREATE OR REPLACE FUNCTION public.savings_post_event_locked(p_request_key uuid,p_command jsonb) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.persist_savings_event_effect(p_request_key,p_command,NULL);
$$;

CREATE FUNCTION public.commit_owned_budget_command(p_actor uuid,p_scope uuid,p_key uuid,p_hash text,p_name text,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE receipt public.budget_command_receipts%ROWTYPE; saved jsonb; op_id bigint; result_carry jsonb;
BEGIN
  PERFORM 1 FROM public.budget_command_authority WHERE scope_id=p_scope AND actor_id=p_actor FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501'; END IF;
  IF p_key IS NULL OR p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$'
    OR (p_args->>'p_request_key')::uuid IS DISTINCT FROM p_key THEN
    RAISE EXCEPTION 'Invalid Budget command identity' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text,0));
  SELECT * INTO receipt FROM public.budget_command_receipts WHERE request_key=p_key FOR UPDATE;
  IF FOUND THEN
    IF receipt.is_legacy THEN
      IF NOT EXISTS(SELECT FROM public.budget_legacy_command_bindings l WHERE l.request_key=p_key AND (l.actor_id,l.scope_id)=(p_actor,p_scope)) THEN
        RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501'; END IF;
      RAISE EXCEPTION 'Historical recovery uses the read-only evidence endpoint' USING ERRCODE='23505';
    END IF;
    IF receipt.actor_id IS DISTINCT FROM p_actor OR receipt.scope_id IS DISTINCT FROM p_scope THEN
      RAISE EXCEPTION 'BUDGET_AUTHORITY_REQUIRED' USING ERRCODE='42501';
    END IF;
    IF receipt.cancelled THEN RAISE EXCEPTION 'BUDGET_COMMAND_CANCELLED: הפעולה בוטלה' USING ERRCODE='23505'; END IF;
    IF receipt.digest<>p_hash OR NOT (p_name=ANY(receipt.writers)) THEN RAISE EXCEPTION 'BUDGET_IDENTITY_CONFLICT: command or payload differs' USING ERRCODE='23505'; END IF;
    IF receipt.result IS NOT NULL THEN RETURN receipt.result; END IF;
  ELSE
    RAISE EXCEPTION 'BUDGET_INTENT_REQUIRED: no registered intent or verified historic operation' USING ERRCODE='42501';
  END IF;

  CASE p_name
    WHEN 'create_savings_account' THEN
      saved := public.persist_savings_opening_effect(p_key,p_args->'p_account',p_args->>'p_opening_amount',p_args->>'p_legacy_overlap_amount',p_args->>'p_overlap_reason',p_args->'reserve_facts');
    WHEN 'correct_savings_event' THEN
      saved := public.persist_savings_event_effect(p_key,jsonb_build_object('operation','correct_savings_event','entry_id',p_args->>'p_entry_id',
        'expected_revision',p_args->>'p_expected_revision','payload',p_args->'p_replacement','reason',p_args->>'p_reason'),p_args->'reserve_facts');
    WHEN 'add_manual_budget_funding' THEN
      saved := public.persist_manual_budget_funding((p_args->>'p_month')::text, (p_args->>'p_amount')::numeric, (p_args->>'p_source_label')::text, (p_args->>'p_request_key')::uuid, (p_args->>'p_reason')::text, (p_args->>'p_fingerprint')::text);
    WHEN 'apply_budget_carryover' THEN
      saved := public.persist_budget_carryover(p_key,p_args);
    WHEN 'apply_budget_deficit_resolution' THEN
      saved := public.persist_budget_expense_resolution('deficit',p_key,p_args);
    WHEN 'apply_budget_month_disposition' THEN
      saved := public.persist_budget_disposition(p_key,p_args);
    WHEN 'apply_budget_reallocation' THEN
      saved := public.persist_budget_reallocation(p_key,p_args);
    WHEN 'apply_budget_unbudgeted_resolution' THEN
      saved := public.persist_budget_expense_resolution('unbudgeted',p_key,p_args);
    WHEN 'apply_savings_surplus' THEN
      saved := public.persist_budget_savings_transfer(p_key,p_args);
    WHEN 'copy_funded_budget_month' THEN
      saved := public.persist_budget_month_copy(p_key,p_args);
    WHEN 'establish_funded_budget' THEN
      saved := public.persist_budget_category_effect('establish_budget',p_key,p_args);
    WHEN 'initialize_budget_recurring_defaults' THEN
      saved := public.persist_budget_recurring_initialization(p_key,p_args);
    WHEN 'reactivate_funded_budget' THEN
      saved := public.persist_budget_category_effect('reactivation',p_key,p_args);
    WHEN 'remove_budget_month_override' THEN
      saved := public.persist_budget_override('remove',p_key,p_args);
    WHEN 'remove_funded_budget' THEN
      saved := public.persist_budget_category_effect('removal',p_key,p_args);
    WHEN 'reverse_budget_carryover' THEN
      saved := public.persist_budget_carry_reversal(p_key,p_args);
    WHEN 'reverse_budget_funding_action' THEN
      saved := public.persist_funding_action_reversal(p_key,p_args);
    WHEN 'reverse_budget_month_disposition' THEN
      saved := public.persist_budget_close_reversal(p_key,p_args);
    WHEN 'reverse_budget_unbudgeted_resolution' THEN
      saved := public.persist_unbudgeted_reversal(p_key,p_args);
    WHEN 'reverse_funded_budget_operation' THEN
      saved := public.persist_budget_reversal(p_key,p_args);
    WHEN 'reverse_savings_surplus' THEN
      saved := public.persist_savings_surplus_reversal(p_key,p_args);
    WHEN 'set_budget_month_and_recurring_default' THEN
      saved := public.persist_budget_override('combined',p_key,p_args);
    WHEN 'set_budget_month_override' THEN
      saved := public.persist_budget_override('set',p_key,p_args);
    WHEN 'set_funded_budget_amount' THEN
      saved := public.persist_budget_category_effect('adjustment',p_key,p_args);
    ELSE RAISE EXCEPTION 'Unknown Budget command' USING ERRCODE='22023';
  END CASE;
  -- Match the JavaScript-validated inputs against exactly the snapshot that will be receipted.
  -- A mismatched or unrepresentable returned projection aborts the financial writes and receipt together.
  FOR result_carry IN SELECT v->'carry_facts_v1' FROM (VALUES(saved),(saved->'state'),(saved->'source'),(saved->'destination')) states(v)
    WHERE v->'carry_facts_v1'->>'destination'=v->'carry_facts_v1'->>'current'
  LOOP
    IF result_carry->'receipt_precision' IS DISTINCT FROM p_args->'carry_validation'->'actuals' THEN
      RAISE EXCEPTION 'Budget receipt facts changed' USING ERRCODE='40001';
    END IF;
    IF p_args->'carry_validation'->'exact' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'Budget actual spending must fit NUMERIC(18,2) exactly' USING ERRCODE='22003';
    END IF;
  END LOOP;
  SELECT id INTO op_id FROM public.budget_operations WHERE request_key=p_key;
  IF op_id IS NULL AND p_name IN ('create_savings_account','correct_savings_event') THEN
    -- A correction can have two roots. The scalar link identifies a single root only.
    SELECT CASE WHEN count(*)=1 THEN (array_agg(i.operation_id))[1] END INTO op_id
      FROM public.budget_operation_items i JOIN public.savings_entries e ON e.id=i.savings_event_id
      WHERE e.command_id=p_key AND i.item_kind='reserve_retirement';
  END IF;
  UPDATE public.budget_command_receipts SET operation_id=op_id,result=saved WHERE request_key=p_key;
  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.persist_manual_budget_funding(text,numeric,text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.budget_command_scope(uuid),public.owned_budget_receipt(uuid,uuid,uuid),public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.budget_command_scope(uuid),public.owned_budget_receipt(uuid,uuid,uuid),public.commit_owned_budget_command(uuid,uuid,uuid,text,text,jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_carryover(text,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_month_disposition(text,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_month_disposition(text,uuid,text,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_reallocation(text,text,bigint,text,bigint,numeric,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_budget_unbudgeted_resolution(text,bigint,numeric,jsonb,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_savings_surplus(uuid,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.copy_funded_budget_month(text,text,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.establish_funded_budget(text,bigint,numeric,text,uuid,text);
REVOKE EXECUTE ON FUNCTION public.initialize_budget_recurring_defaults(text,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.reactivate_funded_budget(bigint,numeric,uuid,text);
REVOKE EXECUTE ON FUNCTION public.remove_budget_month_override(text,bigint,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.remove_funded_budget(bigint,uuid,text);
DROP FUNCTION public.reverse_budget_carryover(bigint,uuid,text);
REVOKE EXECUTE ON FUNCTION public.reverse_budget_funding_action(bigint,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.reverse_budget_month_disposition(bigint,uuid,text);
REVOKE EXECUTE ON FUNCTION public.reverse_budget_unbudgeted_resolution(bigint,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.reverse_funded_budget_operation(bigint,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.reverse_savings_surplus(uuid,bigint,text,text), public.savings_apply_surplus_locked(uuid,jsonb);
REVOKE EXECUTE ON FUNCTION public.set_budget_month_and_recurring_default(text,bigint,numeric,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.set_budget_month_override(text,bigint,numeric,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.set_funded_budget_amount(bigint,numeric,uuid,text);
DROP FUNCTION public.add_manual_budget_funding(text,numeric,text,uuid,text);
DROP FUNCTION public.initialize_budget_recurring_defaults(text,uuid,text),public.get_budget_recurring_preview(text);
DROP FUNCTION public.copy_funded_budget_month(text,text,uuid,text);
DROP FUNCTION public.reverse_funded_budget_operation(bigint,uuid,text);
DROP FUNCTION public.apply_budget_reallocation(text,text,bigint,text,bigint,numeric,uuid,text,text);
DROP FUNCTION public.get_budget_reallocation_preview(text,text,bigint,text,bigint,numeric);
DROP FUNCTION public.set_budget_month_and_recurring_default(text,bigint,numeric,uuid,text,text);
DROP FUNCTION public.get_budget_month_and_recurring_default_preview(text,bigint,numeric);
DROP FUNCTION public.capture_budget_month_recurring_update(text,bigint,numeric);
DROP FUNCTION public.set_budget_month_override(text,bigint,numeric,uuid,text);
DROP FUNCTION public.remove_budget_month_override(text,bigint,uuid,text);
DROP FUNCTION public.set_budget_recurring_default(bigint,numeric);
DROP TRIGGER budget_operation_items_combined_recurring_context ON public.budget_operation_items;
DROP FUNCTION public.populate_budget_combined_recurring_item();
DROP FUNCTION public.apply_budget_deficit_resolution(text,bigint,jsonb,uuid,text,text);
DROP FUNCTION public.get_budget_deficit_resolution_preview(text,bigint,jsonb);
DROP FUNCTION public.apply_budget_unbudgeted_resolution(text,bigint,numeric,jsonb,uuid,text,text);
DROP FUNCTION public.get_budget_unbudgeted_resolution_preview(text,bigint,numeric,jsonb);
DROP FUNCTION public.budget_funding_source_rows(text,bigint);
DROP FUNCTION public.reverse_budget_funding_action(bigint,uuid,text);
DROP FUNCTION public.reverse_budget_unbudgeted_resolution(bigint,uuid,text);
DROP FUNCTION public.apply_budget_month_disposition(text,uuid,text,text), public.apply_budget_month_disposition(text,uuid,text,text,jsonb);
DROP FUNCTION public.apply_budget_carryover(text,uuid,text,text);
DROP FUNCTION public.apply_savings_surplus(uuid,text,jsonb);
DROP TRIGGER budget_operations_auto_group ON public.budget_operations;
DROP FUNCTION public.group_budget_posting_operation();
CREATE OR REPLACE FUNCTION public.budget_create_action_root(p_budget_month_id bigint,p_request_key uuid,p_request_fingerprint text,p_operation_type text,p_effective_date date,p_reason text DEFAULT NULL,p_reverses_operation_id bigint DEFAULT NULL)
RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 INSERT INTO public.budget_operations(budget_month_id,request_key,request_fingerprint,operation_type,effective_date,reason,reverses_operation_id)
 VALUES(p_budget_month_id,p_request_key,p_request_fingerprint,p_operation_type,p_effective_date,p_reason,p_reverses_operation_id) RETURNING id;
$$;
REVOKE ALL ON FUNCTION public.budget_create_action_root(bigint,uuid,text,text,date,text,bigint) FROM PUBLIC,anon,authenticated,service_role;
DROP FUNCTION public.get_savings_surplus_preview(text,bigint,bigint,text,bigint,date);
DROP FUNCTION public.get_budget_month_disposition_preview(text), public.budget_month_disposition_candidate_rows(text);
DROP FUNCTION public.get_budget_carryover_preview(text),public.budget_carryover_candidate_rows(text);
DROP FUNCTION public.get_budget_month_override_preview(text),public.budget_action_month_lifecycle(text);
-- The reconciled-ledger assertion is the sole remaining consumer of this classification.
-- The view is private to the database integrity check. Application decisions consume movement facts.
REVOKE ALL ON public.budget_category_composition FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
