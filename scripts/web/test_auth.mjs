// Offline checks for web/kiara-auth.js auth additions (no DOM needed):
//  - the file parses
//  - the bundled SHA-256 produces the RFC 7636 PKCE challenge vector
//    (crypto.subtle is not guaranteed in a file:// WebView, so Google
//    sign-in depends on this implementation being exact)
// Run: node scripts/web/test_auth.mjs
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../web/kiara-auth.js", import.meta.url), "utf8");
new vm.Script(src); // syntax check

const start = src.indexOf("function sha256Bytes");
const end = src.indexOf("function openExternal");
if (start < 0 || end < 0) { console.error("FAIL: sha256Bytes not found"); process.exit(1); }
const sha256Bytes = vm.runInNewContext(src.slice(start, end) + "\nsha256Bytes");
const b64url = bytes => Buffer.from(bytes).toString("base64url");

const cases = [
  ["", "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU"],
  ["abc", "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0"],
  // RFC 7636 appendix B: verifier -> challenge
  ["dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
   "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"],
];
for (const [input, expected] of cases) {
  const got = b64url(sha256Bytes(input));
  if (got !== expected) {
    console.error(`FAIL: sha256(${JSON.stringify(input)}) = ${got}, want ${expected}`);
    process.exit(1);
  }
  console.log("ok - PKCE challenge vector", JSON.stringify(input.slice(0, 12)));
}
// Google OAuth prep guard: the exact Supabase callback registered in
// Google Cloud must stay identical across the docs and the example config,
// or sign-in fails with redirect_uri_mismatch. Project URL is public;
// no secret belongs in any of these files.
const CALLBACK = "https://nuoqdzgujochjdmeztxv.supabase.co/auth/v1/callback";
for (const rel of ["../../docs/12-release-checklist.md",
                   "../../docs/10-auth-google-telegram.md"]) {
  const doc = fs.readFileSync(new URL(rel, import.meta.url), "utf8");
  if (!doc.includes(CALLBACK)) {
    console.error(`FAIL: ${rel} missing exact Google callback ${CALLBACK}`);
    process.exit(1);
  }
  if (/GOCSPX-|service_role[^\n]*=\s*\S{20,}/.test(doc)) {
    console.error(`FAIL: ${rel} looks like it contains a secret value`);
    process.exit(1);
  }
  console.log("ok - exact Google callback in", rel.split("/").pop());
}
const example = fs.readFileSync(
  new URL("../../local.properties.example", import.meta.url), "utf8");
if (!example.includes("kiara.supabase.url=https://nuoqdzgujochjdmeztxv.supabase.co")) {
  console.error("FAIL: local.properties.example project URL drifted");
  process.exit(1);
}
console.log("ok - example config project URL matches Kiara project");
// Cold-start deep-link guard: refresh on #login/#signup must not stay
// blank — the prototype router runs before the auth screens exist, so
// kiara-auth.js must re-apply the hash after buildScreens().
if (!src.includes("coldHash === 'login' || coldHash === 'signup'") ||
    !src.includes("!document.querySelector('.scr.on')")) {
  console.error("FAIL: cold-start #login/#signup re-apply guard missing");
  process.exit(1);
}
console.log("ok - cold-start auth deep-link guard present");
console.log("auth web checks passed");

// Account deletion + privacy guards: the RPC migration, the web delete
// path and the standalone privacy page must stay in sync, or the market
// requirement silently breaks.
const mig = fs.readFileSync(new URL(
  "../../supabase/migrations/00008_delete_own_account.sql", import.meta.url), "utf8");
for (const needle of ["delete_own_account", "auth.uid()",
                      "revoke all on function public.delete_own_account() from anon",
                      "grant execute on function public.delete_own_account() to authenticated"]) {
  if (!mig.includes(needle)) { console.error("FAIL: 00008 missing", needle); process.exit(1); }
}
console.log("ok - delete_own_account migration guards");
if (!src.includes("/rest/v1/rpc/delete_own_account")) {
  console.error("FAIL: kiara-auth.js delete RPC path missing"); process.exit(1);
}
const pages = fs.readFileSync(new URL("../../web/kiara-pages.js", import.meta.url), "utf8");
for (const needle of ["حذف حساب کاربری", "حریم خصوصی", "data-delete-account"]) {
  if (!pages.includes(needle)) { console.error("FAIL: kiara-pages.js missing", needle); process.exit(1); }
}
const privacy = fs.readFileSync(new URL("../../web/privacy.html", import.meta.url), "utf8");
for (const needle of ["Supabase", "Cloudflare", "حذف حساب", "@kiaraENbot", "Delete account"]) {
  if (!privacy.includes(needle)) { console.error("FAIL: privacy.html missing", needle); process.exit(1); }
}
console.log("ok - privacy page + settings delete/privacy UI present");
for (const f of ["../../scripts/web/build_web.py", "../../app/build.gradle.kts"]) {
  const t = fs.readFileSync(new URL(f, import.meta.url), "utf8");
  if (!t.includes('"privacy.html"')) { console.error("FAIL: privacy.html not in build shell", f); process.exit(1); }
}
console.log("ok - privacy.html ships in web build + APK assets");

