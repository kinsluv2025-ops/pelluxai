REVOKE ALL ON FUNCTION public.grant_credits(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.spend_credits(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_credits(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.spend_credits(uuid, integer, boolean) TO service_role;