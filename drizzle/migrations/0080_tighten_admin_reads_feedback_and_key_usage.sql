-- Admin screens read through server functions that return only safe columns; direct reads are owner-only.
ALTER POLICY "own purchases" ON public.credit_purchases USING (auth.uid() = user_id);
ALTER POLICY "own sandboxes" ON public.sandboxes USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "admins read generations" ON public.generations;

-- A rating may only point at a project its author owns, on update as well as on insert.
ALTER POLICY "Own feedback update" ON public.reply_feedback
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND project_id IN (SELECT p.id FROM public.projects p WHERE p.user_id = (SELECT auth.uid()))
  );

-- The last-used time of an API key is recorded by the server only.
CREATE OR REPLACE FUNCTION public.enforce_user_api_key_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('user_api_keys:' || NEW.user_id::text));
    IF (SELECT count(*) FROM public.user_api_keys WHERE user_id = NEW.user_id AND revoked_at IS NULL) >= 5 THEN
      RAISE EXCEPTION 'You already have 5 active keys. Revoke one before creating another.';
    END IF;
    IF current_user <> 'service_role' AND current_user <> 'postgres' THEN
      NEW.last_used_at := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF current_user <> 'service_role' AND current_user <> 'postgres' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.key_hash IS DISTINCT FROM OLD.key_hash
       OR NEW.key_prefix IS DISTINCT FROM OLD.key_prefix
       OR NEW.last_four IS DISTINCT FROM OLD.last_four
       OR NEW.last_used_at IS DISTINCT FROM OLD.last_used_at
       OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
      RAISE EXCEPTION 'This key field cannot be changed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;