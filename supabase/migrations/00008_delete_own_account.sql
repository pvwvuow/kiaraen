-- 00008: in-app account deletion (market requirement).
--
-- The client (anon key + user JWT) cannot call the Supabase Admin API, so
-- deletion goes through this SECURITY DEFINER RPC: a signed-in user can
-- delete exactly their own auth.users row, nothing else. Every user table
-- (profiles, user_stats, user_word_progress, review_log, lesson_progress,
-- quiz_attempts, app_state, telegram_links) references auth.users with
-- ON DELETE CASCADE, so the account and all cloud learning data go in one
-- statement. The Telegram bot's own data is separate: the bot already has
-- «حذف همه دیتای من» and deleting the app account only removes the link.
--
-- ⚠️ Run this in the Supabase SQL editor of the Kiara project
-- (idempotent — safe to re-run). Until it is applied, the app's delete
-- button fails honestly instead of pretending the account is gone.

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    uid uuid := auth.uid();
begin
    if uid is null then
        raise exception 'not authenticated';
    end if;
    delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_own_account() from public;
revoke all on function public.delete_own_account() from anon;
grant execute on function public.delete_own_account() to authenticated;
