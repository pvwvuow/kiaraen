# App ↔ @kiaraENbot sync — proposal (not built)

Status: **proposal only.** Mohammad cancelled the bot's per-user API on
2026-12-25 («حذف کن کلا بخش api رو») and it was fully removed. Nothing here
rebuilds it. Any sync needs his explicit go-ahead first.

## What is aligned already (v0.9.0, app-side only)

The app learning model now matches the bot's rules locally, with no server
contact: 20-word units, immediate 10-question unit test (pass ≥ 7) →
✅⭐ / 📝 / ❌ states, later mistake flips a passed unit to ❌ until the
mistakes test is passed, SM-2 scheduling (ease 2.5, floor 1.3, cap 2.8),
XP (quiz XP capped 50/day), lookup + add-your-own-word, streak.

Caveat: the content differs. The bot teaches the 4,000-word book
(6 volumes × 30 units × 20); the app teaches its CEFR bank (A1–C2) chunked
into 20-word units. Same rules, different word lists — so progress cannot
merge word-for-word until one content set wins or a mapping exists.

## Options if Mohammad reopens sync

1. **Telegram login link (previously the stated direction).** App signs in
   with Telegram; bot Worker gets a small authenticated endpoint that
   exchanges a progress snapshot. This is new API surface on the bot —
   exactly what was cancelled — so it needs a fresh, explicit decision,
   ideally scoped to app sync only (not a general per-user API).
2. **One-way export/import.** Bot already has JSON export; app could import
   that file (and export its own state, which already syncs as one jsonb
   blob via Supabase `app_state`). No bot changes, no API. Manual, but
   zero new server surface.
3. **Shared backend.** Move both to one store (Supabase `app_state` exists;
   bot is Cloudflare D1). Biggest change, touches the live bot — not
   recommended without a separate plan.

Recommendation: option 2 first if he wants data moved at all; option 1 only
on his explicit reopening, with the content-set question decided first.
