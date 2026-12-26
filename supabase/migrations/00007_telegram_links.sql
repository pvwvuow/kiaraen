-- 00007: Telegram account links + OAuth-friendly profile creation.
--
-- One Supabase user (auth.users.id) is the canonical Kiara account.
-- Email/password, Google OAuth and Telegram all resolve to that same id:
--   * Google  → Supabase Auth provider (no table needed)
--   * Telegram → the @kiaraENbot Worker verifies the user inside Telegram
--     (deep-link code + in-bot confirmation) and writes the binding here
--     with the service_role key. Clients can only READ their own link;
--     there is deliberately no insert/update/delete policy for them, so a
--     signed-in user can never claim somebody else's Telegram account.
--
-- ⚠️ Run this in the Supabase SQL editor if the project was bootstrapped
-- before this file existed (idempotent — safe to re-run).

create table if not exists public.telegram_links (
    user_id           uuid primary key references auth.users(id) on delete cascade,
    telegram_id       bigint not null unique,
    telegram_username text,
    linked_at         timestamptz not null default now(),
    last_seen_at      timestamptz not null default now()
);

alter table public.telegram_links enable row level security;

drop policy if exists "telegram_links_select_own" on public.telegram_links;
create policy "telegram_links_select_own" on public.telegram_links
    for select to authenticated
    using (auth.uid() = user_id);
-- No write policies: only the bot Worker (service_role, bypasses RLS)
-- creates/changes/removes links, after verifying the Telegram side.

-- Profile creation for every sign-in method: Google sends full_name/name
-- + avatar_url/picture, Telegram (Worker-created user) sends display_name,
-- email signup sends display_name. Synthetic Telegram emails
-- (tg<id>@telegram.invalid) must never become the visible name.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, display_name, avatar_url)
    values (
        new.id,
        coalesce(
            nullif(new.raw_user_meta_data ->> 'display_name', ''),
            nullif(new.raw_user_meta_data ->> 'full_name', ''),
            nullif(new.raw_user_meta_data ->> 'name', ''),
            case when new.email like '%@telegram.invalid' then 'زبان‌آموز کیارا'
                 else split_part(new.email, '@', 1) end
        ),
        coalesce(
            nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
            nullif(new.raw_user_meta_data ->> 'picture', '')
        )
    )
    on conflict (id) do nothing;

    insert into public.user_stats (user_id) values (new.id)
    on conflict (user_id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
