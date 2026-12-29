# Kiara v0.10.15 bug-fix audit 2026-12-29
Mohammad: v0.10.14 badly broken, old stuff brought back. Bugs only, no features.
Fixed: quiz leave mid-feedback losing tick/kind; stale qkind/placement on failed quiz build; read-only unit showing ❌ pre-test; mistake tombstone stale-count resurrection + merge Frankenstein; goNext double-tap XP bypass; reminder 21:00 chip missing; pronunciation hang/late-failure; stale diag versionCode/version strings bumped 0.10.15/vc29.
Flagged not changed (possible bot parity, needs confirmation): pass promotes/forgives all 20; threshold scales with total; counters seen-vs-learned/home denominator; economy max-merge.
Tests: test_live, test_auth, test_curriculum, test_structure_parity all ok.
Publish: NOT published. Needs GitHub workflow upload to feat/integration-v0.9 (browser/Allow) like v0.10.14, signed minified, verify APK <20MB icon/version/signature. Local tree already at 0.10.15/vc29.
UI root cause: .kp overlay proxies old prototype (20 old screens, CEFR, demo data) in kiara-app.html — old layer leaking.
UI fixed: empty quiz/topic/level guards, drill-down reset on nav, stats 101v102, collection counts dedup, duplicate version/update rows, search hiding match, unit pill/test button, invented default collections.
Remaining known: CEFR labels still visible home/cards/progress/awards/topic filters + hidden CEFR DOM/placement; duplicate sections (progress old badges, profile awards, home flashcard/review same queue, discover repeats shelf); sticky CTA covering rows; minor weekday Latin digits, dead award tiles, login head mismatch.
