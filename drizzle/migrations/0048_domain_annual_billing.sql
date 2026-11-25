ALTER TABLE public.domain_listings ADD COLUMN renewal_price_cents bigint CHECK (renewal_price_cents BETWEEN 99 AND 100000000 AND renewal_price_cents >= price_cents);
ALTER TABLE public.domain_order_items ADD COLUMN renewal_price_cents bigint;
ALTER TABLE public.domain_orders ADD COLUMN stripe_subscription_id text UNIQUE, ADD COLUMN stripe_customer_id text, ADD COLUMN subscription_status text, ADD COLUMN current_period_end timestamptz, ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.reserve_domain_order(p_project uuid, p_account uuid, p_ids uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE oid uuid := gen_random_uuid(); n integer; total bigint;
BEGIN
 IF cardinality(p_ids)<1 OR cardinality(p_ids)>20 THEN RAISE EXCEPTION 'Choose 1 to 20 domains'; END IF;
 PERFORM id FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project ORDER BY id FOR UPDATE;
 SELECT count(*),sum(price_cents) INTO n,total FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project AND status='Available' AND NOT is_demo AND (reserved_until IS NULL OR reserved_until<now());
 IF n<>cardinality(p_ids) THEN RAISE EXCEPTION 'A domain is sold, reserved, or a sample listing'; END IF;
 IF cardinality(p_ids)>1 AND EXISTS(SELECT 1 FROM domain_listings WHERE id=ANY(p_ids) AND renewal_price_cents IS NOT NULL) THEN RAISE EXCEPTION 'Annual billing domains must be purchased separately'; END IF;
 INSERT INTO domain_orders(id,project_id,account_id,total_cents) VALUES(oid,p_project,p_account,total);
 INSERT INTO domain_order_items(order_id,listing_id,name,price_cents,renewal_price_cents) SELECT oid,id,name,price_cents,renewal_price_cents FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project;
 UPDATE domain_listings SET reserved_order=oid,reserved_until=now()+interval '35 minutes' WHERE id=ANY(p_ids) AND project_id=p_project;
 RETURN oid;
END $$;
REVOKE ALL ON FUNCTION public.reserve_domain_order(uuid,uuid,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_domain_order(uuid,uuid,uuid[]) TO service_role;