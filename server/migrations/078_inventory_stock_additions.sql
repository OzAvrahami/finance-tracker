-- #122. Apply after 066. Stock adjustments and absolute counts share the Inventory writer lock.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE shopping_private.inventory_additions (
  actor uuid NOT NULL,
  request_key uuid NOT NULL,
  intent jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor, request_key)
);
ALTER TABLE shopping_private.inventory_additions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON shopping_private.inventory_additions FROM PUBLIC, anon, authenticated, service_role;

-- A committed request must be recoverable even if the product has changed since.
-- The snapshot and replay lookup use the same MVCC snapshot.
CREATE FUNCTION public.shopping_inventory_addition_state(p_actor uuid, p_key uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object('replay', jsonb_build_object('intent', intent, 'result', result))
       FROM shopping_private.inventory_additions
      WHERE actor = p_actor AND request_key = p_key),
    (SELECT facts || jsonb_build_object('token', md5(facts::text))
       FROM shopping_private.inventory_facts(NULL) AS snapshot(facts))
  )
$$;

CREATE FUNCTION public.shopping_inventory_add(p_actor uuid, p_key uuid, p_intent jsonb, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  prior shopping_private.inventory_additions%ROWTYPE;
  saved jsonb;
  delta numeric;
BEGIN
  IF p_actor IS NULL OR p_key IS NULL OR jsonb_typeof(p_intent) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'shopping_invalid_effect' USING ERRCODE = '23514';
  END IF;
  PERFORM pg_advisory_xact_lock(109066);
  -- Two concurrent deliveries can both have seen an unused key.
  SELECT * INTO prior FROM shopping_private.inventory_additions
    WHERE actor = p_actor AND request_key = p_key;
  IF FOUND THEN
    IF prior.intent IS DISTINCT FROM p_intent THEN RAISE EXCEPTION 'shopping_key_conflict'; END IF;
    RETURN prior.result;
  END IF;

  PERFORM 1 FROM shopping_private.catalog_state WHERE singleton FOR UPDATE;
  IF p_token IS DISTINCT FROM md5(shopping_private.inventory_facts(NULL)::text) THEN
    RAISE EXCEPTION 'shopping_revision_stale';
  END IF;
  IF NOT (p_intent ?& ARRAY['product_id','quantity','stock_unit','revision'])
     OR p_intent - ARRAY['product_id','quantity','stock_unit','revision'] <> '{}'::jsonb
     OR coalesce(p_intent->>'quantity','') !~ '^(-1|[0-9]{1,12}([.][0-9]{1,3})?)$'
     OR coalesce(p_intent->>'product_id','') !~ '^[1-9][0-9]{0,18}$'
     OR coalesce(p_intent->>'revision','') !~ '^[0-9]{1,10}$'
     OR coalesce(p_intent->>'stock_unit','') = '' THEN
    RAISE EXCEPTION 'shopping_invalid_effect' USING ERRCODE = '23514';
  END IF;
  delta := (p_intent->>'quantity')::numeric;
  IF delta = 0 THEN RAISE EXCEPTION 'shopping_invalid_effect' USING ERRCODE = '23514'; END IF;

  -- Apply positive additions or a single-unit decrement. Only an absolute count moves last_manual_count_at.
  UPDATE public.shopping_catalog_items
     SET stock_quantity = stock_quantity + delta, stock_revision = stock_revision + 1
   WHERE id = (p_intent->>'product_id')::bigint AND is_active
     AND stock_quantity IS NOT NULL AND stock_quantity + delta >= 0 AND stock_quantity + delta < 1000000000000
     AND stock_unit = p_intent->>'stock_unit'
     AND stock_revision = (p_intent->>'revision')::integer
   RETURNING jsonb_build_object('id', id::text, 'quantity', trim_scale(stock_quantity)::text,
                                'stock_unit', stock_unit, 'revision', stock_revision) INTO saved;
  IF NOT FOUND THEN RAISE EXCEPTION 'shopping_revision_stale'; END IF;

  INSERT INTO shopping_private.inventory_additions(actor, request_key, intent, result)
    VALUES (p_actor, p_key, p_intent, saved);
  RETURN saved;
END $$;

REVOKE ALL ON FUNCTION public.shopping_inventory_addition_state(uuid, uuid),
  public.shopping_inventory_add(uuid, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shopping_inventory_addition_state(uuid, uuid),
  public.shopping_inventory_add(uuid, uuid, jsonb, text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
