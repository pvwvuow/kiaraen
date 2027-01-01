-- 00011: profiles has RLS policies (00003) but no table GRANT, the same gap
-- 00010 fixed for app_state. Where new tables are not auto-exposed to the
-- Data API, reading/updating the name and daily goal answers 403.
-- RLS still limits every row to its owner. Safe to re-run.

grant select, update on public.profiles to authenticated;