// Account-switch guard: a different account must never inherit/upload the
// previous account's local progress; guest (ownerless) progress still merges.
for (const needle of ["prevOwner !== sess0.uid", "m.owner = s.uid",
                      "meta().ts || bumpTs()"]) {
  if (!src.includes(needle)) { console.error("FAIL: account-switch guard missing", needle); process.exit(1); }
}
console.log("ok - account-switch progress isolation guard");
// Native backup wipe: saveBackup('') must really delete the mirror file
// (account switch + account deletion), or the previous/deleted account's
// progress resurrects from kiara-web-state.json on the next load.
const host = fs.readFileSync(new URL(
  "../../app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt", import.meta.url), "utf8");
if (host.includes("if (json.isNullOrEmpty()) return") ||
    !host.includes("File(dir, BACKUP).delete()")) {
  console.error("FAIL: saveBackup('') must delete the backup mirror"); process.exit(1);
}
if ((src.match(/N\.saveBackup\(''\)/g) || []).length < 2) {
  console.error("FAIL: account switch and delete must both wipe the backup"); process.exit(1);
}
const settingsKt = fs.readFileSync(new URL(
  "../../app/src/main/java/com/kiaraen/app/ui/settings/SettingsScreen.kt", import.meta.url), "utf8");
if (!settingsKt.includes('File(context.filesDir, "kiara-web-state.json").delete()')) {
  console.error("FAIL: Compose delete must wipe the web backup mirror"); process.exit(1);
}
console.log("ok - native backup wipe on account switch/delete guard");
const live = fs.readFileSync(new URL("../../web/kiara-live.js", import.meta.url), "utf8");
for (const needle of ["if (counted) { day().r++; goalCheck(); }",
                      "Array.isArray(s[k])", "String(faText || '')"]) {
  if (!live.includes(needle)) { console.error("FAIL: live audit guard missing", needle); process.exit(1); }
}
const patches = fs.readFileSync(new URL("../../web/patches.json", import.meta.url), "utf8");
if (!patches.includes("quiz-option-escape") || !patches.includes("b.firstChild.textContent = o[0]")) {
  console.error("FAIL: quiz option XSS escape patch missing"); process.exit(1);
}
console.log("ok - placement/practice/corrupt-state/quiz-escape guards");

// Password-recovery guards: web forgot/reset screens, PKCE recover +
// signup-confirm redirects to the allowlisted callback, recovery session
// forced to set a new password, and the Compose equivalent. Without any
// of these the emailed link either lands on localhost or signs the user
// in with the old password still active.
for (const needle of ["/auth/v1/recover?redirect_to=", "/auth/v1/resend?redirect_to=",
                      "/auth/v1/signup?redirect_to=", "startPkce('recovery'",
                      "purpose === 'recovery'", "recoveryPending() && scr !== 'reset'",
                      "id=\"k-go-forgot\"", "id=\"scr-forgot\"", "id=\"scr-reset\"",
                      "اگه حسابی با این ایمیل باشه"]) {
  if (!src.includes(needle)) { console.error("FAIL: recovery guard missing", needle); process.exit(1); }
}
if (src.includes("if (!r.access_token) throw")) {
  console.error("FAIL: confirm-email signup must not throw as an error"); process.exit(1);
}
const authScreen = fs.readFileSync(new URL(
  "../../app/src/main/java/com/kiaraen/app/ui/auth/AuthScreen.kt", import.meta.url), "utf8");
for (const needle of ["AuthMode.RESET", "markRecoveryPending()", "updatePassword(password)"]) {
  if (!authScreen.includes(needle)) { console.error("FAIL: Compose recovery guard missing", needle); process.exit(1); }
}
const remote = fs.readFileSync(new URL(
  "../../app/src/main/java/com/kiaraen/app/data/remote/AuthRemoteDataSource.kt", import.meta.url), "utf8");
if (!remote.includes("modifyUser")) { console.error("FAIL: native updatePassword missing"); process.exit(1); }
console.log("ok - password recovery (web + Compose) guards");

