-- Apply after 065. The Express service calculates all quantities and differences.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.shopping_list_types ADD COLUMN manage_inventory boolean NOT NULL DEFAULT false;
ALTER TABLE public.shopping_catalog_items
 ADD COLUMN stock_quantity numeric(15,3) CHECK (stock_quantity >= 0),
 ADD COLUMN stock_unit text,
 ADD COLUMN stock_revision integer NOT NULL DEFAULT 0,
 ADD COLUMN last_manual_count_at timestamptz,
 ADD CHECK (stock_quantity IS NULL OR stock_unit IS NOT NULL);
ALTER TABLE public.shopping_confirmed_purchases
 ADD COLUMN inventory_record jsonb CHECK (inventory_record ?& ARRAY['lines','pending','applied']
   AND jsonb_typeof(inventory_record->'lines')='array' AND jsonb_typeof(inventory_record->'pending')='array'
   AND jsonb_typeof(inventory_record->'applied')='object'),
 ADD COLUMN inventory_started_at timestamptz,
 ADD CHECK ((inventory_record IS NULL) = (inventory_started_at IS NULL));
CREATE UNIQUE INDEX shopping_inventory_receipt_key
 ON public.shopping_confirmed_purchases ((inventory_record->>'receipt_key'))
 WHERE inventory_record->>'receipt_key' IS NOT NULL;

CREATE UNIQUE INDEX shopping_inventory_receipt_image
 ON public.shopping_confirmed_purchases ((inventory_record->>'image_hash'))
 WHERE inventory_record->>'image_hash' IS NOT NULL;

CREATE FUNCTION shopping_private.inventory_facts(p_list bigint) RETURNS jsonb
 LANGUAGE sql STABLE SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT shopping_private.catalog_facts() || jsonb_build_object('purchase',(
   SELECT jsonb_build_object('list_id',p.list_id::text,'basis',p.basis,'purchase_date',p.purchase_date,
     'confirmed_at',p.confirmed_at,'started_at',p.inventory_started_at,'record',p.inventory_record,
     'closed',c.id IS NOT NULL)
   FROM public.shopping_confirmed_purchases p LEFT JOIN public.shopping_checkouts c ON c.list_id=p.list_id
   WHERE p.list_id=p_list))
$$;

CREATE FUNCTION public.shopping_inventory_state(p_list bigint DEFAULT NULL) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT f || jsonb_build_object('token',md5(f::text),'purchases',CASE WHEN p_list IS NULL THEN (
   SELECT coalesce(jsonb_agg(jsonb_build_object('list_id',p.list_id::text,'title',l.title,
     'purchase_date',p.purchase_date,'basis',p.basis,'receipt_key',p.inventory_record->>'receipt_key',
     'pending',p.inventory_record->'pending','closed',c.id IS NOT NULL) ORDER BY p.purchase_date DESC,p.list_id DESC),'[]')
   FROM public.shopping_confirmed_purchases p JOIN public.shopping_lists l ON l.id=p.list_id
   LEFT JOIN public.shopping_checkouts c ON c.list_id=p.list_id
   WHERE p.inventory_record->'pending' <> '[]'::jsonb OR (p.basis='checkout' AND c.id IS NOT NULL)
 ) ELSE '[]'::jsonb END) FROM shopping_private.inventory_facts(p_list) f
$$;

CREATE FUNCTION shopping_private.store_inventory(p_list bigint,p_plan jsonb) RETURNS void
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE change jsonb;
BEGIN
 IF jsonb_typeof(p_plan->'changes') IS DISTINCT FROM 'array' OR jsonb_typeof(p_plan->'record') IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'shopping_invalid_effect' USING ERRCODE='23514';
 END IF;
 FOR change IN SELECT value FROM jsonb_array_elements(p_plan->'changes') ORDER BY (value->>'id')::bigint LOOP
   UPDATE public.shopping_catalog_items SET stock_quantity=(change->>'quantity')::numeric,
     stock_unit=change->>'unit',stock_revision=stock_revision+1
     WHERE id=(change->>'id')::bigint AND stock_revision=(change->>'revision')::integer;
   IF NOT FOUND THEN RAISE EXCEPTION 'shopping_revision_stale'; END IF;
 END LOOP;
 UPDATE public.shopping_confirmed_purchases SET inventory_record=p_plan->'record',
   inventory_started_at=coalesce(inventory_started_at,(p_plan->>'effective_at')::timestamptz,clock_timestamp())
   WHERE list_id=p_list;
 IF NOT FOUND THEN RAISE EXCEPTION 'shopping_list_missing'; END IF;
END $$;

-- Invoke the existing Shopping writer, including its locks, checks and command
-- replay, and persist the accompanying Inventory plan in this same transaction.
CREATE FUNCTION public.shopping_inventory_confirm(p_actor uuid,p_key uuid,p_intent jsonb,
 p_expected jsonb,p_decision jsonb,p_inventory jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE result jsonb; target bigint=(p_intent->>'id')::bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(109066);
 CASE p_intent->>'operation'
 WHEN 'checkout' THEN result=public.shopping_checkout_commit(p_actor,p_key,p_intent,p_expected,p_decision);
 WHEN 'receipt.confirm' THEN result=public.shopping_receipt_commit(p_actor,p_key,p_intent,p_expected,p_decision);
 ELSE RAISE EXCEPTION 'shopping_invalid_operation';
 END CASE;
 IF NOT (result->>'replayed')::boolean AND EXISTS (
   SELECT FROM public.shopping_confirmed_purchases WHERE list_id=target AND inventory_record IS NULL
 ) THEN PERFORM shopping_private.store_inventory(target,p_inventory); END IF;
 RETURN result;
END $$;

CREATE FUNCTION public.shopping_inventory_commit(p_operation text,p_id bigint,p_token text,p_plan jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE target bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(109066);
 PERFORM 1 FROM shopping_private.catalog_state WHERE singleton FOR UPDATE;
 IF p_operation='purchase' THEN target=p_id; END IF;
 IF md5(shopping_private.inventory_facts(target)::text) IS DISTINCT FROM p_token THEN
   RAISE EXCEPTION 'shopping_revision_stale';
 END IF;
 CASE p_operation
 WHEN 'count' THEN
   UPDATE public.shopping_catalog_items SET stock_quantity=(p_plan->>'quantity')::numeric,
     stock_unit=p_plan->>'unit',last_manual_count_at=clock_timestamp(),stock_revision=stock_revision+1 WHERE id=p_id;
 WHEN 'setting' THEN
   UPDATE public.shopping_list_types SET manage_inventory=(p_plan->>'enabled')::boolean,revision=revision+1 WHERE id=p_id;
   UPDATE shopping_private.catalog_state SET revision=revision+1 WHERE singleton;
 WHEN 'purchase' THEN PERFORM shopping_private.store_inventory(target,p_plan);
 ELSE RAISE EXCEPTION 'shopping_invalid_operation';
 END CASE;
END $$;

REVOKE ALL ON FUNCTION shopping_private.inventory_facts(bigint),shopping_private.store_inventory(bigint,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.shopping_inventory_state(bigint),
 public.shopping_inventory_confirm(uuid,uuid,jsonb,jsonb,jsonb,jsonb),public.shopping_inventory_commit(text,bigint,text,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.shopping_inventory_state(bigint),
 public.shopping_inventory_confirm(uuid,uuid,jsonb,jsonb,jsonb,jsonb),public.shopping_inventory_commit(text,bigint,text,jsonb)
 TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
