/*
 * kiara auth + cloud sync + dark theme
 * Adds account screens (login / signup) in the approved design language,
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
  var SKEY = 'kiara.auth.v1', GKEY = 'kiara.guest', DKEY = 'kiara.dark',
      YKEY = 'kiara.sync.v1', STKEY = 'kiara.v1', AKEY = 'kiara.adopted',
      PKEY = 'kiara.pkce.v1', BKEY = 'kiara.botsync.v1';
  var BOT = (CFG && CFG.bot) || 'https://kiara-vocab-bot.stagmusic4.workers.dev';
  var REDIRECT = 'kiaraen://auth/callback';
  var N = window.KiaraNative || null;
  var K = null; // window.KIARA (prototype export) — captured on wire()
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
  })();
  function isDark() { return document.documentElement.classList.contains('kdark'); }
  function setDark(on) {
    try { localStorage.setItem(DKEY, on ? '1' : '0'); } catch (e) {}
    document.documentElement.classList.toggle('kdark', on);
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

  /* ── session ── */
  function getSess() {
    try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { return null; }
  }
  function setSess(s) {
    try { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); } catch (e) {}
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
  function api(path, opt, at) {
    opt = opt || {};
    opt.headers = hdrs(at, opt.headers);
    return fetch(CFG.url + path, opt).then(function (r) {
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
    return r;
  }
  var refreshing = null;
  function refresh() {
    var s = getSess();
    if (!s || !s.rt) return Promise.reject(new Error('no session'));
    if (!refreshing) {
      refreshing = api('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: JSON.stringify({ refresh_token: s.rt })
      }).then(function (r) { saveAuth(r); refreshing = null; return true; })
        .catch(function (e) { refreshing = null; if (e.status === 400 || e.status === 401) setSess(null); return false; });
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

  /* ── auth actions ── */
  function signUp(email, pw, name) {
    var body = { email: email, password: pw };
    if (name) body.data = { display_name: name };
    return api('/auth/v1/signup', { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { if (!r.access_token) throw new Error('ایمیل تأیید لازم است'); return saveAuth(r); });
  }
  function signIn(email, pw) {
    return api('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email: email, password: pw })
    }).then(saveAuth);
  }
  function signOut() {
    var s = getSess();
    setSess(null);
    if (s && s.at) { try { api('/auth/v1/logout?scope=local', { method: 'POST' }, s.at).catch(function () {}); } catch (e) {} }
  }
  function updateProfile(fields) { // {data:{display_name}} or {password}
    return authed('/auth/v1/user', { method: 'PUT', body: JSON.stringify(fields) })
      .then(function (u) { var s = getSess(); if (s && u) { s.name = (u.user_metadata || {}).display_name || s.name; setSess(s); } return u; });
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
  function signInGoogle() {
    if (!AUTH_OK) return Promise.reject(new Error('supabase-not-configured'));
    var verifier = randB64(48); // 64 chars, RFC 7636 range
    try {
      localStorage.setItem(PKEY, JSON.stringify({v: verifier, exp: Date.now() + 10 * 60000}));
    } catch (e) {}
    var url = CFG.url + '/auth/v1/authorize?provider=google' +
      '&redirect_to=' + encodeURIComponent(REDIRECT) +
      '&code_challenge=' + b64url(sha256Bytes(verifier)) +
      '&code_challenge_method=s256';
    openExternal(url);
    return Promise.resolve(true);
  }
  /* Called by the Android shell with the kiaraen://auth/callback URL. */
  function handleCallback(url) {
    var q = {};
    String(url || '').replace(/[?#](.*)$/, function (_, rest) {
      rest.split('&').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i > 0) q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
      });
      return '';
    });
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(PKEY) || 'null'); } catch (e) {}
    try { localStorage.removeItem(PKEY); } catch (e) {} // single use, whatever happens
    if (q.error || q.error_description) {
      if (K) K.toast('ورود با گوگل کامل نشد');
      return Promise.resolve(false);
    }
    if (!q.code) return Promise.resolve(false);
    if (!saved || !saved.v || saved.exp < Date.now()) {
      // A code this phone never asked for is never exchanged.
      if (K) K.toast('لینک ورود منقضی شده؛ دوباره تلاش کن');
      return Promise.resolve(false);
    }
    return api('/auth/v1/token?grant_type=pkce', {
      method: 'POST',
      body: JSON.stringify({auth_code: q.code, code_verifier: saved.v})
    }).then(function (r) { saveAuth(r); afterAuth('in'); return true; })
      .catch(function () { if (K) K.toast('ورود با گوگل کامل نشد؛ دوباره تلاش کن'); return false; });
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
  var tgPoll = null;
  function botApi(path, body, at) {
    var h = {'Content-Type': 'application/json'};
    if (at) h['Authorization'] = 'Bearer ' + at;
    return fetch(BOT + path, {method: 'POST', headers: h, body: JSON.stringify(body || {})})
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
  function signInTelegram(mode) {
    mode = mode || (isLogged() ? 'link' : 'login');
    if (!AUTH_OK) return Promise.reject(new Error('supabase-not-configured'));
    var start = mode === 'link'
      ? token().then(function (at) { return botApi('/auth/link/start', {mode: 'link'}, at); })
      : botApi('/auth/link/start', {mode: 'login'});
    return start.then(function (r) {
      tgStatus('تلگرام باز شد 🌼 توی ربات «تأیید» رو بزن.<br>کد تطبیق: <b dir="ltr">' +
        r.fingerprint + '</b> — باید با کدی که ربات نشون می‌ده یکی باشه.');
      if (K) K.toast('کد تطبیق تلگرام: ' + r.fingerprint);
      openExternal(r.deep_link);
      var deadline = Date.now() + (r.expires_in || 300) * 1000;
      clearInterval(tgPoll);
      return new Promise(function (resolve) {
        tgPoll = setInterval(function () {
          if (Date.now() > deadline) {
            clearInterval(tgPoll);
            tgStatus('کد تلگرام منقضی شد؛ دوباره تلاش کن.');
            resolve(false); return;
          }
          botApi('/auth/link/poll', {code: r.code}).then(function (p) {
            if (p.status === 'pending' || p.status === 'await_confirm') return;
            clearInterval(tgPoll);
            if (p.status === 'linked') {
              tgLinkCache = {at: 0, row: null};
              tgStatus('');
              if (K) K.toast('تلگرامت به حسابت وصل شد ✅');
              paintAccount(); botSync(true);
              resolve(true);
            } else if (p.status === 'ok' && p.token_hash) {
              api('/auth/v1/verify', {
                method: 'POST',
                body: JSON.stringify({type: 'magiclink', token_hash: p.token_hash})
              }).then(function (s) {
                saveAuth(s); tgStatus(''); afterAuth('in'); resolve(true);
              }).catch(function () {
                tgStatus('ورود با تلگرام کامل نشد؛ دوباره تلاش کن.'); resolve(false);
              });
            } else if (p.status === 'conflict') {
              tgStatus('این تلگرام قبلاً به یه حساب دیگه وصله؛ اول از اونجا جداش کن.');
              resolve(false);
            } else {
              tgStatus('کد تلگرام منقضی یا لغو شد؛ دوباره تلاش کن.');
              resolve(false);
            }
          }).catch(function () { /* transient network: keep polling */ });
        }, 2500);
      });
    }).catch(function (e) {
      tgStatus(e && e.status === 503
        ? 'ورود با تلگرام هنوز روی سرور فعال نشده.'
        : 'اتصال به ربات تلگرام نشد؛ اینترنت رو چک کن.');
      return false;
    });
  }
  var tgLinkCache = {at: 0, row: null};
  function telegramLinkRow() {
    if (!isLogged()) return Promise.resolve(null);
    if (Date.now() - tgLinkCache.at < 60000) return Promise.resolve(tgLinkCache.row);
    return authed('/rest/v1/telegram_links?select=telegram_id,telegram_username&user_id=eq.' + uid())
      .then(function (rows) {
        tgLinkCache = {at: Date.now(), row: (rows && rows[0]) || null};
        return tgLinkCache.row;
      })
      .catch(function () { return null; }); // table not migrated yet → hide, don't break
  }

  /* ── bot ↔ app progress sync ──
     The Worker merges the bot's D1 progress (learned words, mistakes,
     marked words, study days) with this device's state blob and returns
     the union; we adopt it locally and push it to Supabase, so bot, app
     and cloud converge. Union-only: sync never deletes progress. */
  function botSync(force) {
    if (!isLogged()) return Promise.resolve(false);
    var last = 0;
    try { last = +(localStorage.getItem(BKEY) || 0); } catch (e) {}
    if (!force && Date.now() - last < 5 * 60000) return Promise.resolve(false);
    var raw = null;
    try { raw = localStorage.getItem(STKEY); } catch (e) {}
    var blob = null;
    try { blob = raw ? JSON.parse(raw) : null; } catch (e) {}
    if (!blob) return Promise.resolve(false);
    return token().then(function (at) {
      return botApi('/auth/sync', {state: blob}, at);
    }).then(function (r) {
      try { localStorage.setItem(BKEY, String(Date.now())); } catch (e) {}
      if (!r || !r.linked || !r.state) return false;
      var merged = JSON.stringify(r.state);
      if (merged === raw) return true;
      try { localStorage.setItem(STKEY, merged); } catch (e) {}
      if (N && N.saveBackup) { try { N.saveBackup(merged); } catch (e) {} }
      bumpTs();
      return Sync.push().then(function () { location.reload(); return true; });
    }).catch(function () { return false; }); // bot unreachable ≠ app broken
  }

  function patchProfileRow(uid, fields) {
    return authed('/rest/v1/profiles?id=eq.' + uid, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(fields)
    }).catch(function () {});
  }
  function pullProfileRow(uid) {
    return authed('/rest/v1/profiles?id=eq.' + uid + '&select=display_name,daily_goal')
      .then(function (j) { return (j && j[0]) || null; }).catch(function () { return null; });
  }

  /* ── cloud sync of the saved state (app_state blob) ── */
  var Sync = { tableOk: null, warned: false, pushT: 0, pullAt: 0, lastName: null };
  function meta() { try { return JSON.parse(localStorage.getItem(YKEY) || '{}'); } catch (e) { return {}; } }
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
  Sync.push = function () {
    if (!isLogged()) return Promise.resolve(false);
    if (Sync.tableOk === false) { warnNoTable(); return Promise.resolve(false); }
    return Sync.probe().then(function (ok) {
      if (!ok) { warnNoTable(); return false; }
      var raw = null;
      try { raw = localStorage.getItem(STKEY); } catch (e) {}
      if (!raw) return false;
      var blob; try { blob = JSON.parse(raw); } catch (e) { return false; }
      var s = getSess();
      var tsIso = new Date(bumpTs()).toISOString();
      var jobs = [authed('/rest/v1/app_state?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: s.uid, data: blob, client_updated_at: tsIso })
      })];
      if (s.name !== Sync.lastName && s.name) {
        Sync.lastName = s.name;
        jobs.push(updateProfile({ data: { display_name: s.name } }));
        jobs.push(patchProfileRow(s.uid, { display_name: s.name }));
      }
      return Promise.all(jobs).then(function () { return true; }).catch(function () { return false; });
    });
  };
  function warnNoTable() {
    if (Sync.warned || !K) return;
    Sync.warned = true;
    K.toast('همگام‌سازی ابری نیازمند اجرای فایل SQL شماره ۶ در پنل ساپابیس است');
  }
  Sync.pull = function (force) {
    if (!isLogged()) return Promise.resolve(false);
    var now = Date.now();
    if (!force && now - Sync.pullAt < 45000) return Promise.resolve(false);
    Sync.pullAt = now;
    if (Sync.tableOk === false) { warnNoTable(); return Promise.resolve(false); }
    return Sync.probe().then(function (ok) {
      if (!ok) { warnNoTable(); return false; }
      var s = getSess();
      return authed('/rest/v1/app_state?select=data,client_updated_at&user_id=eq.' + s.uid)
        .then(function (rows) {
          var row = rows && rows[0];
          var loc = meta().ts || 0;
          var srv = row && row.client_updated_at ? Date.parse(row.client_updated_at) : 0;
          var hasData = !!(row && row.data && typeof row.data === 'object' && Object.keys(row.data).length);
          if (hasData && srv > loc + 3000 && !sessionStorage.getItem(AKEY)) {
            // server is newer: adopt it wholesale, then reload to re-init
            try {
              sessionStorage.setItem(AKEY, '1');
              localStorage.setItem(STKEY, JSON.stringify(row.data));
              bumpTs(srv);
              location.reload();
              return true;
            } catch (e) { sessionStorage.removeItem(AKEY); }
          }
          if (hasData && srv <= loc + 3000 && loc > srv + 3000) return Sync.push();
          if (!hasData) return Sync.push(); // fresh account: upload what we have
          return false;
        })
        .catch(function () { return false; });
    });
  };
  Sync.onStateSaved = function () {
    if (!isLogged() || Sync.tableOk === false) return;
    bumpTs();
    clearTimeout(Sync.pushT);
    Sync.pushT = setTimeout(function () { Sync.push(); }, 4000);
  };
  function hiddenFlush() {
    clearTimeout(Sync.pushT);
    if (isLogged() && Sync.tableOk !== false) Sync.push();
  }
  window.addEventListener('pagehide', hiddenFlush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) hiddenFlush(); });

  window.KiaraSync = Sync;
  window.KiaraAuth = {handleCallback: handleCallback, signInGoogle: signInGoogle,
                      signInTelegram: signInTelegram, botSync: botSync};

  /* ── auth screens (settings-screen archetype, 853-unit design space) ──
     every rule is prefixed with the screen id: the dark theme re-issues the
     design's `*` reset as `html.kdark *` (0,1,1) which would otherwise beat
     bare class selectors (0,1,0) and flatten the whole layout in dark mode */
  var CSS = [
    '#scr-login,#scr-signup{direction:rtl}',
    '#scr-login .vtop,#scr-signup .vtop{position:sticky;top:0;z-index:30;',
    '  background:rgba(248,247,244,.97);backdrop-filter:blur(30px)}',
    '#scr-login .vrow,#scr-signup .vrow{height:96px;display:flex;align-items:center;',
    '  justify-content:space-between;padding:0 46px}',
    '#scr-login .mtxt,#scr-signup .mtxt{font-size:50px;font-weight:800;color:var(--ink);line-height:1}',
    '#scr-login .kwrap,#scr-signup .kwrap{padding:20px 46px 60px}',
    '#scr-login .khero,#scr-signup .khero{text-align:center;padding:44px 10px 10px}',
    '#scr-login .khero .klogo,#scr-signup .khero .klogo{width:190px;height:190px;margin:0 auto;display:block}',
    '#scr-login .khero b,#scr-signup .khero b{display:block;font-size:46px;color:var(--ink);margin-top:22px;',
    "  font-family:'Lalezar','Estedad',sans-serif;font-weight:400}",
    '#scr-login .khero span,#scr-signup .khero span{display:block;font-size:27px;color:var(--mut);margin-top:12px;line-height:1.7}',
    '#scr-login .kform,#scr-signup .kform{background:var(--panel);border-radius:36px;padding:40px 38px;margin-top:44px;',
    '  box-shadow:0 24px 44px rgba(120,105,70,.12)}',
    '#scr-login .klab,#scr-signup .klab{font-size:26px;font-weight:700;color:var(--mut);margin:0 8px 14px}',
    '#scr-login .kin,#scr-signup .kin{width:100%;height:118px;border-radius:32px;border:3px solid rgba(120,105,70,.25);',
    '  background:var(--bg);padding:0 40px;font-size:31px;font-family:inherit;color:var(--ink);',
    '  outline:none;box-sizing:border-box;margin-bottom:30px;direction:ltr;text-align:left}',
    '#scr-login .kin::placeholder,#scr-signup .kin::placeholder{color:var(--mut);opacity:.75}',
    '#scr-login .kin:focus,#scr-signup .kin:focus{border-color:var(--gold-d)}',
    '#scr-login .kbtn,#scr-signup .kbtn{width:100%;height:124px;border:0;border-radius:999px;background:var(--gold);',
    '  color:#29261F;font-size:33px;font-weight:800;font-family:inherit;cursor:pointer;',
    '  box-shadow:0 16px 30px rgba(255,183,0,.35);transition:transform .12s ease;margin-top:8px}',
    '#scr-login .kbtn:active,#scr-signup .kbtn:active{transform:scale(.97)}',
    '#scr-login .kbtn[disabled],#scr-signup .kbtn[disabled]{opacity:.6}',
    '#scr-login .kalt,#scr-signup .kalt{text-align:center;margin-top:36px}',
    '#scr-login .kalt a,#scr-signup .kalt a,#scr-login .kalt button,#scr-signup .kalt button{background:none;border:0;padding:0;',
    '  font-family:inherit;cursor:pointer;font-size:27px;font-weight:700;color:var(--gold-d);text-decoration:underline;text-underline-offset:6px}',
    '#scr-login .kalt p,#scr-signup .kalt p{font-size:25px;color:var(--mut);margin:0 0 10px}',
    '#scr-login .kguest,#scr-signup .kguest{display:block;width:100%;text-align:center;background:none;border:0;padding:26px 0 0;',
    '  font-family:inherit;font-size:26px;font-weight:700;color:var(--mut);cursor:pointer;margin-top:30px;text-decoration:underline;text-underline-offset:6px}',
    '#scr-login .kerr,#scr-signup .kerr{font-size:25px;color:#C4402F;background:rgba(196,64,47,.08);border-radius:24px;',
    '  padding:20px 28px;margin-bottom:26px;display:none;line-height:1.7}',
    '#scr-login .kerr.on,#scr-signup .kerr.on{display:block}',
    '#scr-login .kdiv,#scr-signup .kdiv{display:flex;align-items:center;gap:22px;margin:38px 4px 30px;color:var(--mut);font-size:25px;font-weight:700}',
    '#scr-login .kdiv:before,#scr-login .kdiv:after,#scr-signup .kdiv:before,#scr-signup .kdiv:after{content:"";flex:1;height:3px;border-radius:99px;background:rgba(120,105,70,.18)}',
    '#scr-login .ksoc,#scr-signup .ksoc{width:100%;height:118px;border-radius:999px;border:3px solid rgba(120,105,70,.25);background:var(--panel);color:var(--ink);font-size:31px;font-weight:800;font-family:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:18px;margin-bottom:24px;transition:transform .12s ease}',
    '#scr-login .ksoc:active,#scr-signup .ksoc:active{transform:scale(.97)}',
    '#scr-login .ksoc svg,#scr-signup .ksoc svg{width:44px;height:44px;flex:none}',
    '#scr-login .k-tg-status,#scr-signup .k-tg-status{display:none;font-size:26px;color:var(--mut);background:rgba(255,183,0,.1);border-radius:24px;padding:22px 28px;margin-bottom:26px;line-height:1.8;text-align:center}',
    '#scr-login .k-tg-status.on,#scr-signup .k-tg-status.on{display:block}',
    'html.kdark #scr-login .ksoc,html.kdark #scr-signup .ksoc{border-color:rgba(160,140,90,.28)}',
    'html.kdark #scr-login .vtop,html.kdark #scr-signup .vtop{background:rgba(22,20,17,.97)}',
    'html.kdark #scr-login .kform,html.kdark #scr-signup .kform{box-shadow:0 24px 44px rgba(0,0,0,.4)}',
    'html.kdark #scr-login .kin,html.kdark #scr-signup .kin{background:#26221B;border-color:rgba(160,140,90,.28)}',
    'html.kdark #scr-login .kerr,html.kdark #scr-signup .kerr{color:#FF8A70;background:rgba(255,138,112,.1)}'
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
          '<div class="khero"><b>خوش برگشتی!</b><span>با حسابت ادامه بده تا پیشرفتت <br>هوا-همیشه همراهت باشه</span></div>' +
          '<div class="kform">' +
            '<div class="kerr" id="k-lerr"></div>' +
            '<div class="klab">ایمیل</div>' +
            '<input class="kin" id="k-lemail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="off" spellcheck="false">' +
            '<div class="klab">رمز عبور</div>' +
            '<input class="kin" id="k-lpass" type="password" autocomplete="current-password" placeholder="••••••••">' +
            '<button class="kbtn" id="k-lgo">ورود</button>' +
            '<div class="kdiv">یا</div>' +
            '<div class="k-tg-status"></div>' +
            '<button class="ksoc k-google">' + GLOGO + 'ورود با گوگل</button>' +
            '<button class="ksoc k-telegram">' + TGLOGO + 'ورود با تلگرام</button>' +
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
            '<div class="kerr" id="k-serr"></div>' +
            '<div class="klab">اسمت چیست؟</div>' +
            '<input class="kin" id="k-sname" type="text" autocomplete="name" placeholder="مثلاً: زیبان‌آموز" style="direction:rtl;text-align:right">' +
            '<div class="klab">ایمیل</div>' +
            '<input class="kin" id="k-semail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="off" spellcheck="false">' +
            '<div class="klab">رمز عبور (حداقل ۶ حرف)</div>' +
            '<input class="kin" id="k-spass" type="password" autocomplete="new-password" placeholder="••••••••">' +
            '<button class="kbtn" id="k-sgo">ساختن حساب</button>' +
            '<div class="kdiv">یا</div>' +
            '<div class="k-tg-status"></div>' +
            '<button class="ksoc k-google">' + GLOGO + 'ورود با گوگل</button>' +
            '<button class="ksoc k-telegram">' + TGLOGO + 'ورود با تلگرام</button>' +
          '</div>' +
          '<div class="kalt"><p>قبلاً ثبت‌نام کردی؟</p><button id="k-go-login">ورود</button></div>' +
          '<button class="kguest" id="k-guest2">فعلاً بدون حساب ادامه بده</button>' +
        '</div>' +
      '</div></div></div></section>';
    var frag = document.createDocumentFragment();
    while (wrap.firstChild) frag.appendChild(wrap.firstChild);
    anchor.parentNode.insertBefore(frag, anchor);
  }

  function errMsg(e) {
    var m = String((e && e.message) || '');
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'اینترنت در دسترس نیست؛ دوباره تلاش کن';
    if (/Invalid login|invalid_grant/i.test(m)) return 'ایمیل یا رمز عبور درست نیست';
    if (/already registered|already exists|duplicate/i.test(m)) return 'این ایمیل قبلاً ثبت شده؛ وارد شو';
    if (/Password should be|at least/i.test(m)) return 'رمز عبور باید حداقل ۶ حرف باشد';
    if (/valid email|unable to validate/i.test(m)) return 'ایمیل معتبر نیست';
    if (/rate limit|Too many/i.test(m)) return 'چند بار تلاش کردی؛ کمی صبر کن';
    if (/Database error|saving error/i.test(m)) return 'خطای سرور؛ کمی بعد دوباره تلاش کن';
    return m || 'خطای نامشخص';
  }
  function busy(btn, on, label) {
    if (!btn) return;
    btn.disabled = !!on;
    if (label) btn.textContent = on ? 'یه لحظه…' : label;
  }
  function showErr(id, e) {
    var box = document.getElementById(id);
    if (!box) return;
    box.textContent = errMsg(e);
    box.classList.add('on');
  }

  function afterAuth(kind) {
    setGuest(false);
    sessionStorage.removeItem(AKEY);
    var s = getSess();
    var done = function () {
      if (K) { K.go('home', false); K.toast(kind === 'up' ? 'حسابت ساخته شد؛ خوش اومدی!' : 'خوش برگشتی!'); }
      paintAccount();
      pushTheme();
    };
    if (!s) { done(); return; }
    Sync.pull(true).then(function (adopted) {
      if (adopted) return; // reload happens inside pull
      botSync(true); // merge @kiaraENbot progress into this account
      if (s.name && K && window.KL) {
        // let the live layer adopt the account name if the local one is empty
        try { KL.adoptName && KL.adoptName(s.name); } catch (e) {}
      }
      done();
    }).catch(done);
  }

  function bindAuth() {
    function on(id, fn) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', function (e) { e.preventDefault(); fn(e); });
    }
    $$('.k-google').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        signInGoogle().catch(function () { tgStatus('ورود با گوگل هنوز فعال نشده.'); });
      });
    });
    $$('.k-telegram').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); signInTelegram('login'); });
    });
    on('k-go-signup', function () { if (K) K.go('signup', false); });
    on('k-go-login', function () { if (K) K.go('login', false); });
    on('k-guest', guestGo);
    on('k-guest2', guestGo);
    on('k-lgo', function () {
      var email = (document.getElementById('k-lemail') || {}).value || '';
      var pw = (document.getElementById('k-lpass') || {}).value || '';
      var box = document.getElementById('k-lerr');
      if (box) box.classList.remove('on');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return showErr('k-lerr', { message: 'ایمیل معتبر نیست' });
      if (pw.length < 6) return showErr('k-lerr', { message: 'رمز عبور باید حداقل ۶ حرف باشد' });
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
      if (pw.length < 6) return showErr('k-serr', { message: 'رمز عبور باید حداقل ۶ حرف باشد' });
      busy(document.getElementById('k-sgo'), true, 'ساختن حساب');
      signUp(email.trim(), pw, name.trim())
        .then(function () {
          var s = getSess();
          if (s) { s.name = name.trim(); setSess(s); }
          busy(document.getElementById('k-sgo'), false, 'ساختن حساب');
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
      sub.textContent = s.email || '';
      val.textContent = Sync.tableOk === false ? 'آفلاین' : (Sync.tableOk === true ? 'همگام' : '');
      val.setAttribute('dir', 'rtl');
    } else {
      t.textContent = 'ورود / ثبت‌نام';
      sub.textContent = 'پیشرفتت رو ابری ذخیره کن';
      val.textContent = '';
    }
    paintDark();
    var tgT = document.getElementById('k-tg-t');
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
  function doLogout() {
    if (!K) return;
    if (isLogged()) {
      signOut();
      setGuest(false);
      K.toast('از حساب خارج شدی؛ پیشرفتت روی همین گوشی موند');
      setTimeout(function () { location.reload(); }, 650);
    } else {
      setGuest(false);
      K.go('login', false);
      K.toast('وارد حسابت شو یا بدون حساب ادامه بده');
    }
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
      else telegramLinkRow().then(function (row) {
        if (row) { botSync(true); if (K) K.toast('در حال همگام‌سازی با ربات…'); }
        else signInTelegram('link');
      });
    } else if (hit('#s-acct')) {
      stop();
      if (!isLogged()) { if (K) K.go('login', false); }
      else if (K) { Sync.pull(true); K.toast('در حال همگام‌سازی…'); }
    }
  }, true);

  /* ── wire into the live layer (after its IIFE ran) ── */
  function paintAuthChrome(scr) {
    var auth = scr === 'login' || scr === 'signup';
    // the shared bottom nav does not belong on the account screens
    $$('.nav').forEach(function (n) { n.style.visibility = auth ? 'hidden' : ''; });
    // the cushion back button only leaves the auth screens when allowed
    $$('#scr-' + scr + ' .vrow .sback').forEach(function (b) {
      b.style.visibility = canLeave() ? 'visible' : 'hidden';
      b.onclick = function (ev) { ev.preventDefault(); if (canLeave()) K.go('home', false); };
    });
    if (auth) paintAccount();
  }

  function wire() {
    K = window.KIARA || null;
    if (!K) return;
    buildScreens();
    bindAuth();
    injectSettingsRows();
    var KL = window.KL;
    if (!KL) return;

    KL.homeScr = function () { return canLeave() ? 'home' : 'login'; };
    KL.canLeave = canLeave;

    var prevBefore = KL.beforeGo, prevAfter = KL.afterGo, prevResume = KL.onResume;
    var FREE = ['login', 'signup', 'help'];
    KL.beforeGo = function (scr, push) {
      if (AUTH_OK && !canLeave() && FREE.indexOf(scr) < 0) {
        K.toast('اول وارد حسابت شو یا مهمان باش');
        return 'login';
      }
      if ((scr === 'login' || scr === 'signup') && isLogged()) return 'home';
      return prevBefore ? prevBefore(scr, push) : undefined;
    };
    KL.afterGo = function (scr) {
      if (prevAfter) prevAfter(scr);
      paintAuthChrome(scr);
    };
    KL.onResume = function () {
      if (prevResume) prevResume();
      Sync.pull(false);
      botSync(false);
      pushTheme();
    };
    KL.adoptName = function (name) {
      // let the live layer show the account name if the local profile is empty
      try {
        var raw = localStorage.getItem(STKEY);
        var st = raw ? JSON.parse(raw) : null;
        if (st && !st.name) { st.name = name; localStorage.setItem(STKEY, JSON.stringify(st)); }
      } catch (e) {}
    };

    if (isLogged()) Sync.pull(false);

    // cold start ran go('login') before these hooks existed: apply now
    var cur = document.querySelector('.scr.on');
    paintAuthChrome(cur ? cur.id.replace('scr-', '') : 'home');
  }

  /* kiara-live.js runs right after this file; its IIFE is synchronous. The
     DOM work (auth screens, settings rows, theme) happens IMMEDIATELY so the
     first paint already shows the right screen; only the KL hook wrapping
     waits for a macrotask (lands after kiara-live's IIFE). */
  buildScreens();
  bindAuth();
  injectSettingsRows();
  pushTheme();
  if (AUTH_OK && !isLogged() && !isGuest() && window.KIARA) {
    try { window.KIARA.go('login', false); } catch (e) {}
  }
  setTimeout(wire, 0);
})();