// Guest→account union merge + profile sync guards: neither side may lose
// progress because of timestamps, edited display name/goal must reach the
// profile row, and the prototype demo profile must never show as real.
for (const needle of ["blobToPayload(row.data)", "KLm.applySyncPayload",
                      "setDisplayName: setDisplayName", "setDailyGoal: setDailyGoal",
                      "desiredName = String(blob.name || s.name",
                      "pullProfileRow(s.uid)", "KL.adoptName(s.name, true)"]) {
  if (!src.includes(needle)) { console.error("FAIL: guest/profile guard missing", needle); process.exit(1); }
}
for (const needle of ["extra: {coins: ST.coins", "KL.adoptName = function",
                      "KL.adoptProfile = function", "ST.name || 'زبان‌آموز'",
                      "n.value = ST.name || ''", "KiaraAuth.setDisplayName(ST.name)",
                      "KiaraAuth.setDailyGoal(ST.goal)"]) {
  if (!live.includes(needle)) { console.error("FAIL: live guest/profile guard missing", needle); process.exit(1); }
}
const dao = fs.readFileSync(new URL(
  "../../app/src/main/java/com/kiaraen/app/data/local/ProgressDao.kt", import.meta.url), "utf8");
for (const needle of ["mergeLocalProgressConflicts(to)", "mergeLocalStatsConflicts(to)",
                      "mergeLocalMistakeConflicts(to)", "mergeLocalBookmarkConflicts(to)"]) {
  if (!dao.includes(needle)) { console.error("FAIL: Compose guest merge guard missing", needle); process.exit(1); }
}
console.log("ok - guest union merge + profile sync guards");

// Native sync guards (audit 2026-12-26): PostgREST «+00:00» timestamps
// must parse, pull must paginate past max_rows=1000, a push must not
// clear pendingSync for rows edited mid-flight, level/category pools
// must not be first-300-only, category learn must reach its quiz, the
// Words tier path must use real book level ids, and the web build must
// fail closed on a missing patch hook.
const readKt = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const repo = readKt("app/src/main/java/com/kiaraen/app/data/repository/ProgressRepository.kt");
for (const needle of ["OffsetDateTime.parse(iso)", "dao.statsOnce(userId)",
                      "LocalDate.parse(it).toEpochDay()"]) {
  if (!repo.includes(needle)) { console.error("FAIL: native sync guard missing", needle); process.exit(1); }
}
const remoteDs = readKt("app/src/main/java/com/kiaraen/app/data/remote/ProgressRemoteDataSource.kt");
for (const needle of ['order("word_id", Order.ASCENDING)', "range(from, from + PAGE - 1)"]) {
  if (!remoteDs.includes(needle)) { console.error("FAIL: pull pagination guard missing", needle); process.exit(1); }
}
if (!dao.includes("AND clientUpdatedAt = :clientUpdatedAt")) {
  console.error("FAIL: push race guard missing"); process.exit(1);
}
const contentDao = readKt("app/src/main/java/com/kiaraen/app/data/local/ContentDao.kt");
if (contentDao.includes("ORDER BY id LIMIT 300\")") ||
    !contentDao.includes("levelId = :levelId ORDER BY RANDOM() LIMIT 300")) {
  console.error("FAIL: level pool still first-300-only"); process.exit(1);
}
const quizScreen = readKt("app/src/main/java/com/kiaraen/app/ui/quiz/QuizScreen.kt");
if (!quizScreen.includes('quizRef.startsWith("category:")')) {
  console.error("FAIL: category quiz branch missing"); process.exit(1);
}
const wordsScreen = readKt("app/src/main/java/com/kiaraen/app/ui/words/WordsScreen.kt");
if (!wordsScreen.includes('levels.filter { it.id.startsWith("book") }')) {
  console.error("FAIL: Words tier path must use book level ids"); process.exit(1);
}
const gradle = readKt("app/build.gradle.kts");
if (!gradle.includes("throw GradleException(") || gradle.includes("hook '$name' not found in kiara-app.html (skipped)")) {
  console.error("FAIL: web build must fail closed on missing hook"); process.exit(1);
}
const mig9 = readKt("supabase/migrations/00009_sync_and_stats_guards.sql");
for (const needle of ["trg_app_state_lww", "review_log_xp_range",
                      "quiz_attempts_score_le_total", "trg_progress_delete_stats"]) {
  if (!mig9.includes(needle)) { console.error("FAIL: 00009 guard missing", needle); process.exit(1); }
}
console.log("ok - native sync + build fail-closed guards");

