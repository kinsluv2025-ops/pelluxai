-- Duplicate now copies files as written (like a remix). The guess-based rewriting of
-- service settings is retired; the owner-only duplicate_project(uuid, text, text) copy,
-- which unlinks the original's own cloud backend, stays.
DROP FUNCTION IF EXISTS public.duplicate_project_with_integrations(uuid, text, text, boolean);
DROP FUNCTION IF EXISTS public.disconnect_duplicate_file(text, text, jsonb);
DROP FUNCTION IF EXISTS public.duplicate_service_setting(text);