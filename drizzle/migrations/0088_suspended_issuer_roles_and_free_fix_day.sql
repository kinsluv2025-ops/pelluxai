-- 1. Roles issued by a currently suspended account are not honoured.
CREATE OR REPLACE FUNCTION extensions.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  select _user_id is not null and exists (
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

-- 2. Free repairs are handed back to the day they were taken on, never to today.
ALTER TABLE public.project_build_runs ADD COLUMN IF NOT EXISTS free_fix_day date;

CREATE OR REPLACE FUNCTION public.claim_free_fix_day(_user_id uuid, _limit integer)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE claimed date;
BEGIN
  IF _limit <= 0 THEN RETURN NULL; END IF;
  INSERT INTO public.free_fix_usage AS u (user_id, day, used)
  VALUES (_user_id, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET used = u.used + 1
    WHERE u.used < _limit
  RETURNING u.day INTO claimed;
  RETURN claimed;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_free_fix_day(_user_id uuid, _day date)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.free_fix_usage SET used = greatest(used - 1, 0)
  WHERE user_id = _user_id AND day = _day;
$$;

REVOKE ALL ON FUNCTION public.claim_free_fix_day(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_free_fix_day(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_free_fix_day(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_free_fix_day(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_project_build(_id uuid, _project uuid, _user uuid, _failed boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r public.project_build_runs;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id=_project AND user_id=_user) THEN RAISE EXCEPTION 'Forbidden'; END IF;
 INSERT INTO public.project_build_runs(id,project_id,user_id,status) VALUES (_id,_project,_user,CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END) ON CONFLICT(id) DO NOTHING;
 SELECT * INTO r FROM public.project_build_runs WHERE id=_id FOR UPDATE;
 IF r.user_id<>_user OR r.project_id<>_project THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF r.status IN ('pending','running') THEN
  IF r.held>0 THEN PERFORM public.grant_credits_frac(_user,r.held); END IF;
  -- Give the repair back to the day it was taken on; a build without a recorded day uses its own start day.
  IF r.free_fix THEN PERFORM public.release_free_fix_day(_user, coalesce(r.free_fix_day, (r.created_at AT TIME ZONE 'utc')::date)); END IF;
  UPDATE public.project_build_runs SET status=CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END,held=0,free_fix=false WHERE id=_id;
  RETURN CASE WHEN _failed THEN 'failed' ELSE 'cancelled' END;
 END IF;
 RETURN r.status;
END $function$;

COMMENT ON FUNCTION public.release_free_fix(uuid) IS 'DEPRECATED: replaced by release_free_fix_day(uuid, date)';
COMMENT ON FUNCTION public.claim_free_fix(uuid, integer) IS 'DEPRECATED: replaced by claim_free_fix_day(uuid, integer)';