// Compose fallback parity guards (audit 2026-12-26, round 2): the sound and
// auto-meaning toggles must actually do something, home «ادامه یادگیری»
// must open the first unfinished collection, the native coin/XP rates must
// match the web economy, and the native profile must sync the profiles row.
const prefsKt = readKt("app/src/main/java/com/kiaraen/app/data/local/AppPrefs.kt");
if (!prefsKt.includes("it[KEY_MEANING_FIRST] ?: true")) {
  console.error("FAIL: auto-meaning default must match web ST.set.auto=true"); process.exit(1);
}
for (const screen of ["learn/LearnScreen.kt", "review/ReviewScreen.kt", "quiz/QuizScreen.kt"]) {
  const kt = readKt("app/src/main/java/com/kiaraen/app/ui/" + screen);
  if (!kt.includes("answerFeedback(view,") || !kt.includes("appPrefs.soundsOn")) {
    console.error("FAIL: sounds toggle not wired in", screen); process.exit(1);
  }
}
for (const screen of ["learn/LearnScreen.kt", "review/ReviewScreen.kt"]) {
  const kt = readKt("app/src/main/java/com/kiaraen/app/ui/" + screen);
  if (!kt.includes("appPrefs.showMeaningFirst") || !kt.includes("delay(2600)")) {
    console.error("FAIL: auto-meaning toggle not wired in", screen); process.exit(1);
  }
}
const homeKt = readKt("app/src/main/java/com/kiaraen/app/ui/home/HomeScreen.kt");
if (!homeKt.includes("collectionProgress(uid)") ||
    !homeKt.includes("it.size > 0 && it.learned < it.size") ||
    homeKt.includes("collections.firstOrNull()")) {
  console.error("FAIL: continue-learning must pick first unfinished collection"); process.exit(1);
}
const economy = [
  ["learn/LearnScreen.kt", "COINS_PER_NEW_CARD = 3"],
  ["review/ReviewScreen.kt", "COINS_PER_CORRECT = 1"],
  ["quiz/QuizScreen.kt", "COINS_PER_CORRECT = 12"],
  ["quiz/QuizScreen.kt", "awardCoins(CoinKind.QUIZ, snapScore * COINS_PER_CORRECT)"],
];
for (const [screen, needle] of economy) {
  const kt = readKt("app/src/main/java/com/kiaraen/app/ui/" + screen);
  if (!kt.includes(needle)) { console.error("FAIL: coin rate drift in", screen, needle); process.exit(1); }
}
for (const needle of ["XP_QUIZ_CORRECT = 5", "QUIZ_XP_CAP = 50", "dao.quizXpSince(userId, startOfDay)",
                      "if (!grade || !isNewWord) 0"]) {
  if (!repo.includes(needle)) { console.error("FAIL: native XP economy guard missing", needle); process.exit(1); }
}
const goalKt = readKt("app/src/main/java/com/kiaraen/app/ui/goal/GoalScreen.kt");
if (goalKt.includes("goal * 2") || !goalKt.includes("pushProfile(null, goal)")) {
  console.error("FAIL: goal coin claim / profile push drift"); process.exit(1);
}
if (!remote.includes('client.from("profiles").update(fields)') ||
    !remote.includes("suspend fun pullProfile(userId: String)")) {
  console.error("FAIL: native profiles sync missing"); process.exit(1);
}
const editProfileKt = readKt("app/src/main/java/com/kiaraen/app/ui/profile/EditProfileScreen.kt");
if (!editProfileKt.includes("pushProfile(cleanName, null)") ||
    !editProfileKt.includes("pullProfile()?.displayName")) {
  console.error("FAIL: edit-profile must pull/push the profiles row"); process.exit(1);
}
console.log("ok - Compose fallback parity guards (toggles/continue/economy/profile)");

// Save-flush + manual-deletion sync guards: hiddenFlush must flush the
// live layer's debounced save before deciding there is nothing to push
// (fast reload lost the last action), beforeunload must be wired, and
// manual-word add/delete timestamps must travel in blobToPayload or a
// deleted manual word resurrects from the cloud/bot union.
{
  const flushAt = src.indexOf("function hiddenFlush()");
  const klFlushAt = src.indexOf("KL.flushSave", flushAt);
  const dirtyAt = src.indexOf("if (!Sync.dirtyPush) return;", flushAt);
  if (!(flushAt >= 0 && klFlushAt > flushAt && klFlushAt < dirtyAt)) {
    console.error("FAIL: hiddenFlush must flush KL save before dirtyPush check");
    process.exit(1);
  }
  if (!src.includes("window.addEventListener('beforeunload', hiddenFlush)")) {
    console.error("FAIL: beforeunload save flush missing");
    process.exit(1);
  }
  if (!src.includes("awt: plainObj(blob.awt)") || !src.includes("blob.del") ||
      !src.includes("m: plainObj(del.m)")) {
    console.error("FAIL: manual/mistake tombstone missing from blobToPayload");
    process.exit(1);
  }
  console.log("ok - save flush on hide/unload + manual/mistake tombstone sync guards");
}

if ((src.match(/recoveryPending\(\)\) return Promise\.resolve\(false\)/g)||[]).length +
    (src.match(/recoveryPending\(\)\) return Promise\.resolve\(fail\('recovery'\)\)/g)||[]).length < 3) {
  console.error("FAIL: recovery session must not sync prior account"); process.exit(1);
}
console.log("ok - recovery sync gate guards");

