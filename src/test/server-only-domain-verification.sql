-- Run against Lovable Cloud with the SQL tool. Every change is undone: the block always ends by raising.
-- Success ends with "ROLLBACK_OK"; any other message is a failed check.
DO $$
DECLARE
  u uuid; p uuid; v boolean; d text;
BEGIN
  SELECT user_id, id INTO u, p FROM public.projects WHERE custom_domain IS NULL ORDER BY created_at LIMIT 1;
  IF p IS NULL THEN RAISE EXCEPTION 'No project without a domain to test with'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- The owner can still save a domain.
  UPDATE public.projects SET custom_domain = 'rule-test.example.com' WHERE id = p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner could not save a domain'; END IF;

  -- The owner cannot mark it verified, alone or together with another field.
  BEGIN
    UPDATE public.projects SET custom_domain_verified = true WHERE id = p;
    RAISE EXCEPTION 'FAIL: owner marked a domain verified';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.projects SET custom_domain = 'other.example.com', custom_domain_verified = true WHERE id = p;
    RAISE EXCEPTION 'FAIL: owner marked a new domain verified';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- The server can mark it verified after its DNS check.
  RESET ROLE;
  SET LOCAL ROLE service_role;
  UPDATE public.projects SET custom_domain_verified = true WHERE id = p;
  SELECT custom_domain_verified INTO v FROM public.projects WHERE id = p;
  IF v IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: server could not mark the domain verified'; END IF;
  RESET ROLE;

  -- A verified owner who then changes the address loses the mark; unrelated edits keep it.
  SET LOCAL ROLE authenticated;
  UPDATE public.projects SET description = description WHERE id = p;
  SELECT custom_domain_verified INTO v FROM public.projects WHERE id = p;
  IF v IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: an unrelated edit cleared the verified mark'; END IF;
  UPDATE public.projects SET custom_domain = 'swapped.example.com' WHERE id = p;
  SELECT custom_domain_verified, custom_domain INTO v, d FROM public.projects WHERE id = p;
  IF v IS NOT FALSE OR d <> 'swapped.example.com' THEN RAISE EXCEPTION 'FAIL: verified mark carried over to a changed address'; END IF;
  RESET ROLE;

  RAISE EXCEPTION 'ROLLBACK_OK';
END $$;
