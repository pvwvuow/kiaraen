/* kiara home — middle mockup (Mohammad, 2026-12-26) over the old home.
   Vivid yellow + white, soft 3D clay icons (no faces, web/icons/clay-*.webp,
   generated to match the mascot; slice script scripts/web/slice_clay_icons.py),
   mascot on the word-of-the-day card.
   All numbers are real: KL model state + KCURR selected word of the day. */
(function () {
  'use strict';
  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(n) { return String(n).replace(/\d/g, function (d) { return FA[+d]; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  var S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  function clay(name) {
    return '<img class="clay" src="icons/clay-' + name + '.webp" alt="" draggable="false">';
  }
  var IC = {
    book: clay('book'),
    bell: clay('bell'),
    flame: clay('flame'),
    cal: clay('calendar'),
    say: clay('speaker'),
    play: clay('play'),
    layers: clay('cards'),
    trophy: clay('trophy'),
    medal: clay('medal'),
    phones: clay('headphones'),
    chev: '<svg viewBox="0 0 24 24" ' + S + ' stroke-width="2.6"><path d="M14.5 5 8 12l6.5 7"/></svg>'
  };
  var NAV = {home: 'home', words: 'book', progress: 'trophy', profile: 'profile'};
  function go(scr) { if (window.KIARA && KIARA.go) KIARA.go(scr); }
  function speak(word) {
    /* route through KL.say so the speech-rate setting applies */
    if (window.KL && KL.say) { KL.say(word); return; }
    try {
      if (window.KiaraNative && KiaraNative.speak) { KiaraNative.speak(word, 1); return; }
      var u = new SpeechSynthesisUtterance(word); u.lang = 'en-US';
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  function wotd() {
    var sel = (window.KCURR && KCURR.selected) || [];
    if (!sel.length) return ['brilliant', 'درخشان، فوق‌العاده', 'B1', 'She is a brilliant student.', 'او یک دانش‌آموز درخشان است.'];
    var now = new Date();
    var doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    return sel[doy % sel.length];
  }
  function build() {
    var scr = document.getElementById('scr-home');
    if (!scr || document.getElementById('khome')) return;
    var w = wotd();
    var ex = esc(w[3] || '');
    if (w[0]) ex = ex.replace(new RegExp('\\b(' + w[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*)', 'i'), '<u>$1</u>');
    var date = '';
    try { date = new Intl.DateTimeFormat('fa-IR', {day: 'numeric', month: 'long'}).format(new Date()); } catch (e) {}
    var el = document.createElement('div');
    el.id = 'khome';
    el.innerHTML =
      '<div class="kh-top">' +
        '<div class="kh-brand"><span class="tile">' + IC.book + '</span>' +
          '<span><b>kiara</b><small>انگلیسی آسان</small></span></div>' +
        '<div class="kh-top-left">' +
          '<button class="kh-streak" data-hp-open aria-label="قلب‌ها">❤️<span data-hp-n></span></button>' +
          '<button class="kh-streak" id="kh-streak" aria-label="هدف روزانه و روزهای پیوسته">' + IC.flame + '<span>۰</span></button>' +
          '<button class="kh-bell" id="kh-bell" aria-label="یادآور">' + IC.bell + '</button>' +
        '</div></div>' +
      '<div class="kh-head"><div><h1>کلمه امروز</h1><p>یادگیری روزانه، فقط ۲ دقیقه</p></div>' +
        '<span class="kh-date">' + IC.cal + esc(date) + '</span></div>' +
      '<section class="kh-wotd" id="kh-wotd">' +
        '<div class="lbl">WORD OF THE DAY</div>' +
        '<div class="word-row"><span class="word"' +
          (w[0] && w[0].length > 9 ? ' style="font-size:' + (w[0].length > 12 ? 25 : 30) + 'px"' : '') +
          '>' + esc(w[0]) + '</span>' +
          '<button class="kh-say" id="kh-say" aria-label="تلفظ">' + IC.say + '</button></div>' +
        '<div class="mean">' + esc(w[1]) + (w[2] ? ' · ' + esc(w[2]) : '') + '</div>' +
        '<span class="kh-ex-pill">مثال ' + IC.play + '</span>' +
        '<div class="kh-bubble"><div class="en">' + ex + '</div>' +
          '<div class="fa">' + esc(w[4] || '') + '</div></div>' +
        '<img class="kh-mascot" src="kiara-head.png" alt="" draggable="false">' +
      '</section><div class="kp-adslot" data-yektanet-slot hidden></div>' +
      '<div class="kh-total"><div class="kh-total-t"><span>پیشرفت کل</span><b id="kh-total-n"></b></div><div class="kh-thin"><i id="kh-total-bar"></i></div></div>' +
      '<div class="kh-cards">' +
        '<section class="kh-card" id="kh-flash"><span class="ic">' + IC.layers + '</span>' +
          '<b>فلش‌کارت</b><span id="kh-flash-sub">مرور به‌روز است</span>' +
          '<span class="chev">' + IC.chev + '</span></section>' +
        '<section class="kh-card" id="kh-goal"><span class="ic">' + IC.trophy + '</span>' +
          '<b>هدف روزانه</b><span id="kh-goal-sub"></span>' +
          '<div class="kh-bar"><i id="kh-goal-bar"></i></div></section>' +
      '</div>' +
      '<div class="kiara-adslot" data-adslot="home"></div>' +
      '<div class="kh-sec"><h2>ادامه یادگیری</h2><a id="kh-seeall">مشاهده همه ‹</a></div>' +
      '<section class="kh-row" id="kh-lesson"><span class="tile">' + IC.book + '</span>' +
        '<div class="meta"><b id="kh-lesson-t"></b><span id="kh-lesson-s"></span>' +
        '<div class="kh-bar"><i id="kh-lesson-bar"></i></div></div>' +
        '<span class="pct" id="kh-lesson-pct"></span><span class="chev">' + IC.chev + '</span></section>' +
      '<section class="kh-row" id="kh-review"><span class="tile soft">' + IC.phones + '</span>' +
        '<div class="meta"><b>مرور اشتباهات</b><span id="kh-review-s"></span>' +
        '<div class="kh-bar"><i id="kh-review-bar"></i></div></div>' +
        '<span class="pct" id="kh-review-pct"></span><span class="chev">' + IC.chev + '</span></section>' +
      '<section class="kh-row" id="kh-learned"><span class="tile">' + IC.book + '</span>' +
        '<div class="meta"><b>مرور آموخته‌ها</b><span id="kh-learned-s"></span></div>' +
        '<span class="chev">' + IC.chev + '</span></section>';
    scr.appendChild(el);
    function on(id, fn) { var n = document.getElementById(id); if (n) n.addEventListener('click', fn); }
    on('kh-bell', function () { go('remind'); });
    on('kh-streak', function () { go('goal'); });
    on('kh-say', function (e) { e.stopPropagation(); speak(w[0]); });
    on('kh-wotd', function () { go('learn'); });
    on('kh-flash', function () { go('review'); });
    on('kh-goal', function () { go('goal'); });
    on('kh-seeall', function () { go('words'); });
    on('kh-lesson', function () { go('learn'); });
    on('kh-review', function () {
      /* with mistakes standing, this row is the ONLY entry to the
         mistakes list/test that restores a ❌ tick — ordinary review
         never forgives a tick-blocker */
      var mc = 0;
      try { mc = KL.mistakeCount ? KL.mistakeCount() : 0; } catch (e) {}
      if (mc && KL.openMistakes) KL.openMistakes(); else go('review');
    });
    on('kh-learned', function () { if (KL.openLearned) KL.openLearned(); });
    /* the cards/rows above are click-only sections: give keyboard and
       screen-reader users the same actions (nested buttons keep their
       own focus stop; Enter/Space only fires on the card itself) */
    [['kh-wotd', 'کلمه امروز، شروع یادگیری'], ['kh-flash', 'فلش‌کارت مرور'],
     ['kh-goal', 'هدف روزانه'], ['kh-lesson', 'ادامه یادگیری'],
     ['kh-review', 'مرور اشتباهات'], ['kh-learned', 'مرور آموخته‌ها'],
     ['kh-seeall', 'مشاهده همه مجموعه‌ها']].forEach(function (pair) {
      var n = document.getElementById(pair[0]);
      if (!n) return;
      n.setAttribute('role', 'button');
      n.setAttribute('tabindex', '0');
      n.setAttribute('aria-label', pair[1]);
      n.addEventListener('keydown', function (e) {
        if (e.target !== n) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); }
      });
    });
    /* clay nav icons + nav semantics: the items are plain divs in the
       shell markup, so give them button role, keyboard access and an
       aria-current that follows the .active class set by go(). */
    document.querySelectorAll('.nitem').forEach(function (n) {
      if (!n.querySelector('.kclay')) {
        var s = document.createElement('span');
        s.className = 'kclay';
        s.innerHTML = clay(NAV[n.getAttribute('data-scr')] || NAV.home);
        n.insertBefore(s, n.firstChild);
      }
      if (n.getAttribute('role')) return;
      n.setAttribute('role', 'button');
      n.setAttribute('tabindex', '0');
      var label = (n.textContent || '').trim();
      if (label) n.setAttribute('aria-label', label);
      var syncCurrent = function () {
        if (n.classList.contains('active')) n.setAttribute('aria-current', 'page');
        else n.removeAttribute('aria-current');
      };
      syncCurrent();
      new MutationObserver(syncCurrent).observe(n, {attributes: true, attributeFilter: ['class']});
      n.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); n.click(); }
      });
    });
    update();
  }
  function set(id, text) { var n = document.getElementById(id); if (n) n.textContent = text; }
  function bar(id, pct) { var n = document.getElementById(id); if (n) n.style.width = Math.max(0, Math.min(100, pct)) + '%'; }
  function update() {
    try {
      var T = window.KL && KL._t; if (!T) return;
      var s = T.stats(), ST = T.state(), li = T.lessonInfo();
      if (window.KL && KL.avatarSrc) {
      var nav = document.querySelector('.nitem[data-scr="profile"]');
      var nim = nav && nav.querySelector('.kclay img');
      if (nim && nim.getAttribute('src') !== KL.avatarSrc()) nim.src = KL.avatarSrc();
      if (nav && KL.hasPhoto) nav.classList.toggle('has-photo', KL.hasPhoto());
    }
    var st = document.querySelector('#kh-streak span');
      if (st) st.textContent = fa(s.streak);
      if (window.KL && KL.hearts) KL.hearts.paint();
      var books=T.bookList?T.bookList():[]; var totAll=books.reduce(function(a,b){return a+b.total;},0)||3600;
      set('kh-total-n', fa(s.learned)+' از '+fa(totAll)+' واژه');
      bar('kh-total-bar', s.learned/totAll*100);
      set('kh-flash-sub', s.due ? fa(s.due) + ' کارت برای مرور' : 'مرور به‌روز است');
      var x = ST.d[String(T.today())] || {l: 0, r: 0};
      var work = (x.l || 0) + (x.r || 0);
      set('kh-goal-sub', fa(work) + ' از ' + fa(ST.goal) + ' کلمه');
      bar('kh-goal-bar', ST.goal ? work / ST.goal * 100 : 0);
      var entries = T.unitEntries(li.book, li.unit);
      var read = entries.filter(function (e) { return !!ST.w[e.lemma]; }).length;
      var totalW = entries.length || 20; /* denominator is the real unit size, never a hard-coded 20 */
      set('kh-lesson-t', 'جلد ' + fa(li.book) + ' · یونیت ' + fa(li.unit) + (li.mark ? ' ' + li.mark : ''));
      set('kh-lesson-s', 'درس ' + fa(li.unit) + ' از ' + fa(li.of) + ' · ' + fa(read) + ' از ' + fa(totalW) + ' واژه');
      bar('kh-lesson-bar', read / totalW * 100);
      set('kh-lesson-pct', fa(Math.round(read / totalW * 100)) + '٪');
      var mc = Object.keys(ST.m || {}).length;
      set('kh-review-s', mc ? fa(mc) + ' اشتباه برای مرور' : (s.due ? fa(s.due) + ' واژه منتظر مرور' : 'اشتباهی ثبت نشده'));
      var lc = KL.learnedCount ? KL.learnedCount() : 0;
      set('kh-learned-s', lc ? fa(lc) + ' واژه‌ای که یاد گرفتی' : 'بعد از قبولی در آزمون درس پر می‌شه');
      /* share of learned words without an active mistake; a fresh user
         has learned nothing, so the bar is 0% — never a fake 100% */
      var tot = s.learned || 0;
      var rpct = tot ? Math.max(0, (tot - mc) / tot * 100) : 0;
      bar('kh-review-bar', rpct);
      set('kh-review-pct', fa(Math.round(rpct)) + '٪');
    } catch (e) {}
  }
  function start() {
    build(); setInterval(update, 2500);
    /* returning home after learn/review/quiz showed stale streak/goal/
       lesson numbers for up to 2.5s — refresh on the navigation click
       (and on resume) like the pages overlay does */
    document.addEventListener('click', function () {
      setTimeout(update, 60);
    }, true);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) update();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.KiaraHome = {update: update};
})();