// Reminder default + native write-scope/session-expiry guards: fresh web
// state must not claim reminders on before notification permission is
// requested (native prefs default off too); grade/quiz writes must use
// the container writeScope (rememberCoroutineScope dies on exit) with a
// finish snapshot (Retry must not rewrite the finished attempt); an
// expired stored session must not present as signed-in.
{
  const live = readKt("web/kiara-live.js");
  if (!live.includes("rem: {on: false,")) {
    console.error("FAIL: fresh reminder default must be off until permission"); process.exit(1);
  }
  const quiz = readKt("app/src/main/java/com/kiaraen/app/ui/quiz/QuizScreen.kt");
  if (!quiz.includes("container.writeScope.launch") || !quiz.includes("val snapScore = score")) {
    console.error("FAIL: quiz finish must snapshot + use writeScope"); process.exit(1);
  }
  for (const f of ["ui/learn/LearnScreen.kt", "ui/review/ReviewScreen.kt"]) {
    if (!readKt("app/src/main/java/com/kiaraen/app/" + f).includes("container.writeScope.launch")) {
      console.error("FAIL: grade writes must use writeScope: " + f); process.exit(1);
    }
  }
  const prov = readKt("app/src/main/java/com/kiaraen/app/data/remote/SupabaseProvider.kt");
  if (!prov.includes("jwtNotExpired(it.accessToken)")) {
    console.error("FAIL: expired stored session guard missing"); process.exit(1);
  }
  console.log("ok - reminder default / writeScope / session expiry guards");
}

// Compose audit guards (round 3): learn double-tap + coin race, collection
// learned gate, discover excludes all marked, levels detail back, progress
// level reactivity, sync KEEP coalescing, saved-words delete, goal pool.
{
  const kt = (p) => readKt("app/src/main/java/com/kiaraen/app/" + p);
  const learn = kt("ui/learn/LearnScreen.kt");
  for (const needle of ["if (expectedIndex != index) return",
                        "grade(false, index)", "grade(true, index)",
                        "withContext(Dispatchers.Main) { sessionCoins += paid }"]) {
    if (!learn.includes(needle)) {
      console.error("FAIL: learn double-tap/coin guard missing", needle); process.exit(1);
    }
  }
  if (learn.includes("sessionCoins += container.appPrefs.awardCoins")) {
    console.error("FAIL: sessionCoins must not += on the IO writeScope"); process.exit(1);
  }
  // goal pool: due first in due order, random only fills the rest
  for (const needle of [".sortedBy { dueOrder.indexOf(it.id) }",
                        "return dueWords + fill",
                        "take(SESSION_SIZE - dueWords.size)"]) {
    if (!learn.includes(needle)) {
      console.error("FAIL: goal pool due-first guard missing", needle); process.exit(1);
    }
  }
  // both collection learned counts carry the learnedAt gate
  if ((contentDao.match(/wp\.learnedAt IS NOT NULL/g) || []).length < 2) {
    console.error("FAIL: collection learned counts must require learnedAt"); process.exit(1);
  }
  const words = kt("ui/words/WordsScreen.kt");
  if (!words.includes("collections.filterNot { it.id in markedIds || it.id in myIds }")) {
    console.error("FAIL: discover must exclude ALL marked collections"); process.exit(1);
  }
  const levels = kt("ui/levels/LevelsScreen.kt");
  if (!levels.includes("val detailBack: () -> Unit") ||
      !levels.includes("onBack = detailBack")) {
    console.error("FAIL: levels detail header back must return to picker"); process.exit(1);
  }
  const progress = kt("ui/progress/ProgressScreen.kt");
  if (!progress.includes("val levelInfo = remember(levelCounts, totalLearnedVal)") ||
      progress.includes("var levelInfo by remember")) {
    console.error("FAIL: progress levelInfo must derive from live stats/learned"); process.exit(1);
  }
  const worker = kt("data/sync/SyncWorker.kt");
  if (!worker.includes("ExistingWorkPolicy.KEEP") ||
      worker.includes("APPEND_OR_REPLACE, req") ||
      !worker.includes("engine.hasPendingSync(userAfter)") ||
      !worker.includes("userAfter != userBefore")) {
    console.error("FAIL: sync KEEP coalescing + mid-pass recheck missing"); process.exit(1);
  }
  const saved = kt("ui/settings/SavedWordsScreen.kt");
  if (!saved.includes(".onSuccess {") ||
      saved.includes("runCatching { progressDao.removeBookmark(uid, w.id) }\n                                            words =")) {
    console.error("FAIL: saved row must leave only on successful delete"); process.exit(1);
  }
  console.log("ok - compose audit round-3 guards (learn/collections/levels/progress/sync/saved/goal)");
}

