-- 00010: cloud push 403 fix (2026-12-27).
--
-- app_state (00006) has RLS policies for `authenticated`, but no table
-- GRANT was ever issued. On projects where new public tables are not
-- auto-exposed to the Data API, PostgREST answers 403 (42501
-- permission denied) before RLS is even evaluated — exactly what the
-- app diag showed on Mohammad's phone (sync.cloud push status 403)
-- while bot sync worked. Grant the minimum the client uses; RLS
-- policies still restrict every row to its owner.
-- Idempotent — safe to re-run in the Supabase SQL editor.

grant select, insert, update, delete on public.app_state to authenticated;
grant select on public.telegram_links to authenticated;
