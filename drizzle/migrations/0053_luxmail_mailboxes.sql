CREATE TABLE public.app_mailboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  address text NOT NULL,
  password_hash text NOT NULL,
  quota_gb int NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'active',
  session_hash text,
  session_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, address)
);
GRANT ALL ON public.app_mailboxes TO service_role;
ALTER TABLE public.app_mailboxes ENABLE ROW LEVEL SECURITY;
CREATE INDEX app_mailboxes_session_idx ON public.app_mailboxes (session_hash);

CREATE TABLE public.app_mailbox_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mailbox_id uuid NOT NULL REFERENCES public.app_mailboxes(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  external_id text,
  from_addr text NOT NULL,
  to_addr text NOT NULL,
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mailbox_id, external_id)
);
GRANT ALL ON public.app_mailbox_messages TO service_role;
ALTER TABLE public.app_mailbox_messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX app_mailbox_messages_box_idx ON public.app_mailbox_messages (mailbox_id, created_at DESC);