// Web audit guards: array-shaped session/meta, telegram fingerprint
// escaping + https t.me deep-link validation, uid-keyed tgLinkCache.
// An array session/meta is truthy but JSON.stringify drops named props
// assigned onto it, so isLogged/account-guard/owner/ts all broke.
{
  const store = {};
  const fakeStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const getSessBound = vm.runInNewContext(
    src.slice(src.indexOf("function getSess()"), src.indexOf("function setSess")) +
    "\ngetSess", {SKEY: "k", localStorage: fakeStorage});
  store.k = "[]";
  if (getSessBound() !== null) {
    console.error("FAIL: array-shaped session must read as no session"); process.exit(1);
  }
  store.k = JSON.stringify([{at: "t", uid: "u1"}]);
  if (getSessBound() !== null) {
    console.error("FAIL: session wrapped in an array must read as no session"); process.exit(1);
  }
  store.k = JSON.stringify({at: "t"});
  if (getSessBound() !== null) {
    console.error("FAIL: uid-less session must read as no session"); process.exit(1);
  }
  store.k = JSON.stringify({uid: "u1"});
  if (getSessBound() !== null) {
    console.error("FAIL: token-less session must read as no session"); process.exit(1);
  }
  store.k = JSON.stringify({at: "t", uid: "u1", email: "a@b.c"});
  if (!getSessBound() || getSessBound().uid !== "u1") {
    console.error("FAIL: valid session must survive sanitisation"); process.exit(1);
  }
  const meta = vm.runInNewContext(
    src.slice(src.indexOf("function meta()"), src.indexOf("function bumpTs")) +
    "\nmeta", {YKEY: "y", localStorage: fakeStorage});
  store.y = "[]";
  const m0 = meta();
  if (Array.isArray(m0) || typeof m0 !== "object") {
    console.error("FAIL: array-shaped meta must read as {}"); process.exit(1);
  }
  m0.owner = "u1"; m0.ts = 123;
  if (JSON.parse(JSON.stringify(m0)).owner !== "u1") {
    console.error("FAIL: meta owner must survive JSON persistence"); process.exit(1);
  }
  store.y = JSON.stringify({owner: ["u1"], ts: "soon"});
  const m1 = meta();
  if ("owner" in m1 || "ts" in m1) {
    console.error("FAIL: corrupt meta owner/ts types must be dropped"); process.exit(1);
  }
  store.y = JSON.stringify({owner: "u1", ts: 456});
  if (meta().owner !== "u1" || meta().ts !== 456) {
    console.error("FAIL: valid meta must survive sanitisation"); process.exit(1);
  }
  console.log("ok - array-shaped session/meta sanitisation guards");

  // telegram fingerprint escaping + deep-link validation (behavioural)
  const tg = vm.runInNewContext(
    src.slice(src.indexOf("function escHtml"), src.indexOf("function signInTelegram")) +
    "\n({escHtml, isTgDeepLink})");
  if (tg.escHtml('<img src=x onerror="pwn">') !==
      "&lt;img src=x onerror=&quot;pwn&quot;&gt;") {
    console.error("FAIL: fingerprint HTML escaping broken"); process.exit(1);
  }
  for (const good of ["https://t.me/kiaraENbot?start=link_abc123",
                      "https://t.me/kiaraENbot"]) {
    if (!tg.isTgDeepLink(good)) {
      console.error("FAIL: valid t.me deep link rejected", good); process.exit(1);
    }
  }
  for (const bad of ["http://t.me/kiaraENbot?start=link_x",
                     "https://evil.example/kiaraENbot",
                     "https://t.me.evil.example/kiaraENbot",
                     "https://telegram.me/kiaraENbot",
                     "javascript:alert(1)", "//t.me/kiaraENbot",
                     "https://t.me/", "", null, undefined, 42]) {
    if (tg.isTgDeepLink(bad)) {
      console.error("FAIL: non-https-t.me deep link accepted", bad); process.exit(1);
    }
  }
  if (!src.includes("escHtml(fp)") || src.includes("r.fingerprint + '</b>")) {
    console.error("FAIL: fingerprint must be escaped into tgStatus HTML"); process.exit(1);
  }
  const validateAt = src.indexOf("!isTgDeepLink(r.deep_link)");
  const openAt = src.indexOf("openExternal(r.deep_link)");
  if (!(validateAt >= 0 && openAt > validateAt)) {
    console.error("FAIL: deep_link must be validated before openExternal"); process.exit(1);
  }
  console.log("ok - telegram fingerprint escape + https t.me deep-link guards");

  // tgLinkCache keyed by uid, invalidated on account switch/logout
  for (const needle of ["tgLinkCache.uid === u",
                        "tgLinkCache = {at: Date.now(), row: row, uid: u}",
                        "tgLinkCache.uid !== nextUid",
                        "return uid() === u ? row : null"]) {
    if (!src.includes(needle)) {
      console.error("FAIL: tgLinkCache uid guard missing", needle); process.exit(1);
    }
  }
  if (src.includes("var tgLinkCache = {at: 0, row: null};")) {
    console.error("FAIL: unkeyed tgLinkCache declaration is back"); process.exit(1);
  }
  console.log("ok - tgLinkCache uid-keyed + switch-invalidation guards");
}

