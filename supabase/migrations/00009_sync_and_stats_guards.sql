-- 00009: server-side guards the audit found missing (2026-12-26).
-- Idempotent — safe to re-run in the SQL editor.

-- 1. app_state gets the same LWW guard as the other state tables (00005):
--    a stale device's upsert arriving after a newer blob must not
--    overwrite it server-side. client_updated_at is the edit timestamp
--    the client preserves, so the comparison is meaningful.
drop trigger if exists trg_app_state_lww on public.app_state;
create trigger trg_app_state_lww
    before insert or update on public.app_state
    for each row execute function public.lww_guard();

-- 2. Client-writable economy fields get sane bounds: review_log.xp was an
--    unbounded smallint (one insert of xp=32767 inflated total_xp, shown
--    as coins natively) and quiz_attempts allowed score > total.
-- Clamp any pre-existing out-of-range rows first, otherwise adding the
-- constraints below fails on dirty data and the whole migration aborts.
update public.review_log set xp = least(20, greatest(0, xp))
 where xp < 0 or xp > 20;
update public.quiz_attempts
   set total = least(100, greatest(0, total)),
       score = least(least(100, greatest(0, total)), greatest(0, score))
 where total < 0 or total > 100 or score < 0 or score > total;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'review_log_xp_range') then
        alter table public.review_log
            add constraint review_log_xp_range check (xp between 0 and 20);
    end if;
    if not exists (select 1 from pg_constraint where conname = 'quiz_attempts_score_le_total') then
        alter table public.quiz_attempts
            add constraint quiz_attempts_score_le_total
            check (total between 0 and 100 and score between 0 and total);
    end if;
end $$;

-- 3. Deleting learned progress (RLS allows it) must decrement the stats
--    counters — the 00004 trigger only handled insert/update.
create or replace function public.bump_stats_on_progress_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.user_stats
       set total_learned  = greatest(0, total_learned
                            - (case when old.learned_at is not null then 1 else 0 end)),
           total_mastered = greatest(0, total_mastered
                            - (case when old.status = 'mastered' then 1 else 0 end)),
           updated_at = now()
     where user_id = old.user_id;
    return old;
end;
$$;

drop trigger if exists trg_progress_delete_stats on public.user_word_progress;
create trigger trg_progress_delete_stats
    after delete on public.user_word_progress
    for each row execute function public.bump_stats_on_progress_delete();
