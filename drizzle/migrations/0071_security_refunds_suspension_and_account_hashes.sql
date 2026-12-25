-- 1. App-user password hashes: no direct browser reads; owner screens read safe columns server-side.
DROP POLICY IF EXISTS "owners read their project accounts" ON public.project_accounts;
REVOKE ALL ON public.project_accounts FROM anon, authenticated;
DROP POLICY IF EXISTS "No direct client access" ON public.project_accounts;
CREATE POLICY "No direct client access" ON public.project_accounts AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 2. Notifications: browsers may only mark their own notifications read.
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
DROP POLICY IF EXISTS "suspended users cannot update" ON public.notifications;
CREATE POLICY "suspended users cannot update" ON public.notifications AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (select extensions.is_suspended((select auth.uid()))));

-- 3. Notification settings: suspended accounts cannot write.
DROP POLICY IF EXISTS "suspended users cannot insert" ON public.notification_preferences;
CREATE POLICY "suspended users cannot insert" ON public.notification_preferences AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (select extensions.is_suspended((select auth.uid()))));
DROP POLICY IF EXISTS "suspended users cannot update" ON public.notification_preferences;
CREATE POLICY "suspended users cannot update" ON public.notification_preferences AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (select extensions.is_suspended((select auth.uid()))));

-- 4. Reply feedback: suspended accounts cannot write.
DROP POLICY IF EXISTS "suspended users cannot insert" ON public.reply_feedback;
CREATE POLICY "suspended users cannot insert" ON public.reply_feedback AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (select extensions.is_suspended((select auth.uid()))));
DROP POLICY IF EXISTS "suspended users cannot update" ON public.reply_feedback;
CREATE POLICY "suspended users cannot update" ON public.reply_feedback AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT (select extensions.is_suspended((select auth.uid()))));
DROP POLICY IF EXISTS "suspended users cannot delete" ON public.reply_feedback;
CREATE POLICY "suspended users cannot delete" ON public.reply_feedback AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT (select extensions.is_suspended((select auth.uid()))));

-- 5. Refunded or disputed top-ups take their credits back, once per refunded share.
ALTER TABLE public.credit_purchases
  ADD COLUMN IF NOT EXISTS refunded_credits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

CREATE OR REPLACE FUNCTION public.reverse_credit_purchase(_session_id text, _fraction numeric)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid; v_user uuid; v_credits integer; v_done integer; v_target integer; v_delta integer;
BEGIN
  SELECT id, user_id, credits, refunded_credits INTO v_id, v_user, v_credits, v_done
    FROM public.credit_purchases
    WHERE stripe_session_id = _session_id AND status = 'completed'
    FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_target := LEAST(v_credits, ceil(v_credits * LEAST(GREATEST(COALESCE(_fraction, 0), 0), 1))::integer);
  v_delta := v_target - v_done;
  IF v_delta <= 0 THEN RETURN 0; END IF;
  UPDATE public.profiles SET purchased_credits = GREATEST(0, purchased_credits - v_delta) WHERE id = v_user;
  UPDATE public.credit_purchases SET refunded_credits = v_target, refunded_at = now() WHERE id = v_id;
  RETURN v_delta;
END;
$$;
REVOKE ALL ON FUNCTION public.reverse_credit_purchase(text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_credit_purchase(text, numeric) TO service_role;