// telegram poll race + serialized push guards (2026-12-26 audit)
for (const needle of ["var gen = ++tgGen, settled = false, inFlight = false",
                      "if (settled || gen !== tgGen || inFlight) return",
                      "Sync.pushChain", "Sync.pushOnce",
                      "if (desiredName && !extraFailed) Sync.lastName = desiredName",
                      "Sync.onStateSavedRetry"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: audit guard missing", needle); process.exit(1);
  }
}
if (src.includes("Sync.pushT = setTimeout(function () { Sync.dirtyPush = false;")) {
  console.error("FAIL: dirtyPush cleared before push settles"); process.exit(1);
}
console.log("ok - telegram poll generation + serialized push guards");

// unlink + profile LWW guards (2026-12-26 audit)
for (const needle of ["/auth/link/unlink", "unlinkTelegram",
                      "@telegram\\.invalid", "srvTs > profTs",
                      "updated_at: new Date().toISOString()",
                      "select=display_name,daily_goal,updated_at",
                      "ts: (blob.pts && +blob.pts.profile) || 0"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: unlink/LWW guard missing", needle); process.exit(1);
  }
}
const tgKt = readKt("app/src/main/java/com/kiaraen/app/data/remote/TelegramRemoteDataSource.kt");
if (!tgKt.includes('botApi("/auth/link/unlink"')) {
  console.error("FAIL: Compose unlink missing"); process.exit(1);
}
console.log("ok - telegram unlink + profile LWW guards");

// audit next2: telegram poll must recover from a transient network error
// (inFlight reset), malformed callback escapes must not throw, and the
// signup display name is capped like every other name path.
for (const needle of ["inFlight = false;\n          });",
                      "a malformed %-escape in a crafted callback must not throw",
                      "display_name: String(name).trim().slice(0, 60)"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: audit-next2 guard missing", needle); process.exit(1);
  }
}
console.log("ok - telegram poll recovery + callback decode + name cap guards");

// audit next3: logged-out paint must reset the telegram row (recovery
// cancel / expired session have no reload), and the 15s fetch abort must
// read as a Persian network error, not raw English AbortError.
for (const needle of ["if (tgT && !isLogged())",
                      "tgT.textContent = 'اتصال تلگرام';",
                      "e.name === 'AbortError'",
                      "aborted|Load failed"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: audit-next3 guard missing", needle); process.exit(1);
  }
}
console.log("ok - telegram row reset + abort message guards");

// audit next4: logout flushes pending push; profile patch failure is
// recorded honestly and retried, never marked done.
for (const needle of ["(Sync.dirtyPush || !allSynced())",
                      "Sync.push().then(leave, leave);",
                      "همگام‌سازی نشد",
                      "if (!ok) throw Sync.lastProfileErr || new Error('profile patch failed')",
                      "Sync.lastProfileErr = e; return false;",
                      "name:String((e&&e.name)||'')",
                      "return patchProfileRow(uid(), {daily_goal: g});"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: audit-next4 guard missing", needle); process.exit(1);
  }
}
console.log("ok - logout flush + profile patch honesty guards");

// audit next5: bindAuth runs at load and from wire() — it must bind once,
// or every auth tap fires two requests. In-flight pull/delete/profile
// must not touch a different account that signed in meanwhile. An
// expired session without a refresh token is not signed in, and the
// telegram poll deadline must survive a malformed expires_in.
for (const needle of ["var authBound = false;",
                      "if (authBound || !document.getElementById('k-lgo')) return;",
                      "if (uid() !== startUid) return false;",
                      "if (uid() !== startUid) return true;",
                      "s.uid === startUid",
                      "expNum <= Math.floor(Date.now() / 1000)) return null;",
                      "Math.min(expIn, 3600)",
                      "if (!p || typeof p !== 'object') return;"]) {
  if (!src.includes(needle)) {
    console.error("FAIL: audit-next5 guard missing", needle); process.exit(1);
  }
}
console.log("ok - bind-once + in-flight account-switch + session/telegram guards");

