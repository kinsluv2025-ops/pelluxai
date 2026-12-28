-- 1. A suspended account passes no staff check, whatever roles it still holds.
CREATE OR REPLACE FUNCTION extensions.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select _user_id is not null
    and not exists (select 1 from public.profiles s where s.id = _user_id and s.suspended)
    and exists (
      select 1 from public.user_roles r
      where r.user_id = _user_id
        and r.role in ('SUPER_ADMIN'::public.app_role, 'ADMIN'::public.app_role)
        and not exists (
          select 1 from public.profiles p
          where p.id = r.created_by and p.id <> r.user_id and p.suspended
        )
    )
$function$;

CREATE OR REPLACE FUNCTION extensions.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select _user_id is not null
    and (
      _user_id = (select auth.uid())
      or coalesce((select auth.role()), '') not in ('authenticated', 'anon')
    )
    and not exists (select 1 from public.profiles s where s.id = _user_id and s.suspended)
    and exists (
      select 1 from public.user_roles r
      where r.user_id = _user_id
        and r.role = _role
        and not exists (
          select 1 from public.profiles p
          where p.id = r.created_by and p.id <> r.user_id and p.suspended
        )
    )
$function$;

-- 2. The revocation time of an API key is always the server's clock.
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
      -- A new key always starts active; it can only be revoked afterwards.
      NEW.revoked_at := NULL;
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
    -- Revoking records the server's time, never one the caller sends.
    IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
      NEW.revoked_at := now();
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;