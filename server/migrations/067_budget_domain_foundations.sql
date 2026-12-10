-- Migration 067: Budget reporting and category settings decision boundaries.
-- Proposed after 065; 066 belongs to household inventory. No historical data changes.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE FUNCTION public.budget_policy_facts(p_category_id bigint, p_account_id bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT jsonb_build_object(
    'category_id', p_category_id::text,
    'category_type', c.type, 'category_active', c.is_active, 'savings_role', c.savings_role,
    'account_id', p_account_id::text, 'account_status', a.status,
    'current_policy', p.policy, 'current_destination', p.savings_account_id::text,
    'policy_version', extract(epoch FROM p.updated_at)::text
  )
  FROM (SELECT 1) seed
  LEFT JOIN public.categories c ON c.id = p_category_id
  LEFT JOIN public.budget_unused_balance_policies p ON p.category_id = p_category_id
  LEFT JOIN public.savings_accounts a ON a.id = p_account_id;
$$;

CREATE FUNCTION public.persist_budget_policy(p_category_id bigint, p_policy text, p_account_id bigint, p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'יש לנסות שוב בבידוד READ COMMITTED' USING ERRCODE='22023';
  END IF;
  -- Use the same acquisition order as disposition, Savings and category writers.
  LOCK TABLE public.transactions IN SHARE ROW EXCLUSIVE MODE;
  LOCK TABLE public.budget_unused_balance_policies IN SHARE ROW EXCLUSIVE MODE;
  PERFORM id FROM public.categories WHERE id = p_category_id FOR UPDATE;
  PERFORM id FROM public.savings_accounts WHERE id = p_account_id FOR UPDATE;
  IF public.budget_policy_facts(p_category_id, p_account_id) IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'ההגדרות השתנו. יש לרענן ולנסות שוב' USING ERRCODE='40001';
  END IF;
  IF p_policy IS NULL THEN
    DELETE FROM public.budget_unused_balance_policies WHERE category_id = p_category_id;
  ELSE
    INSERT INTO public.budget_unused_balance_policies(category_id, policy, savings_account_id)
      VALUES (p_category_id, p_policy, p_account_id)
    ON CONFLICT (category_id) DO UPDATE SET policy = excluded.policy,
      savings_account_id = excluded.savings_account_id, updated_at = now();
  END IF;
  RETURN jsonb_build_object('category_id', p_category_id::text, 'policy', p_policy, 'savings_account_id', p_account_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.budget_policy_facts(bigint,bigint), public.persist_budget_policy(bigint,text,bigint,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.budget_policy_facts(bigint,bigint), public.persist_budget_policy(bigint,text,bigint,jsonb) TO service_role;
DROP FUNCTION public.set_budget_unused_balance_policy(bigint,text);
DROP FUNCTION public.set_budget_unused_balance_policy(bigint,text,bigint);
CREATE FUNCTION public.budget_settings_category_facts()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'category', to_jsonb(c), 'category_id', c.id::text,
    'recurring_amount', d.amount_text, 'policy', p.policy,
    'savings_account_id', p.savings_account_id::text
  ) ORDER BY c.type,c.name,c.id), '[]'::jsonb)
  FROM public.categories c
  LEFT JOIN public.budget_recurring_defaults_read d ON d.category_id = c.id
  LEFT JOIN public.budget_unused_balance_policies_read p ON p.category_id = c.id;
$$;
REVOKE ALL ON FUNCTION public.budget_settings_category_facts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.budget_settings_category_facts() TO service_role;

-- Single-statement snapshot. Project only the fields consumed by Budget reports.
CREATE FUNCTION public.budget_report_facts(p_year integer, p_with_cash boolean)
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
      SELECT jsonb_agg(jsonb_build_object('date', t.transaction_date, 'amount', t.total_amount::text,
        'category_id', t.category_id::text, 'category_name', c.name, 'category_icon', c.icon))
      FROM public.budget_actual_transactions(b.first_day, b.last_day) t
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
REVOKE ALL ON FUNCTION public.budget_report_facts(integer,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.budget_report_facts(integer,boolean) TO service_role;
DROP VIEW public.budget_month_category_actuals;
COMMIT;
