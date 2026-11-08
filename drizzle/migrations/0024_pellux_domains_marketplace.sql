CREATE TABLE public.domain_listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 name text NOT NULL, price_cents bigint NOT NULL CHECK (price_cents BETWEEN 100 AND 100000000), description text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'Business',
 status text NOT NULL DEFAULT 'Available' CHECK(status IN ('Available','Sold')), is_demo boolean NOT NULL DEFAULT false,
 reserved_order uuid, reserved_until timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(project_id,name)
);
GRANT SELECT ON public.domain_listings TO anon, authenticated;
GRANT ALL ON public.domain_listings TO service_role;
ALTER TABLE public.domain_listings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public domain catalog" ON public.domain_listings FOR SELECT TO anon, authenticated USING (true);
CREATE TABLE public.domain_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 account_id uuid NOT NULL, total_cents bigint NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','cancelled')),
 stripe_session_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz, transfer_status text NOT NULL DEFAULT 'Awaiting payment'
);
GRANT ALL ON public.domain_orders TO service_role;
ALTER TABLE public.domain_orders ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.domain_order_items (
 order_id uuid NOT NULL REFERENCES public.domain_orders(id) ON DELETE CASCADE, listing_id uuid NOT NULL REFERENCES public.domain_listings(id), name text NOT NULL, price_cents bigint NOT NULL, PRIMARY KEY(order_id,listing_id)
);
GRANT ALL ON public.domain_order_items TO service_role;
ALTER TABLE public.domain_order_items ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.domain_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE, listing_id uuid NOT NULL REFERENCES public.domain_listings(id) ON DELETE CASCADE,
 account_id uuid NOT NULL, amount_cents bigint NOT NULL CHECK(amount_cents>0), message text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.domain_offers TO service_role;
ALTER TABLE public.domain_offers ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.reserve_domain_order(p_project uuid,p_account uuid,p_ids uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE oid uuid := gen_random_uuid(); n integer; total bigint;
BEGIN
 IF cardinality(p_ids)<1 OR cardinality(p_ids)>20 THEN RAISE EXCEPTION 'Choose 1 to 20 domains'; END IF;
 PERFORM id FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project ORDER BY id FOR UPDATE;
 SELECT count(*),sum(price_cents) INTO n,total FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project AND status='Available' AND NOT is_demo AND (reserved_until IS NULL OR reserved_until<now());
 IF n<>cardinality(p_ids) THEN RAISE EXCEPTION 'A domain is sold, reserved, or a sample listing'; END IF;
 INSERT INTO domain_orders(id,project_id,account_id,total_cents) VALUES(oid,p_project,p_account,total);
 INSERT INTO domain_order_items SELECT oid,id,name,price_cents FROM domain_listings WHERE id=ANY(p_ids) AND project_id=p_project;
 UPDATE domain_listings SET reserved_order=oid,reserved_until=now()+interval '35 minutes' WHERE id=ANY(p_ids) AND project_id=p_project;
 RETURN oid;
END $$;
REVOKE ALL ON FUNCTION public.reserve_domain_order(uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_domain_order(uuid,uuid,uuid[]) TO service_role;
CREATE OR REPLACE FUNCTION public.complete_domain_order(p_order uuid,p_session text,p_amount bigint,p_currency text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o domain_orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM domain_orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR o.stripe_session_id IS DISTINCT FROM p_session OR o.total_cents<>p_amount OR p_currency<>'usd' THEN RAISE EXCEPTION 'Payment details do not match'; END IF;
 IF o.status='paid' THEN RETURN true; END IF;
 IF o.status<>'pending' THEN RAISE EXCEPTION 'Order is not payable'; END IF;
 PERFORM id FROM domain_listings WHERE id IN (SELECT listing_id FROM domain_order_items WHERE order_id=p_order) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM domain_listings WHERE id IN (SELECT listing_id FROM domain_order_items WHERE order_id=p_order) AND (status='Sold' OR reserved_order IS DISTINCT FROM p_order)) THEN RAISE EXCEPTION 'Domain reservation conflict; contact support'; END IF;
 UPDATE domain_listings SET status='Sold',reserved_until=NULL WHERE id IN (SELECT listing_id FROM domain_order_items WHERE order_id=p_order);
 UPDATE domain_orders SET status='paid',paid_at=now(),transfer_status='Transfer pending' WHERE id=p_order;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.complete_domain_order(uuid,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_domain_order(uuid,text,bigint,text) TO service_role;
INSERT INTO public.domain_listings(project_id,name,price_cents,description,category,is_demo) VALUES
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','example.com',249900,'A memorable .com for your next big idea.','Business',true),
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','brandname.io',189900,'A sharp identity for a modern technology brand.','Technology',true),
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','startup.ai',590000,'Built for the next generation of AI companies.','AI',true),
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','orbitstudio.com',320000,'A creative home for design and digital craft.','Creative',true),
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','getbloom.co',95000,'A fresh, approachable name with room to grow.','Lifestyle',true),
('d8247d1d-7d1a-4eab-b06a-5ae1e511358a','northpay.io',420000,'A confident name for a finance platform.','Finance',true);