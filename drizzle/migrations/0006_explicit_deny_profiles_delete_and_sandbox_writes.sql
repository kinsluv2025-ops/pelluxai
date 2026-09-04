-- Make the fail-closed intent explicit for profiles deletes and sandbox writes.
-- Profiles are never deleted from the client; account removal is a privileged
-- server-side operation (service_role), which bypasses RLS.
DROP POLICY IF EXISTS "no client profile deletes" ON public.profiles;
CREATE POLICY "no client profile deletes"
ON public.profiles
FOR DELETE
TO anon, authenticated
USING (false);

-- Sandboxes are created, updated and torn down exclusively by trusted server
-- functions using the service role. Clients may only read their own rows.
DROP POLICY IF EXISTS "no client sandbox inserts" ON public.sandboxes;
CREATE POLICY "no client sandbox inserts"
ON public.sandboxes
FOR INSERT
TO anon, authenticated
WITH CHECK (false);

DROP POLICY IF EXISTS "no client sandbox updates" ON public.sandboxes;
CREATE POLICY "no client sandbox updates"
ON public.sandboxes
FOR UPDATE
TO anon, authenticated
USING (false)
WITH CHECK (false);

DROP POLICY IF EXISTS "no client sandbox deletes" ON public.sandboxes;
CREATE POLICY "no client sandbox deletes"
ON public.sandboxes
FOR DELETE
TO anon, authenticated
USING (false);

GRANT SELECT ON public.sandboxes TO authenticated;
GRANT ALL ON public.sandboxes TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;