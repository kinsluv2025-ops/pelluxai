CREATE OR REPLACE FUNCTION public.reply_feedback_pin_dates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reply_feedback_pin_dates() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS reply_feedback_pin_dates ON public.reply_feedback;
CREATE TRIGGER reply_feedback_pin_dates
BEFORE INSERT OR UPDATE ON public.reply_feedback
FOR EACH ROW EXECUTE FUNCTION public.reply_feedback_pin_dates();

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
    and exists (
      select 1 from public.user_roles
      where user_id = _user_id
        and role = _role
    )
$function$;
REVOKE ALL ON FUNCTION extensions.has_role(uuid, public.app_role) FROM PUBLIC, anon;