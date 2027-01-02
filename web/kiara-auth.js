/*
 * kiara auth + cloud sync + dark theme
 * Adds account screens (login / signup / forgot / reset) in the approved design language,
 * a real Supabase backend connection (GoTrue REST: email+password, Google
 * OAuth with PKCE, Telegram via the @kiaraENbot deep-link code flow —
 * docs/10-auth-google-telegram.md), cloud
 * sync of the learner's saved state (app_state blob, last-writer-wins) and
 * the dark theme toggle in settings. Everything degrades gracefully:
 * without KIARA_CFG the app behaves exactly like v0.5.0 (guest only).
 * Config: window.KIARA_CFG = {url, anon} — injected by the build (the
 * publishable anon key only; security is enforced server-side by RLS).
 */
(function () {
  'use strict';
  var CFG = window.KIARA_CFG || null;
  var AUTH_OK = !!(CFG && CFG.url && CFG.anon && /^https:/.test(CFG.url));
  /* Telegram as a sign-in method is off: market builds must not depend on a
     second app to get in. Linking the bot from settings stays optional. */
  var TG_LOGIN = false;
  var SKEY = 'kiara.auth.v1', GKEY = 'kiara.guest', DKEY = 'kiara.dark',
      YKEY = 'kiara.sync.v1', STKEY = 'kiara.v1', AKEY = 'kiara.adopted',
      PKEY = 'kiara.pkce.v1', TKEY = 'kiara.tgpending.v1', BKEY = 'kiara.botsync.v1', STASH = 'kiara.stash.', RKEY = 'kiara.recovery.v1';
  var BOT = (CFG && CFG.bot) || 'https://kiara-vocab-bot.stagmusic4.workers.dev';
  var REDIRECT = 'kiaraen://auth/callback';
  var APP_VERSION = '0.10.42';
  try {
    if (window.KiaraNative && KiaraNative.appVersion)
      APP_VERSION = String(KiaraNative.appVersion() || APP_VERSION);
  } catch (e) {}
  window.KIARA_VERSION = APP_VERSION;

  /* ── diagnostics (2026-12-27: «یه سیستم لاگ و بررسی هم برای خودت
     طراحی کن که من دیگه هیچی نگم» — ALL app parts) ──
     Structured events (auth/sync/tts/update/quiz/collections/js
     errors) queue locally and flush to the Worker /diag endpoint,
     attributed server-side to the account. Counts/codes only — never
     tokens, passwords, or word lists. Kiara reads diag_events in D1. */
  var DKEY2 = 'kiara.diag.v1', diagT = 0, diagFlushing = false;
  function diagQueue() {
    try {
      var q = JSON.parse(localStorage.getItem(DKEY2) || '[]');
      return Array.isArray(q) ? q : [];
    } catch (e) { return []; }
  }
  function diag(event, ok, code, detail) {
    try {
      var q = diagQueue();
      q.push({event: event, ok: !!ok, code: code || (ok ? 'ok' : 'fail'),
        detail: detail || null, ts: Date.now()});
      if (q.length > 200) q = q.slice(q.length - 200);
      localStorage.setItem(DKEY2, JSON.stringify(q));
    } catch (e) {}
    clearTimeout(diagT);
    diagT = setTimeout(diagFlush, 2500);
  }
  window.KDiag = diag;
  window.KDiagFlush = function () { clearTimeout(diagT); diagFlush(); };
  /* Previous-run evidence: native update journal + last crash are
     consumed once on launch and forwarded to /diag, so an update
     crash is visible without the user reporting anything. */
  try {
    if (window.KiaraNative && KiaraNative.consumeDiagJournal) {
      var dj = JSON.parse(KiaraNative.consumeDiagJournal() || '{}');
      String(dj.journal || '').split('\n').forEach(function (line) {
        var step = line.trim().split(' ').slice(1).join(' ');
        if (step) diag('update.step', step.indexOf('fail') < 0, step.slice(0, 64),
          {stage: step.slice(0, 64), versionCode:
            (window.KiaraNative && KiaraNative.appVersionCode)
              ? KiaraNative.appVersionCode() : 34});
      });
      if (dj.crash) {
        var cl = String(dj.crash).split('\n');
        diag('crash', false, 'native', {msg: cl.slice(0, 6).join(' | ').slice(0, 120),
          name: (cl.filter(function (l) { return /Exception|Error/.test(l); })[0] || '').slice(0, 120)});
      }
      if (dj.journal || dj.crash) window.KDiagFlush();
    }
  } catch (e) {}
  function diagFlush() {
    if (diagFlushing) return;
    var q = diagQueue();
    if (!q.length) return;
    diagFlushing = true;
    var batch = q.slice(0, 50);
    var s = null;
    try { s = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) {}
    var h = {'Content-Type': 'application/json'};
    if (s && s.at) h['Authorization'] = 'Bearer ' + s.at;
    var opt = {method: 'POST', headers: h, keepalive: true,
      body: JSON.stringify({app_version: APP_VERSION, events: batch})};
    var p;
    try { p = fetch(BOT + '/diag', opt); }
    catch (e) { diagFlushing = false; return; }
    p.then(function (r) {
      diagFlushing = false;
      if (!r.ok) { /* keep queue, retry later — failures must not vanish */
        clearTimeout(diagT); diagT = setTimeout(diagFlush, 60000); return; }
      try {
        /* remove exactly the flushed events by identity (ts+event):
           slicing by batch length drops fresh events when the 200-cap
           trimmed the queue while the request was in flight */
        var sent = {};
        batch.forEach(function (e) { sent[e.ts + '|' + e.event] = 1; });
        var cur = diagQueue().filter(function (e) {
          return !sent[e.ts + '|' + e.event]; });
        localStorage.setItem(DKEY2, JSON.stringify(cur));
      } catch (e) {}
      if (diagQueue().length) { clearTimeout(diagT); diagT = setTimeout(diagFlush, 1000); }
    }).catch(function () {
      diagFlushing = false;
      clearTimeout(diagT); diagT = setTimeout(diagFlush, 60000);
    });
  }
  window.addEventListener('online', diagFlush);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) diagFlush();
  });
  window.addEventListener('error', function (e) {
    diag('js.error', false, 'error', {msg: String(e.message || '').slice(0, 120),
      line: e.lineno || 0, col: e.colno || 0});
  });
  window.addEventListener('unhandledrejection', function (e) {
    diag('js.rejection', false, 'rejection',
      {msg: String((e.reason && e.reason.message) || e.reason || '').slice(0, 120)});
  });
  setTimeout(diagFlush, 4000);
  var N = window.KiaraNative || null;
  var K = null; // window.KIARA (prototype export) — captured on wire()
  /* telegram-link cache is keyed by uid (declared here so setSess can
     invalidate it on account switch/logout, before its first use) */
  var tgLinkCache = {at: 0, row: null, uid: ''};
  /* Google identity cache (Mohammad 2027-01-01): after linking, the
     settings row still said «اتصال جیمیل» and a second Gmail could be
     linked too. The row now reads the account's real identities. */
  var gIdCache = {at: 0, uid: '', emails: null, inflight: null};
  function plainObj(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ── theme (applied immediately, before first paint) ── */
  (function earlyTheme() {
    var d = null;
    try { d = localStorage.getItem(DKEY); } catch (e) {}
    if (d !== '0' && d !== '1') {
      try { d = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? '1' : '0'; }
      catch (e) { d = '0'; }
    }
    if (d === '1') document.documentElement.classList.add('kdark');
    document.documentElement.style.colorScheme = d === '1' ? 'dark' : 'light';
  })();
  function isDark() { return document.documentElement.classList.contains('kdark'); }
  function setDark(on) {
    try { localStorage.setItem(DKEY, on ? '1' : '0'); } catch (e) {}
    document.documentElement.classList.toggle('kdark', on);
    document.documentElement.style.colorScheme = on ? 'dark' : 'light';
    paintDark();
    pushTheme();
    try { localStorage.setItem('kiara.dark.set', '1'); } catch (e) {}
  }
  function paintDark() {
    var tg = document.querySelector('#k-dark-row .mtoggle');
    if (tg) tg.classList.toggle('on', isDark());
  }
  function pushTheme() {
    if (N && N.setStatusBarTheme) { try { N.setStatusBarTheme(isDark()); } catch (e) {} }
  }

  /* ── session ──
     An array-shaped (or token/uid-less) stored session is no session:
     [] is truthy, so isLogged() passed, uid() was undefined and the
     account-switch guard compared against nothing. Named properties
     assigned onto an array are also dropped by JSON.stringify. */
  function getSess() {
    try {
      var s = JSON.parse(localStorage.getItem(SKEY) || 'null');
      if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
      if (typeof s.at !== 'string' || !s.at ||
          typeof s.uid !== 'string' || !s.uid) return null;
      /* an expired access token with no usable refresh token can never
         authenticate again: presenting it as signed-in stranded the
         user on a dead account row with silently failing sync */
      var hasRt = typeof s.rt === 'string' && !!s.rt;
      var expNum = (typeof s.exp === 'number' || typeof s.exp === 'string')
        ? +s.exp : NaN;
      if (!hasRt && isFinite(expNum) &&
          expNum <= Math.floor(Date.now() / 1000)) return null;
      return s;
    } catch (e) { return null; }
  }
  function setSess(s) {
    var ok = !!(s && typeof s === 'object' && !Array.isArray(s));
    var nextUid = ok && typeof s.uid === 'string' ? s.uid : '';
    /* account switch / logout: the previous account's telegram-link
       row must never paint (or sync) under the new account */
    if (tgLinkCache.uid && tgLinkCache.uid !== nextUid)
      tgLinkCache = {at: 0, row: null, uid: ''};
    if (gIdCache.uid && gIdCache.uid !== nextUid)
      gIdCache = {at: 0, uid: '', emails: null, inflight: null};
    try {
      if (ok) localStorage.setItem(SKEY, JSON.stringify(s));
      else localStorage.removeItem(SKEY);
    } catch (e) {}
  }
  function isLogged() { return AUTH_OK && !!getSess(); }
  function isGuest() { try { return localStorage.getItem(GKEY) === '1'; } catch (e) { return false; } }
  function setGuest(v) {
    try { if (v) localStorage.setItem(GKEY, '1'); else localStorage.removeItem(GKEY); } catch (e) {}
  }
  function canLeave() { return !AUTH_OK || isLogged() || isGuest(); }

  /* ── supabase REST ── */
  function hdrs(at, extra) {
    var h = { 'apikey': CFG.anon, 'Content-Type': 'application/json' };
    if (at) h['Authorization'] = 'Bearer ' + at;
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  /* A hung connection must not brick a form forever: abort after 15s and
     surface the normal network-error path (buttons re-enable on settle). */
  function timedFetch(url, opt) {
    if (typeof AbortController === 'undefined') return fetch(url, opt);
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, 15000);
    opt = opt || {}; opt.signal = ctl.signal;
    return fetch(url, opt).then(function (r) { clearTimeout(t); return r; },
      function (e) { clearTimeout(t); throw e; });
  }
  function api(path, opt, at) {
    opt = opt || {};
    opt.headers = hdrs(at, opt.headers);
    return timedFetch(CFG.url + path, opt).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var msg = (j && (j.msg || j.error_description || j.error || j.message)) || ('HTTP ' + r.status);
          var err = new Error(msg); err.status = r.status; err.body = j; throw err;
        }
        return j;
      });
    });
  }
  function saveAuth(r) {
    if (!r || !r.access_token) return r;
    setSess({
      at: r.access_token, rt: r.refresh_token,
      exp: r.expires_at || (Math.floor(Date.now() / 1000) + (r.expires_in || 3600)),
      uid: (r.user && r.user.id) || '', email: (r.user && r.user.email) || '',
      name: (r.user && r.user.user_metadata &&
        (r.user.user_metadata.display_name || r.user.user_metadata.full_name ||
         r.user.user_metadata.name)) || ''
    });
    if (r.user && Array.isArray(r.user.identities))
      noteGoogleIdentities(r.user.id || '', r.user.identities);
    return r;
  }
  function googleEmails(identities) {
    var out = [];
    (identities || []).forEach(function (id) {
      if (!id || id.provider !== 'google') return;
      var d = id.identity_data || {};
      var em = d.email || id.email || '';
      if (em && out.indexOf(em) < 0) out.push(em);
      else if (!em && out.indexOf('') < 0) out.push('');
    });
    return out;
  }
  function noteGoogleIdentities(u, identities) {
    gIdCache = {at: Date.now(), uid: u || uid(),
      emails: googleEmails(identities), inflight: null};
  }
  /* Read the account's identities from Supabase (GET /auth/v1/user).
     Cached 60s per uid; force=true after link/login. Resolves the
     list of linked Google emails ('' when email unknown), or null
     when it could not be read — callers must not link on null. */
  function refreshGoogleIdentity(force) {
    if (!AUTH_OK || !isLogged()) return Promise.resolve(null);
    var u = uid();
    if (!force && gIdCache.uid === u && gIdCache.emails &&
        Date.now() - gIdCache.at < 60000)
      return Promise.resolve(gIdCache.emails);
    if (gIdCache.inflight && gIdCache.uid === u) return gIdCache.inflight;
    var p = token().then(function (at) {
      return api('/auth/v1/user', {method: 'GET'}, at);
    }).then(function (user) {
      if (uid() !== u) return null;
      var emails = googleEmails(user && user.identities);
      gIdCache = {at: Date.now(), uid: u, emails: emails, inflight: null};
      return emails;
    }).catch(function () {
      if (gIdCache.uid === u) { gIdCache.inflight = null; gIdCache.at = Date.now(); }
      return (gIdCache.uid === u) ? gIdCache.emails : null;
    });
    gIdCache.uid = u; gIdCache.inflight = p;
    return p;
  }
  function googleConnected() {
    return !!(gIdCache.emails && gIdCache.emails.length &&
      gIdCache.uid === uid());
  }
  /* the server rejected the refresh token: tell the user now, instead of
     an unexplained jump to login on some later tap */
  function sessionExpired() {
    try {
      paintAccount();
      if (!K || isGuest()) return;
      K.go('login', false);
      K.toast('نشستت تموم شده؛ دوباره وارد شو');
    } catch (e) {}
  }

  /* ── «signing in…» cover ──
     Between a successful sign-in and the home screen the app still pulls
     the cloud state. Without a cover the form stayed tappable, Back could
     leave the app, and a late jump to home yanked the user mid-action. */
  var authBusyT = 0;
  function authBusy(on, text) {
    clearTimeout(authBusyT);
    if (typeof document === 'undefined' || !document.body) return;
    var el = document.getElementById('k-authbusy');
    if (!on) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'k-authbusy';
      el.setAttribute('role', 'status');
      el.setAttribute('dir', 'rtl');
      el.textContent = text || 'در حال ورود…';
      el.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:99999;display:flex;' +
        'align-items:center;justify-content:center;background:rgba(22,20,17,.72);color:#fff;' +
        'font:800 18px Estedad,sans-serif';
      document.body.appendChild(el);
    }
    /* never trap the user: the cover always lifts */
    authBusyT = setTimeout(function () { authBusy(false); }, 30000);
  }
  function authBack() {
    if (document.getElementById('k-authbusy')) return true;
    var cur = document.querySelector('.scr.on');
    var id = cur ? cur.id.replace('scr-', '') : '';
    if (K && (id === 'signup' || id === 'forgot')) { K.go('login', false); return true; }
    return false;
  }

  var refreshing = null;
  function refresh() {
    var s = getSess();
    if (!s || !s.rt) return Promise.reject(new Error('no session'));
    if (!refreshing) {
      var rt0 = s.rt;
      refreshing = api('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: JSON.stringify({ refresh_token: rt0 })
      }).then(function (r) {
        refreshing = null;
        /* logout/delete/account-switch during the flight wins: a late
           refresh must not resurrect or replace the session */
        var cur = getSess();
        if (!cur || cur.rt !== rt0) return false;
        saveAuth(r); return true;
      }).catch(function (e) {
        refreshing = null;
        var cur = getSess();
        if ((e.status === 400 || e.status === 401) && cur && cur.rt === rt0) {
          setSess(null);
          sessionExpired();
        }
        return false;
      });
    }
    return refreshing;
  }
  function token() {
    var s = getSess();
    if (!s) return Promise.reject(new Error('no session'));
    if (s.exp - 150 > Math.floor(Date.now() / 1000)) return Promise.resolve(s.at);
    return refresh().then(function (ok) { if (!ok) throw new Error('session expired'); return getSess().at; });
  }
  function authed(path, opt) {
    return token().then(function (at) {
      return api(path, opt, at).catch(function (e) {
        if (e.status === 401) return refresh().then(function (ok) {
          if (!ok) throw e;
          return api(path, opt, getSess().at);
        });
        throw e;
      });
    });
  }

  /* One-time PKCE verifier per outgoing email/OAuth flow. The purpose is
     stored with it: a recovery code must land on the set-new-password
     screen, a signup confirmation just signs in, and a code this phone
     never asked for is never exchanged (session-fixation guard). */
  function pkceSlots() {
    try {
      var raw = JSON.parse(localStorage.getItem(PKEY) || 'null');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      if (raw.v) { var m = {}; m[raw.purpose || 'google'] = raw; return m; }
      return raw;
    } catch (e) { return {}; }
  }
  function startPkce(purpose, minutes) {
    var verifier = randB64(48);
    try {
      /* one slot PER purpose: starting Google must not invalidate a
         recovery/signup email link already in the user's inbox */
      var slots = pkceSlots();
      slots[purpose] = {v: verifier, purpose: purpose,
        exp: Date.now() + minutes * 60000};
      localStorage.setItem(PKEY, JSON.stringify(slots));
    } catch (e) {}
    return verifier;
  }
  function clearPkce(purpose) {
    try {
      var slots = pkceSlots();
      if (purpose) delete slots[purpose]; else slots = {};
      if (Object.keys(slots).length) localStorage.setItem(PKEY, JSON.stringify(slots));
      else localStorage.removeItem(PKEY);
    } catch (e) {}
  }
  function recoveryPending() {
    try {
      var r = JSON.parse(localStorage.getItem(RKEY) || 'null');
      var sess = getSess();
      if (!r || !sess || r.uid !== sess.uid || r.exp < Date.now()) {
        if (r) localStorage.removeItem(RKEY);
        return false;
      }
      return true;
    } catch (e) { return false; }
  }
  function setRecoveryPending(on) {
    try {
      var sess = getSess();
      if (on && sess && sess.uid)
        localStorage.setItem(RKEY, JSON.stringify({uid: sess.uid, exp: Date.now() + 60 * 60000}));
      else localStorage.removeItem(RKEY);
    } catch (e) {}
  }

  /* ── auth actions ── */
  function signUp(email, pw, name) {
    var verifier = startPkce('signup', 24 * 60);
    var body = { email: email, password: pw,
                 code_challenge: b64url(sha256Bytes(verifier)),
                 code_challenge_method: 's256' };
    if (name) body.data = { display_name: String(name).trim().slice(0, 60) };
    return api('/auth/v1/signup?redirect_to=' + encodeURIComponent(REDIRECT),
               { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) {
        // Confirm-email ON: no session yet, and an already-registered
        // address returns an obfuscated user with no identities. Both get
        // the same neutral "check your inbox" answer (no enumeration).
        if (!r || !r.access_token) return { confirm: true };
        clearPkce('signup');
        return saveAuth(r);
      });
  }
  function resendConfirm(email) {
    var verifier = startPkce('signup', 24 * 60);
    return api('/auth/v1/resend?redirect_to=' + encodeURIComponent(REDIRECT), {
      method: 'POST',
      body: JSON.stringify({ type: 'signup', email: email,
        code_challenge: b64url(sha256Bytes(verifier)),
        code_challenge_method: 's256' })
    });
  }
  /* Password recovery: PKCE like Google, so the emailed code is useless
     on any other phone. redirect_to is the already-allowlisted callback;
     without it Supabase falls back to the Site URL (localhost). */
  function requestRecovery(email) {
    var verifier = startPkce('recovery', 60);
    return api('/auth/v1/recover?redirect_to=' + encodeURIComponent(REDIRECT), {
      method: 'POST',
      body: JSON.stringify({ email: email,
        code_challenge: b64url(sha256Bytes(verifier)),
        code_challenge_method: 's256' })
    });
  }
  function setNewPassword(pw, currentPw) {
    var verify = currentPw
      ? signIn((getSess() || {}).email || '', currentPw)
      : Promise.resolve(true);
    return verify.then(function () { return updateProfile({ password: pw }); })
      .then(function (u) { setRecoveryPending(false); return u; });
  }
  function signIn(email, pw) {
    return api('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email: email, password: pw })
    }).then(saveAuth);
  }
  function signOut() {
    var s = getSess();
    if (s && s.uid) { var m = meta(); m.owner = s.uid; try { localStorage.setItem(YKEY, JSON.stringify(m)); } catch (e) {} }
    setRecoveryPending(false);
    setTgPending(null);
    setSess(null);
    if (s && s.at) { try { api('/auth/v1/logout?scope=local', { method: 'POST' }, s.at).catch(function () {}); } catch (e) {} }
  }
  /* Account deletion (market requirement): the RPC deletes exactly the
     caller's auth.users row server-side; every user table cascades from
     it (migration 00008). Only on real success do we wipe local state —
     a missing RPC (migration not applied yet) must fail honestly. */
  function deleteAccount() {
    if (!isLogged()) return Promise.reject(new Error('not logged in'));
    var startUid = uid();
    return authed('/rest/v1/rpc/delete_own_account', {
      method: 'POST', body: '{}'
    }).then(function () {
      /* account switched while the RPC was in flight: the old account
         is deleted server-side, but wiping local state now would erase
         the NEW account's session/progress on this phone */
      if (uid() !== startUid) return true;
      try { sessionStorage.setItem('kiara.tombstone', '1'); } catch (e) {}
      setSess(null); setGuest(false);
      [STKEY, YKEY, BKEY, AKEY, PKEY, RKEY, TKEY].forEach(function (k) {
        try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {}
      });
      try { sessionStorage.removeItem('kiara.mergeAfterPull'); } catch (e) {}
      try { localStorage.removeItem(STASH + startUid); } catch (e) {}
      // The native backup mirror must go too, or the reload after deletion
      // resurrects the deleted account's progress as guest progress.
      if (N && N.saveBackup) { try { N.saveBackup(''); } catch (e) {} }
      return true;
    });
  }
  function updateProfile(fields) { // {data:{display_name}} or {password}
    var startUid = uid();
    return authed('/auth/v1/user', { method: 'PUT', body: JSON.stringify(fields) })
      .then(function (u) { var s = getSess();
        /* never paint the previous account's name onto a session that
           signed in while this request was in flight */
        if (s && u && s.uid === startUid) { s.name = (u.user_metadata || {}).display_name || s.name; setSess(s); }
        return u; });
  }
  /* ── Google OAuth (Supabase provider, PKCE) ──
     The system browser does the Google sign-in (never the WebView: Google
     blocks embedded WebViews, and the password must never touch our page).
     We keep only a one-time code_verifier on this device; Supabase returns
     to kiaraen://auth/callback?code=… and the code is worthless without the
     verifier, so a callback link somebody else crafted cannot sign this
     phone into their account. Tokens never travel in a URL. */
  function b64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function randB64(n) {
    var a = new Uint8Array(n);
    (window.crypto || {}).getRandomValues
      ? crypto.getRandomValues(a)
      : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    return b64url(a);
  }
  /* SHA-256 (sync, dependency-free): crypto.subtle is not guaranteed in a
     file:// WebView, and PKCE needs the digest before leaving for Google. */
  function sha256Bytes(ascii) {
    var K256 = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var bytes = [];
    for (var i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i) & 0xff);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var j = 7; j >= 0; j--) bytes.push(Math.floor(bitLen / Math.pow(2, j * 8)) & 0xff);
    function rr(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var off = 0; off < bytes.length; off += 64) {
      var w = new Array(64);
      for (var t = 0; t < 16; t++)
        w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) |
               (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var s0 = rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K256[t] + w[t]) | 0;
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
           (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
    }
    var out = [];
    H.forEach(function (x) {
      out.push((x >>> 24) & 0xff, (x >>> 16) & 0xff, (x >>> 8) & 0xff, x & 0xff);
    });
    return out;
  }
  function openExternal(url) {
    if (N && N.openExternal) { try { N.openExternal(url); return; } catch (e) {} }
    window.location.href = url; // web preview: same-tab redirect
  }
  /* Native Google sign-in (Credential Manager popup inside the app,
     Mohammad 2027-01-01): Android returns an ID token, Supabase
     exchanges it (grant_type=id_token). link=true binds the Google
     identity to the CURRENT account (link_identity + session token).
     Resolves false only when native cannot work, so callers fall back
     to the browser flow; a user cancel is NOT a fallback trigger. */
  function nativeGoogle(link) {
    if (!N || !N.googleSignIn) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (v) { if (!done) { done = true; resolve(v); } };
      var timer = setTimeout(function () { finish(false); }, 120000);
      window.__kiaraGoogleCb = function (json) {
        clearTimeout(timer);
        var r = null;
        try { r = JSON.parse(json); } catch (e) {}
        if (!r || !r.ok || !r.idToken) {
          if (r && r.error === 'cancelled') {
            if (K) K.toast('ورود با گوگل لغو شد');
            finish(true); // handled: do not open the browser
          } else finish(false);
          return;
        }
        authBusy(true, link ? 'در حال وصل کردن جیمیل…' : 'در حال ورود با گوگل…');
        var body = {provider: 'google', id_token: r.idToken, nonce: r.nonce || ''};
        if (link) body.link_identity = true;
        var linkUid = link ? uid() : '';
        var send = function (at) {
          return api('/auth/v1/token?grant_type=id_token',
            {method: 'POST', body: JSON.stringify(body)}, at || undefined);
        };
        (link ? token().then(send) : send(null)).then(function (res) {
          saveAuth(res);
          if (link) {
            diag('auth.google', true, 'linked-native');
            authBusy(false);
            if (K) K.toast('جیمیلت به همین حساب وصل شد ✅ حالا با هر دو وارد می‌شی');
            refreshGoogleIdentity(true).then(function () { paintAccount(); });
            paintAccount();
            if (linkUid && uid() !== linkUid) afterAuth('in');
          } else {
            diag('auth.google', true, 'native');
            afterAuth('in');
          }
          finish(true);
        }).catch(function (e) {
          authBusy(false);
          var code = (e && e.body && (e.body.error_code || e.body.code)) || '';
          diag('auth.google', false, code || ('native-' + ((e && e.status) || 'net')));
          if (K) K.toast(/already|exists/i.test(code + ' ' + (e && e.message || ''))
            ? 'این جیمیل قبلاً یه حساب جدا داره؛ پیشرفتت دست نخورده'
            : /manual_linking/i.test(code)
              ? 'اتصال جیمیل هنوز روی سرور فعال نشده'
              : (link ? 'وصل کردن جیمیل نشد؛ ' : 'ورود با گوگل نشد؛ ') +
                whyFailed(e && e.status));
          finish(true); // server answered: browser would hit the same wall
        });
      };
      try { if (!N.googleSignIn()) { clearTimeout(timer); finish(false); } }
      catch (e) { clearTimeout(timer); finish(false); }
    });
  }
  function signInGoogle() {
    if (!AUTH_OK) return Promise.reject(new Error('supabase-not-configured'));
    return nativeGoogle(false).then(function (handled) {
      if (handled) return true;
      return signInGoogleBrowser();
    });
  }
  function signInGoogleBrowser() {
    var verifier = startPkce('google', 10); // 64 chars, RFC 7636 range
    var url = CFG.url + '/auth/v1/authorize?provider=google' +
      '&redirect_to=' + encodeURIComponent(REDIRECT) +
      '&code_challenge=' + b64url(sha256Bytes(verifier)) +
      '&code_challenge_method=s256';
    openExternal(url);
    return Promise.resolve(true);
  }
  /* Link Google/Gmail to the CURRENT account (Mohammad 2026-12-30:
     signed in with Telegram, he could not also register Gmail — both
     must land on the same account). Supabase manual identity linking:
     the authorize call carries this session's token, so the Google
     identity binds to this user (same uid, same progress — nothing
     merges or moves). If that Gmail already owns a separate account,
     Supabase refuses (identity_already_exists) and we say so instead
     of silently switching accounts. Requires "Allow manual linking"
     in Supabase Auth settings; without it the server answers
     manual_linking_disabled and we surface that honestly. */
  function linkGoogle() {
    if (!AUTH_OK || !isLogged() || rowIsBusy('s-google')) return Promise.resolve(false);
    /* one Google identity per account: check the real identities
       first — never let a second Gmail attach (Mohammad 2027-01-01) */
    return refreshGoogleIdentity(true).then(function (emails) {
      if (emails && emails.length) {
        paintAccount();
        if (K) K.toast('جیمیلت قبلاً به همین حساب وصل شده' +
          (emails[0] ? ' (' + emails[0] + ')' : '') +
          '؛ جیمیل دوم وصل نمی‌شه');
        return true;
      }
      if (!emails) {
        if (K) K.toast('وضعیت اتصال جیمیل رو نتونستم بخونم؛ اینترنت رو چک کن و دوباره تلاش کن');
        return false;
      }
      return nativeGoogle(true).then(function (handled) {
        if (handled) return true;
        return linkGoogleBrowser();
      });
    });
  }
  function linkGoogleBrowser() {
    rowBusy('s-google', 'k-g-s', 'در حال اتصال به گوگل…');
    var verifier = startPkce('link-google', 10);
    return token().then(function (at) {
      /* skip_http_redirect=true is REQUIRED: without it the server
         answers 302 to Google and fetch follows it cross-origin, which
         dies as a network/CORS error — the generic «اینترنت رو چک کن»
         Mohammad saw (2026-12-30) even with manual linking enabled.
         With it the server returns JSON {url} to open externally. */
      return api('/auth/v1/user/identities/authorize?provider=google' +
        '&skip_http_redirect=true' +
        '&redirect_to=' + encodeURIComponent(REDIRECT) +
        '&code_challenge=' + b64url(sha256Bytes(verifier)) +
        '&code_challenge_method=s256', {method: 'GET'}, at);
    }).then(function (r) {
      if (!r || !/^https:/.test(r.url || '')) throw new Error('no url');
      openExternal(r.url);
      if (K) K.toast('صفحه‌ی گوگل توی مرورگر باز می‌شه؛ جیمیلت رو انتخاب کن تا برگردی به اپ');
      setTimeout(function () { rowDone('s-google'); }, 1500);
      return true;
    }).catch(function (e) {
      rowDone('s-google');
      clearPkce('link-google');
      var code = (e && e.body && (e.body.error_code || e.body.code)) || '';
      var status = (e && e.status) || 0;
      diag('auth.google', false, code || ('link-fail-' + (status || 'net')));
      /* honest errors: only a real fetch failure (no HTTP status) is
         blamed on the connection; server answers say what they are */
      if (K) K.toast(code === 'manual_linking_disabled'
        ? 'اتصال جیمیل هنوز روی سرور فعال نشده'
        : /already|exists/i.test(code)
          ? 'این جیمیل قبلاً یه حساب جدا داره؛ پیشرفتت دست نخورده'
          : status === 401 || /session|expired/i.test(String(e && e.message || ''))
            ? 'نشستت تموم شده؛ یه بار خروج و ورود کن، بعد اتصال جیمیل رو بزن'
            : e && e.message === 'no url'
              ? 'اتصال جیمیل نشد؛ سرور آدرس گوگل رو نداد، کمی بعد دوباره تلاش کن'
            : status
              ? 'اتصال جیمیل نشد؛ سرور خطا داد (' + status + ')، دوباره تلاش کن'
              : 'اتصال جیمیل نشد؛ اینترنت رو چک کن و دوباره تلاش کن');
      return false;
    });
  }
  /* Called by the Android shell with the kiaraen://auth/callback URL. */
  function handleCallback(url) {
    /* cold start from the browser can deliver before wire() ran */
    if (!K) K = window.KIARA || null;
    var q = {};
    String(url || '').replace(/[?#](.*)$/, function (_, rest) {
      rest.split('&').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i <= 0) return;
        /* a malformed %-escape in a crafted callback must not throw */
        try {
          q[decodeURIComponent(kv.slice(0, i))] =
            decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
        } catch (e) {}
      });
      return '';
    });
    var slots = pkceSlots();
    var cands = Object.keys(slots).map(function (k) { return slots[k]; })
      .filter(function (x) { return x && x.v && x.exp >= Date.now(); })
      .sort(function (a, b) { return b.exp - a.exp; });
    var saved = cands[0] || null;
    var purpose = (saved && saved.purpose) || 'google';
    if (q.error || q.error_description) {
      if (purpose === 'link-google') clearPkce('link-google');
      var errText = String(q.error_code || q.error || '') + ' ' +
        String(q.error_description || '');
      if (K) K.toast(purpose === 'recovery'
        ? 'لینک بازیابی منقضی یا استفاده‌شده است؛ دوباره درخواست بده'
        : purpose === 'link-google'
          ? (/already|exists/i.test(errText)
            ? 'این جیمیل قبلاً یه حساب جدا داره؛ پیشرفتت دست نخورده، اول باید اون حساب با این یکی ادغام بشه'
            : 'اتصال جیمیل کامل نشد؛ دوباره تلاش کن')
          : 'ورود کامل نشد؛ دوباره تلاش کن');
      if (K && purpose === 'recovery') K.go('forgot', false);
      return Promise.resolve(false);
    }
    if (!q.code) {
      // Implicit-flow token fragments are never accepted: only PKCE codes
      // this phone requested may create a session here.
      if (q.access_token && K) K.toast('این لینک روی این گوشی قابل استفاده نیست؛ از داخل اپ دوباره درخواست بده');
      return Promise.resolve(false);
    }
    if (!saved) {
      // A code this phone never asked for is never exchanged.
      if (K) K.toast('لینک منقضی شده؛ روی همین گوشی دوباره درخواست بده');
      if (K && purpose === 'recovery') K.go('forgot', false);
      return Promise.resolve(false);
    }
    /* The callback carries no purpose, so exchange against each live
       slot (newest first) until one verifies; only the consumed slot is
       cleared, the other flows' links stay valid. */
    var trySlot = function (i) {
      var slot = cands[i];
      return api('/auth/v1/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({auth_code: q.code, code_verifier: slot.v})
      }).then(function (r) { return {r: r, purpose: slot.purpose}; })
        .catch(function (e) {
          if (i + 1 < cands.length) return trySlot(i + 1);
          throw e;
        });
    };
    var linkUid = purpose === 'link-google' ? uid() : '';
    authBusy(true, linkUid ? 'در حال وصل کردن جیمیل…' : '');
    return trySlot(0).then(function (res) {
      var r = res.r; purpose = res.purpose || purpose;
      clearPkce(purpose);
      saveAuth(r);
      if (purpose === 'recovery') {
        // Recovery session ≠ done: force the new-password screen before
        // anything else in the app is reachable.
        setGuest(false);
        setRecoveryPending(true);
        authBusy(false);
        if (K) { K.go('reset', false); K.toast('حالا یه رمز تازه بذار'); }
        paintAccount();
      } else {
        if (purpose === 'link-google') {
          diag('auth.google', true, 'linked');
          if (K) K.toast('جیمیلت به همین حساب وصل شد ✅ حالا با هر دو وارد می‌شی');
          if (linkUid && uid() === linkUid) { // same account: nothing to reload
            authBusy(false);
            refreshGoogleIdentity(true).then(function () { paintAccount(); });
            paintAccount();
            return true;
          }
        }
        afterAuth(purpose === 'signup' ? 'up' : 'in');
      }
      return true;
    }).catch(function (e) {
      authBusy(false);
      if (K) K.toast(purpose === 'recovery'
        ? 'لینک بازیابی کار نکرد؛ دوباره درخواست بده'
        : (purpose === 'link-google' ? 'وصل کردن جیمیل نشد؛ ' : 'ورود کامل نشد؛ ') +
          whyFailed(e && e.status));
      if (K && purpose === 'recovery') K.go('forgot', false);
      return false;
    });
  }

  /* ── Telegram login / link (@kiaraENbot deep-link code) ──
     Telegram is not a Supabase provider, so the bot Worker is the trusted
     bridge (it alone holds the bot token + Supabase service key):
       app → POST {BOT}/auth/link/start  → {code, deep_link, fingerprint}
       user opens t.me/kiaraENbot?start=link_<code>, confirms IN the bot
         (the bot shows the same fingerprint the app shows)
       app polls POST {BOT}/auth/link/poll {code}
         → {status:'ok', token_hash} once, then the app verifies it with
           Supabase directly (/auth/v1/verify) and owns a normal session.
     When already signed in, mode='link' binds this Telegram account to the
     current Supabase user instead of minting a session. */
  var tgPoll = null, tgGen = 0;
  function botApi(path, body, at) {
    var h = {'Content-Type': 'application/json'};
    if (at) h['Authorization'] = 'Bearer ' + at;
    return timedFetch(BOT + path, {method: 'POST', headers: h, body: JSON.stringify(body || {})})
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) {
            var err = new Error((j && j.error) || ('HTTP ' + r.status));
            err.status = r.status; throw err;
          }
          return j;
        });
      });
  }
  function tgStatus(html) {
    $$('.k-tg-status').forEach(function (el) {
      el.innerHTML = html || '';
      el.classList.toggle('on', !!html);
    });
  }
  /* the fingerprint comes from the bot Worker response and lands in
     tgStatus innerHTML: escape it, never interpolate it raw */
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  /* only an https t.me deep link may be opened from that response:
     anything else (javascript:, another host, plain http) is refused */
  function isTgDeepLink(u) {
    return typeof u === 'string' &&
      /^https:\/\/t\.me\/[A-Za-z0-9_+][A-Za-z0-9_+\/-]*(\?[A-Za-z0-9_=&%+.\-]*)?$/.test(u);
  }
  var tgTick = null;
  function setTgPending(p) {
    try {
      if (p) localStorage.setItem(TKEY, JSON.stringify(p));
      else localStorage.removeItem(TKEY);
    } catch (e) {}
  }
  /* Android may kill the app while the user is inside Telegram; the code is
     still valid, so the next launch keeps waiting for the confirmation. */
  function resumeTelegram() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) {}
    if (!p || typeof p !== 'object') return;
    var fits = p.mode === 'link'
      ? isLogged() && uid() === p.uid
      : p.mode === 'login' && !isLogged();
    if (typeof p.code !== 'string' || !(p.deadline > Date.now()) || !fits) {
      setTgPending(null); return;
    }
    tgStatus('منتظر تأیید توی ربات تلگرام…');
    pollTelegram(p.code, p.mode, p.uid || '', p.deadline);
  }
  function pollTelegram(code, mode, startUid, deadline) {
      var gen = ++tgGen, settled = false, inFlight = false;
      clearInterval(tgPoll);
      return new Promise(function (resolve) {
        function done(v) {
          if (settled || gen !== tgGen) return;
          settled = true; clearInterval(tgPoll); setTgPending(null); tgTick = null; resolve(v);
        }
        tgTick = function () {
          if (settled || gen !== tgGen || inFlight) return;
          if (Date.now() > deadline) {
            tgStatus('کد تلگرام منقضی شد؛ دوباره تلاش کن.');
            done(false); return;
          }
          inFlight = true;
          botApi('/auth/link/poll', {code: code}).then(function (p) {
            inFlight = false;
            if (!p || typeof p !== 'object') return; /* empty body: keep polling */
            if (settled || gen !== tgGen) return;
            if (Date.now() > deadline) {
              tgStatus('کد تلگرام منقضی شد؛ دوباره تلاش کن.');
              done(false); return;
            }
            if (p.status === 'pending' || p.status === 'await_confirm') return;
            if (p.status === 'linked') {
              if (((getSess() || {}).uid || '') !== startUid) { tgStatus(''); done(false); return; }
              tgLinkCache = {at: 0, row: null, uid: ''};
              tgStatus('');
              if (K) K.toast('تلگرامت به حسابت وصل شد ✅');
              paintAccount(); diag('auth.telegram',true,'linked'); ensureBotSync();
              done(true);
            } else if (p.status === 'ok' && p.token_hash) {
              /* abandoned Telegram login must not silently switch the
                 account the user signed into meanwhile */
              if (mode === 'login' && isLogged()) { tgStatus(''); done(false); return; }
              if (mode === 'link' && ((getSess() || {}).uid || '') !== startUid) {
                tgStatus(''); done(false); return;
              }
              api('/auth/v1/verify', {
                method: 'POST',
                body: JSON.stringify({type: 'magiclink', token_hash: p.token_hash})
              }).then(function (s) {
                if (settled || gen !== tgGen) return;
                saveAuth(s); tgStatus(''); diag('auth.telegram',true,'login'); afterAuth('in'); done(true);
              }).catch(function () {
                diag('auth.telegram',false,'verify-fail'); tgStatus('ورود با تلگرام کامل نشد؛ دوباره تلاش کن.'); done(false);
              });
            } else if (p.status === 'conflict') {
              tgStatus('این تلگرام قبلاً به یه حساب دیگه وصله؛ اول از اونجا جداش کن.');
              done(false);
            } else {
              tgStatus('کد تلگرام منقضی یا لغو شد؛ دوباره تلاش کن.');
              done(false);
            }
          }).catch(function () {
            /* transient network: keep polling — inFlight must reset or
               every later tick returns early and the poll (and its
               deadline message) stalls forever */
            inFlight = false;
          });
        };
        tgPoll = setInterval(tgTick, 2500);
      });
  }
  function signInTelegram(mode) {
    mode = mode || (isLogged() ? 'link' : 'login');
    var startUid = (getSess() || {}).uid || '';
    if (!AUTH_OK) return Promise.reject(new Error('supabase-not-configured'));
    var start = mode === 'link'
      ? token().then(function (at) { return botApi('/auth/link/start', {mode: 'link'}, at); })
      : botApi('/auth/link/start', {mode: 'login'});
    return start.then(function (r) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || !r.code ||
          !isTgDeepLink(r.deep_link)) {
        tgStatus('اتصال به ربات تلگرام کامل نشد؛ دوباره تلاش کن.');
        return false;
      }
      var fp = String(r.fingerprint || '').slice(0, 64);
      tgStatus('تلگرام باز شد 🌼 توی ربات «تأیید» رو بزن.<br>کد تطبیق: <b dir="ltr">' +
        escHtml(fp) + '</b> — باید با کدی که ربات نشون می‌ده یکی باشه.');
      if (K) K.toast('کد تطبیق تلگرام: ' + fp);
      openExternal(r.deep_link);
      /* expires_in is Worker-supplied: NaN made the deadline check
         never fire (poll forever), a huge value polled for days */
      var expIn = +r.expires_in;
      if (!isFinite(expIn) || expIn <= 0) expIn = 300;
      var deadline = Date.now() + Math.min(expIn, 3600) * 1000;
      setTgPending({code: r.code, mode: mode, uid: startUid, deadline: deadline});
      return pollTelegram(r.code, mode, startUid, deadline);
    }).catch(function (e) {
      tgStatus(e && e.status === 503
        ? 'ورود با تلگرام هنوز روی سرور فعال نشده.'
        : 'اتصال به ربات تلگرام نشد؛ اینترنت رو چک کن.');
      return false;
    });
  }
  function isTelegramAccount() {
    var s = getSess();
    return !!(s && /@telegram\.invalid$/.test(s.email || ''));
  }
  function telegramLinkRow() {
    if (!isLogged()) return Promise.resolve(null);
    /* Telegram-login account: the binding lives in the bot Worker's D1
       (app_account_id) by construction. The Supabase telegram_links row
       is only a mirror and can be missing (upsert conflict with a stale
       row) — gating sync on it made Mohammad's manual sync silently
       start a re-link flow instead of syncing (2026-12-27). */
    if (isTelegramAccount()) {
      var s = getSess();
      return Promise.resolve({telegram_id: null,
        telegram_username: (s && s.name) || null, synthetic: true});
    }
    /* keyed by uid: a row cached for one account is never served to
       another (setSess also invalidates it on switch/logout) */
    var u = uid();
    if (!u) return Promise.resolve(null);
    if (tgLinkCache.uid === u && Date.now() - tgLinkCache.at < 60000)
      return Promise.resolve(tgLinkCache.row);
    return authed('/rest/v1/telegram_links?select=telegram_id,telegram_username&user_id=eq.' + u)
      .then(function (rows) {
        var row = (rows && rows[0]) || null;
        tgLinkCache = {at: Date.now(), row: row, uid: u};
        /* account switched while in flight: caller must not paint it */
        return uid() === u ? row : null;
      })
      .catch(function () { return null; }); // table not migrated yet → hide, don't break
  }

  /* Unlink Telegram: the Worker clears D1 app_account_id and deletes
     the telegram_links row (client RLS is select-only). Progress on
     both sides stays; only the binding goes. A telegram-only account
     (synthetic email) would lose its only sign-in, so refuse there. */
  function unlinkTelegram() {
    if (!isLogged()) return Promise.resolve(false);
    var s = getSess();
    if (s && /@telegram\.invalid$/.test(s.email || '')) {
      if (K) K.toast('این حساب فقط با تلگرام ساخته شده؛ اول ایمیل و رمز بهش اضافه کن');
      return Promise.resolve(false);
    }
    var startUid = uid();
    return token().then(function (at) {
      return botApi('/auth/link/unlink', {}, at);
    }).then(function (r) {
      if (uid() !== startUid) return false;
      tgLinkCache = {at: 0, row: null, uid: ''};
      paintAccount();
      if (K) K.toast(r && r.unlinked ? 'تلگرام از حسابت جدا شد' : 'تلگرامی به حسابت وصل نبود');
      return true;
    }).catch(function (e) {
      if (K) K.toast(e && e.status === 503
        ? 'جدا کردن تلگرام هنوز روی سرور فعال نشده'
        : 'جدا کردن تلگرام نشد؛ اینترنت رو چک کن');
      return false;
    });
  }

  /* ── bot ↔ app progress sync ──
     The Worker merges the bot's D1 progress (learned words, mistakes,
     marked words, study days) with this device's state blob and returns
     the union; we adopt it locally and push it to Supabase, so bot, app
     and cloud converge. Progress union-merges; explicit bookmark/collection/manual-word deletions travel as timestamped tombstones. */
  /* Resolves {ok, linked, learned, reason, reloading?} — never rejects.
     The 5-min BKEY throttle is stamped ONLY after a successful linked
     merge: stamping it on unlinked/failed attempts (the old code did,
     before even checking r.linked) silently blocked every retry for
     5 minutes, and a missing/empty local blob aborted the sync before
     the request — so a fresh Telegram-login account (owner-mismatch
     wipe → reload → empty blob) never imported the bot's progress. */
  function botSync(force, opts) {
    var manual = !!(opts && opts.manual);
    function fail(reason, linked) {
      if (reason !== 'throttled' && reason !== 'logged-out')
        diag('sync.bot', false, reason, {manual: manual, linked: !!linked});
      return {ok: false, linked: !!linked, learned: null, reason: reason};
    }
    if (recoveryPending()) return Promise.resolve(fail('recovery')); /* never sync prior account into recovered one */
    if (!isLogged()) return Promise.resolve(fail('logged-out'));
    var last = 0;
    try { last = +(localStorage.getItem(BKEY) || 0); } catch (e) {}
    if (!force && Date.now() - last < 5 * 60000)
      return Promise.resolve(fail('throttled'));
    if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
    var raw = null;
    try { raw = localStorage.getItem(STKEY); } catch (e) {}
    var blob = null;
    try { blob = raw ? JSON.parse(raw) : null; } catch (e) {}
    /* missing/corrupt/array blob = fresh account: send {} so the
       Worker's union is just the bot progress (initial import) */
    blob = plainObj(blob);
    var startUid = uid();
    return token().then(function (at) {
      return botApi('/auth/sync', {state: blob}, at);
    }).then(function (r) {
      /* account switched / deleted while in flight: never write or
         push the previous account's merged blob under the new one */
      try { if (sessionStorage.getItem('kiara.tombstone')) return fail('switched'); } catch (e) {}
      if (!isLogged() || uid() !== startUid) return fail('switched');
      /* an array-shaped merged state must never replace local progress;
         unlinked/bad responses do NOT stamp the throttle — retry stays open */
      if (!r || !r.linked) return fail('unlinked');
      if (!r.state || typeof r.state !== 'object' || Array.isArray(r.state))
        return fail('bad-response', true);
      var learned = null;
      if (typeof r.learned === 'number' && isFinite(r.learned)) learned = r.learned;
      else {
        /* same gate as kiara-live stats(): b>=1, manual words need rp>=2 */
        var w = plainObj(r.state.w); learned = 0;
        Object.keys(w).forEach(function (k) {
          var e = w[k];
          if (e && typeof e === 'object' && e.b >= 1 && (!e.mn || (e.rp || 0) >= 2))
            learned++;
        });
      }
      function done(extra) {
        try { localStorage.setItem(BKEY, String(Date.now())); } catch (e) {}
        diag('sync.bot', true, 'ok', {manual: manual, learned: learned,
          words: Object.keys(plainObj(r.state.w)).length,
          xp: r.state.xp || 0});
        diagFlush();
        return Object.assign({ok: true, linked: true, learned: learned,
          reason: 'ok'}, extra || {});
      }
      var merged = JSON.stringify(r.state);
      if (merged === raw) return done();
      /* Progress made while the Worker was in flight lives in memory +
         the debounced save: flush and re-read. If local state moved
         (or there was no blob at all and the live layer has since
         written its default state), union-merge the bot state into
         the LIVE state instead of replacing the blob and reloading
         over the user's actions. applySyncPayload already schedules
         refreshSoon(); KL.refresh repaints home/profile synchronously
         so a manual-sync toast never sits over stale stats. */
      if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
      var raw2 = null;
      try { raw2 = localStorage.getItem(STKEY); } catch (e) {}
      if (window.KL && KL.applySyncPayload) {
        /* ALWAYS merge in place when the live layer exists (2026-12-27:
           wholesale write + reload looped on Mohammad's phone — diag
           showed sync.bot ok learned=101 every few seconds while the
           progress page stayed 0, because each reload re-ran cold-start
           cloud pull over the merged blob and push kept failing 403). */
        KL.applySyncPayload(blobToPayload(r.state));
        if (KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
        if (KL.refresh) { try { KL.refresh(); } catch (e) {} }
        bumpTs();
        var localLearned = null;
        try { localLearned = KL._t.stats().learned; } catch (e) {}
        diag('sync.local', localLearned === learned, 'applied',
          {learned: learned, local: localLearned});
        diag('sync.parity', localLearned === learned, 'ok',
          {count: r.state.coins || 0, xp: r.state.xp || 0,
           learned: learned, result: 'coins=' + (r.state.coins || 0)});
        return Sync.push().then(function () { return done(); });
      }
      try { localStorage.setItem(STKEY, merged); } catch (e) {}
      if (N && N.saveBackup) { try { N.saveBackup(merged); } catch (e) {} }
      bumpTs();
      var res = done({reloading: true});
      /* a manual-sync success toast would die with the reload: stash
         it for wire() to show on the fresh page */
      if (manual) {
        try { sessionStorage.setItem('kiara.botsync.toast', botSyncMsg(res)); } catch (e) {}
      }
      return Sync.push().then(function () { location.reload(); return res; });
    }).catch(function (e) {
      diag('sync.bot', false, 'error', {manual: manual,
        status: (e && e.status) || 0,
        msg: String((e && e.message) || e || '').slice(0, 120),
        online: navigator.onLine !== false});
      return fail('error');
    }); // bot unreachable ≠ app broken; no throttle stamp, retry stays open
  }
  /* Sync must not be one-shot: a single failed attempt after login
     left Mohammad at learned=0 with no retry and no trace
     (2026-12-27). Retry with backoff until a linked merge lands;
     every attempt is diag-logged, success stops the loop. */
  var botSyncRetryT = 0, botSyncAttempt = 0, botSyncInFlight = false;
  function ensureBotSync(force) {
    if (!isLogged() || botSyncInFlight) return;
    botSyncInFlight = true;
    clearTimeout(botSyncRetryT);
    botSync(force || botSyncAttempt > 0).then(function (res) {
      botSyncInFlight = false;
      if (res && res.ok) { botSyncAttempt = 0; return; }
      /* unlinked will never fix itself by retrying — stop until the
         user links Telegram (link flow calls ensureBotSync again) */
      if (res && (res.reason === 'logged-out' || res.reason === 'recovery' ||
                  res.reason === 'unlinked')) {
        /* Gmail/Google account with no Telegram bound: bot progress
           cannot sync and it used to fail silently, looking like
           "sync does not happen at all" (Mohammad 2026-12-30). Say
           why, once per session, and point at the link row. */
        if (res.reason === 'unlinked' && !window.__kUnlinkedTold) {
          window.__kUnlinkedTold = true;
          diag('sync.bot', false, 'unlinked-guidance');
          if (K) K.toast('برای سینک با ربات تلگرام، از تنظیمات «اتصال تلگرام» رو بزن');
        }
        return;
      }
      var delays = [5000, 15000, 45000, 120000, 300000];
      var d = delays[Math.min(botSyncAttempt, delays.length - 1)];
      botSyncAttempt++;
      diag('sync.retry', false, (res && res.reason) || 'fail',
        {attempt: botSyncAttempt, ms: d});
      botSyncRetryT = setTimeout(ensureBotSync, d);
    }).catch(function () { botSyncInFlight = false; });
  }
  var lastAutoSync=0, autoSyncT=0;
  function autoSync(reason){
    if(!isLogged()||document.hidden) return;
    var now=Date.now(); if(now-lastAutoSync<15000) return; lastAutoSync=now;
    diag('sync.auto',true,reason||'auto',{});
    Sync.pull(false).then(function(){ensureBotSync(true);},function(){ensureBotSync(true);});
  }
  window.KiaraAutoSync=autoSync;
  if(typeof setInterval!=='undefined')setInterval(function(){autoSync('periodic');},60000);
  if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('visibilitychange',function(){if(!document.hidden)autoSync('foreground');});
  if(typeof window!=='undefined'&&window.addEventListener){window.addEventListener('online',function(){autoSync('online');});window.addEventListener('focus',function(){autoSync('focus');});}
  function faNum(n) {
    return String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; });
  }
  function botSyncMsg(res) {
    if (res && res.ok)
      return res.learned != null
        ? 'همگام شد ✅ ' + faNum(res.learned) + ' واژه یادگرفته‌شده'
        : 'همگام شد ✅';
    if (res && res.reason === 'unlinked')
      return 'تلگرام به این حساب وصل نیست؛ اول «اتصال تلگرام» رو بزن';
    if (res && res.reason === 'logged-out')
      return 'وارد حساب نیستی؛ همگام‌سازی انجام نشد';
    if (res && res.reason === 'throttled')
      return 'همین الان همگام شده؛ چند دقیقه دیگه دوباره بزن';
    return 'همگام‌سازی با ربات نشد؛ اینترنت رو چک کن و دوباره بزن';
  }

  function patchProfileRow(uid, fields) {
    /* updated_at is the profile LWW key other devices compare against */
    var body = Object.assign({}, fields, {updated_at: new Date().toISOString()});
    return authed('/rest/v1/profiles?id=eq.' + uid, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body)
    }).then(function () { return true; }).catch(function (e) {
      /* keep the real failure for diag: swallowing it made every cloud
         push failure report status 0 with an empty message */
      Sync.lastProfileErr = e; return false;
    });
  }
  function pullProfileRow(uid) {
    return authed('/rest/v1/profiles?id=eq.' + uid + '&select=display_name,daily_goal,updated_at')
      .then(function (j) { return (j && j[0]) || null; }).catch(function () { return null; });
  }

  /* ── cloud sync of the saved state (app_state blob) ── */
  var Sync = { tableOk: null, warned: false, pushT: 0, pullAt: 0, lastName: null };
  /* array-shaped meta is not meta: owner/ts assigned onto an array are
     dropped by JSON.stringify, so the account-switch guard and the
     sync timestamp silently never persisted */
  function meta() {
    try {
      var m = JSON.parse(localStorage.getItem(YKEY) || '{}');
      if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
      if (typeof m.owner !== 'string') delete m.owner;
      if (typeof m.ts !== 'number' || !isFinite(m.ts)) delete m.ts;
      return m;
    } catch (e) { return {}; }
  }
  function bumpTs(ms) {
    var m = meta(); m.ts = ms || Date.now();
    try { localStorage.setItem(YKEY, JSON.stringify(m)); } catch (e) {}
    return m.ts;
  }
  function uid() { var s = getSess(); return s ? s.uid : ''; }
  Sync.probe = function () {
    if (!AUTH_OK || Sync.tableOk !== null) return Promise.resolve(Sync.tableOk);
    return authed('/rest/v1/app_state?select=user_id&limit=1')
      .then(function () { Sync.tableOk = true; return true; })
      .catch(function (e) {
        Sync.tableOk = !(e.status === 404 || (e.body && (e.body.code === 'PGRST205' || e.body.code === '42P01')));
        return Sync.tableOk;
      });
  };
  function blobToPayload(blob) {
    /* plainObj everywhere: an array-shaped blob/map would otherwise
       merge its indices as word/collection keys (manual «0», «1»…) */
    blob = plainObj(blob);
    var aw = plainObj(blob.aw), awp = plainObj(blob.awp), del = plainObj(blob.del);
    return {v: 1, curriculum: 1, words: plainObj(blob.w), units: plainObj(blob.u),
      mistakes: plainObj(blob.m), marked: plainObj(blob.bm),
      manual: Object.keys(aw).map(function (en) {
        return {word: en, pos: awp[en] || '', fa: aw[en]};
      }),
      hard: plainObj(blob.h), days: plainObj(blob.d),
      extra: {coins: blob.coins || 0, xp: blob.xp || 0,
        quizzes: blob.quizzes || 0, perfect: blob.perfect || 0,
        night: blob.night || 0, best: blob.best || 0,
        my: Array.isArray(blob.my) ? blob.my : null,
        bmt: plainObj(blob.bmt), myt: plainObj(blob.myt), awt: plainObj(blob.awt),
        /* del.m mistake-forgiveness tombstones travel with the rest,
           or a forgiven mistake resurrects from the cloud/bot union */
        del: {bm: plainObj(del.bm), my: plainObj(del.my),
              aw: plainObj(del.aw), m: plainObj(del.m)},
        actH: Array.isArray(blob.actH) ? blob.actH : null,
        ulegacy: plainObj(blob.ulegacy), badges: plainObj(blob.badges),
        hp: plainObj(blob.hp).ts ? blob.hp : null,
        xd: (blob.xd && typeof blob.xd === 'object' && !Array.isArray(blob.xd))
          ? blob.xd : null,
        set: (blob.set && typeof blob.set === 'object' && !Array.isArray(blob.set))
          ? {sound: !!blob.set.sound, rate: blob.set.rate, auto: !!blob.set.auto,
             ts: (blob.pts && +blob.pts.set) || 0} : null,
        rem: (blob.rem && typeof blob.rem === 'object' && !Array.isArray(blob.rem))
          ? {on: !!blob.rem.on, t: blob.rem.t, days: blob.rem.days,
             smart: !!blob.rem.smart, ts: (blob.pts && +blob.pts.rem) || 0} : null,
        profile: {name: blob.name || '', phone: blob.phone || '',
          av: blob.av || 0, goal: blob.goal || 10,
          photo: typeof blob.photo === 'string' ? blob.photo : '',
          photoTs: (blob.pts && +blob.pts.photo) || 0,
          phoneTs: (blob.pts && +blob.pts.phone) || 0,
          lvl: blob.lvl, lvlTs: (blob.pts && +blob.pts.lvl) || 0,
          ts: (blob.pts && +blob.pts.profile) || 0}}};
  }
  /* client_updated_at of the cloud row this session has already merged */
  Sync.seen = {uid: '', at: 0};
  function rowStamp(row) {
    var t = row && row.client_updated_at ? Date.parse(row.client_updated_at) : 0;
    return isFinite(t) ? t : 0;
  }
  function mergeRow(row) {
    var KLm = window.KL;
    if (!row || !row.data || typeof row.data !== 'object' || Array.isArray(row.data) ||
        !Object.keys(row.data).length) return true;
    if (!KLm || !KLm.applySyncPayload) return false;
    try {
      KLm.applySyncPayload(blobToPayload(row.data));
      if (KLm.flushSave) KLm.flushSave();
    } catch (e) { return false; }
    return true;
  }
  /* a push replaces the whole row, so another device's (or, on a fresh
     install, the only) progress must be merged in first. Rejects when the
     row cannot be read: better to retry later than to overwrite blind. */
  function mergeCloudBeforePush(userId) {
    var q = '/rest/v1/app_state?user_id=eq.' + userId + '&select=';
    return authed(q + 'client_updated_at').then(function (rows) {
      var row = rows && rows[0];
      if (!row) return true;
      var at = rowStamp(row);
      if (Sync.seen.uid === userId && Sync.seen.at === at) return true;
      return authed(q + 'data,client_updated_at').then(function (full) {
        if (uid() !== userId) return false;
        return mergeRow(full && full[0]);
      });
    });
  }
  Sync.pushOnce = function () {
    if (recoveryPending()) return Promise.resolve(false);
    if (!isLogged()) return Promise.resolve(false);
    if (Sync.tableOk === false) { warnNoTable(); return Promise.resolve(false); }
    return Sync.probe().then(function (ok) {
      if (!ok) { warnNoTable(); return false; }
      var startUid = uid();
      return mergeCloudBeforePush(startUid).then(function (merged) {
        if (!merged || uid() !== startUid) return false;
        return uploadState();
      }, function (e) {
        Sync.lastErr = {status: (e && e.status) || 0};
        diag('sync.cloud', false, 'premerge', {status: (e && e.status) || 0});
        return false;
      });
    });
  };
  function markSynced(userId, at) {
    var m = meta();
    if (m.owner && m.owner !== userId) return;
    m.synced = at;
    try { localStorage.setItem(YKEY, JSON.stringify(m)); } catch (e) {}
  }
  function allSynced() {
    var m = meta();
    return !!(m.ts && m.synced && m.synced >= m.ts);
  }
  function uploadState() {
      var raw = null;
      try { raw = localStorage.getItem(STKEY); } catch (e) {}
      if (!raw) return false;
      var blob; try { blob = JSON.parse(raw); } catch (e) { return false; }
      if (!blob || typeof blob !== 'object' || Array.isArray(blob)) return false;
      var s = getSess();
      var tsIso = new Date(meta().ts || bumpTs()).toISOString();
      var jobs = [authed('/rest/v1/app_state?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: s.uid, data: blob, client_updated_at: tsIso })
      })];
      var desiredName = String(blob.name || s.name || '').trim().slice(0, 60);
      var desiredGoal = Math.floor(+blob.goal);
      var profileFields = {};
      /* name/goal are a side copy (they are inside the blob too): their
         failure must not report the progress upload as failed — that
         blocked logout with «همگام‌سازی نشد» on every attempt */
      var extraFailed = false;
      function extra(job) {
        return job.catch(function (e) {
          extraFailed = true;
          diag('sync.cloud', false, 'profile', {status: (e && e.status) || 0});
        });
      }
      if (desiredGoal >= 1 && desiredGoal <= 200) profileFields.daily_goal = desiredGoal;
      if (desiredName && desiredName !== Sync.lastName) {
        if (s.name !== desiredName) { s.name = desiredName; setSess(s); }
        jobs.push(extra(updateProfile({ data: { display_name: desiredName } })));
        profileFields.display_name = desiredName;
      }
      if (Object.keys(profileFields).length) {
        /* profile LWW: a stale device must not revert a newer profile
           edit from another device. Compare our edit stamp with the
           server row; only a newer (or first) local edit patches. */
        var profTs = (blob.pts && +blob.pts.profile) || 0;
        var sig = desiredName + '|' + (profileFields.daily_goal || '') + '|' + profTs;
        if (sig !== Sync.lastProfileSig) {
          jobs.push(extra(pullProfileRow(s.uid).then(function (row) {
            var srvTs = row && row.updated_at ? Date.parse(row.updated_at) : 0;
            if (isFinite(srvTs) && srvTs > profTs && profTs > 0) {
              if (window.KL && KL.adoptProfile) { try { KL.adoptProfile(row); } catch (e) {} }
              Sync.lastProfileSig = sig; return null;
            }
            return patchProfileRow(s.uid, profileFields).then(function (ok) {
              /* only a real success is recorded: a swallowed failure
                 used to mark the sig done and never retry the row */
              if (!ok) throw Sync.lastProfileErr || new Error('profile patch failed');
              Sync.lastProfileSig = sig;
            });
          })));
        }
      }
      return Promise.all(jobs).then(function () { markSynced(s.uid, Date.parse(tsIso)); Sync.lastErr = null; Sync.seen = {uid: s.uid, at: Date.parse(tsIso)}; if (desiredName && !extraFailed) Sync.lastName = desiredName; Sync.lastOkAt = Date.now(); diag('sync.cloud',true,'push'); return true; }).catch(function (e) { Sync.lastErr = {status: (e && e.status) || 0}; diag('sync.cloud',false,'push',{status:(e&&e.status)||0,name:String((e&&e.name)||'').slice(0,40),msg:String((e&&e.body&&(e.body.code||e.body.message))||(e&&e.message)||'').slice(0,80),online:typeof navigator==='undefined'?true:!!navigator.onLine}); return false; });
  }
  /* serialize pushes: overlapping debounce/hidden/pull/botSync pushes
     could land out of order and revert profiles (no LWW there) */
  Sync.push = function () {
    Sync.pushChain = (Sync.pushChain || Promise.resolve()).then(function () {
      return Sync.pushOnce();
    }).catch(function () { return false; });
    return Sync.pushChain;
  };
  function warnNoTable() {
    if (Sync.warned || !K) return;
    Sync.warned = true;
    K.toast('همگام‌سازی ابری فعلاً در دسترس نیست؛ پیشرفتت روی همین گوشی ذخیره می‌شود');
  }
  Sync.pull = function (force) {
    if (recoveryPending()) return Promise.resolve(false);
    if (!isLogged()) return Promise.resolve(false);
    var startUid = uid();
    var now = Date.now();
    if (!force && now - Sync.pullAt < 45000) return Promise.resolve(false);
    Sync.pullAt = now;
    Sync.lastErr = null;
    if (Sync.tableOk === false) { warnNoTable(); return Promise.resolve(false); }
    return Sync.probe().then(function (ok) {
      if (!ok) { warnNoTable(); return false; }
      var s = getSess();
      if (!s || s.uid !== startUid) return false;
      return authed('/rest/v1/app_state?select=data,client_updated_at&user_id=eq.' + s.uid)
        .then(function (rows) {
          /* account switched while in flight: merging the previous
             account's cloud blob into the new account's local state
             would leak (and then upload) its progress */
          if (uid() !== startUid) return false;
          var row = rows && rows[0];
          var loc = meta().ts || 0;
          var srv = row && row.client_updated_at ? Date.parse(row.client_updated_at) : 0;
          var hasData = !!(row && row.data && typeof row.data === 'object' &&
            !Array.isArray(row.data) && Object.keys(row.data).length);
          if (hasData) {
            /* Guest→account and stale-device merge is a UNION in both
               directions. The old LWW path lost whichever side had the
               older timestamp: guest coins/stats/profile when cloud was
               newer, and cloud-only words when guest/local was newer. */
            var KLm = window.KL;
            if (KLm && KLm.applySyncPayload) {
              var before = null;
              try { before = localStorage.getItem(STKEY); } catch (e3) {}
              var applied = mergeRow(row);
              var after = null;
              try { after = localStorage.getItem(STKEY); } catch (e5) {}
              if (!applied) return false;
              Sync.seen = {uid: startUid, at: rowStamp(row)};
              if (after !== before || Math.abs(loc - srv) > 3000) {
                bumpTs();
                return Sync.push().then(function () { return false; });
              }
              return false;
            }
            /* NEVER adopt the cloud blob wholesale (2026-12-27): a stale
               empty app_state row with a newer client_updated_at kept
               overwriting the bot merge on every cold start while push
               failed 403, so Mohammad's progress stayed 0 despite
               sync.bot ok learned=101. Union-only; if the live layer is
               not ready yet, skip — cold-start/resume pull again. */
            if (srv > loc + 3000) {
              diag('sync.cloud', false, 'adopt-skipped', {srv: srv, loc: loc});
              return false;
            }
            if (loc > srv + 3000) return Sync.push();
            return false;
          }
          if (!hasData) return Sync.push(); // fresh account: upload what we have
          return false;
        })
        .catch(function (e) {
          Sync.lastErr = {status: (e && e.status) || 0};
          diag('sync.cloud', false, 'pull', {status: (e && e.status) || 0,
            msg: String((e && e.body && (e.body.code || e.body.message)) ||
              (e && e.message) || '').slice(0, 80)});
          return false;
        });
    });
  };
  Sync.onStateSaved = function () {
    if (!isLogged() || Sync.tableOk === false) return;
    bumpTs(); Sync.dirtyPush = true;
    clearTimeout(Sync.pushT);
    Sync.pushT = setTimeout(function () { Sync.push().then(function (ok) { if (ok) Sync.dirtyPush = false; else if (Sync.dirtyPush) Sync.onStateSavedRetry(); }); ensureBotSync(true); }, 1200);
  };
  Sync.onStateSavedRetry = function () {
    clearTimeout(Sync.pushT);
    Sync.pushT = setTimeout(function () {
      Sync.push().then(function (ok) { if (ok) Sync.dirtyPush = false; });
    }, 15000);
  };
  function hiddenFlush() {
    /* flush the live layer's debounced save first: on a fast reload the
       last action may not have reached localStorage (or onStateSaved)
       yet, and dirtyPush alone would skip both the write and the push */
    if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
    /* only a real unsaved change pushes on hide; opening/backgrounding a
       stale device must never overwrite newer cloud progress */
    if (!Sync.dirtyPush) return;
    clearTimeout(Sync.pushT);
    if (isLogged() && Sync.tableOk !== false)
      Sync.push().then(function (ok) { if (ok) Sync.dirtyPush = false; });
  }
  window.addEventListener('pagehide', hiddenFlush);
  window.addEventListener('online', function () {
    if (isLogged() && Sync.tableOk !== false && (Sync.dirtyPush || !allSynced()))
      Sync.push().then(function (ok) { if (ok) Sync.dirtyPush = false; });
  });
  window.addEventListener('beforeunload', hiddenFlush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) hiddenFlush(); });

  window.KiaraSync = Sync;
  function setDisplayName(name) {
    var nm = String(name || '').trim().slice(0, 60);
    if (!nm) return Promise.resolve(false);
    var s = getSess();
    if (s) { s.name = nm; setSess(s); }
    Sync.lastName = null; // next push retries even if this request fails
    paintAccount();
    if (!isLogged()) return Promise.resolve(false);
    return Promise.all([
      updateProfile({data: {display_name: nm}}).then(function () { return true; })
        .catch(function () { return false; }),
      patchProfileRow(uid(), {display_name: nm})
    ]).then(function (r) {
      var ok = r[0] && r[1];
      if (ok) Sync.lastName = nm;
      return ok;
    });
  }
  function setDailyGoal(goal) {
    var g = Math.floor(+goal);
    if (!isLogged() || !(g >= 1 && g <= 200)) return Promise.resolve(false);
    return patchProfileRow(uid(), {daily_goal: g});
  }
  window.KiaraAuth = {handleCallback: handleCallback, signInGoogle: signInGoogle,
                      signInTelegram: signInTelegram, unlinkTelegram: unlinkTelegram, linkGoogle: linkGoogle, botSync: botSync,
                      deleteAccount: deleteAccount, logout: doLogout, isLogged: isLogged,
                      isGuest: isGuest, accessToken: token,
                      setDisplayName: setDisplayName, setDailyGoal: setDailyGoal,
                      recoveryPending: recoveryPending};

  /* ── auth screens (settings-screen archetype, 853-unit design space) ──
     every rule is prefixed with the screen id: the dark theme re-issues the
     design's `*` reset as `html.kdark *` (0,1,1) which would otherwise beat
     bare class selectors (0,1,0) and flatten the whole layout in dark mode */
  var CSS = [
    '#scr-login,#scr-signup,#scr-forgot,#scr-reset{direction:rtl}',
    '#scr-login .vtop,#scr-signup .vtop,#scr-forgot .vtop,#scr-reset .vtop{position:sticky;top:0;z-index:30;',
    '  background:rgba(248,247,244,.97);backdrop-filter:blur(30px)}',
    '#scr-login .vrow,#scr-signup .vrow,#scr-forgot .vrow,#scr-reset .vrow{height:96px;display:flex;align-items:center;',
    '  justify-content:space-between;padding:0 46px}',
    '#scr-login .mtxt,#scr-signup .mtxt,#scr-forgot .mtxt,#scr-reset .mtxt{font-size:50px;font-weight:800;color:var(--ink);line-height:1}',
    '#scr-login .kwrap,#scr-signup .kwrap,#scr-forgot .kwrap,#scr-reset .kwrap{padding:8px 46px 230px}',
    '#scr-login .khero,#scr-signup .khero,#scr-forgot .khero,#scr-reset .khero{text-align:center;padding:16px 10px 6px}',
    '#scr-login .khero .klogo,#scr-signup .khero .klogo,#scr-forgot .khero .klogo,#scr-reset .khero .klogo{width:190px;height:190px;margin:0 auto;display:block}',
    '#scr-login .khero b,#scr-signup .khero b,#scr-forgot .khero b,#scr-reset .khero b{display:block;font-size:46px;color:var(--ink);margin-top:22px;',
    "  font-family:'Lalezar','Estedad',sans-serif;font-weight:400}",
    '#scr-login .khero span,#scr-signup .khero span,#scr-forgot .khero span,#scr-reset .khero span{display:block;font-size:27px;color:var(--mut);margin-top:12px;line-height:1.7}',
    '#scr-login .kform,#scr-signup .kform,#scr-forgot .kform,#scr-reset .kform{background:var(--panel);border-radius:36px;padding:32px 38px;margin-top:28px;',
    '  box-shadow:0 24px 44px rgba(120,105,70,.12)}',
    '#scr-login .klab,#scr-signup .klab,#scr-forgot .klab,#scr-reset .klab{font-size:26px;font-weight:700;color:var(--mut);margin:0 8px 14px}',
    '#scr-login .kin,#scr-signup .kin,#scr-forgot .kin,#scr-reset .kin{width:100%;height:104px;border-radius:32px;border:3px solid rgba(120,105,70,.25);',
    '  background:var(--bg);padding:0 40px;font-size:31px;font-family:inherit;color:var(--ink);',
    '  outline:none;box-sizing:border-box;margin-bottom:22px;direction:ltr;text-align:left}',
    '#scr-login .kin::placeholder,#scr-signup .kin::placeholder,#scr-forgot .kin::placeholder,#scr-reset .kin::placeholder{color:var(--mut);opacity:.75}',
    '#scr-login .kin:focus,#scr-signup .kin:focus,#scr-forgot .kin:focus,#scr-reset .kin:focus{border-color:var(--gold-d)}',
    '#scr-login .kbtn,#scr-signup .kbtn,#scr-forgot .kbtn,#scr-reset .kbtn{width:100%;height:110px;border:0;border-radius:999px;background:var(--gold);',
    '  color:#29261F;font-size:33px;font-weight:800;font-family:inherit;cursor:pointer;',
    '  box-shadow:none;transition:transform .12s ease;margin-top:8px}',
    '#scr-login .kbtn:active,#scr-signup .kbtn:active,#scr-forgot .kbtn:active,#scr-reset .kbtn:active{transform:scale(.97)}',
    '#scr-login .kbtn[disabled],#scr-signup .kbtn[disabled],#scr-forgot .kbtn[disabled],#scr-reset .kbtn[disabled]{opacity:.6}',
    '#scr-login .kalt,#scr-signup .kalt,#scr-forgot .kalt,#scr-reset .kalt{text-align:center;margin-top:26px}',
    '#scr-login .kalt a,#scr-signup .kalt a,#scr-forgot .kalt a,#scr-reset .kalt a,#scr-login .kalt button,#scr-signup .kalt button,#scr-forgot .kalt button,#scr-reset .kalt button{background:none;border:0;padding:0;',
    '  font-family:inherit;cursor:pointer;font-size:27px;font-weight:700;color:var(--gold-d);text-decoration:underline;text-underline-offset:6px}',
    '#scr-login .kalt p,#scr-signup .kalt p,#scr-forgot .kalt p,#scr-reset .kalt p{font-size:25px;color:var(--mut);margin:0 0 10px}',
    '#scr-login .kguest,#scr-signup .kguest,#scr-forgot .kguest,#scr-reset .kguest{display:block;width:100%;text-align:center;background:none;border:0;padding:14px 0 0;',
    '  font-family:inherit;font-size:26px;font-weight:700;color:var(--mut);cursor:pointer;margin-top:20px;text-decoration:underline;text-underline-offset:6px}',
    '#scr-login .kerr,#scr-signup .kerr,#scr-forgot .kerr,#scr-reset .kerr{font-size:25px;color:#C4402F;background:rgba(196,64,47,.08);border-radius:24px;',
    '  padding:20px 28px;margin-bottom:26px;display:none;line-height:1.7}',
    '#scr-login .kerr.on,#scr-signup .kerr.on,#scr-forgot .kerr.on,#scr-reset .kerr.on{display:block}',
    '#scr-login .kdiv,#scr-signup .kdiv,#scr-forgot .kdiv,#scr-reset .kdiv{display:flex;align-items:center;gap:22px;margin:26px 4px 22px;color:var(--mut);font-size:25px;font-weight:700}',
    '#scr-login .kdiv:before,#scr-signup .kdiv:before,#scr-forgot .kdiv:before,#scr-reset .kdiv:before,#scr-login .kdiv:after,#scr-signup .kdiv:after,#scr-forgot .kdiv:after,#scr-reset .kdiv:after{content:"";flex:1;height:3px;border-radius:99px;background:rgba(120,105,70,.18)}',
    '#scr-login .ksoc,#scr-signup .ksoc,#scr-forgot .ksoc,#scr-reset .ksoc{width:100%;height:104px;border-radius:999px;border:3px solid rgba(120,105,70,.25);background:var(--panel);color:var(--ink);font-size:31px;font-weight:800;font-family:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:18px;margin-bottom:18px;transition:transform .12s ease}',
    '#scr-login .ksoc:active,#scr-signup .ksoc:active,#scr-forgot .ksoc:active,#scr-reset .ksoc:active{transform:scale(.97)}',
    '#scr-login .ksoc svg,#scr-signup .ksoc svg,#scr-forgot .ksoc svg,#scr-reset .ksoc svg{width:44px;height:44px;flex:none}',
    '#scr-login .k-tg-status,#scr-signup .k-tg-status,#scr-forgot .k-tg-status,#scr-reset .k-tg-status{display:none;font-size:26px;color:var(--mut);background:rgba(255,183,0,.1);border-radius:24px;padding:22px 28px;margin-bottom:26px;line-height:1.8;text-align:center}',
    '#scr-login .k-tg-status.on,#scr-signup .k-tg-status.on,#scr-forgot .k-tg-status.on,#scr-reset .k-tg-status.on{display:block}',
    'html.kdark #scr-login .ksoc,html.kdark #scr-signup .ksoc,html.kdark #scr-forgot .ksoc,html.kdark #scr-reset .ksoc{border-color:rgba(160,140,90,.28)}',
    'html.kdark #scr-login .vtop,html.kdark #scr-signup .vtop,html.kdark #scr-forgot .vtop,html.kdark #scr-reset .vtop{background:rgba(22,20,17,.97)}',
    'html.kdark #scr-login .kform,html.kdark #scr-signup .kform,html.kdark #scr-forgot .kform,html.kdark #scr-reset .kform{box-shadow:0 24px 44px rgba(0,0,0,.4)}',
    'html.kdark #scr-login .kin,html.kdark #scr-signup .kin,html.kdark #scr-forgot .kin,html.kdark #scr-reset .kin{background:#26221B;border-color:rgba(160,140,90,.28)}',
    'html.kdark #scr-login .kerr,html.kdark #scr-signup .kerr,html.kdark #scr-forgot .kerr,html.kdark #scr-reset .kerr{color:#FF8A70;background:rgba(255,138,112,.1)}',
    '#scr-login .kinfo,#scr-signup .kinfo,#scr-forgot .kinfo,#scr-reset .kinfo{font-size:25px;color:#7A5A00;background:rgba(255,183,0,.14);border-radius:24px;padding:20px 28px;margin-bottom:26px;display:none;line-height:1.7}',
    '#scr-login .kinfo.on,#scr-signup .kinfo.on,#scr-forgot .kinfo.on,#scr-reset .kinfo.on{display:block}',
    'html.kdark #scr-login .kinfo,html.kdark #scr-signup .kinfo,html.kdark #scr-forgot .kinfo,html.kdark #scr-reset .kinfo{color:#FFD97A;background:rgba(255,183,0,.12)}',
    '#scr-login .kforgot{display:block;width:100%;text-align:center;background:none;border:0;padding:16px 0 4px;font-family:inherit;font-size:26px;font-weight:700;color:#8A6100;cursor:pointer;text-decoration:underline;text-underline-offset:6px}'
  ].join('\n');
  var MOON = '<svg class="mic" viewBox="0 0 24 24" fill="#1C1A17"><path d="M20.7 15.1A8.8 8.8 0 0 1 9 3.4 9.3 9.3 0 1 0 20.7 15.1z"/></svg>';
  var USER = '<svg class="mic" viewBox="0 0 24 24" fill="#1C1A17"><path d="M12 12.4a4.4 4.4 0 1 0 0-8.8 4.4 4.4 0 0 0 0 8.8zm0 2.2c-4.1 0-7.6 2.4-7.6 5.4 0 .8.7 1.4 1.5 1.4h12.2c.8 0 1.5-.6 1.5-1.4 0-3-3.5-5.4-7.6-5.4z"/></svg>';
  var CLOUD = '<svg class="mic" viewBox="0 0 24 24" fill="#1C1A17"><path d="M18.3 10.1A6.4 6.4 0 0 0 5.8 9 5.2 5.2 0 0 0 6.5 19.3h11.2a4.6 4.6 0 0 0 .6-9.2z"/></svg>';

  var GLOGO = '<svg viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';
  var TGLOGO = '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#229ED9"/><path fill="#fff" d="M35.6 14.2 12.9 22.9c-.8.3-.8 1.5.1 1.8l5.7 1.8 2.2 6.9c.2.7 1.1.9 1.7.4l3.1-3 5.9 4.3c.6.5 1.6.1 1.8-.7l3.6-19c.2-1-.7-1.7-1.4-1.2zM20.6 25.5l12.7-8-9.7 9.1-.4 4-2.6-5.1z"/></svg>';
  function buildScreens() {
    if (document.getElementById('scr-login')) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    var anchor = document.getElementById('scr-help');
    var status = '';
    var vstat = document.querySelector('#scr-help .vstatus');
    if (vstat) status = vstat.outerHTML;
    var back = document.querySelector('#scr-help .sback');
    var backHtml = back ? back.outerHTML : '<button class="sback" aria-label="بازگشت"></button>';
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<section class="scr" id="scr-login"><div class="scroll0"><div class="spacer0"><div class="stage0">' +
        '<header class="vtop">' + status +
          '<div class="vrow" style="direction:rtl">' + backHtml +
            '<div class="mtxt">ورود به کیارا</div>' +
            '<span style="width:88px;flex:none"></span>' +
          '</div>' +
        '</header>' +
        '<div class="kwrap">' +
          '<div class="khero"><b>خوش برگشتی!</b><span>با حسابت ادامه بده تا پیشرفتت <br>همیشه همراهت باشه</span></div>' +
          '<div class="kform">' +
            '<div class="kerr" id="k-lerr" role="alert" aria-live="polite"></div>' +
            '<div class="kinfo" id="k-linfo" role="status" aria-live="polite"></div>' +
            '<label class="klab" for="k-lemail">ایمیل</label>' +
            '<input class="kin" id="k-lemail" enterkeyhint="next" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="off" spellcheck="false">' +
            '<label class="klab" for="k-lpass">رمز عبور</label>' +
            '<input class="kin" id="k-lpass" enterkeyhint="done" type="password" autocomplete="current-password" placeholder="••••••••">' +
            '<button class="kbtn" id="k-lgo">ورود</button>' +
            '<button class="kforgot" id="k-go-forgot">رمزت رو فراموش کردی؟</button>' +
            '<div class="kdiv">یا</div>' +
            '<div class="k-tg-status"></div>' +
            '<button class="ksoc k-google">' + GLOGO + 'ورود با گوگل</button>' +
            (TG_LOGIN ? '<button class="ksoc k-telegram">' + TGLOGO + 'ورود با تلگرام</button>' : '') +
          '</div>' +
          '<div class="kalt"><p>حساب نداری؟</p><button id="k-go-signup">بیا یه حساب بسازیم!</button></div>' +
          '<button class="kguest" id="k-guest">فعلاً بدون حساب ادامه بده</button>' +
        '</div>' +
      '</div></div></div></section>' +
      '<section class="scr" id="scr-signup"><div class="scroll0"><div class="spacer0"><div class="stage0">' +
        '<header class="vtop">' + status +
          '<div class="vrow" style="direction:rtl">' + backHtml +
            '<div class="mtxt">ساخت حساب کیارا</div>' +
            '<span style="width:88px;flex:none"></span>' +
          '</div>' +
        '</header>' +
        '<div class="kwrap">' +
          '<div class="khero"><b>سلام رفیق!</b><span>چند ثانیه وقت بذار تا پیشرفتت <br>روی همه‌ی گوشی‌هات بمونه</span></div>' +
          '<div class="kform">' +
            '<div class="kerr" id="k-serr" role="alert" aria-live="polite"></div>' +
            '<div class="kinfo" id="k-sinfo" role="status" aria-live="polite"></div>' +
            '<label class="klab" for="k-sname">اسمت چیست؟</label>' +
            '<input class="kin" id="k-sname" enterkeyhint="next" type="text" autocomplete="name" placeholder="مثلاً: زبان‌آموز" style="direction:rtl;text-align:right">' +
            '<label class="klab" for="k-semail">ایمیل</label>' +
            '<input class="kin" id="k-semail" enterkeyhint="next" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="off" spellcheck="false">' +
            '<label class="klab" for="k-spass">رمز عبور (حداقل ۸ حرف)</label>' +
            '<input class="kin" id="k-spass" enterkeyhint="done" type="password" minlength="8" autocomplete="new-password" placeholder="••••••••">' +
            '<button class="kbtn" id="k-sgo">ساختن حساب</button>' +
            '<button class="kforgot" id="k-resend" style="display:block;width:100%;text-align:center;background:none;border:0;padding:16px 0 4px;font-family:inherit;font-size:26px;font-weight:700;color:#8A6100;cursor:pointer;text-decoration:underline;text-underline-offset:6px">ایمیل تأیید نرسید؟ دوباره بفرست</button>' +
            '<div class="kdiv">یا</div>' +
            '<div class="k-tg-status"></div>' +
            '<button class="ksoc k-google">' + GLOGO + 'ورود با گوگل</button>' +
            (TG_LOGIN ? '<button class="ksoc k-telegram">' + TGLOGO + 'ورود با تلگرام</button>' : '') +
          '</div>' +
          '<div class="kalt"><p>قبلاً ثبت‌نام کردی؟</p><button id="k-go-login">ورود</button></div>' +
          '<button class="kguest" id="k-guest2">فعلاً بدون حساب ادامه بده</button>' +
        '</div>' +
      '</div></div></div></section>' +
      '<section class="scr" id="scr-forgot"><div class="scroll0"><div class="spacer0"><div class="stage0">' +
        '<header class="vtop">' + status +
          '<div class="vrow" style="direction:rtl">' + backHtml +
            '<div class="mtxt">بازیابی رمز</div>' +
            '<span style="width:88px;flex:none"></span>' +
          '</div>' +
        '</header>' +
        '<div class="kwrap">' +
          '<div class="khero"><b>رمزت رو دوباره بگیر</b><span>ایمیلت رو بنویس؛ لینک بازیابی می‌فرستیم.<br>لینک رو روی همین گوشی باز کن</span></div>' +
          '<div class="kform">' +
            '<div class="kerr" id="k-ferr" role="alert" aria-live="polite"></div>' +
            '<div class="kinfo" id="k-finfo" role="status" aria-live="polite"></div>' +
            '<label class="klab" for="k-femail">ایمیل</label>' +
            '<input class="kin" id="k-femail" enterkeyhint="done" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="off" spellcheck="false">' +
            '<button class="kbtn" id="k-fgo">ارسال لینک بازیابی</button>' +
          '</div>' +
          '<div class="kalt"><p>رمزت یادت اومد؟</p><button id="k-forgot-login">ورود</button></div>' +
        '</div>' +
      '</div></div></div></section>' +
      '<section class="scr" id="scr-reset"><div class="scroll0"><div class="spacer0"><div class="stage0">' +
        '<header class="vtop">' + status +
          '<div class="vrow" style="direction:rtl">' + backHtml +
            '<div class="mtxt">رمز تازه</div>' +
            '<span style="width:88px;flex:none"></span>' +
          '</div>' +
        '</header>' +
        '<div class="kwrap">' +
          '<div class="khero"><b>یه رمز تازه بذار</b><span id="k-reset-sub">حداقل ۸ حرف؛ این بار یه جای امن نگهش دار</span></div>' +
          '<div class="kform">' +
            '<div class="kerr" id="k-rerr" role="alert" aria-live="polite"></div>' +
            '<div id="k-rcur-wrap" style="display:none">' +
              '<label class="klab" for="k-rcur">رمز فعلی</label>' +
              '<input class="kin" id="k-rcur" enterkeyhint="next" type="password" autocomplete="current-password" placeholder="••••••••">' +
            '</div>' +
            '<label class="klab" for="k-rpass">رمز تازه (حداقل ۸ حرف)</label>' +
            '<input class="kin" id="k-rpass" enterkeyhint="next" type="password" minlength="8" autocomplete="new-password" placeholder="••••••••">' +
            '<label class="klab" for="k-rpass2">تکرار رمز تازه</label>' +
            '<input class="kin" id="k-rpass2" enterkeyhint="done" type="password" minlength="8" autocomplete="new-password" placeholder="••••••••">' +
            '<button class="kbtn" id="k-rgo">ذخیره رمز تازه</button>' +
          '</div>' +
          '<button class="kguest" id="k-rcancel">بی‌خیال، برگرد</button>' +
        '</div>' +
      '</div></div></div></section>';
    var frag = document.createDocumentFragment();
    while (wrap.firstChild) frag.appendChild(wrap.firstChild);
    anchor.parentNode.insertBefore(frag, anchor);
  }

  function errMsg(e) {
    var m = String((e && e.message) || '');
    /* timedFetch's 15s abort surfaces as a raw English AbortError /
       «Load failed» (Safari) — that is a network failure, say so */
    if ((e && e.name === 'AbortError') ||
        /Failed to fetch|NetworkError|network|aborted|Load failed/i.test(m))
      return 'اینترنت در دسترس نیست؛ دوباره تلاش کن';
    if (/Invalid login|invalid_grant/i.test(m)) return 'ایمیل یا رمز عبور درست نیست';
    if (/already registered|already exists|duplicate/i.test(m)) return 'این ایمیل قبلاً ثبت شده؛ وارد شو';
    if (/Email not confirmed/i.test(m)) return 'اول ایمیلت رو تأیید کن؛ لینک تأیید توی صندوق ورودیته';
    if (/Password should be|at least|weak/i.test(m)) return 'رمز عبور باید حداقل ۸ حرف باشد';
    if (/same.*password|different from the old/i.test(m)) return 'رمز تازه باید با رمز قبلی فرق داشته باشه';
    if (/valid email|unable to validate/i.test(m)) return 'ایمیل معتبر نیست';
    if (/rate limit|Too many|only request this after|security purposes/i.test(m)) return 'چند بار تلاش کردی؛ کمی صبر کن';
    if (/Signups? (are )?(not allowed|disabled)/i.test(m)) return 'ثبت‌نام فعلاً بسته است؛ با گوگل امتحان کن';
    if (/expired|invalid.*(token|link)/i.test(m)) return 'نشست یا لینک منقضی شده؛ دوباره تلاش کن';
    if (/email.*invalid|invalid.*email/i.test(m)) return 'ایمیل معتبر نیست';
    if (/Database error|saving error/i.test(m)) return 'خطای سرور؛ کمی بعد دوباره تلاش کن';
    return /[\u0600-\u06FF]/.test(m) ? m : 'مشکلی پیش اومد؛ دوباره تلاش کن';
  }
  function busy(btn, on, label) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('k-busy', !!on);
    if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
    if (label) btn.textContent = on ? 'یه لحظه…' : label;
  }
  function showInfo(id, text) {
    var box = document.getElementById(id);
    if (!box) return;
    box.textContent = text;
    box.classList.add('on');
  }
  function hideBox(id) {
    var box = document.getElementById(id);
    if (box) box.classList.remove('on');
  }
  function showErr(id, e) {
    var box = document.getElementById(id);
    if (!box) return;
    box.textContent = errMsg(e);
    box.classList.add('on');
  }

  function stashPut(owner, raw) {
    if (!owner || !raw) return;
    try { localStorage.setItem(STASH + owner, raw); } catch (e) {
      /* quota: the photo is the only large field */
      var b = JSON.parse(raw); b.photo = '';
      localStorage.setItem(STASH + owner, JSON.stringify(b));
    }
  }
  function afterAuth(kind) {
    setGuest(false);
    var sess0 = getSess(), m0 = meta();
    /* back into the account that was just left: restore it and park the
       guest's progress. A different account takes guest progress as before. */
    var prevOwner = m0.owner ||
      (sess0 && m0.leftUid && m0.leftUid === sess0.uid ? 'guest' : '');
    if (sess0 && sess0.uid && prevOwner && prevOwner !== sess0.uid) {
      // A different account on this phone must never inherit (or upload)
      // the previous account's local progress. Guest progress has no owner
      // and still merges into the first account, as intended.
      // It is set aside (not deleted): whatever had not reached the cloud
      // comes back when its owner signs in on this phone again.
      if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
      var mine = null;
      try {
        stashPut(prevOwner, localStorage.getItem(STKEY));
        mine = localStorage.getItem(STASH + sess0.uid);
      } catch (e) {}
      try { sessionStorage.setItem('kiara.tombstone', '1'); } catch (e) {}
      [STKEY, BKEY, AKEY].forEach(function (k) {
        try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {}
      });
      try { sessionStorage.removeItem('kiara.mergeAfterPull'); } catch (e) {}
      if (mine) {
        try {
          localStorage.setItem(STKEY, mine);
          localStorage.removeItem(STASH + sess0.uid);
        } catch (e) {}
      }
      if (N && N.saveBackup) {
        try { if (mine) N.saveBackup(mine); else N.saveBackup(''); } catch (e) {}
      }
      try { localStorage.setItem(YKEY, JSON.stringify({owner: sess0.uid})); } catch (e) {}
      authBusy(true);
      try { sessionStorage.setItem('kiara.botsync.toast', 'خوش برگشتی!'); } catch (e) {}
      try { history.replaceState(null, '', '#home'); } catch (e) {}
      location.reload();
      return;
    }
    if (sess0 && sess0.uid && !m0.owner) {
      m0.owner = sess0.uid; delete m0.leftUid;
      try { localStorage.setItem(YKEY, JSON.stringify(m0)); } catch (e) {}
    }
    sessionStorage.removeItem(AKEY);
    var s = getSess();
    var finished = false, slowT = 0;
    var done = function () {
      if (finished) return;
      finished = true;
      clearTimeout(slowT);
      authBusy(false);
      /* signed out / switched while syncing: nothing to announce */
      if (s && uid() !== s.uid) return;
      refreshGoogleIdentity(true).then(function () { paintAccount(); });
      if (K) { K.go('home', false); K.toast(kind === 'up' ? 'حسابت ساخته شد؛ خوش اومدی!' : 'خوش برگشتی!'); }
      /* auth change must not kill the banner until restart */
      if (window.KiaraAdsRefresh) { try { KiaraAdsRefresh(); } catch (e) {} }
      paintAccount();
      pushTheme();
    };
    if (!s) { done(); return; }
    authBusy(true);
    /* a slow cloud must not hold the user on the login screen; the pull
       keeps running and merges when it lands */
    slowT = setTimeout(done, 5000);
    if (s.name && window.KL) {
      /* The name just entered/confirmed for this account wins over a
         stale guest display name; Telegram (no name) keeps the guest one. */
      try { KL.adoptName && KL.adoptName(s.name, true); } catch (e) {}
    }
    /* pull resolves true after a first upload (every new account): it never
       reloads, so always carry on to the home screen */
    Sync.pull(true).then(function () {
      if (Sync.lastErr && K && uid() === s.uid) {
        var why = whyFailed(Sync.lastErr.status);
        setTimeout(function () {
          K.toast('داده‌هات از سرور نیومد؛ ' + why + ' (تنظیمات ← حساب من)');
        }, finished ? 0 : 2600);
      }
      return pullProfileRow(s.uid).then(function (row) {
        if (row && window.KL && KL.adoptProfile) {
          try { KL.adoptProfile(row); } catch (e) {}
        }
        ensureBotSync(); // merge @kiaraENbot progress into this account
        done();
      });
    }).catch(done);
  }

  var authBound = false;
  function bindAuth() {
    /* bindAuth runs at load AND again from wire(): without this guard
       every auth button carried two click listeners, so one tap sent
       two sign-in/sign-up/recovery requests (busy-disable does not
       stop the second listener on the same event) */
    if (authBound || !document.getElementById('k-lgo')) return;
    authBound = true;
    function on(id, fn) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', function (e) { e.preventDefault(); fn(e); });
    }
    /* Keyboard field-to-field (Mohammad 2026-12-30: glitches jumping
       between signup/login fields). Enter used to submit/close the
       keyboard and the page jumped as it reopened on the next field.
       Now Enter moves focus to the next field in the same screen
       (keyboard stays open, no resize jump) and only the last field
       triggers the primary button. preventScroll stops the browser's
       own abrupt scroll-into-view fighting the keyboard resize. */
    $$('.kin').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var scr = inp.closest ? inp.closest('.scr') : null;
        var fields = scr ? $$('.kin', scr).filter(function (f) {
          return f.offsetParent !== null && !f.disabled;
        }) : [];
        var i = fields.indexOf(inp);
        if (i >= 0 && i + 1 < fields.length) {
          try { fields[i + 1].focus({preventScroll: true}); }
          catch (err) { fields[i + 1].focus(); }
        } else if (scr) {
          var btn = scr.querySelector('.kbtn');
          if (btn && !btn.disabled) btn.click();
        }
      });
    });
    $$('.k-google').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        if (b.disabled) return;
        busy(b, true);
        /* browser opens for Google; clear on return/failure so the button
           never stays spinning if the user comes back without signing in */
        var clear = function () { busy(b, false); };
        signInGoogle().then(function () { setTimeout(clear, 4000); })
          .catch(function () { clear(); tgStatus('ورود با گوگل هنوز فعال نشده.'); });
      });
    });
    $$('.k-telegram').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        if (b.disabled) return;
        busy(b, true);
        setTimeout(function () { busy(b, false); }, 4000);
        Promise.resolve(signInTelegram('login'))
          .then(function () { busy(b, false); })
          .catch(function () { busy(b, false); });
      });
    });
    on('k-go-signup', function () { if (K) K.go('signup', false); });
    on('k-go-login', function () { if (K) K.go('login', false); });
    on('k-go-forgot', function () {
      var le = document.getElementById('k-lemail'), fe = document.getElementById('k-femail');
      if (le && fe && le.value) fe.value = le.value;
      if (K) K.go('forgot', false);
    });
    on('k-forgot-login', function () { if (K) K.go('login', false); });
    var forgotCooldownUntil = 0;
    on('k-fgo', function () {
      var email = ((document.getElementById('k-femail') || {}).value || '').trim();
      hideBox('k-ferr'); hideBox('k-finfo');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        return showErr('k-ferr', { message: 'ایمیل معتبر نیست' });
      if (Date.now() < forgotCooldownUntil)
        return showInfo('k-finfo', 'لینک تازه فرستاده شده؛ صندوق ورودی و اسپم رو چک کن و کمی صبر کن');
      var btn = document.getElementById('k-fgo');
      busy(btn, true, 'ارسال لینک بازیابی');
      requestRecovery(email).then(function () {
        forgotCooldownUntil = Date.now() + 60000;
        busy(btn, false, 'ارسال لینک بازیابی');
        // Neutral wording: never reveal whether the account exists.
        showInfo('k-finfo', 'اگه حسابی با این ایمیل باشه، لینک بازیابی رفت توی صندوق ورودیت. لینک رو روی همین گوشی باز کن؛ ممکنه چند دقیقه طول بکشه');
      }).catch(function (e) {
        busy(btn, false, 'ارسال لینک بازیابی');
        if (e && e.status === 429) {
          forgotCooldownUntil = Date.now() + 60000;
          showInfo('k-finfo', 'چند بار درخواست دادی؛ کمی صبر کن و صندوق ورودی و اسپم رو چک کن');
        } else showErr('k-ferr', e);
      });
    });
    on('k-resend', function () {
      var email = ((document.getElementById('k-semail') || {}).value || '').trim();
      hideBox('k-serr'); hideBox('k-sinfo');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        return showErr('k-serr', { message: 'اول ایمیلت رو بنویس، بعد دوباره بفرست' });
      resendConfirm(email).then(function () {
        showInfo('k-sinfo', 'اگه حسابی با این ایمیل منتظر تأیید باشه، لینک تأیید دوباره رفت. لینک رو روی همین گوشی باز کن');
      }).catch(function (e) {
        if (e && e.status === 429) showInfo('k-sinfo', 'چند بار درخواست دادی؛ کمی صبر کن و اسپم رو هم چک کن');
        else showErr('k-serr', e);
      });
    });
    on('k-rgo', function () {
      var pw = (document.getElementById('k-rpass') || {}).value || '';
      var pw2 = (document.getElementById('k-rpass2') || {}).value || '';
      var cur = (document.getElementById('k-rcur') || {}).value || '';
      hideBox('k-rerr');
      if (!isLogged()) return showErr('k-rerr', { message: 'نشستت تموم شده؛ دوباره لینک بازیابی بگیر' });
      if (!recoveryPending() && !cur)
        return showErr('k-rerr', { message: 'رمز فعلی رو بنویس' });
      if (pw.length < 8) return showErr('k-rerr', { message: 'رمز تازه باید حداقل ۸ حرف باشد' });
      if (pw !== pw2) return showErr('k-rerr', { message: 'تکرار رمز با رمز تازه یکی نیست' });
      if (cur && pw === cur) return showErr('k-rerr', { message: 'رمز تازه باید با رمز فعلی فرق داشته باشه' });
      var btn = document.getElementById('k-rgo');
      busy(btn, true, 'ذخیره رمز تازه');
      setNewPassword(pw, recoveryPending() ? '' : cur).then(function () {
        busy(btn, false, 'ذخیره رمز تازه');
        ['k-rpass', 'k-rpass2', 'k-rcur'].forEach(function (id) {
          var el = document.getElementById(id); if (el) el.value = '';
        });
        if (K) K.toast('رمزت عوض شد ✅');
        afterAuth('in');
      }).catch(function (e) {
        busy(btn, false, 'ذخیره رمز تازه');
        showErr('k-rerr', /Invalid login/i.test(String(e && e.message))
          ? { message: 'رمز فعلی درست نیست' } : e);
      });
    });
    on('k-rcancel', function () {
      if (recoveryPending()) {
        // Cancelling recovery must not leave a live recovery session.
        signOut(); setGuest(false);
        if (K) { K.go('login', false); K.toast('بازیابی لغو شد؛ با رمز قبلی وارد شو یا دوباره لینک بگیر'); }
      } else if (K) K.go('settings', false);
    });
    on('k-guest', guestGo);
    on('k-guest2', guestGo);
    on('k-lgo', function () {
      var email = (document.getElementById('k-lemail') || {}).value || '';
      var pw = (document.getElementById('k-lpass') || {}).value || '';
      var box = document.getElementById('k-lerr');
      if (box) box.classList.remove('on');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return showErr('k-lerr', { message: 'ایمیل معتبر نیست' });
      if (!pw) return showErr('k-lerr', { message: 'رمز عبور رو بنویس' });
      busy(document.getElementById('k-lgo'), true, 'ورود');
      signIn(email.trim(), pw)
        .then(function () { busy(document.getElementById('k-lgo'), false, 'ورود'); afterAuth('in'); })
        .catch(function (e) { busy(document.getElementById('k-lgo'), false, 'ورود'); showErr('k-lerr', e); });
    });
    on('k-sgo', function () {
      var name = (document.getElementById('k-sname') || {}).value || '';
      var email = (document.getElementById('k-semail') || {}).value || '';
      var pw = (document.getElementById('k-spass') || {}).value || '';
      if (name.trim().length < 2) return showErr('k-serr', { message: 'اسمت را بنویس (حداقل ۲ حرف)' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return showErr('k-serr', { message: 'ایمیل معتبر نیست' });
      if (pw.length < 8) return showErr('k-serr', { message: 'رمز عبور باید حداقل ۸ حرف باشد' });
      busy(document.getElementById('k-sgo'), true, 'ساختن حساب');
      hideBox('k-serr'); hideBox('k-sinfo');
      signUp(email.trim(), pw, name.trim())
        .then(function (r) {
          busy(document.getElementById('k-sgo'), false, 'ساختن حساب');
          if (r && r.confirm) {
            showInfo('k-sinfo', 'حسابت ساخته شد؛ لینک تأیید رفت توی صندوق ورودیت. لینک رو روی همین گوشی باز کن تا وارد بشی');
            return;
          }
          var s = getSess();
          if (s) { s.name = name.trim().slice(0, 60); setSess(s); }
          afterAuth('up');
        })
        .catch(function (e) { busy(document.getElementById('k-sgo'), false, 'ساختن حساب'); showErr('k-serr', e); });
    });
  }
  function guestGo() {
    setGuest(true);
    if (K) { K.go('home', false); K.toast('فعلاً مهمان هستی؛ پیشرفتت روی همین گوشی ذخیره می‌شه'); }
    paintAccount();
  }

  /* ── settings additions: dark toggle + account row ── */
  function injectSettingsRows() {
    var darkRow = document.getElementById('k-dark-row');
    if (!darkRow) {
      var card = document.querySelector('#scr-settings .mcard');
      // insert AFTER the last toggle row of the first card: kiara-live's
      // applySet/readSet address .mtoggle by index (0=sound, 1=auto) and must
      // not see ours — appending at the end keeps their indexing intact.
      var refRow = null, rows = card ? card.querySelectorAll('.mrow') : [];
      for (var i = rows.length - 1; i >= 0; i--) {
        if (rows[i].querySelector('.mtoggle')) { refRow = rows[i]; break; }
      }
      if (refRow) {
        var row = document.createElement('div');
        row.className = 'mrow';
        row.id = 'k-dark-row';
        row.style.cursor = 'pointer';
        row.innerHTML = MOON +
          '<div class="mtxt"><b>تم تاریک</b><span>حالت شب برای چشم راحت‌تر</span></div>' +
          '<button class="mtoggle' + (isDark() ? ' on' : '') + '" aria-label="تم تاریک"></button>';
        refRow.parentNode.insertBefore(row, refRow.nextSibling);
      }
    }
    var acct = document.getElementById('s-acct');
    if (!acct) {
      var ref = document.getElementById('s-edit');
      if (ref) {
        var row2 = document.createElement('div');
        row2.className = 'mrow';
        row2.id = 's-acct';
        row2.style.cursor = 'pointer';
        row2.innerHTML = USER +
          '<div class="mtxt"><b id="k-acct-t">ورود / ثبت‌نام</b><span id="k-acct-s">پیشرفتت رو ابری ذخیره کن</span></div>' +
          '<span class="val" id="k-acct-v"></span>';
        ref.parentNode.insertBefore(row2, ref);
      }
    }
    var tgRow = document.getElementById('s-telegram');
    if (!tgRow && acct) {
      var row3 = document.createElement('div');
      row3.className = 'mrow';
      row3.id = 's-telegram';
      row3.style.cursor = 'pointer';
      row3.innerHTML = TGLOGO.replace('<svg ', '<svg class="mic" ') +
        '<div class="mtxt"><b id="k-tg-t">اتصال تلگرام</b><span id="k-tg-s">پیشرفت ربات و اپ یکی بشه</span></div>' +
        '<span class="val" id="k-tg-v"></span>';
      acct.parentNode.insertBefore(row3, acct.nextSibling);
    }
    var gRow = document.getElementById('s-google');
    if (!gRow && acct) {
      var rowG = document.createElement('div');
      rowG.className = 'mrow';
      rowG.id = 's-google';
      rowG.style.cursor = 'pointer';
      rowG.innerHTML = GLOGO.replace('<svg ', '<svg class="mic" ') +
        '<div class="mtxt"><b id="k-g-t">اتصال جیمیل</b><span id="k-g-s">با جیمیل هم وارد همین حساب شو</span></div>' +
        '<span class="val" id="k-g-v"></span>';
      var tgAnchor = document.getElementById('s-telegram') || acct;
      tgAnchor.parentNode.insertBefore(rowG, tgAnchor.nextSibling);
    }
    var pwRow = document.getElementById('s-password');
    if (!pwRow && acct) {
      var row4 = document.createElement('div');
      row4.className = 'mrow';
      row4.id = 's-password';
      row4.style.cursor = 'pointer';
      row4.innerHTML = CLOUD +
        '<div class="mtxt"><b>تغییر رمز عبور</b><span>با رمز فعلی، یه رمز تازه بذار</span></div>' +
        '<span class="val"></span>';
      var anchorRow = document.getElementById('s-telegram') || acct;
      anchorRow.parentNode.insertBefore(row4, anchorRow.nextSibling);
    }
    // account card gets a cloud icon row subtitle when logged in
    paintAccount();
  }
  function paintAccount() {
    var t = document.getElementById('k-acct-t');
    if (!t) return;
    var s = getSess();
    var sub = document.getElementById('k-acct-s');
    var val = document.getElementById('k-acct-v');
    if (isLogged() && s) {
      t.textContent = s.name || 'حساب من';
      /* tg<id>@telegram.invalid is an internal synthetic email — never
         show it; the user knows this as their Telegram account */
      sub.textContent = /@telegram\.invalid$/.test(s.email || '')
        ? 'حساب تلگرام' + (s.name ? ' · @' + s.name : '')
        : (s.email || '');
      val.textContent = Sync.tableOk === false ? 'آفلاین' : (Sync.tableOk === true ? 'همگام' : '');
      val.setAttribute('dir', 'rtl');
    } else {
      t.textContent = 'ورود / ثبت‌نام';
      sub.textContent = 'پیشرفتت رو ابری ذخیره کن';
      val.textContent = '';
    }
    paintDark();
    var pwRow2 = document.getElementById('s-password');
    if (pwRow2) pwRow2.style.display = (isLogged() && !isTelegramAccount()) ? '' : 'none';
    var gRow2 = document.getElementById('s-google');
    if (gRow2) {
      gRow2.style.display = isLogged() ? '' : 'none';
      var gT = document.getElementById('k-g-t');
      var gS = document.getElementById('k-g-s');
      var gV = document.getElementById('k-g-v');
      if (isLogged() && googleConnected()) {
        var ems = gIdCache.emails;
        if (gT) gT.textContent = ems[0] || 'جیمیل';
        if (gS) gS.textContent = ems.length > 1 ? '+' + (ems.length - 1) : '';
        if (gV) gV.textContent = '✅';
        gRow2.style.cursor = 'default';
        gRow2.setAttribute('aria-disabled', 'true');
      } else {
        if (gT) gT.textContent = 'اتصال جیمیل';
        if (gS && s) gS.textContent = isTelegramAccount()
          ? 'با جیمیل هم وارد همین حساب شو'
          : (s.email || 'با جیمیل هم وارد همین حساب شو');
        if (gV) gV.textContent = '';
        gRow2.style.cursor = 'pointer';
        gRow2.removeAttribute('aria-disabled');
        /* identities not read yet (or stale): read once, repaint */
        if (isLogged() && !gIdCache.inflight &&
            (gIdCache.uid !== uid() || Date.now() - gIdCache.at >= 60000))
          refreshGoogleIdentity(false).then(function () { paintAccount(); });
      }
    }
    var tgT = document.getElementById('k-tg-t');
    if (tgT && !isLogged()) {
      /* sign-out paths without a reload (recovery cancel, expired
         session) left «تلگرام وصل است @user ✅» painted for the next
         guest on this phone — reset the row like the account row */
      var tgS0 = document.getElementById('k-tg-s');
      var tgV0 = document.getElementById('k-tg-v');
      tgT.textContent = 'اتصال تلگرام';
      if (tgS0) tgS0.textContent = 'پیشرفت ربات و اپ یکی بشه';
      if (tgV0) tgV0.textContent = '';
    }
    if (tgT && isLogged()) {
      telegramLinkRow().then(function (row) {
        var sub2 = document.getElementById('k-tg-s');
        var val2 = document.getElementById('k-tg-v');
        if (!sub2) return;
        if (row) {
          tgT.textContent = 'تلگرام وصل است';
          sub2.textContent = row.telegram_username ? '@' + row.telegram_username : 'پیشرفت ربات و اپ همگام است';
          if (val2) val2.textContent = '✅';
        } else {
          tgT.textContent = 'اتصال تلگرام';
          sub2.textContent = 'پیشرفت ربات و اپ یکی بشه';
          if (val2) val2.textContent = '';
        }
      });
    }
  }
  function rowBusy(rowId, subId, text) {
    var row = document.getElementById(rowId);
    var sub = document.getElementById(subId);
    if (row) row.classList.add('k-busy');
    if (sub) sub.textContent = text;
  }
  function rowDone(rowId) {
    var row = document.getElementById(rowId);
    if (!row || !row.classList.contains('k-busy')) return;
    row.classList.remove('k-busy');
    paintAccount(); // puts the real subtitle back
  }
  function rowIsBusy(rowId) {
    var row = document.getElementById(rowId);
    return !!(row && row.classList.contains('k-busy'));
  }
  /* why a request failed, in words the user can act on */
  function whyFailed(status) {
    if (status === 401 || status === 403)
      return 'نشستت معتبر نیست؛ یه بار خروج و ورود کن';
    if (status) return 'سرور خطا داد (' + status + ')؛ کمی بعد دوباره تلاش کن';
    return 'اینترنت رو چک کن و دوباره تلاش کن';
  }
  var loggingOut = false;
  function doLogout() {
    if (!K) return;
    if (isLogged()) {
      /* unsynced progress must reach the cloud BEFORE the session is
         dropped: signing out inside the 4s debounce (or offline)
         stranded it locally, and a different account signing in next
         wiped it in the owner-mismatch guard */
      if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
      if (loggingOut) return;
      /* Sync runs continuously, so signing out normally needs no upload.
         Only when something is still pending do we give it a short moment;
         after that we sign out anyway — the progress stays on this phone
         under its owner (and is set aside if another account signs in),
         and uploads the next time that account is used here. */
      var hasState = false;
      try { hasState = !!localStorage.getItem(STKEY); } catch (e) {}
      var online = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (hasState && online && Sync.tableOk !== false && (Sync.dirtyPush || !allSynced())) {
        loggingOut = true;
        var lb = document.querySelector('[data-logout]');
        busy(lb, true);
        var left = false;
        var leave = function () {
          if (left) return;
          left = true; loggingOut = false;
          busy(lb, false);
          finishLogout();
        };
        Sync.push().then(leave, leave);
        setTimeout(leave, LOGOUT_WAIT_MS);
        return;
      }
      finishLogout();
    } else {
      setGuest(false);
      K.go('login', false);
      K.toast('وارد حسابت شو یا بدون حساب ادامه بده');
    }
  }
  var LOGOUT_WAIT_MS = 2000;
  /* Signing out really leaves the account (Mohammad 2027-01-01): a guest
     used to keep seeing it, and guest study flowed back into it. The
     account's data is set aside under its uid and returns at next sign-in;
     the guest gets its own separate progress (STASH + 'guest'). */
  function splitOnLogout(userId) {
    if (!userId) return;
    if (window.KL && KL.flushSave) { try { KL.flushSave(); } catch (e) {} }
    var guest = null;
    try {
      var raw = localStorage.getItem(STKEY);
      if (raw) {
        stashPut(userId, raw);
        if (!localStorage.getItem(STASH + userId)) return; /* never drop unsaved work */
      }
      guest = localStorage.getItem(STASH + 'guest');
    } catch (e) { return; }
    try { sessionStorage.setItem('kiara.tombstone', '1'); } catch (e) {}
    [STKEY, BKEY, AKEY].forEach(function (k) {
      try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {}
    });
    try { sessionStorage.removeItem('kiara.mergeAfterPull'); } catch (e) {}
    try {
      if (guest) { localStorage.setItem(STKEY, guest); localStorage.removeItem(STASH + 'guest'); }
    } catch (e) {}
    if (N && N.saveBackup) { try { N.saveBackup(guest || ''); } catch (e) {} }
    try { localStorage.setItem(YKEY, JSON.stringify({leftUid: userId})); } catch (e) {}
  }
  function finishLogout() {
    var leaving = uid();
    signOut();
    splitOnLogout(leaving);
    setGuest(false);
    K.toast('از حساب خارج شدی');
    setTimeout(function () { location.reload(); }, 350);
  }

  /* ── global taps (registered BEFORE kiara-live's capture listener) ── */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    function hit(s) { return t.closest(s); }
    function stop() { e.stopPropagation(); e.preventDefault(); }
    if (hit('#k-dark-row')) {
      stop(); e.stopImmediatePropagation();
      setDark(!isDark());
    } else if (hit('#s-logout')) {
      stop(); e.stopImmediatePropagation();
      doLogout();
    } else if (hit('#s-telegram')) {
      stop(); e.stopImmediatePropagation();
      if (!isLogged()) { if (K) K.go('login', false); }
      else if (!rowIsBusy('s-telegram')) {
        rowBusy('s-telegram', 'k-tg-s', 'در حال بررسی اتصال…');
        telegramLinkRow().then(function (row) {
        if (!row) {
          /* the promise runs as long as the bot poll: free the row early */
          var free = function () { rowDone('s-telegram'); };
          setTimeout(free, 6000);
          signInTelegram('link').then(free, free);
          return;
        }
        var now = Date.now();
        if (now - (window.__kTgUnlinkAt || 0) < 6000) {
          window.__kTgUnlinkAt = 0;
          rowBusy('s-telegram', 'k-tg-s', 'در حال جدا کردن تلگرام…');
          unlinkTelegram().then(function () { rowDone('s-telegram'); });
        } else {
          window.__kTgUnlinkAt = now;
          if (K) K.toast('همگام‌سازی با ربات… برای جدا کردن تلگرام دوباره بزن');
          /* manual sync must report its real result, not fail silently;
             on the reload path botSync stashes the toast for wire() */
          rowBusy('s-telegram', 'k-tg-s', 'در حال همگام‌سازی با ربات…');
          botSync(true, {manual: true}).then(function (res) {
            rowDone('s-telegram');
            if (res && res.reloading) return;
            if (K) K.toast(botSyncMsg(res));
            paintAccount();
          });
        }
      }).catch(function () { rowDone('s-telegram'); });
      }
    } else if (hit('#s-google')) {
      stop(); e.stopImmediatePropagation();
      if (!isLogged()) { if (K) K.go('login', false); }
      else linkGoogle();
    } else if (hit('#s-password')) {
      stop(); e.stopImmediatePropagation();
      if (!isLogged()) { if (K) K.go('login', false); }
      else if (K) K.go('reset', false);
    } else if (hit('#s-acct')) {
      stop();
      if (!isLogged()) { if (K) K.go('login', false); }
      else if (K && !rowIsBusy('s-acct')) {
        rowBusy('s-acct', 'k-acct-s', 'در حال همگام‌سازی…');
        Sync.pull(true).then(function () { return Sync.push(); }).then(function (ok) {
          rowDone('s-acct');
          K.toast(ok && !Sync.lastErr ? 'همگام شد ✅'
            : 'همگام‌سازی نشد؛ ' + whyFailed(Sync.lastErr && Sync.lastErr.status));
        }, function () {
          rowDone('s-acct');
          K.toast('همگام‌سازی نشد؛ دوباره تلاش کن');
        });
      }
    }
  }, true);

  /* ── wire into the live layer (after its IIFE ran) ── */
  function paintAuthChrome(scr) {
    var auth = ['login', 'signup', 'forgot', 'reset'].indexOf(scr) >= 0;
    // the shared bottom nav does not belong on the account screens
    $$('.nav').forEach(function (n) { n.style.visibility = auth ? 'hidden' : ''; });
    // the cushion back button only leaves the auth screens when allowed
    if (scr === 'reset') {
      var curWrap = document.getElementById('k-rcur-wrap');
      if (curWrap) curWrap.style.display = recoveryPending() ? 'none' : '';
      var rsub = document.getElementById('k-reset-sub');
      if (rsub) rsub.textContent = recoveryPending()
        ? 'لینک بازیابی تأیید شد؛ حداقل ۸ حرف، این بار یه جای امن نگهش دار'
        : 'اول رمز فعلی، بعد رمز تازه (حداقل ۸ حرف)';
    }
    $$('#scr-' + scr + ' .vrow .sback').forEach(function (b) {
      var show = scr === 'forgot' ? true : scr === 'reset' ? !recoveryPending() : canLeave();
      b.style.visibility = show ? 'visible' : 'hidden';
      b.onclick = function (ev) {
        ev.preventDefault();
        if (scr === 'forgot' || scr === 'signup') K.go('login', false);
        else if (scr === 'reset') { if (!recoveryPending()) K.go('settings', false); }
        else if (canLeave()) K.go('home', false);
      };
    });
    if (auth) paintAccount();
  }

  var wireTries = 0;
  function wire() {
    K = window.KIARA || null;
    var KL = window.KL;
    /* kiara-live.js loads after this file; the setTimeout(wire,0) below
       can fire BEFORE it executes (slow parse / busy main thread), and
       the old early-return then disabled cold-start bot-sync, resume
       sync and every KL hook for the whole session — intermittently,
       with no trace (2026-12-27 E2E: learned stayed 0, no /auth/sync).
       Retry until the live layer exists instead of giving up. */
    if (!K || !KL) {
      if (++wireTries <= 100) { setTimeout(wire, 100); return; }
      diag('app.wire', false, 'no-live-layer', {attempt: wireTries});
      return;
    }
    buildScreens();
    bindAuth();
    injectSettingsRows();

    KL.homeScr = function () { return recoveryPending() ? 'reset' : canLeave() ? 'home' : 'login'; };
    KL.canLeave = canLeave;
    KL.authBack = authBack;
    resumeTelegram();
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && tgTick) tgTick();
    });

    var prevBefore = KL.beforeGo, prevAfter = KL.afterGo, prevResume = KL.onResume;
    var FREE = ['login', 'signup', 'forgot', 'help'];
    KL.beforeGo = function (scr, push) {
      var redir = null;
      if (recoveryPending() && scr !== 'reset') redir = 'reset';
      else if (scr === 'reset' && !isLogged()) redir = 'login';
      else if (AUTH_OK && !canLeave() && FREE.indexOf(scr) < 0) {
        K.toast('اول وارد حسابت شو یا مهمان باش');
        redir = 'login';
      }
      else if ((scr === 'login' || scr === 'signup' || scr === 'forgot') && isLogged()) redir = 'home';
      if (redir) {
        /* a redirect still leaves the current screen: run the live
           layer's leave logic (e.g. abandoning a quiz resets its kind),
           or the stale kind leaks into the next unrelated quiz */
        if (prevBefore) prevBefore(redir, push);
        return redir;
      }
      return prevBefore ? prevBefore(scr, push) : undefined;
    };
    KL.afterGo = function (scr) {
      if (prevAfter) prevAfter(scr);
      paintAuthChrome(scr);
      if(['learn','review','quiz','words','progress','home'].indexOf(scr)>=0) autoSync('enter-'+scr);
    };
    KL.onResume = function () {
      if (prevResume) prevResume();
      /* chain, don't race: bot merge must union over the pulled cloud
         state, not over the pre-pull blob */
      Sync.pull(false).then(function () { ensureBotSync(); },
                            function () { ensureBotSync(); });
      pushTheme();
    };
    if (!KL.adoptName) KL.adoptName = function (name) {
      try {
        var raw = localStorage.getItem(STKEY);
        var st = raw ? JSON.parse(raw) : null;
        if (st && typeof st === 'object' && !Array.isArray(st) && !st.name) {
          st.name = name; localStorage.setItem(STKEY, JSON.stringify(st));
        }
      } catch (e) {}
    };

    if (isLogged()) {
      /* cold start MUST bot-sync too (throttled, success-only stamp):
         Telegram login / owner-mismatch reloads land here, and without
         this the initial bot→app import never happened until a manual
         tap or resume. Chained after pull so the merges don't race;
         if pull reloads to adopt cloud state, the next cold start
         runs this again. */
      diag('app.launch', true, 'coldstart', {online: navigator.onLine !== false});
      Sync.pull(false).then(function () { ensureBotSync(); },
                            function () { ensureBotSync(); });
      /* independent fallback: if pull hangs/rejects silently the bot
         merge still runs (2026-12-27 E2E: ~1 in 4 cold starts never
         fired /auth/sync and nothing retried — learned stayed 0) */
      setTimeout(function () { ensureBotSync(); }, 5000);
      pullProfileRow(uid()).then(function (row) {
        if (row && KL.adoptProfile) { try { KL.adoptProfile(row); } catch (e) {} }
      });
    }

    // cold start ran go('login') before these hooks existed: apply now
    var cur = document.querySelector('.scr.on');
    paintAuthChrome(cur ? cur.id.replace('scr-', '') : 'home');
    /* manual bot-sync success stashed before its reload (see botSync) */
    try {
      var pendingToast = sessionStorage.getItem('kiara.botsync.toast');
      if (pendingToast) {
        sessionStorage.removeItem('kiara.botsync.toast');
        K.toast(pendingToast);
      }
    } catch (e) {}
  }

  /* kiara-live.js runs right after this file; its IIFE is synchronous. The
     DOM work (auth screens, settings rows, theme) happens IMMEDIATELY so the
     first paint already shows the right screen; only the KL hook wrapping
     waits for a macrotask (lands after kiara-live's IIFE). */
  buildScreens();
  bindAuth();
  injectSettingsRows();
  pushTheme();
  /* Cold start / refresh on #login or #signup: the prototype router ran
     before these screens existed, so it turned every screen off and the
     page stayed blank (only the bottom nav). Re-apply the hash now that
     the auth screens are in the DOM; a signed-in user lands home instead.
     The no-screen-on fallback covers any other stale hash the same way. */
  if (window.KIARA) {
    var coldHash = (location.hash || '').replace('#', '');
    try {
      if (recoveryPending())
        window.KIARA.go('reset', false);
      else if (coldHash === 'login' || coldHash === 'signup' || coldHash === 'forgot')
        window.KIARA.go(isLogged() ? 'home' : coldHash, false);
      else if (coldHash === 'reset')
        window.KIARA.go(isLogged() ? 'reset' : 'login', false);
      else if (!document.querySelector('.scr.on'))
        window.KIARA.go('home', false);
    } catch (e) {}
  }
  if (AUTH_OK && !isLogged() && !isGuest() && !recoveryPending() && window.KIARA &&
      ['login', 'signup', 'forgot'].indexOf(coldHash) < 0) {
    try { window.KIARA.go('login', false); } catch (e) {}
  }
  setTimeout(wire, 0);
})();
