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
      -- The creation time is always the server's clock, never a value the caller sends.
      NEW.created_at := now();
    END IF;
    RETURN NEW;
  END IF;
  IF current_user <> 'service_role' AND current_user <> 'postgres' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.key_hash IS DISTINCT FROM OLD.key_hash
       OR NEW.key_prefix IS DISTINCT FROM OLD.key_prefix
       OR NEW.last_four IS DISTINCT FROM OLD.last_four
       OR NEW.last_used_at IS DISTINCT FROM OLD.last_used_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
      RAISE EXCEPTION 'This key field cannot be changed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;