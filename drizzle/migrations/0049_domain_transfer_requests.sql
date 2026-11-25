CREATE TABLE public.domain_transfer_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.project_accounts(id) ON DELETE CASCADE,
 domain text NOT NULL CHECK (char_length(domain) BETWEEN 4 AND 253),
 current_registrar text NOT NULL CHECK (char_length(current_registrar) BETWEEN 1 AND 100),
 contact_email text,
 status text NOT NULL DEFAULT 'New' CHECK (status IN ('New','Under review','Contacted','Closed')),
 offer_percent integer NOT NULL DEFAULT 20 CHECK (offer_percent = 20),
 offer_scope text NOT NULL DEFAULT 'transfer_and_first_year' CHECK (offer_scope = 'transfer_and_first_year'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (project_id, account_id, domain)
);
GRANT ALL ON TABLE public.domain_transfer_requests TO service_role;
REVOKE ALL ON TABLE public.domain_transfer_requests FROM anon, authenticated;
ALTER TABLE public.domain_transfer_requests ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.domain_transfer_requests IS 'Service-only transfer inquiries. Project-session authentication and owner checks occur in the domains API. Request status never confirms registrar completion.';
CREATE INDEX domain_transfer_requests_project_created ON public.domain_transfer_requests(project_id, created_at DESC);