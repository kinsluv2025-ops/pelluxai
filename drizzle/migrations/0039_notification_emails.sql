ALTER TABLE public.notifications ADD COLUMN email_status text;
UPDATE public.notifications SET email_status = 'skipped' WHERE email_status IS NULL;
CREATE INDEX notifications_email_pending_idx ON public.notifications (created_at) WHERE email_status IS NULL;