// botSync root fix (2026-12-27): a fresh Telegram-login account has no
// local blob — the initial bot->app import must still run (state {}),
// the 5-min throttle must stamp ONLY after a successful linked merge
// (unlinked/failed attempts stay retryable), cold start must bot-sync
// after pull, and a manual sync must surface its real result.
{
  const bStart = src.indexOf("function botSync(force, opts)");
  const bEnd = src.indexOf("function patchProfileRow");
  if (bStart < 0 || bEnd < 0) { console.error("FAIL: botSync not found"); process.exit(1); }
  const store = new Map(), sstore = new Map();
  const ls = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };
  const ss = {
    getItem: k => (sstore.has(k) ? sstore.get(k) : null),
    setItem: (k, v) => sstore.set(k, String(v)),
    removeItem: k => sstore.delete(k),
  };
  let apiCalls = 0, apiImpl = null, reloads = 0;
  const ctx = {
    console, localStorage: ls, sessionStorage: ss,
    window: {}, KL: undefined, location: { reload: () => { reloads++; } },
    BKEY: "kiara.botsync.v1", STKEY: "kiara.v1", N: null,
    recoveryPending: () => false, isLogged: () => true, uid: () => "u1",
    token: () => Promise.resolve("tok"),
    botApi: (path, body) => { apiCalls++; return apiImpl(path, body); },
    plainObj: x => (x && typeof x === "object" && !Array.isArray(x)) ? x : {},
    blobToPayload: b => ({ words: b.w || {} }),
    bumpTs: () => {}, diag: () => {}, diagFlush: () => {}, navigator: {onLine: true},
    Sync: { push: () => Promise.resolve(true) },
  };
  vm.createContext(ctx);
  const { botSync, botSyncMsg } = vm.runInContext(
    src.slice(bStart, bEnd) + "\n({botSync, botSyncMsg})", ctx);
  const fail = m => { console.error("FAIL: botSync", m); process.exit(1); };

  // 1) fresh account: no blob at all -> sends {}, imports, learned
  //    counts b>=1 with the manual-word rp>=2 gate, throttle stamps,
  //    manual toast is stashed across the reload.
  apiImpl = (path, body) => {
    if (path !== "/auth/sync") fail("wrong path " + path);
    if (JSON.stringify(body.state) !== "{}") fail("empty blob must send {}");
    return Promise.resolve({ linked: true, state: { xp: 1466, w: {
      a: { b: 1 }, b: { b: 1, mn: 1, rp: 1 }, c: { b: 0 } } } });
  };
  let r = await botSync(true, { manual: true });
  if (!r.ok || r.learned !== 1) fail("fresh import " + JSON.stringify(r));
  if (!store.get("kiara.botsync.v1")) fail("throttle not stamped after success");
  if (!store.get("kiara.v1") || reloads !== 1) fail("merged blob not adopted");
  if (!(sstore.get("kiara.botsync.toast") || "").includes("۱"))
    fail("manual success toast not stashed for after reload");

  // 2) throttled right after a success (non-force), no API call
  apiCalls = 0;
  r = await botSync(false);
  if (r.ok || r.reason !== "throttled" || apiCalls !== 0)
    fail("post-success throttle " + JSON.stringify(r));

  // 3) unlinked: no throttle stamp, immediate retry reaches the API
  store.delete("kiara.botsync.v1");
  apiImpl = () => Promise.resolve({ linked: false });
  r = await botSync(false);
  if (r.ok || r.reason !== "unlinked") fail("unlinked " + JSON.stringify(r));
  if (store.get("kiara.botsync.v1")) fail("unlinked attempt stamped throttle");
  apiCalls = 0;
  r = await botSync(false);
  if (apiCalls !== 1) fail("retry after unlinked was throttled");
  if (!botSyncMsg(r).includes("وصل نیست")) fail("unlinked toast dishonest");

  // 4) network error: no throttle stamp either
  apiImpl = () => Promise.reject(new Error("offline"));
  r = await botSync(false);
  if (r.ok || r.reason !== "error") fail("error " + JSON.stringify(r));
  if (store.get("kiara.botsync.v1")) fail("failed attempt stamped throttle");
  if (!botSyncMsg(r).includes("نشد")) fail("failure toast dishonest");

  // 5) local state moved in flight -> live merge + synchronous refresh,
  //    no reload over the user's actions
  store.set("kiara.v1", JSON.stringify({ w: {} }));
  let flushes = 0, applied = null, refreshed = 0;
  ctx.window.KL = ctx.KL = {
    flushSave: () => { if (++flushes > 1)
      store.set("kiara.v1", JSON.stringify({ w: {}, xp: 1 })); },
    applySyncPayload: p => { applied = p; },
    refresh: () => { refreshed++; },
  };
  reloads = 0;
  apiImpl = () => Promise.resolve({ linked: true,
    state: { w: { a: { b: 1 } }, xp: 10 } });
  r = await botSync(true, { manual: true });
  if (!r.ok || r.learned !== 1 || r.reloading) fail("live merge " + JSON.stringify(r));
  if (!applied || refreshed !== 1 || reloads !== 0)
    fail("live merge must apply + refresh without reload");
  if (!botSyncMsg(r).includes("۱")) fail("success toast lacks learned count");

  // 6) wiring: cold start + resume chain botSync after pull; the
  //    settings telegram row reports the manual result.
  const chained = src.split("function () { ensureBotSync(); });").length - 1;
  if (!src.includes("setTimeout(function () { ensureBotSync(); }, 5000)"))
    fail("cold-start botSync fallback timer missing");
  if (chained < 2) fail("cold-start/resume botSync chain missing");
  if (!src.includes("botSync(true, {manual: true})") ||
      !src.includes("K.toast(botSyncMsg(res))"))
    fail("manual sync result toast missing");
  console.log("ok - botSync fresh-import/throttle/manual-toast guards");
}
