-- Move helper functions out of the public API schema, tighten is_admin semantics,
-- and add a user-scoped error_logs policy.

-- Ensure authenticated can reference helpers in extensions.
grant usage on schema extensions to authenticated;

-- 1. Recreate helper functions in extensions schema (not exposed via PostgREST).
create or replace function extensions.has_role(_user_id uuid, _role app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and role = _role
  )
$$;

create or replace function extensions.is_admin(_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and role in ('SUPER_ADMIN', 'ADMIN')
  )
$$;

grant execute on function extensions.has_role(uuid, app_role) to authenticated;
grant execute on function extensions.is_admin(uuid) to authenticated;

-- 2. Drop policies that reference the public helpers before dropping the helpers.
drop policy if exists "admins read audit" on public.admin_audit_logs;
drop policy if exists "own usage" on public.api_usage;
drop policy if exists "admins read conversations" on public.conversations;
drop policy if exists "admins read errors" on public.error_logs;
drop policy if exists "admins read generations" on public.generations;
drop policy if exists "own profile" on public.profiles;
drop policy if exists "admins read projects" on public.projects;
drop policy if exists "read own roles" on public.user_roles;

-- 3. Remove public helpers so they are no longer directly callable via the Data API.
drop function if exists public.has_role(uuid, app_role);
drop function if exists public.is_admin(uuid);

-- 4. Revoke direct execution of the trigger-only function from API roles.
revoke execute on function public.handle_new_user() from anon, authenticated;

-- 5. Recreate policies using the extensions helpers and proper admin semantics.
create policy "admins read audit"
  on public.admin_audit_logs
  for select
  to authenticated
  using (extensions.is_admin(auth.uid()));

create policy "own usage"
  on public.api_usage
  for select
  to authenticated
  using ((auth.uid() = user_id) or extensions.is_admin(auth.uid()));

create policy "admins read conversations"
  on public.conversations
  for select
  to authenticated
  using (extensions.is_admin(auth.uid()));

create policy "admins read errors"
  on public.error_logs
  for select
  to authenticated
  using (extensions.is_admin(auth.uid()));

-- Users can also read their own error logs.
create policy "users read own error logs"
  on public.error_logs
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "admins read generations"
  on public.generations
  for select
  to authenticated
  using (extensions.is_admin(auth.uid()));

create policy "own profile"
  on public.profiles
  for select
  to authenticated
  using ((auth.uid() = id) or extensions.is_admin(auth.uid()));

create policy "admins read projects"
  on public.projects
  for select
  to authenticated
  using (extensions.is_admin(auth.uid()));

create policy "read own roles"
  on public.user_roles
  for select
  to authenticated
  using ((auth.uid() = user_id) or extensions.is_admin(auth.uid()));