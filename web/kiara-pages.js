/* kiara pages v2 — all 17 pages after home redesigned FROM SCRATCH
   (Mohammad rejected the restyled old layouts, 2026-12-26).
   Each page gets a brand-new composition (.kp overlay, same pattern as
   the approved home in kiara-home.js): vivid yellow #FECE01 + white,
   soft 3D clay icons (no faces), mascot, Persian RTL.
   Functionality is preserved, never reimplemented: controls proxy-click
   the original elements, dynamic lists/inputs/forms are MOVED into the
   new layout (ids + handlers intact), and live text/state is mirrored
   from the original DOM / KL model on a sync tick. */
(function () {
  'use strict';
  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(n) { return String(n).replace(/\d/g, function (d) { return FA[+d]; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  /* same Persian normalisation as the word search in kiara-live.js:
     collection names are Persian ی/ک with ZWNJ, keyboards may send
     Arabic ي/ك, a plain space instead of ZWNJ (or no separator:
     «آب و هوا» for «آب‌وهوا»), or diacritics/tatweel */
  function normFa(s) {
    return String(s || '')
      .replace(/[\u064A\u0649]/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/\u0629/g, '\u0647')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[\s\u200C]+/g, '');
  }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clay(name, cls) {
    return '<img class="clay ' + (cls || '') + '" src="icons/clay-' + name +
      '.webp" alt="" draggable="false">';
  }
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M14.5 5 8 12l6.5 7"/></svg>';
  var BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="m9.5 5 6.5 7-6.5 7"/></svg>';
  /* collection/topic name -> clay icon (full pack, web/icons/clay-*.webp) */
  var TOPIC = [
    [/فیلم|موسیقی/, 'film'], [/کار|کسب/, 'briefcase'], [/غذا|نوشیدنی/, 'food'],
    [/سفر/, 'plane'], [/مکالمه|روزمره/, 'chat'], [/خانه|خانواده|مردم/, 'home'],
    [/خرید/, 'bag'], [/سلامت/, 'health'], [/آموزش|درس/, 'grad'],
    [/تکنولوژی|دیجیتال/, 'laptop'], [/طبیعت|محیط/, 'leaf'], [/ورزش/, 'dumbbell'],
    [/آب‌وهوا|آب و هوا/, 'globe'], [/احساس/, 'heart'], [/علم/, 'sparkles'],
    [/پول|اقتصاد/, 'coin'], [/ذخیره/, 'bookmark']
  ];
  function topicIcon(name) {
    for (var i = 0; i < TOPIC.length; i++) if (TOPIC[i][0].test(name || '')) return TOPIC[i][1];
    return 'book';
  }
  /* click + Enter/Space for role=button see-all links */
  function wireKey(el, fn) {
    if (!el) return;
    el.addEventListener('click', fn);
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
    });
  }

  function go(scr) { if (window.KIARA && KIARA.go) KIARA.go(scr); }
  function back() { if (window.KIARA && KIARA.back) KIARA.back(); else go('home'); }
  function clickEl(el) { if (el) el.click(); }
  function txt(el) { return el ? (el.textContent || '').trim() : ''; }
  function setText(root, sel, value) {
    var n = $(sel, root); if (n && n.textContent !== value) n.textContent = value;
  }
  function overlay(id) {
    var scr = document.getElementById('scr-' + id);
    if (!scr || $('.kp', scr)) return null;
    var el = document.createElement('div');
    el.className = 'kp'; el.setAttribute('data-kp', id);
    scr.appendChild(el); scr.classList.add('kp-on');
    return el;
  }
  function top(title, sub, icon, withBack) {
    return '<div class="kp-top">' +
      (withBack === false ? '' :
        '<button class="kp-back" data-act="back" aria-label="بازگشت">' + BACK + '</button>') +
      '<div class="kp-title"><h1>' + esc(title) + '</h1>' +
      (sub ? '<p data-sub>' + esc(sub) + '</p>' : '') + '</div>' +
      (icon ? '<span class="kp-tile">' + clay(icon) + '</span>' : '') + '</div>';
  }
  function wireTop(el) {
    var b = $('[data-act="back"]', el);
    if (b) b.addEventListener('click', back);
  }
  function heartsHtml() {
    return '<span class="kp-hearts">' + clay('heart') + clay('heart') + clay('heart') + '</span>';
  }
  function syncHearts(el, nativeSel) {
    var imgs = $$(nativeSel + ' img');
    $$('.kp-hearts img', el).forEach(function (im, i) {
      var src = imgs[i];
      im.classList.toggle('dim', !src || src.classList.contains('dim'));
    });
  }

  /* ── learn / review: stacked flashcard, new composition ── */
  function buildFlash(id, o) {
    var el = overlay(id); if (!el) return;
    el.classList.add('kp-flashpage');
    el.innerHTML =
      top(o.title, o.sub, o.icon) +
      '<div class="kp-flash-meta"><span class="kp-pill" data-pill>' + clay(o.pillIcon) +
        '<span data-pill-t></span></span></div>' +
      (o.adSlot ? '<div class="kiara-adslot" data-adslot="learn"></div>' : '') +
      '<div data-main>' +
        '<div class="kp-stack"><div class="kp-undercard" data-under aria-hidden="true"><span data-under-label></span><b data-under-word></b></div><div class="kp-flash" data-card tabindex="0" role="button" aria-pressed="false" aria-label="نمایش معنی واژه">' +
          '<span class="kp-pill lvl" data-lvl style="display:none"></span>' +
          (o.bookmark ? '<button class="kp-bm" data-bm aria-label="ذخیره">' +
            clay('bookmark') + '</button>' : '') +
          '<div data-front><div class="kp-word" data-word></div>' +
            '<div class="kp-phon" data-phon></div><div class="rule"></div>' +
            '<div class="kp-hint">' + esc(o.hint) + '</div>' +
            '<div class="kp-wrongnote" data-wrongnote style="display:none"></div></div>' +
          '<div data-back style="display:none"><div class="kp-mean" data-mean></div>' +
            '<div class="kp-ex" data-ex></div></div>' +
          /* speaker lives OUTSIDE front/back: pronunciation must be
             reachable before flipping, not only on the meaning side */
          '<button class="kp-say" data-say aria-label="پخش تلفظ">' + clay('speaker') +
          '</button>' +
        '</div></div>' +
        '<div class="kp-segs" data-segs></div>' +
        (o.count ? '<div class="kp-countline" data-count></div>' : '') +
        (o.nav ?
          '<div class="kp-flashnav">' +
            '<button class="kp-navbtn" data-prev aria-label="واژه قبلی">' +
              '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="m9 5 7 7-7 7"/></svg> قبلی</button>' +
            '<span class="kp-navcount" data-navcount></span>' +
            '<button class="kp-navbtn" data-next aria-label="واژه بعدی">بعدی ' +
              '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="m15 5-7 7 7 7"/></svg></button>' +
          '</div>' +
          '<div class="kp-slidehint">کارت را بکش: راست = بعدی، چپ = قبلی</div>' : '') +
        '<div class="kp-btnrow">' +
          '<button class="kp-btn" data-ok>' + clay(o.okIcon) + esc(o.ok) + '</button>' +
          '<button class="kp-btn alt" data-later>' + clay(o.laterIcon) + esc(o.later) +
          '</button></div>' +
      '</div>' +
      '<div class="kp-card kp-done" data-done style="display:none">' +
        '<img class="mascot" src="kiara-head.png" alt="" draggable="false">' +
        '<h2 data-done-t></h2><p data-done-p></p>' +
        '<div class="kp-btnrow">' +
          '<button class="kp-btn" data-done-a>' + clay('cards') + esc(o.doneA) + '</button>' +
          '<button class="kp-btn alt" data-done-b>' + clay('home') + esc(o.doneB) +
          '</button></div>' +
        (o.nav ? '<button class="kp-navbtn kp-done-prev" data-prev>برگرد به کارت قبلی</button>' : '') +
        '</div>';
    wireTop(el);
    var scr = document.getElementById('scr-' + id);
    var cardEl = $('[data-card]', el);
    var suppressFlip = 0; /* timestamp: a swipe whose click never fires
       must not swallow the NEXT tap forever (translation stuck) */
    /* Next card rises ONCE from the centre of the stack — the pose the
       under-card was already revealed in (Mohammad 2026-12-29). The old
       slide-from-side + a second _sync resetting the under-card with a
       transition made it come up, sink back, and come up again.
       Guard: a second trigger while rising must not restart it. */
    var rising = false;
    function riseAnim() {
      if (rising) return;
      rising = true;
      cardEl.classList.remove('kp-rise');
      void cardEl.offsetWidth;
      cardEl.classList.add('kp-rise');
      setTimeout(function () {
        cardEl.classList.remove('kp-rise'); rising = false;
      }, 300);
    }
    function advance(then) {
      /* swap content BEFORE animating: animating first and letting the
         MutationObserver sync mid-flight looked like a page reload */
      then();
      if (el._sync) el._sync();
      riseAnim();
    }
    function goPrev() {
      if (window.KIARA && KIARA.learnPrev) advance(function () { KIARA.learnPrev(); });
    }
    function goNext() {
      /* same double-tap lock as بلدم/بلد نیستم: a second tap landing on
         the next frontier card would grade a word never seen (+XP) */
      if (!tapGuard()) return;
      /* browsing forward over already-graded cards never re-grades;
         at the frontier «بعدی» is the «بلدم» advance */
      if (window.KIARA && KIARA.learnNextBrowse && KIARA.learnNextBrowse()) {
        if (el._sync) el._sync(); riseAnim(); return;
      }
      advance(function () { clickEl(document.getElementById(o.okId)); });
    }
    cardEl.addEventListener('click', function () {
      if (suppressFlip && Date.now() - suppressFlip < 400) {
        suppressFlip = 0; return;
      }
      suppressFlip = 0;
      clickEl(document.getElementById(o.cardId));
      /* show the translation in the same frame, not whenever the
         MutationObserver sync happens to run */
      requestAnimationFrame(function () { if (el._sync) el._sync(); });
    });
    cardEl.addEventListener('keydown', function (e) {
      if (e.target !== this) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); clickEl(document.getElementById(o.cardId));
      } else if (o.nav && e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
      else if (o.nav && e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
    });
    if (o.nav) {
      /* slide/swipe: drag follows the finger, release past the
         threshold changes card (right = next, left = previous (Mohammad 2026-12-27)) */
      var dragX = null, dragY = null, dragDx = 0;
      var under = $('[data-under]', el);
      function peek(dx) {
        if (!under) return;
        var ns = (window.KIARA && KIARA.learnNavState) ? KIARA.learnNavState() : null;
        var next = dx > 0;
        var ok = ns && !ns.done && (next ? ns.index < ns.total - 1 : ns.index > 0);
        var prog = Math.min(1, Math.abs(dx) / 140);
        /* the next card is really there behind the current one: full
           opacity from the first pixel, growing from the stacked rest
           pose to full size as the top card is thrown (Mohammad
           2026-12-29). No transition: it follows the finger. */
        under.style.transition = 'none';
        under.style.opacity = ok ? '1' : '0';
        under.style.transform = 'translateY(' + (10 - prog * 10) + 'px) scale(' +
          (.96 + prog * .04) + ')';
        var lab = $('[data-under-label]', under);
        if (lab) lab.textContent = ok ? (next ? 'کارت بعدی' : 'کارت قبلی') : '';
        var uw = $('[data-under-word]', under);
        if (uw) uw.textContent = ok ? (next ? (ns.nextWord || '') : (ns.prevWord || '')) : '';
      }
      function peekOff() {
        if (!under) return;
        under.style.transition = '';
        if (el._sync) el._sync(); /* back to the stacked rest pose */
      }
      cardEl.addEventListener('pointerdown', function (e) {
        if (e.target.closest('button')) return;
        dragX = e.clientX; dragY = e.clientY; dragDx = 0; el._dragging = true;
        try { cardEl.setPointerCapture(e.pointerId); } catch (err) {}
      });
      cardEl.addEventListener('pointermove', function (e) {
        if (dragX == null) return;
        dragDx = e.clientX - dragX;
        if (Math.abs(dragDx) > Math.abs(e.clientY - dragY) && Math.abs(dragDx) > 8) {
          cardEl.style.transform = 'translateX(' + dragDx + 'px) rotate(' +
            (dragDx / 28) + 'deg)';
          cardEl.style.transition = 'none';
          peek(dragDx);
        }
      });
      function endDrag() {
        if (dragX == null) return;
        var dx = dragDx; dragX = null; dragDx = 0; el._dragging = false;
        if (Math.abs(dx) >= 55) {
          /* throw the card out the way it was dragged; the card behind
             is already revealed, then the real next/prev takes its place */
          suppressFlip = Date.now();
          var dir = dx > 0 ? 1 : -1;
          cardEl.style.transition = 'transform .18s ease-in';
          cardEl.style.transform = 'translateX(' + (dir * 115) + '%) rotate(' +
            (dir * 10) + 'deg)';
          setTimeout(function () {
            cardEl.style.transition = 'none';
            cardEl.style.transform = '';
            /* no peekOff() here: its extra _sync reset the revealed
               under-card with a transition (the sink-back glitch);
               goNext/goPrev already sync + rise exactly once */
            if (under) under.style.transition = 'none';
            if (dir > 0) goNext(); else goPrev();
            requestAnimationFrame(function () {
              cardEl.style.transition = '';
              if (under) under.style.transition = '';
            });
          }, 185);
        } else {
          cardEl.style.transition = 'transform .22s ease';
          cardEl.style.transform = '';
          peekOff();
          setTimeout(function () { cardEl.style.transition = ''; }, 240);
        }
      }
      cardEl.addEventListener('pointerup', endDrag);
      cardEl.addEventListener('pointercancel', endDrag);
      $$('[data-prev]', el).forEach(function (b) {
        b.addEventListener('click', goPrev);
      });
      var nextBtn = $('[data-next]', el);
      if (nextBtn) nextBtn.addEventListener('click', goNext);
    }
    var bm = $('[data-bm]', el);
    if (bm) bm.addEventListener('click', function (e) {
      e.stopPropagation(); clickEl(document.getElementById('l-bm'));
    });
    $('[data-say]', el).addEventListener('click', function (e) {
      e.stopPropagation();
      /* speak the visible word through the live layer (native bridge
         first). The old proxy click hit the prototype's speechSynthesis
         -only say(), which is silent inside Android WebView. */
      var w = txt($('[data-word]', el)) || txt(document.getElementById(o.wordId));
      if (w && window.KL && KL.say) KL.say(w);
      else clickEl($('.spk', scr));
    });
    /* double-tap lock: the second tap would land on the NEXT card's
       button and credit a word never seen */
    var lastTap = 0;
    function tapGuard() {
      var now = Date.now();
      if (now - lastTap < 300) return false;
      lastTap = now; return true;
    }
    $('[data-ok]', el).addEventListener('click', function () {
      if (tapGuard()) advance(function () { clickEl(document.getElementById(o.okId)); });
    });
    $('[data-later]', el).addEventListener('click', function () {
      if (tapGuard()) advance(function () { clickEl(document.getElementById(o.laterId)); });
    });
    $('[data-done-a]', el).addEventListener('click', function () {
      clickEl(document.getElementById(o.doneAId));
    });
    $('[data-done-b]', el).addEventListener('click', function () {
      if (o.doneBId) clickEl(document.getElementById(o.doneBId)); else go('home');
    });
    el._sync = function () {
      var card = document.getElementById(o.cardId);
      var flipped = card && card.classList.contains('flip');
      $('[data-card]', el).setAttribute('aria-pressed', flipped ? 'true' : 'false');
      $('[data-front]', el).style.display = flipped ? 'none' : '';
      $('[data-back]', el).style.display = flipped ? '' : 'none';
      setText(el, '[data-word]', txt(document.getElementById(o.wordId)));
      var wn = $('[data-wrongnote]', el);
      if (wn) {
        var wc = 0;
        try { wc = KL.wrongCount(txt(document.getElementById(o.wordId))); } catch (e) {}
        wn.style.display = wc ? '' : 'none';
        if (wc) wn.textContent = wc === 1
          ? 'این لغت رو قبلاً یه بار اشتباه کرده بودی'
          : 'این لغت رو قبلاً ' + fa(wc) + ' بار اشتباه کرده بودی';
      }
      setText(el, '[data-phon]', txt(document.getElementById(o.phonId)));
      setText(el, '[data-mean]', txt(document.getElementById(o.meanId)));
      setText(el, '[data-ex]', txt(document.getElementById(o.exId)));
      var ex = $('[data-ex]', el);
      ex.style.display = txt(document.getElementById(o.exId)) ? '' : 'none';
      setText(el, '[data-pill-t]', o.pill());
      if (o.subSync) setText(el, '[data-sub]', o.subSync());
      var lvl = $('[data-lvl]', el), lv = o.lvl ? o.lvl() : '';
      lvl.style.display = lv ? '' : 'none'; lvl.textContent = lv;
      if (bm) {
        var nb = document.getElementById('l-bm');
        bm.classList.toggle('on', !!(nb && nb.classList.contains('on')));
        bm.setAttribute('aria-pressed',
          nb && nb.classList.contains('on') ? 'true' : 'false');
      }
      var dots = $$('#' + o.dotsId + ' i');
      var segs = $('[data-segs]', el);
      if (segs.children.length !== dots.length) {
        segs.innerHTML = dots.map(function () { return '<i></i>'; }).join('');
      }
      dots.forEach(function (d, i) {
        segs.children[i].className = d.classList.contains('on') ? 'on' : '';
      });
      if (o.count) setText(el, '[data-count]', txt(document.getElementById('r-count')));
      if (o.nav && window.KIARA && KIARA.learnNavState) {
        var ns = KIARA.learnNavState();
        setText(el, '[data-navcount]',
          'کارت ' + fa(Math.min(ns.index + 1, ns.total)) + ' از ' + fa(ns.total));
        $$('[data-prev]', el).forEach(function (b) {
          b.disabled = !ns.done && ns.index <= 0;
        });
        var nb = $('[data-next]', el);
        if (nb) nb.disabled = !!ns.done;
      }
      var under=$('[data-under]',el);
      if(under&&o.nav&&window.KIARA&&KIARA.learnNavState&&!el._dragging){var ns2=KIARA.learnNavState();var hasNext=!ns2.done&&ns2.index<ns2.total-1;var hasPrev=ns2.index>0;
        under.style.transition='none'; /* rest pose is behind the card: never animate into it */
        under.style.opacity=(hasNext||hasPrev)?'1':'0';
        under.style.transform='translateY(10px) scale(.96)';
        var ul=$('[data-under-label]',under); if(ul)ul.textContent=hasNext?'کارت بعدی':'کارت قبلی';
        var uw2=$('[data-under-word]',under); if(uw2)uw2.textContent=hasNext?(ns2.nextWord||''):(ns2.prevWord||'');}
      var done = o.doneId && document.getElementById(o.doneId);
      var isDone = !!(done && done.classList.contains('on'));
      $('[data-main]', el).style.display = isDone ? 'none' : '';
      $('[data-done]', el).style.display = isDone ? '' : 'none';
      if (isDone && done) {
        setText(el, '[data-done-t]', txt($('h2', done)));
        setText(el, '[data-done-p]', txt($('p', done)));
      }
    };
  }
  function buildLearn() {
    buildFlash('learn', {
      title: 'یادگیری', sub: '', icon: 'book', pillIcon: 'cards', bookmark: true, nav: true, adSlot: true,
      hint: 'برای دیدن معنی، کارت را لمس کن', ok: 'بلدم', okIcon: 'check',
      later: 'بلد نیستم', laterIcon: 'clock', doneA: 'آزمون سریع', doneB: 'بازگشت',
      cardId: 'l-fcard', wordId: 'l-word', phonId: 'l-phon', meanId: 'l-mean',
      exId: 'l-ex', dotsId: 'l-dots', okId: 'l-know', laterId: 'l-later',
      doneId: 'l-done', doneAId: 'l-toquiz', doneBId: 'l-home',
      pill: function () {
        try {
          /* topic flashcards are not the book unit: never label them
             with the current lesson's جلد/یونیت */
          var sess = KL._t.sess && KL._t.sess();
          if (sess && !sess.unit)
            return txt($('#scr-learn .shead b')) || 'فلش‌کارت مجموعه';
          /* the session's unit, not lessonInfo's current position:
             drilling into یونیت ۵ while the lesson sits at یونیت ۲
             labelled the cards with the wrong unit */
          if (sess && sess.unit)
            return 'جلد ' + fa(sess.unit.book) + ' · یونیت ' + fa(sess.unit.unit);
          var li = KL._t.lessonInfo();
          return 'جلد ' + fa(li.book) + ' · یونیت ' + fa(li.unit);
        } catch (e) { return 'درس امروز'; }
      },
      subSync: function () { return txt($('#scr-learn .shead b')); }
    });
  }
  function buildReview() {
    buildFlash('review', {
      title: 'مرور روزانه', sub: 'تکرار فاصله‌دار، بدون فراموشی', icon: 'cards',
      pillIcon: 'calendar', bookmark: false, count: true,
      hint: 'معنی یادته؟ لمس کن!', ok: 'مرور شد', okIcon: 'check',
      later: 'یادم نیست', laterIcon: 'moon', doneA: 'آزمون سریع', doneB: 'خانه',
      cardId: 'r-fcard', wordId: 'r-word', phonId: 'r-phon', meanId: 'r-mean',
      exId: 'r-ex', dotsId: 'r-dots', okId: 'r-ok', laterId: 'r-tom',
      doneId: null, doneAId: null, doneBId: null,
      pill: function () {
        try { var d = KL._t.stats().due;
          return d ? fa(d) + ' کارت برای مرور' : 'مرور به‌روز است';
        } catch (e) { return 'مرور روزانه'; }
      }
    });
  }

  /* ── quiz: vivid question hero + letter-chip options (moved) ── */
  function buildQuiz() {
    var el = overlay('quiz'); if (!el) return;
    el.innerHTML =
      top('آزمون سریع', 'آروم و با دقت جواب بده', 'cards') +
      '<div class="kp-flash-meta"><span class="kp-pill" data-pill>' + clay('target') +
        '<span data-pill-t></span></span>' +
        '<span class="kp-pill" data-coin>' + clay('coin') + '<span data-coin-t></span></span>' +
        heartsHtml() + '</div>' +
      '<div data-main>' +
        '<div class="kp-stack kp-quiz-stack"><div class="kp-undercard kp-quiz-under" aria-hidden="true"><span>سؤال بعدی</span></div><section class="kp-hero kp-quiz-hero" data-qhero><div class="q">معنی این واژه چیه؟</div>' +
          '<div class="w" data-word></div>' +
          '<div class="kp-wrongnote" data-wrongnote style="display:none"></div>' +
          clay('sparkles') + '</section></div>' +
        '<div data-opts></div>' +
      '</div>' +
      '<div class="kp-card kp-done" data-done style="display:none">' +
        '<img class="mascot" src="kiara-head.png" alt="" draggable="false">' +
        '<h2 data-done-t></h2><p data-done-p></p>' +
        '<div class="kp-btnrow">' +
          '<button class="kp-btn" data-again>' + clay('play') + 'دوباره</button>' +
          '<button class="kp-btn alt" data-home>' + clay('home') + 'بازگشت</button>' +
        '</div></div>';
    wireTop(el);
    var opts = document.getElementById('q-opts');
    if (opts) $('[data-opts]', el).appendChild(opts);
    $('[data-again]', el).addEventListener('click', function () {
      clickEl(document.getElementById('q-again'));
    });
    $('[data-home]', el).addEventListener('click', function () {
      clickEl(document.getElementById('q-back'));
    });
    el._sync = function () {
      /* the visible title must be THIS quiz's title (lesson/mistakes/
         placement/quick/topic/level), never a hard-coded «آزمون درس» */
      setText(el, '.kp-title h1', txt($('#scr-quiz .shead b')) || 'آزمون سریع');
      var qw=txt(document.getElementById('q-word')); var prevQ=el._lastQ;
      setText(el, '[data-word]', qw);
      var qwn=$('[data-wrongnote]',el);
      if(qwn){var qwc=0; try{qwc=KL.wrongCount(qw);}catch(e){}
        qwn.style.display=qwc?'':'none';
        if(qwc)qwn.textContent=qwc===1?'این لغت رو قبلاً یه بار اشتباه کرده بودی'
          :'این لغت رو قبلاً '+fa(qwc)+' بار اشتباه کرده بودی';}
      if(prevQ&&qw&&prevQ!==qw){var hero=$('[data-qhero]',el); if(hero){hero.classList.remove('kp-fade-in');void hero.offsetWidth;hero.classList.add('kp-fade-in');}}
      el._lastQ=qw;
      setText(el, '[data-pill-t]', txt(document.getElementById('q-pill')));
      setText(el, '[data-coin-t]', txt(document.getElementById('q-coin')));
      syncHearts(el, '#q-hearts');
      $$('#q-opts .opt').forEach(function (op, i) {
        if (!$('.kp-letter', op)) {
          var s = document.createElement('span');
          s.className = 'kp-letter'; s.textContent = 'ABCD'[i] || '';
          op.insertBefore(s, op.firstChild);
        }
      });
      var done = document.getElementById('q-done');
      var isDone = !!(done && done.classList.contains('on'));
      $('[data-main]', el).style.display = isDone ? 'none' : '';
      $('[data-done]', el).style.display = isDone ? '' : 'none';
      if (isDone) {
        setText(el, '[data-done-t]', txt($('h2', done)));
        setText(el, '[data-done-p]', txt(document.getElementById('q-score')));
      }
    };
  }

  /* ── words: search + shelf + discover rows + level tiles ── */
  function collCard(c) {
    return '<button class="kp-coll" data-coll="' + esc(c.n) + '">' +
      '<span class="ic">' + clay(topicIcon(c.n)) + '</span>' +
      '<b>' + esc(c.n) + '</b><span>' + esc(c.c || '') + '</span></button>';
  }
  function buildWords() {
    var el = overlay('words'); if (!el) return;
    var discover = (window.KIARA && KIARA.DISCOVER) || [];
    el.innerHTML =
      top('واژه‌ها', 'درس‌به‌درس و مجموعه‌ها', 'book', false) +
      '<div class="kp-search"><button class="kp-search-go" data-search-go ' +
        'aria-label="جست‌وجو">' + clay('search') + '</button>' +
        '<span data-search></span></div>' +
      /* درس‌به‌درس: IDENTICAL to bot — جلد ۱..۶ → یونیت ۱..۳۰ → لغت‌ها,
         same labels/marks/order (Mohammad 2026-12-27). No CEFR levels
         in the lesson path; levels are supplementary browsing only. */
      '<div class="kp-sec"><h2>🪜 درس‌به‌درس</h2>' +
        '<span class="kp-pill" data-book-prog></span></div>' +
      '<div data-lessons></div>' +
      '<div class="kiara-adslot" data-adslot="words"></div>' +
      '<div class="kp-sec"><h2>مجموعه‌های من</h2><a data-all role="button" tabindex="0">نمایش همه ‹</a></div>' +
      '<div class="kp-shelf" data-shelf></div>' +
      '<div class="kp-sec"><h2>کشف مجموعه‌ها</h2><a data-all2 role="button" tabindex="0">نمایش همه ‹</a></div>' +
      '<div data-discover>' + discover.map(function (c, ci) {
        return '<button class="kp-row" data-idx="' + ci + '"' +
          (ci >= 5 ? ' style="display:none"' : '') + ' data-coll="' + esc(c.n) + '" data-name="' +
          esc(c.n) + '"><span class="ic">' + clay(topicIcon(c.n)) + '</span>' +
          '<span class="meta"><b>' + esc(c.n) + '</b><span>' + esc(c.p || c.c || '') +
          '</span></span>' + CHEV + '</button>';
      }).join('') + '</div>' +
      '<div class="kp-empty" data-search-empty style="display:none">' +
        clay('search') + 'مجموعه‌ای با این نام نیست؛ برای جست‌وجوی واژه، ' +
        'دکمهٔ ذره‌بین یا اینتر را بزن</div>' +
      '<button class="kp-hero kp-saved" data-saved>' + clay('bookmark', 'big') +
        '<span><b>واژه‌های ذخیره‌شده</b><span data-saved-n></span></span>' + CHEV +
      '</button>' +
      '';
    var input = $('#scr-words .vinput');
    if (input) {
      /* Enter searches words (and «word = معنی» adds one); typing only
         filters collections — the label must say both, not collections */
      input.setAttribute('aria-label', 'جست‌وجوی واژه یا مجموعه');
      input.setAttribute('placeholder', 'جست‌وجوی واژه یا مجموعه…');
      $('[data-search]', el).appendChild(input);
      /* visible search button: word search was Enter-only, so typing a
         word just showed «مجموعه‌ای پیدا نشد» and looked broken */
      var goBtn = $('[data-search-go]', el);
      if (goBtn) goBtn.addEventListener('click', function () {
        var q = input.value.trim();
        if (!q) { input.focus(); return; }
        input.blur();
        if (window.KL && KL._t && KL._t.search) KL._t.search(q);
      });
      input.addEventListener('input', function () {
        var q = input.value.trim(), qf = normFa(q);
        var hits = 0;
        $$('[data-discover] .kp-row', el).forEach(function (r) {
          /* search covers ALL collections, not just the 5 shown by
             default; clearing the query restores the first-5 shelf.
             Persian-normalised like word search: Arabic ي/ك or a space
             for ZWNJ («آب و هوا») must find «آب‌وهوا» */
          /* qf '' (tatweel/diacritics only) is contained in every
             name — that showed all collections for a non-query */
          var show = q ? (!!qf && normFa(r.getAttribute('data-name')).indexOf(qf) >= 0)
            : (+r.getAttribute('data-idx') < 5);
          r.style.display = show ? '' : 'none';
          if (show) hits++;
        });
        var shelfHits = 0;
        $$('[data-shelf] .kp-coll', el).forEach(function (r) {
          /* a matching مجموعه‌های من card must stay visible (سفر):
             compare the card's own name, not only data-coll */
          var name = r.getAttribute('data-coll') || txt($('b', r));
          var show = !q || (!!qf && normFa(name).indexOf(qf) >= 0);
          r.style.display = show ? '' : 'none';
          if (show && q) { hits++; shelfHits++; }
        });
        /* hiding the cards before the match left the shelf scrolled
           past it (scroll-snap/RTL offset): bring the match back */
        if (shelfHits || !q) {
          var shelfEl = $('[data-shelf]', el);
          if (shelfEl) shelfEl.scrollLeft = 0;
        }
        var empty = $('[data-search-empty]', el);
        if (empty) empty.style.display = q && !hits ? '' : 'none';
      });
    }
    function openColl(name) {
      var c = discover.filter(function (x) { return x.n === name; })[0];
      if (!c) return; /* unknown synced collection: no fake topic */
      if (window.KIARA && KIARA.openTopic) KIARA.openTopic(name, c.img, c.p);
    }
    el.addEventListener('click', function (e) {
      var card = e.target.closest ? e.target.closest('[data-coll]') : null;
      if (card) openColl(card.getAttribute('data-coll'));
    });
    wireKey($('[data-all]', el), function () { go('colls'); });
    wireKey($('[data-all2]', el), function () { go('colls'); });
    $('[data-saved]', el).addEventListener('click', function () {
      clickEl(document.getElementById('w-saved'));
    });
    /* درس‌به‌درس drill-down, bot order/labels exactly */
    var lessonView = {book: 0, unit: 0};
    function renderLessons() {
      var box = $('[data-lessons]', el); if (!box || !window.KL || !KL._t.bookList) return;
      /* standard app bar for drill-down: back at TOP with جلد/یونیت title,
         never a bottom برگشت row (Mohammad 2026-12-28) */
      var topEl = $('.kp-top', el);
      if (topEl) {
        if (!lessonView.book) {
          if (topEl.getAttribute('data-drill')) {
            topEl.removeAttribute('data-drill');
            topEl.innerHTML = '<div class="kp-title"><h1>واژه‌ها</h1><p>درس‌به‌درس و مجموعه‌ها</p></div><span class="kp-tile">' + clay('book') + '</span>';
          }
        } else {
          var ttl = 'جلد ' + fa(lessonView.book) + (lessonView.unit ? ' · یونیت ' + fa(lessonView.unit) : '');
          var sub = lessonView.unit ? 'لغت‌های این یونیت' : '۳۰ یونیت · یک یونیت انتخاب کن';
          topEl.setAttribute('data-drill', '1');
          topEl.innerHTML = '<button class="kp-back" data-lessons-back aria-label="بازگشت">' + BACK + '</button>' +
            '<div class="kp-title"><h1>' + ttl + '</h1><p>' + sub + '</p></div>' +
            '<span class="kp-tile">' + clay('book') + '</span>';
          var tb = $('[data-lessons-back]', topEl);
          if (tb) tb.addEventListener('click', function () {
            if (lessonView.unit) lessonView.unit = 0; else lessonView.book = 0;
            el.scrollTop = 0; renderLessons();
          });
        }
      }
      var books = KL._t.bookList();
      var done = books.reduce(function (a, b) { return a + b.done; }, 0);
      var total = books.reduce(function (a, b) { return a + b.total; }, 0);
      setText(el, '[data-book-prog]', 'پیشرفت کتاب ' + fa(done) + '/' + fa(total));
      if (!lessonView.book) { el.classList.remove('kp-volume-open');
        box.innerHTML = '<div class="kp-books">' + books.map(function (b) {
          return '<button class="kp-book" data-book="' + b.book + '">' +
            esc(b.label) + '</button>';
        }).join('') + '</div>';
      } else if (!lessonView.unit) {
        var units = KL._t.unitList(lessonView.book);
        var bd = units.reduce(function (a, u) { return a + u.done; }, 0);
        var bt = units.reduce(function (a, u) { return a + u.total; }, 0);
        el.classList.add('kp-volume-open');
        var bk=books.filter(function(b){return b.book===lessonView.book;})[0]||{done:0,total:600};
        box.innerHTML =
          '<div class="kp-bookpage-hero"><h2>جلد ' + fa(lessonView.book) + '</h2><p>' + fa(bk.done) + ' از ' + fa(bk.total) + ' واژه · ۳۰ یونیت</p><div class="kh-thin" style="margin-top:12px"><i style="width:' + (bk.total?bk.done/bk.total*100:0) + '%"></i></div></div>' +
          '<div class="kp-sec"><h2>یونیت‌ها</h2>' +
          '<span class="kp-pill">پیشرفت ' + fa(bd) + '/' + fa(bt) + '</span></div>' +
          '<div class="kp-books">' + units.map(function (u) {
            return '<button class="kp-book" data-unit="' + u.unit + '">' +
              esc(u.label) +
              (u.mark && u.mistakes
                ? '<span class="kp-unit-badge" aria-label="' + fa(u.mistakes) +
                  ' اشتباه">❌×' + fa(u.mistakes) + '</span>' : '') +
              '</button>';
          }).join('') + '</div>';
      } else {
        var entries = KL._t.unitEntries(lessonView.book, lessonView.unit);
        var st = KL._t.state();
        var read = entries.filter(function (e) { return !!st.w[e.lemma]; }).length;
        var mark = KL._t.unitMark(lessonView.book, lessonView.unit);
        box.innerHTML =
          '<div class="kp-sec"><h2>لغت‌های یونیت' + (mark ? ' ' + mark : '') + '</h2>' +
          '<span class="kp-pill">' + fa(read) + '/' + fa(entries.length) + ' لغت</span></div>' +
          '<div class="kp-btnrow kp-unit-actions">' +
          '<button class="kp-btn" data-unit-start>' + clay('play') +
          (read === entries.length ? '📖 لغت‌به‌لغت' : 'شروع خواندن') + '</button>' +
          (read === entries.length
            ? '<button class="kp-btn alt" data-unit-test>' + clay('target') +
              '🎯 آزمون یونیت</button>' : '') +
          '</div>' +
          entries.map(function (e) {
            return '<div class="kp-row"><span class="meta"><b dir="ltr">' +
              esc(e.lemma) + (st.w[e.lemma] ? ' ✅' : '') +
              (st.m[e.lemma] ? ' 🩹' : '') + (st.bm[e.lemma] ? ' 🔖' : '') +
              '</b><span>' + esc(e.fa) + '</span></span></div>';
          }).join('');
      }
      $$('[data-book]', box).forEach(function (b) {
        b.addEventListener('click', function () {
          lessonView = {book: +b.getAttribute('data-book'), unit: 0}; el.scrollTop = 0; renderLessons();
        });
      });
      $$('[data-unit]', box).forEach(function (b) {
        b.addEventListener('click', function () {
          lessonView.unit = +b.getAttribute('data-unit'); el.scrollTop = 0; renderLessons();
        });
      });
      var bk = $('[data-lessons-back]', box);
      if (bk) bk.addEventListener('click', function () {
        if (lessonView.unit) lessonView.unit = 0; else lessonView.book = 0;
        renderLessons();
      });
      var stBtn = $('[data-unit-start]', box);
      if (stBtn) stBtn.addEventListener('click', function () {
        if (KL._t.startUnit(lessonView.book, lessonView.unit)) go('learn');
      });
      var ttBtn = $('[data-unit-test]', box);
      if (ttBtn) ttBtn.addEventListener('click', function () {
        /* آزمون یونیت starts this unit's 10Q test directly — it used
           to reopen the flashcards, so the label lied. The button
           only shows once the unit is fully read. */
        if (KL._t.startUnitQuiz) KL._t.startUnitQuiz(lessonView.book, lessonView.unit);
      });
    }
    el._renderLessons = renderLessons;
    /* bottom-nav / go('words') (via KL.beforeGo) resets the drill-down
       to the book list; back navigation does not call this */
    el._resetLessons = function () {
      if (!lessonView.book && !lessonView.unit) return;
      lessonView = {book: 0, unit: 0};
      el.scrollTop = 0;
      var shelfEl = $('[data-shelf]', el);
      if (shelfEl) shelfEl.scrollLeft = 0;
      renderLessons();
    };
    /* words overlay has no [data-guide] button (that lives on help):
       the unguarded listener threw here, buildAll swallowed it, and
       el._sync below was never assigned — درس‌به‌درس and مجموعه‌های من
       rendered empty forever on Mohammad's phone (2026-12-28). */
    var guideBtn = $('[data-guide]', el);
    if (guideBtn) guideBtn.addEventListener('click', function () {
      clickEl($('#scr-words .vguide'));
    });
    el._sync = function () {
      var my = [];
      try { my = (KL._t.state().my || []).slice(); } catch (e) {}
      var shelf = $('[data-shelf]', el);
      var key = my.join('|');
      if (shelf.getAttribute('data-key') !== key) {
        shelf.setAttribute('data-key', key);
        shelf.innerHTML = my.map(function (name) {
          var c = discover.filter(function (x) { return x.n === name; })[0];
          return c ? collCard(c) : ''; /* unknown name: no fake card */
        }).join('') +
          '<button class="kp-add" data-add>' + clay('plus') + 'افزودن</button>';
        var add = $('[data-add]', shelf);
        if (add) add.addEventListener('click', function () { go('colls'); });
        /* a rebuild under an active search query (collection toggled on
           the colls page, sync landed) showed every card unfiltered and
           left the empty-state stale — re-apply the live filter */
        var vin2 = $('#scr-words .vinput');
        if (vin2 && vin2.value.trim())
          vin2.dispatchEvent(new Event('input', {bubbles: true}));
      }
      if (el._renderLessons) {
        var lk = '';
        try { lk = KL._t.bookList().map(function (b) { return b.done + b.mark; }).join('|'); } catch (e) {}
        if (el.getAttribute('data-lessons-key') !== lk) {
          el.setAttribute('data-lessons-key', lk); el._renderLessons();
        }
      }
      var saved = $('#w-saved span');
      setText(el, '[data-saved-n]', txt(saved) || '۰ واژه');
    };
  }

  /* ── colls: hero strip + moved grid, clay topic icons ── */
  function buildColls() {
    var el = overlay('colls'); if (!el) return;
    el.innerHTML =
      top('همه مجموعه‌ها', 'روی هر مجموعه بزن تا به «مجموعه‌های من» اضافه بشه', 'cards') +
      '<div class="kp-flash-meta"><span class="kp-pill">' + clay('check') +
        '<span data-count></span></span>' +
        '<span class="kp-pill">' + clay('sparkles') + '۱۶ مجموعه</span></div>' +
      '<div data-grid></div>';
    wireTop(el);
    var grid = document.getElementById('cl-grid');
    if (grid) $('[data-grid]', el).appendChild(grid);
    el._sync = function () {
      setText(el, '[data-count]', txt(document.getElementById('cl-count')));
      $$('#cl-grid .clcard').forEach(function (card) {
        /* selected state was visual-only (check mark image) */
        card.setAttribute('aria-pressed',
          card.classList.contains('on') ? 'true' : 'false');
        if (!$('.kp-ic', card)) {
          var name = txt($('h3', card));
          var img = document.createElement('img');
          img.className = 'clay kp-ic'; img.alt = ''; img.draggable = false;
          img.src = 'icons/clay-' + topicIcon(name) + '.webp';
          card.insertBefore(img, card.firstChild);
          var mark = document.createElement('img');
          mark.className = 'clay kp-mark'; mark.alt = ''; mark.draggable = false;
          mark.src = 'icons/clay-check.webp';
          card.appendChild(mark);
        }
      });
    };
  }

  /* ── topic: vivid hero + action chips + moved word list + sticky CTA ── */
  function buildTopic() {
    var el = overlay('topic'); if (!el) return;
    el.innerHTML =
      top('', '', null) +
      '<section class="kp-hero kp-topic-hero"><span class="ic" data-hero-ic>' +
        clay('plane') + '</span><div style="flex:1;min-width:0">' +
        '<h2 data-t></h2><p data-desc></p><div class="kp-bar"><i data-bar></i></div>' +
        '<div class="prog" data-prog></div></div></section>' +
      '<div class="kp-chips">' +
        '<button class="kp-chip" data-chip="0">' + clay('speaker') + 'بلندخوانی</button>' +
        '<button class="kp-chip" data-chip="1">' + clay('headphones') + 'تمرین تلفظ</button>' +
        '<button class="kp-chip" data-chip="2">' + clay('cards') + 'فلش‌کارت</button>' +
      '</div>' +
      '<div class="kp-sec"><h2>واژه‌های مجموعه</h2><span class="kp-pill" data-count></span></div>' +
      '<div class="kp-topic-tools"><div class="kp-search kp-topic-search">' + clay('search') +
        '<input data-topic-q type="search" placeholder="جست‌وجو در این مجموعه…" aria-label="جست‌وجو در واژه‌های مجموعه"></div>' +
        '<div class="kp-topic-filters" role="group" aria-label="فیلتر سطح">' +
        ['همه','A','B','C'].map(function (f) {
          return '<button data-topic-filter="' + f + '"' + (f === 'همه' ? ' class="on"' : '') + '>' + f + '</button>';
        }).join('') + '</div>' +
        '<div class="kp-topic-range" data-topic-range></div></div>' +
      '<div data-list></div>' +
      '<div class="kp-empty" data-topic-empty style="display:none">واژه‌ای با این جست‌وجو نیست</div>' +
      '<div class="kp-pager"><button data-topic-prev>قبلی</button>' +
        '<span data-topic-page></span><button data-topic-next>بعدی</button></div>' +
      '<div class="kp-sticky"><div class="kp-btnrow">' +
        '<button class="kp-btn" data-start>' + clay('play') + 'شروع یادگیری</button>' +
        '<button class="kp-btn alt" data-quiz>' + clay('target') + 'آزمون مجموعه</button>' +
      '</div></div>';
    wireTop(el);
    var list = document.getElementById('t-list');
    if (list) $('[data-list]', el).appendChild(list);
    /* practice chips do real work (they used to toast «به‌زودی»):
       0 بلندخوانی = read the first words aloud, 1 تمرین تلفظ = say one
       word at a time to repeat, 2 فلش‌کارت = start the collection */
    var pronIdx = 0;
    /* long collections: search + level filter + 30/page instead of an
       endless scroll; every word stays reachable, none truncated away */
    var tQ = '', tFilter = 'همه', tPage = 0, tTitleSeen = null, PAGE = 30;
    function normFa(x) {
      return String(x || '').toLowerCase().replace(/[يى]/g, 'ی')
        .replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim();
    }
    function applyTopicList() {
      var rows = $$('#t-list .trowi');
      var matched = rows.filter(function (row) {
        var chip = txt($('.tbchip', row));
        if (tFilter !== 'همه' && chip && chip !== tFilter) return false;
        if (tFilter !== 'همه' && !chip) return false;
        if (!tQ) return true;
        return normFa(txt(row)).indexOf(normFa(tQ)) >= 0;
      });
      var pages = Math.max(1, Math.ceil(matched.length / PAGE));
      if (tPage >= pages) tPage = pages - 1;
      if (tPage < 0) tPage = 0;
      var from = tPage * PAGE, to = Math.min(matched.length, from + PAGE);
      rows.forEach(function (row) { row.style.display = 'none'; });
      matched.slice(from, to).forEach(function (row) { row.style.display = ''; });
      $$('#t-list .tband').forEach(function (b) { b.style.display = 'none'; });
      setText(el, '[data-topic-range]', matched.length ?
        'نمایش ' + fa(from + 1) + ' تا ' + fa(to) + ' از ' + fa(matched.length) + ' واژه' :
        '۰ واژه');
      setText(el, '[data-topic-page]',
        'صفحه ' + fa(tPage + 1) + ' از ' + fa(pages));
      $('[data-topic-prev]', el).disabled = tPage <= 0;
      $('[data-topic-next]', el).disabled = tPage >= pages - 1;
      $('[data-topic-empty]', el).style.display = matched.length ? 'none' : '';
      $$('[data-topic-filter]', el).forEach(function (b) {
        b.classList.toggle('on', b.getAttribute('data-topic-filter') === tFilter);
      });
    }
    $('[data-topic-q]', el).addEventListener('input', function () {
      tQ = this.value; tPage = 0; applyTopicList();
    });
    $$('[data-topic-filter]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        tFilter = b.getAttribute('data-topic-filter'); tPage = 0; applyTopicList();
      });
    });
    $('[data-topic-prev]', el).addEventListener('click', function () {
      if (tPage > 0) { tPage--; applyTopicList(); }
    });
    $('[data-topic-next]', el).addEventListener('click', function () {
      tPage++; applyTopicList();
    });
    function topicWords() {
      return $$('#t-list .tw b').map(function (n) { return txt(n); })
        .filter(Boolean);
    }
    $$('[data-chip]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = +b.getAttribute('data-chip');
        var ws = topicWords();
        if (mode === 2 || !ws.length) {
          clickEl(document.getElementById('t-start')); return;
        }
        if (!window.KL || !KL.say) return;
        if (mode === 0) {
          /* queued speech: timed KL.say calls cancelled each other and
             kept talking after leaving the topic screen */
          window.__kiaraReadAloud = true;
          var readN = Math.min(5, ws.length);
          if (KL.sayQueue) KL.sayQueue(ws.slice(0, readN));
          else KL.say(ws[0]);
          if (window.KIARA && KIARA.toast)
            KIARA.toast('دارم ' + fa(readN) + ' واژه‌ی اول رو بلند می‌خونم؛ گوش کن');
        } else {
          KL.say(ws[pronIdx % ws.length]); pronIdx++;
          if (window.KIARA && KIARA.toast)
            KIARA.toast('گوش کن و بلند تکرار کن؛ دوباره بزن تا واژه‌ی بعدی');
        }
      });
    });
    $('[data-start]', el).addEventListener('click', function () {
      clickEl(document.getElementById('t-start'));
    });
    $('[data-quiz]', el).addEventListener('click', function () {
      /* the mistakes list's quiz MUST be the mistakes test — the ordinary
         topic quiz never forgives tick-blockers, so ❌ could never restore */
      if (txt(document.getElementById('t-title')) === 'اشتباه‌های من' &&
          window.KL && KL.startMistakesQuiz) { KL.startMistakesQuiz(); return; }
      clickEl(document.getElementById('t-quiz'));
    });
    el._sync = function () {
      var title = txt(document.getElementById('t-title'));
      /* mistakes list: flashcard only — no بلندخوانی/تمرین تلفظ chips */
      var isMist = title === 'اشتباه‌های من';
      $$('[data-chip]', el).forEach(function (b) {
        b.style.display = (isMist && b.getAttribute('data-chip') !== '2')
          ? 'none' : '';
      });
      if (title !== tTitleSeen) {
        tTitleSeen = title; tQ = ''; tFilter = 'همه'; tPage = 0;
        var qi = $('[data-topic-q]', el); if (qi) qi.value = '';
      }
      setText(el, '.kp-title h1', title);
      setText(el, '[data-t]', txt(document.getElementById('t-title2')) || title);
      setText(el, '[data-desc]', txt(document.getElementById('t-desc')));
      setText(el, '[data-count]', txt(document.getElementById('t-count')));
      /* real progress from state, never the prototype's hard-coded count */
      var words = topicWords();
      var done = (window.KL && KL.topicDone) ? KL.topicDone(words) : 0;
      setText(el, '[data-prog]',
        fa(done) + ' از ' + fa(words.length) + ' واژه این مجموعه یاد گرفته شده');
      var pct = words.length ? Math.min(100, done / words.length * 100) : 0;
      $('[data-bar]', el).style.width = pct + '%';
      var ic = $('[data-hero-ic] img', el);
      var want = 'icons/clay-' + topicIcon(title) + '.webp';
      if (ic.getAttribute('src') !== want) ic.src = want;
      $$('#t-list .tsb img').forEach(function (im) {
        if (im.getAttribute('src') !== 'icons/clay-speaker.webp') im.src = 'icons/clay-speaker.webp';
      });
      $$('#t-list .tbm img').forEach(function (im) {
        if (im.getAttribute('src') !== 'icons/clay-bookmark.webp') im.src = 'icons/clay-bookmark.webp';
      });
      /* identical «تلفظ»/«ذخیره» labels on every row told screen-reader
         users nothing about which word; bookmark state was class-only */
      $$('#t-list .trowi').forEach(function (row) {
        var word = txt($('.tw b', row));
        var spk = $('.tsb', row), bmBtn = $('.tbm', row);
        if (spk && word) spk.setAttribute('aria-label', 'تلفظ ' + word);
        if (bmBtn && word) {
          var on = bmBtn.classList.contains('on');
          bmBtn.setAttribute('aria-label', (on ? 'حذف ذخیره‌ی ' : 'ذخیره‌ی ') + word);
          bmBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
      });
      applyTopicList();
    };
  }

  /* ── level: vivid code hero + moved chips/index ── */
  function buildLevel() {
    var el = overlay('level'); if (!el) return;
    el.innerHTML =
      top('', '', null) +
      '<section class="kp-hero kp-topic-hero"><div style="flex:none;text-align:center">' +
        '<div class="kp-lvcode" data-code>A1</div>' + clay('grad') + '</div>' +
        '<div style="flex:1;min-width:0"><h2 data-name></h2><p data-desc></p>' +
        '<div class="kp-bar"><i data-bar></i></div>' +
        '<div class="prog" data-prog></div></div></section>' +
      '<div class="kp-btnrow" style="margin-top:16px">' +
        '<button class="kp-btn" data-learn>' + clay('play') + 'ادامه یادگیری</button>' +
        '<button class="kp-btn alt" data-quiz>' + clay('target') + 'آزمون سطح</button>' +
      '</div>' +
      '<div class="kp-sec"><h2>واژه‌های این سطح در مجموعه‌ها</h2>' +
        '<span class="kp-pill">بکش ←</span></div>' +
      '<div data-chips></div>' +
      '<div class="kp-sec"><h2>فهرست دسته‌بندی واژه‌ها</h2>' +
        '<span class="kp-pill" data-catsub></span></div>' +
      '<div data-index></div>';
    wireTop(el);
    var chips = document.getElementById('lv-chips');
    if (chips) $('[data-chips]', el).appendChild(chips);
    var index = document.getElementById('lv-index');
    if (index) $('[data-index]', el).appendChild(index);
    $('[data-learn]', el).addEventListener('click', function () {
      clickEl(document.getElementById('lv-learn'));
    });
    $('[data-quiz]', el).addEventListener('click', function () {
      clickEl(document.getElementById('lv-quiz'));
    });
    el._sync = function () {
      setText(el, '.kp-title h1', txt(document.getElementById('lv-title')));
      setText(el, '[data-sub]', txt(document.getElementById('lv-sub')));
      setText(el, '[data-code]', txt(document.getElementById('lv-code')) || 'A1');
      setText(el, '[data-name]', txt(document.getElementById('lv-name')));
      setText(el, '[data-desc]', txt(document.getElementById('lv-desc')));
      setText(el, '[data-prog]', txt(document.getElementById('lv-prog')));
      setText(el, '[data-catsub]', txt(document.getElementById('lv-catsub')));
      var bar = document.getElementById('lv-bar');
      if (bar) $('[data-bar]', el).style.width = bar.style.width || '0%';
      $$('#lv-chips .lvchip').forEach(function (chip) {
        if (!$('img', chip)) {
          var img = document.createElement('img');
          img.className = 'clay'; img.alt = ''; img.draggable = false;
          img.src = 'icons/clay-' + topicIcon(txt(chip)) + '.webp';
          chip.insertBefore(img, chip.firstChild);
        }
      });
      $$('#lv-index .lvrow').forEach(function (row) {
        if (!$('.kp-ic', row)) {
          var img = document.createElement('img');
          img.className = 'clay kp-ic'; img.alt = ''; img.draggable = false;
          img.src = 'icons/clay-' + topicIcon(txt($('h3', row))) + '.webp';
          row.insertBefore(img, row.firstChild);
        }
      });
    };
  }

  /* ── progress: mascot hero + stat tiles + week bars + mastery ── */
  var AWARD_ICONS = [
    [/مجموعه/, 'cards'], [/۱۰۰ واژه|100/, 'book'], [/پیوسته/, 'flame'],
    [/سطح/, 'grad'], [/سکه/, 'coin'], [/هفته/, 'calendar'],
    [/شب/, 'moon'], [/آزمون/, 'target'], [/هدیه/, 'gift'],
    [/ستاره|طلا/, 'star'], [/صندوق|گنج/, 'gift'], [/قهرمان|تاج/, 'crown']
  ];
  function awardIcon(label) {
    for (var i = 0; i < AWARD_ICONS.length; i++)
      if (AWARD_ICONS[i][0].test(label || '')) return AWARD_ICONS[i][1];
    return 'medal';
  }
  function buildProgress() {
    var el = overlay('progress'); if (!el) return;
    el.innerHTML =
      top('پیشرفت تو', 'هر روز بهتر از دیروز', 'chart', false) +
      '<section class="kp-hero kp-prog-hero"><div class="meta">' +
        '<small data-hero-small></small><h2 data-hero-t></h2>' +
        '<div class="kp-bar"><i data-bar></i></div><p data-hero-p></p></div>' +
        '<img class="mascot" src="kiara-head.png" alt="" draggable="false"></section>' +
      '<div class="kp-stats">' +
        '<div class="kp-stat">' + clay('coin') + '<b data-coins>۰</b><span>سکه طلا</span></div>' +
        '<div class="kp-stat">' + clay('book') + '<b data-learned>۰</b><span>واژه آموخته</span></div>' +
        '<div class="kp-stat">' + clay('flame') + '<b data-streak>۰</b><span>روز پیوسته</span></div>' +
        '<div class="kp-stat">' + clay('clock') + '<b data-mins>۰</b><span>دقیقه تمرین امروز</span></div>' +
      '</div>' +
      '<div class="kiara-adslot" data-adslot="week"></div>' +
      '<div class="kp-sec"><h2>هفت روز اخیر</h2><span class="kp-pill" data-week-pct></span></div>' +
      '<section class="kp-card kp-week"><div class="kp-bars" data-bars></div></section>' +
      '<div class="kp-sec"><h2>تسلط واژه‌ها</h2></div>' +
      '<section class="kp-card kp-master"><span class="kp-pill">' + clay('target') +
        '<span data-master-pct></span></span><p data-master-p></p></section>' +
      '<button class="kp-hero kp-saved" data-quiz style="margin-top:18px">' +
        clay('cards', 'big') + '<span><b>آزمون سریع</b><span>۱۰ سوال · حدود ۲ دقیقه</span></span>' +
        CHEV + '</button>' +
      '<div class="kp-sec"><h2>نشان‌های تازه</h2><a data-awards role="button" tabindex="0">دیدن همه ‹</a></div>' +
      '<div class="kp-award-strip" data-award-strip></div>';
    $('[data-quiz]', el).addEventListener('click', function () {
      clickEl(document.getElementById('g-quizbtn'));
    });
    wireKey($('[data-awards]', el), function () { go('awards'); });
    el._sync = function () {
      var st = null, stats = null;
      try { st = KL._t.state(); stats = KL._t.stats(); } catch (e) {}
      var heroT = txt($('#scr-progress .phero .t h3')) || 'سطح فعلی';
      setText(el, '[data-hero-t]', heroT);
      setText(el, '[data-hero-small]', 'مسیر یادگیری تو');
      setText(el, '[data-hero-p]', txt($('#scr-progress .phero .t span')));
      var fill = $('#scr-progress .phero .fl');
      if (fill) $('[data-bar]', el).style.width = fill.style.width || '0%';
      if (st && stats) {
        setText(el, '[data-coins]', fa(st.coins || 0));
        setText(el, '[data-learned]', fa(stats.learned || 0));
        setText(el, '[data-streak]', fa(stats.streak || 0));
        var today = KL._t.today();
        var x = st.d[String(today)] || {l: 0, r: 0};
        setText(el, '[data-mins]', fa(Math.round((x.s || 0) / 60))); /* real tracked seconds, not words/2 */
        /* هفت روز اخیر — bot weekChart parity: rolling 7 days, count =
           words first learned that day (d.l incl. bot learned_log
           backfill), ✓ activity-only, numbers visible like the bot */
        var w7 = KL._t.week7 ? KL._t.week7() : [];
        var max7 = Math.max.apply(null, w7.map(function (c) { return c.n; }).concat([1]));
        $('[data-bars]', el).innerHTML = w7.map(function (c) {
          return '<div class="kp-col' + (c.today ? ' today' : '') + '">' +
            '<b class="kp-week-n">' + (c.n > 0 ? fa(c.n) : c.active ? '✓' : '۰') + '</b>' +
            '<i style="height:' + Math.max(9, c.n / max7 * 62) + 'px"></i>' +
            '<span>' + esc(c.label) + '</span></div>';
        }).join('');
        var tot7 = w7.reduce(function (a, c) { return a + c.n; }, 0);
        setText(el, '[data-week-pct]', fa(tot7) + ' لغت تازه');
        var tot = Math.max(1, stats.learned || 0);
        var mast = Math.round((stats.mastered || 0) / tot * 100);
        setText(el, '[data-master-pct]', fa(mast) + '٪ تسلط');
      }
      setText(el, '[data-master-p]',
        txt($('#scr-progress .mcard p')) ||
        'هنوز واژه‌ای یاد نگرفتی؛ از خانه اولین درس رو شروع کن.');
      var srcB = $$('#scr-progress .ashelf .bdg');
      var labels2 = $$('#scr-progress .mcard .lb, #scr-progress .blabels span')
        .map(txt).filter(Boolean);
      if (!labels2.length) labels2 = ['هفته کامل', 'ستاره‌ی طلا', 'صندوق گنج'];
      var items2 = labels2.slice(0, 3).map(function (lb, i) {
        return {label: lb, lock: !srcB[i] || srcB[i].classList.contains('lock')};
      });
      var strip = $('[data-award-strip]', el);
      var key = items2.map(function (x) { return x.label + (x.lock ? '!' : ''); }).join('|');
      if (strip.getAttribute('data-key') !== key) {
        strip.setAttribute('data-key', key);
        strip.innerHTML = items2.map(function (x) {
          return '<div class="kp-award' + (x.lock ? ' lock' : '') + '">' +
            clay(awardIcon(x.label), 'main') +
            (x.lock ? clay('lock', 'lk') : '') +
            '<b>' + esc(x.label) + '</b></div>';
        }).join('');
      }
    };
  }

  /* ── awards: trophy hero + badge grid ── */
  function buildAwards() {
    var el = overlay('awards'); if (!el) return;
    el.innerHTML =
      top('دستاوردها', '', 'trophy') +
      '<section class="kp-hero kp-topic-hero"><span class="ic">' + clay('trophy') +
        '</span><div style="flex:1;min-width:0"><h2>نشان‌های تو</h2>' +
        '<p data-count></p><div class="kp-bar"><i data-bar></i></div></div></section>' +
      '<div class="kp-sec"><h2>همه نشان‌ها</h2></div>' +
      '<div class="kp-award-strip" data-grid></div>' +
      '<div class="kp-empty">' + clay('gift') + 'نشان‌های بیشتر به‌زودی اضافه می‌شود</div>';
    wireTop(el);
    el._sync = function () {
      var sub = txt($('#scr-awards .vsub'));
      setText(el, '[data-sub]', sub);
      setText(el, '[data-count]', sub);
      var nums = sub.replace(/[۰-۹]/g, function (d) { return FA.indexOf(d); })
        .match(/\d+/g) || [];
      $('[data-bar]', el).style.width =
        (nums[1] ? Math.min(100, nums[0] / nums[1] * 100) : 0) + '%';
      var items = [];
      $$('#scr-awards .avsec').forEach(function (sec) {
        var badges = $$('.bdg', sec), labels = $$('.lb', sec);
        labels.forEach(function (lb, i) {
          items.push({label: txt(lb),
            lock: !!(badges[i] && badges[i].classList.contains('lock'))});
        });
      });
      var grid = $('[data-grid]', el);
      var key = items.map(function (x) { return x.label + (x.lock ? '!' : ''); }).join('|');
      if (grid.getAttribute('data-key') !== key) {
        grid.setAttribute('data-key', key);
        grid.innerHTML = items.map(function (x) {
          return '<div class="kp-award' + (x.lock ? ' lock' : '') + '">' +
            clay(awardIcon(x.label), 'main') +
            (x.lock ? clay('lock', 'lk') : '') +
            '<b>' + esc(x.label) + '</b></div>';
        }).join('');
      }
    };
  }

  /* ── profile: vivid identity hero + stats + badges + menu ── */
  function buildProfile() {
    var el = overlay('profile'); if (!el) return;
    var menu = [
      ['target', 'هدف روزانه', 'goal'], ['bell', 'یادآور یادگیری', 'remind'],
      ['gear', 'تنظیمات', 'settings'], ['help', 'راهنما و پشتیبانی', 'help']
    ];
    el.innerHTML =
      top('من', 'پروفایل من', 'profile', false) +
      '<section class="kp-hero kp-profile-hero">' +
        '<div class="ava"><img data-ava alt="" draggable="false"></div>' +
        '<h2 data-name></h2><div class="sub" data-sub></div>' +
        '<button class="edit" data-edit>' + clay('pencil') + 'ویرایش پروفایل</button>' +
      '</section>' +
      '<div class="kiara-adslot" data-adslot="profile"></div>' +
      '<div class="kp-duo">' +
        '<div class="kp-stat">' + clay('book') + '<b data-learned>۰</b><span>واژه آموخته</span></div>' +
        '<div class="kp-stat">' + clay('flame') + '<b data-streak>۰</b><span>روز پیوسته</span></div>' +
      '</div>' +
      '<div class="kp-sec"><h2>اشتباهات من</h2></div>' +
      '<button class="kp-hero kp-saved" data-mistakes>' + clay('target', 'big') +
        '<span><b data-mistakes-t>مرور اشتباهات</b>' +
        '<span data-mistakes-s>واژه‌های اشتباه آزمون‌ها و نشان‌شده‌ها</span></span>' +
        CHEV + '</button>' +
      '<button class="kp-row" data-mistakes-quiz><span class="ic">' + clay('cards') +
        '</span><span class="meta"><b>آزمون مرور</b>' +
        '<span>از همین واژه‌ها آزمون بگیر</span></span>' + CHEV + '</button>' +
      '<div class="kp-sec"><h2>نشان‌های من</h2><a data-awards role="button" tabindex="0">دیدن همه ‹</a></div>' +
      '<div class="kp-award-strip" data-badges></div>' +
      '<div class="kp-sec"><h2>دسترسی سریع</h2></div>' +
      menu.map(function (m, i) {
        return '<button class="kp-row" data-menu="' + i + '"><span class="ic">' +
          clay(m[0]) + '</span><span class="meta"><b>' + m[1] + '</b></span>' +
          '<span class="val" data-menu-val="' + i + '"></span>' + CHEV + '</button>';
      }).join('');
    $('[data-edit]', el).addEventListener('click', function () { go('edit'); });
    $('[data-mistakes]', el).addEventListener('click', function () {
      if (window.KL && KL.openMistakes) KL.openMistakes();
    });
    $('[data-mistakes-quiz]', el).addEventListener('click', function () {
      if (window.KL && KL.startMistakesQuiz) KL.startMistakesQuiz();
    });
    wireKey($('[data-awards]', el), function () { go('awards'); });
    $$('[data-menu]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var row = $$('#scr-profile .rows .row')[+b.getAttribute('data-menu')];
        if (row) row.click(); else go(menu[+b.getAttribute('data-menu')][2]);
      });
    });
    el._sync = function () {
      setText(el, '[data-name]', txt($('#scr-profile .pname')) || 'زبان‌آموز');
      var lvl = ''; /* ST.lvl is only the browsed CEFR level, never «سطح تو» */
      var pos = '';
      try { var li = KL._t.lessonInfo();
        pos = 'جلد ' + fa(li.book) + ' · یونیت ' + fa(li.unit);
      } catch (e) {}
      setText(el, '[data-sub]', [lvl, pos].filter(Boolean).join(' · '));
      var img = $('[data-ava]', el);
      var src = (window.KL && KL.avatarSrc) ? KL.avatarSrc()
        : 'kiara-avatar-default.png';
      if (img.getAttribute('src') !== src) img.src = src;
      img.parentNode.classList.toggle('photo', !!(window.KL && KL.hasPhoto && KL.hasPhoto()));
      try {
        var ms = (window.KL && KL.mistakeSummary) ? KL.mistakeSummary()
          : {total: 0, wrong: 0, marked: 0};
        setText(el, '[data-mistakes-t]', ms.total
          ? fa(ms.total) + ' واژه برای مرور' : 'مرور اشتباهات');
        setText(el, '[data-mistakes-s]', ms.total
          ? fa(ms.wrong) + ' اشتباه در آزمون‌ها · ' + fa(ms.marked) + ' نشان‌شده'
          : 'اشتباه‌های آزمون و واژه‌های نشان‌شده اینجا میان');
      } catch (e) {}
      setText(el, '[data-learned]', txt($('#scr-profile .stat-r b')) || '۰');
      setText(el, '[data-streak]', txt($('#scr-profile .stat-l b')) || '۰');
      $$('#scr-profile .rows .row').forEach(function (row, i) {
        setText(el, '[data-menu-val="' + i + '"]', txt($('.val', row)));
      });
      var labels = $$('#scr-profile .blabels span').map(txt).filter(Boolean);
      var srcP = [$('#scr-profile .trophy-b'), $('#scr-profile .books-b'),
        $('#scr-profile .flame-b')];
      var itemsP = labels.map(function (lb, i) {
        var b = srcP[i];
        return {label: lb, lock: !b || /grayscale/.test(b.style.filter || '')};
      });
      var strip = $('[data-badges]', el);
      var key = itemsP.map(function (x) { return x.label + (x.lock ? '!' : ''); }).join('|');
      if (strip.getAttribute('data-key') !== key) {
        strip.setAttribute('data-key', key);
        strip.innerHTML = itemsP.map(function (x) {
          return '<div class="kp-award' + (x.lock ? ' lock' : '') + '">' +
            clay(awardIcon(x.label), 'main') +
            (x.lock ? clay('lock', 'lk') : '') +
            '<b>' + esc(x.label) + '</b></div>';
        }).join('');
      }
    };
  }

  /* ── square photo crop: drag to move, pinch or slider to zoom ── */
  var CROP_OUT = 512, CROP_MAX_ZOOM = 5;
  function openCrop(im, done) {
    if (window.__kiaraCloseCrop) window.__kiaraCloseCrop();
    var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    if (!iw || !ih) return;
    /* a 50 MP camera photo would make every drag frame crawl */
    var src = im, pre = Math.min(1, 2048 / Math.max(iw, ih));
    if (pre < 1) {
      src = document.createElement('canvas');
      src.width = Math.max(1, Math.round(iw * pre));
      src.height = Math.max(1, Math.round(ih * pre));
      src.getContext('2d').drawImage(im, 0, 0, src.width, src.height);
      iw = src.width; ih = src.height;
    }
    var box = document.createElement('div');
    box.className = 'kp-crop';
    box.innerHTML =
      '<div class="kp-crop-in" role="dialog" aria-modal="true" aria-label="برش عکس">' +
      '<h2>برش عکس</h2><p>عکس را بکش و با دو انگشت یا نوار پایین بزرگ و کوچک کن</p>' +
      '<div class="kp-crop-view"><canvas></canvas><i></i></div>' +
      '<input type="range" min="1" max="1" step="0.01" value="1" aria-label="بزرگ‌نمایی" dir="ltr">' +
      '<div class="kp-crop-btns"><button class="kp-btn" data-ok>تأیید</button>' +
      '<button class="kp-btn alt" data-no>انصراف</button></div></div>';
    document.body.appendChild(box);
    /* zooming past ~128 source pixels only saves mush */
    var maxZoom = Math.max(1, Math.min(CROP_MAX_ZOOM, Math.min(iw, ih) / 128));
    var view = $('.kp-crop-view', box), cv = $('canvas', box), range = $('input', box);
    var side = Math.round(view.getBoundingClientRect().width) || 300;
    range.max = String(maxZoom);
    if (maxZoom <= 1) range.style.visibility = 'hidden';
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(side * dpr);
    var base = side / Math.min(iw, ih), zoom = 1;
    var x = (side - iw * base) / 2, y = (side - ih * base) / 2;
    function draw() {
      var k = base * zoom;
      /* the picture must always cover the whole square */
      x = Math.min(0, Math.max(side - iw * k, x));
      y = Math.min(0, Math.max(side - ih * k, y));
      var c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = '#fff'; c.fillRect(0, 0, side, side);
      c.drawImage(src, x, y, iw * k, ih * k);
    }
    function zoomTo(z, cx, cy) {
      z = Math.min(maxZoom, Math.max(1, z));
      var r = z / zoom;
      x = cx - (cx - x) * r; y = cy - (cy - y) * r; zoom = z;
      range.value = String(z); draw();
    }
    var pts = {};
    function at(e) {
      var r = view.getBoundingClientRect();
      return {x: e.clientX - r.left, y: e.clientY - r.top};
    }
    function two() {
      var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]];
      return {d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    }
    view.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = at(e);
      try { view.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    view.addEventListener('pointermove', function (e) {
      var prev = pts[e.pointerId];
      if (!prev) return;
      var many = Object.keys(pts).length > 1, before = many ? two() : null;
      var now = pts[e.pointerId] = at(e);
      if (!many) { x += now.x - prev.x; y += now.y - prev.y; draw(); return; }
      var after = two();
      x += after.x - before.x; y += after.y - before.y;
      zoomTo(before.d ? zoom * after.d / before.d : zoom, after.x, after.y);
    });
    function up(e) { delete pts[e.pointerId]; }
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = at(e); zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 0.9), p.x, p.y);
    }, {passive: false});
    range.addEventListener('input', function () { zoomTo(+range.value, side / 2, side / 2); });
    function close() {
      if (!box.parentNode) return false;
      box.parentNode.removeChild(box);
      window.removeEventListener('hashchange', close);
      window.__kiaraCloseCrop = null;
      return true; /* kiaraBack: the sheet was open and is now closed */
    }
    window.__kiaraCloseCrop = close;
    window.addEventListener('hashchange', close);
    $('[data-no]', box).addEventListener('click', close);
    $('[data-ok]', box).addEventListener('click', function () {
      var k = base * zoom, crop = side / k;
      var out = document.createElement('canvas');
      /* never upscale a small picture */
      out.width = out.height = Math.max(1, Math.min(CROP_OUT, Math.round(crop)));
      var c = out.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height); /* transparent PNG -> white, not black */
      c.drawImage(src, -x / k, -y / k, crop, crop, 0, 0, out.width, out.height);
      var url = out.toDataURL('image/jpeg', 0.85);
      close();
      done(url);
    });
    draw();
  }

  /* ── edit: avatar picker + moved inputs + level + sticky save ── */
  function buildEdit() {
    var el = overlay('edit'); if (!el) return;
    el.innerHTML =
      top('ویرایش پروفایل', 'پروفایلت را به‌روز کن', 'pencil') +
      '<section class="kp-card kp-ava-pick">' +
        '<div class="big"><img data-ava alt="" draggable="false"></div>' +
        '<button class="kp-btn" data-upload>آپلود عکس</button>' +
        '<button class="kp-btn alt" data-delphoto style="display:none">حذف عکس</button>' +
        '<input type="file" accept="image/*" data-photo-input hidden></section>' +
      '<div class="kp-sec"><h2>مشخصات</h2></div>' +
      '<section class="kp-card kp-form">' +
        '<div class="kp-field"><label for="e-name">نام نمایشی</label><span data-name-slot></span></div>' +
        '<div class="kp-field"><label for="e-phone">شماره موبایل</label><span data-phone-slot></span></div>' +
      '</section>' +
      '<div class="kp-sec"><h2>سطح تو</h2></div>' +
      '<div class="kp-row"><span class="ic">' + clay('grad') + '</span>' +
        '<span class="meta"><b data-lvl></b><span data-lvl-sub></span></span>' +
        '<span class="val" data-lvl-val></span></div>' +
      '<div class="kp-sticky"><button class="kp-btn" data-save>' + clay('check') +
        'ذخیره تغییرات</button></div>';
    wireTop(el);
    var photoInput = $('[data-photo-input]', el);
    $('[data-upload]', el).addEventListener('click', function () {
      photoInput.value = ''; /* same file twice must still fire change */
      photoInput.click();
    });
    $('[data-delphoto]', el).addEventListener('click', function () {
      if (window.KL && KL.setPhoto) KL.setPhoto('');
      if (el._sync) el._sync();
    });
    photoInput.addEventListener('change', function () {
      var f = photoInput.files && photoInput.files[0];
      if (!f) return;
      /* the saved picture is the 512px square below (far under the old
         1 MB cap), so the cap on the picked file only guards memory:
         ordinary camera photos are several MB */
      if (f.size > 20 * 1048576) {
        if (window.KL && KL.toast) KL.toast('حجم عکس خیلی زیاد است (حداکثر ۲۰ مگابایت)');
        return;
      }
      var rd = new FileReader();
      function unreadable() {
        if (window.KL && KL.toast) KL.toast('این فایل عکس خوانا نیست');
      }
      rd.onerror = unreadable;
      rd.onload = function () {
        var im = new Image();
        im.onload = function () {
          openCrop(im, function (url) {
            if (window.KL && KL.setPhoto && KL.setPhoto(url)) {
              if (KL.toast) KL.toast('عکس پروفایل ذخیره شد');
            } else if (window.KL && KL.toast) KL.toast('ذخیره عکس نشد؛ دوباره تلاش کن');
            if (el._sync) el._sync();
          });
        };
        im.onerror = unreadable;
        im.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
    var name = document.getElementById('e-name');
    var phone = document.getElementById('e-phone');
    if (name) $('[data-name-slot]', el).appendChild(name);
    if (phone) $('[data-phone-slot]', el).appendChild(phone);
    $('[data-save]', el).addEventListener('click', function () {
      clickEl(document.getElementById('e-save'));
    });
    el._sync = function () {
      var img = $('[data-ava]', el);
      var src = (window.KL && KL.avatarSrc) ? KL.avatarSrc()
        : 'kiara-avatar-default.png';
      if (img.getAttribute('src') !== src) img.src = src;
      var has = !!(window.KL && KL.hasPhoto && KL.hasPhoto());
      img.parentNode.classList.toggle('photo', has);
      var del = $('[data-delphoto]', el);
      if (del) del.style.display = has ? '' : 'none';
      setText(el, '[data-lvl]', txt($('#scr-edit .elev .mtxt b')) || 'مسیر پیشرفت');
      setText(el, '[data-lvl-sub]', txt($('#scr-edit .elev .mtxt span')));
      setText(el, '[data-lvl-val]', txt($('#scr-edit .elev .lvl b')));
    };
  }

  /* ── goal: flame hero + week dots + pick tiles + sticky save ── */
  function buildGoal() {
    var el = overlay('goal'); if (!el) return;
    var picks = [['۵', 'آرام', 'leaf'], ['۱۰', 'متوسط', 'star'], ['۱۵', 'جدی', 'flame'],
      ['۲۰', 'پرتلاش', 'target'], ['۳۰', 'حرفه‌ای', 'crown']];
    el.innerHTML =
      top('هدف روزانه', '', 'target') +
      '<section class="kp-hero kp-goal-hero">' + clay('flame', 'flame') +
        '<div class="meta"><h2 data-streak-t></h2><p data-today></p>' +
        '<div class="kp-bar"><i data-bar></i></div></div></section>' +
      '<div class="kp-sec"><h2>هدف این هفته</h2></div>' +
      '<section class="kp-card kp-days" data-days></section>' +
      '<p class="kp-countline" data-week-cap style="margin-top:12px"></p>' +
      '<div class="kp-sec"><h2>هدف روزانه‌ات چند واژه باشد؟</h2></div>' +
      '<div class="kp-picks">' + picks.map(function (p, i) {
        return '<button class="kp-pick" data-pick="' + i + '">' + clay(p[2]) +
          '<b>' + p[0] + '</b><span>' + p[1] + '</span></button>';
      }).join('') + '</div>' +
      '<div class="kp-note kp-card">' + clay('clock') +
        '<p><b data-est></b><br><span data-note></span></p></div>' +
      '<div class="kp-sticky"><button class="kp-btn" data-save>' + clay('check') +
        'ذخیره هدف روزانه</button></div>';
    wireTop(el);
    $$('[data-pick]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        clickEl($$('#scr-goal .gpick')[+b.getAttribute('data-pick')]);
      });
    });
    $('[data-save]', el).addEventListener('click', function () {
      clickEl(document.getElementById('g-save'));
    });
    el._sync = function () {
      setText(el, '[data-sub]', txt(document.getElementById('g-sub')));
      setText(el, '[data-streak-t]',
        (txt($('#scr-goal .ghero .st')) || '۰') + ' روز پیوسته');
      setText(el, '[data-today]', txt($('#scr-goal .ghero .t span')));
      var bar = $('#scr-goal .ghero .pbar i');
      if (bar) $('[data-bar]', el).style.width = bar.style.width || '0%';
      var days = $$('#scr-goal .gday');
      var dow2 = (new Date().getDay() + 1) % 7; /* 0=Sat */
      $('[data-days]', el).innerHTML = days.map(function (d, i) {
        /* done from the real goal verdict, not prototype classes that
           live never sets (dots always showed the star) */
        var done = false;
        try {
          done = KL._t.goalMet(KL._t.today() - (dow2 - i));
        } catch (e) {
          done = d.classList.contains('on') || d.classList.contains('done');
        }
        return '<div class="kp-day' + (done ? ' done' : '') + '">' +
          '<span class="dot">' + clay(done ? 'check' : 'star') + '</span>' +
          esc(txt($('span', d))) + '</div>';
      }).join('');
      setText(el, '[data-week-cap]', txt($('#scr-goal .gweek .cap')));
      var orig = $$('#scr-goal .gpick');
      $$('[data-pick]', el).forEach(function (b, i) {
        b.classList.toggle('on', !!(orig[i] && orig[i].classList.contains('on')));
        b.setAttribute('aria-pressed',
          orig[i] && orig[i].classList.contains('on') ? 'true' : 'false');
      });
      setText(el, '[data-est]', txt(document.getElementById('g-est')));
      setText(el, '[data-note]', txt($('#scr-goal .gnote p')));
    };
  }

  /* ── remind: bell/time hero + toggles + time chips + day circles ── */
  function buildRemind() {
    var el = overlay('remind'); if (!el) return;
    el.innerHTML =
      top('یادآور یادگیری', '', 'bell') +
      '<section class="kp-hero kp-time-hero">' + clay('bell') +
        '<div class="big" data-time>۲۰:۰۰</div><p data-sub2></p></section>' +
      '<div class="kp-sec"><h2>یادآور روزانه</h2></div>' +
      '<div class="kp-row"><span class="ic">' + clay('bell') + '</span>' +
        '<span class="meta"><b>یادآور روزانه</b>' +
        '<span>به‌موقع یادت می‌آوریم که امروز را تمام کنی</span></span>' +
        '<button class="kp-toggle" data-tgl="0" role="switch" aria-checked="false" aria-label="یادآور روزانه"></button></div>' +
      '<div class="kp-sec"><h2>ساعت یادآور</h2></div>' +
      '<div class="kp-times" data-times></div>' +
      '<div class="kp-sec"><h2>روزهای هفته</h2><span class="kp-pill" data-days-n></span></div>' +
      '<div class="kp-wdays" data-days></div>' +
      '<div class="kp-sec"><h2>زمان هوشمند</h2></div>' +
      '<div class="kp-row"><span class="ic">' + clay('sparkles') + '</span>' +
        '<span class="meta"><b>زمان هوشمند</b>' +
        '<span>در ساعتی که بیشتر یاد می‌گیری خبرت می‌کنیم</span></span>' +
        '<button class="kp-toggle" data-tgl="1" role="switch" aria-checked="false" aria-label="زمان هوشمند"></button></div>' +
      '<button class="kp-btn alt" data-test style="margin-top:16px">' + clay('send') +
        'آزمایش یادآور</button>';
    wireTop(el);
    /* live.js reads reminder state on a capture-phase delegated click;
       re-assert the original control after its refresh tick so the
       chosen value is what readRem() sees */
    function remindProxy(orig, wantOn) {
      if (!orig) return;
      clickEl(orig);
      setTimeout(function () {
        if (orig.classList.contains('on') !== wantOn) clickEl(orig);
        var scr = document.getElementById('scr-remind');
        if (scr) scr.dispatchEvent(new MouseEvent('click', {bubbles: true}));
      }, 90);
    }
    el._remindProxy = remindProxy;
    $$('[data-tgl]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var orig = $$('#scr-remind .mtoggle')[+b.getAttribute('data-tgl')];
        remindProxy(orig, !(orig && orig.classList.contains('on')));
      });
    });
    $('[data-test]', el).addEventListener('click', function () {
      clickEl(document.getElementById('r-test'));
    });
    el._sync = function () {
      setText(el, '[data-sub]', txt(document.getElementById('m-rem-sub')));
      setText(el, '[data-sub2]', txt(document.getElementById('m-rem-sub')));
      setText(el, '[data-time]', txt(document.getElementById('m-rem-time')));
      setText(el, '[data-days-n]', txt(document.getElementById('m-rem-days')));
      var toggles = $$('#scr-remind .mtoggle');
      $$('[data-tgl]', el).forEach(function (b, i) {
        b.classList.toggle('on', !!(toggles[i] && toggles[i].classList.contains('on')));
        b.setAttribute('aria-checked',
          toggles[i] && toggles[i].classList.contains('on') ? 'true' : 'false');
      });
      var times = $$('#scr-remind .mtime');
      var tbox = $('[data-times]', el);
      if (tbox.children.length !== times.length) {
        tbox.innerHTML = times.map(function (t, i) {
          return '<button class="kp-time" data-time-i="' + i + '">' +
            esc(txt(t)) + '</button>';
        }).join('');
        $$('[data-time-i]', tbox).forEach(function (b) {
          b.addEventListener('click', function () {
            el._remindProxy($$('#scr-remind .mtime')[+b.getAttribute('data-time-i')], true);
          });
        });
      }
      times.forEach(function (t, i) {
        if (tbox.children[i]) {
          tbox.children[i].classList.toggle('on', t.classList.contains('on'));
          tbox.children[i].setAttribute('aria-pressed',
            t.classList.contains('on') ? 'true' : 'false');
          tbox.children[i].textContent = txt(t);
        }
      });
      var days = $$('#scr-remind .mdays button');
      var dbox = $('[data-days]', el);
      if (dbox.children.length !== days.length) {
        dbox.innerHTML = days.map(function (d, i) {
          return '<button class="kp-wday" data-day-i="' + i + '">' +
            esc(txt(d)) + '</button>';
        }).join('');
        $$('[data-day-i]', dbox).forEach(function (b) {
          b.addEventListener('click', function () {
            var orig = $$('#scr-remind .mdays button')[+b.getAttribute('data-day-i')];
            el._remindProxy(orig, !(orig && orig.classList.contains('on')));
          });
        });
      }
      days.forEach(function (d, i) {
        if (dbox.children[i]) {
          dbox.children[i].classList.toggle('on', d.classList.contains('on'));
          dbox.children[i].setAttribute('aria-pressed',
            d.classList.contains('on') ? 'true' : 'false');
        }
      });
    };
  }

  /* ── settings: grouped cards mirrored from original rows ── */
  var SET_ICONS = [
    [/صدا/, 'speaker'], [/سرعت|تلفظ/, 'play'], [/معنی|نمایش/, 'eye'],
    [/تاریک|شب/, 'moon'], [/ورود|ثبت|حساب/, 'key'], [/تلگرام/, 'send'],
    [/پروفایل/, 'profile'], [/ذخیره/, 'bookmark'], [/امتیاز|ستاره/, 'star'],
    [/اشتراک/, 'share'], [/نسخه/, 'sparkles'], [/هدف/, 'target'],
    [/یادآور/, 'bell'], [/راهنما/, 'help']
  ];
  function setIcon(label) {
    for (var i = 0; i < SET_ICONS.length; i++)
      if (SET_ICONS[i][0].test(label || '')) return SET_ICONS[i][1];
    return 'gear';
  }
  /* ── in-app update (GitHub Releases) ──
     Native bridge does check/download/install (WebView cannot install);
     in a plain browser preview we still check honestly and link out. */
  var FALLBACK_VERSION = '0.10.32';
  function currentVersion() {
    try {
      if (window.KiaraNative && KiaraNative.appVersion) return KiaraNative.appVersion();
    } catch (e) {}
    return FALLBACK_VERSION;
  }
  function cmpVer(a, b) {
    function parts(v) {
      return String(v || '').replace(/^v/i, '').split(/[.\-_]/).map(function (p) {
        var n = parseInt(p, 10); return isNaN(n) ? 0 : n;
      });
    }
    var pa = parts(a), pb = parts(b);
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  }
  function wireUpdate(el) {
    var status = $('[data-update-status]', el);
    var notes = $('[data-update-notes]', el);
    var bar = $('[data-update-bar]', el);
    var barFill = $('i', bar);
    var checkBtn = $('[data-update-check]', el);
    var dlBtn = $('[data-update-download]', el);
    var pending = null; /* release waiting for download/install */
    var busy = false;
    function setStatus(t) { if (status) status.textContent = t; }
    function setBusy(on, label) {
      busy = on;
      checkBtn.disabled = on;
      dlBtn.disabled = on;
      checkBtn.classList.toggle('k-busy', !!on);
      dlBtn.classList.toggle('k-busy', !!on);
      if (on) { checkBtn.setAttribute('aria-busy', 'true'); dlBtn.setAttribute('aria-busy', 'true'); }
      else { checkBtn.removeAttribute('aria-busy'); dlBtn.removeAttribute('aria-busy'); }
      if (label) checkBtn.lastChild.textContent = label;
    }
    function showRelease(rel) {
      pending = rel;
      var sizeMb = rel.apkSize ? ' · ' + fa((rel.apkSize / 1048576).toFixed(1)) + ' مگابایت' : '';
      setStatus('نسخهٔ جدید ' + fa(rel.versionName) + ' آماده‌ست' + sizeMb +
        ' (نسخهٔ فعلی تو: ' + fa(currentVersion()) + ')');
      var clean = String(rel.notes || '').replace(/versionCode\s*[:=]\s*\d+/g, '').trim();
      notes.hidden = !clean;
      notes.textContent = clean;
      dlBtn.hidden = false;
      dlBtn.lastChild.textContent = 'دانلود و نصب نسخهٔ ' + fa(rel.versionName);
    }
    function handleCheck(payload) {
      setBusy(false, 'بررسی آپدیت');
      if (!payload || !payload.ok) {
        setStatus((payload && payload.message) ||
          'بررسی آپدیت نشد؛ اینترنت را چک کن و دوباره تلاش کن');
        return;
      }
      var rel = payload.release;
      if (!rel) {
        pending = null; dlBtn.hidden = true; notes.hidden = true;
        setStatus('هنوز نسخه‌ای برای دانلود منتشر نشده؛ نسخهٔ فعلی تو ' +
          fa(currentVersion()) + ' است.');
        return;
      }
      var newer = typeof rel.isNewer === 'boolean' ? rel.isNewer
        : cmpVer(rel.versionName, currentVersion()) > 0;
      if (!newer) {
        pending = null; dlBtn.hidden = true; notes.hidden = true;
        setStatus('آخرین نسخه را داری ✅ نسخهٔ ' + fa(currentVersion()));
        return;
      }
      showRelease(rel);
    }
    /* native callbacks (KiaraWebHost Bridge) */
    window.KiaraUpdate = {
      onCheck: function (json) {
        var p = null; try { p = JSON.parse(json); } catch (e) {}
        handleCheck(p);
      },
      onProgress: function (json) {
        var p = null; try { p = JSON.parse(json); } catch (e) {}
        var pct = p && typeof p.pct === 'number' ? p.pct : -1;
        bar.hidden = false;
        barFill.style.width = (pct < 0 ? 12 : pct) + '%';
        setStatus(pct < 0 ? 'در حال دانلود آپدیت…'
          : 'در حال دانلود آپدیت… ' + fa(pct) + '٪');
      },
      onInstall: function (json) {
        var p = null; try { p = JSON.parse(json); } catch (e) {}
        if (window.KDiag) {
          KDiag('update.install', !!(p && p.ok),
            (p && (p.state || (p.ok ? 'installer' : 'fail'))) || 'fail');
          if (window.KDiagFlush) KDiagFlush();
        }
        setBusy(false);
        if (p && p.ok) {
          barFill.style.width = '100%';
          setStatus('دانلود تمام شد؛ نصب را در پنجرهٔ اندروید تأیید کن ✅');
        } else {
          bar.hidden = true;
          setStatus((p && p.message) || 'نصب آپدیت نشد؛ دوباره تلاش کن');
          if (p && p.state === 'permission') {
            dlBtn.hidden = false;
            dlBtn.lastChild.textContent = 'نصب آپدیت';
          }
        }
      }
    };
    checkBtn.addEventListener('click', function () {
      if (busy) return;
      setBusy(true, 'در حال بررسی…');
      setStatus('در حال بررسی آپدیت از گیت‌هاب…');
      notes.hidden = true; bar.hidden = true;
      if (window.KiaraNative && KiaraNative.checkUpdate) {
        try { if (window.KDiag) KDiag('update.check', true, 'native'); KiaraNative.checkUpdate(); return; } catch (e) { if (window.KDiag) KDiag('update.check', false, 'native-error'); }
      }
      /* browser preview: same Releases API, install stays in-app only */
      fetch('https://api.github.com/repos/pvwvuow/kiaraen/releases?per_page=10',
        {headers: {'Accept': 'application/vnd.github+json'}})
        .then(function (r) {
          if (r.status === 403 || r.status === 429) throw new Error('rate');
          if (!r.ok) throw new Error('http');
          return r.json();
        })
        .then(function (list) {
          var found = null;
          (list || []).forEach(function (rel) {
            if (found || rel.draft) return;
            var apk = (rel.assets || []).filter(function (a) {
              return /^kiaraen-v.+-vc\d+\.apk$/i.test(a.name || '');
            })[0];
            if (!apk) return;
            found = {
              versionName: String(rel.tag_name || '').replace(/^v/i, ''),
              notes: rel.body || '', apkUrl: apk.browser_download_url,
              apkName: apk.name, apkSize: apk.size
            };
          });
          handleCheck({ok: true, release: found});
        })
        .catch(function (e) {
          handleCheck({ok: false, message: e && e.message === 'rate'
            ? 'گیت‌هاب موقتاً درخواست را محدود کرده؛ چند دقیقه دیگر دوباره تلاش کن'
            : 'بررسی آپدیت نشد؛ اینترنت را چک کن و دوباره تلاش کن'});
        });
    });
    dlBtn.addEventListener('click', function () {
      if (busy || !pending) return;
      if (window.KiaraNative && KiaraNative.downloadAndInstallUpdate) {
        setBusy(true);
        if (window.KDiag) { KDiag('update.download', true, 'start'); if (window.KDiagFlush) KDiagFlush(); }
        bar.hidden = false; barFill.style.width = '0%';
        setStatus('در حال دانلود آپدیت…');
        try {
          KiaraNative.downloadAndInstallUpdate(
            pending.apkUrl, pending.apkName, pending.apkSize || 0);
          return;
        } catch (e) { setBusy(false); }
      }
      setStatus('نصب خودکار فقط داخل اپ اندروید انجام می‌شود؛ فایل نسخهٔ ' +
        fa(pending.versionName) + ' را از گیت‌هاب بگیر.');
      window.open(pending.apkUrl, '_blank');
    });
  }
  function buildSettings() {
    var el = overlay('settings'); if (!el) return;
    el.innerHTML = top('تنظیمات', 'شخصی‌سازی kiara', 'gear') +
      '<div data-groups></div>' +
      '<div class="kp-sec"><h2>آپدیت برنامه</h2></div>' +
      '<section class="kp-card kp-update" data-update>' +
        '<div class="kp-update-head"><span class="ic">' + clay('sparkles') + '</span>' +
        '<span class="meta"><b>به‌روزرسانی kiara</b>' +
        '<span data-update-cur>نسخهٔ فعلی: ' + esc(fa(currentVersion())) + '</span></span></div>' +
        '<p class="kp-update-status" data-update-status role="status" aria-live="polite">' +
        'آپدیت‌ها از GitHub Releases میان و همین‌جا دانلود و نصب می‌شن.</p>' +
        '<div class="kp-update-notes" data-update-notes hidden></div>' +
        '<div class="kp-bar kp-update-bar" data-update-bar hidden><i style="width:0%"></i></div>' +
        '<button class="kp-btn" data-update-check>' + clay('sparkles') +
        'بررسی آپدیت</button>' +
        '<button class="kp-btn" data-update-download hidden>' + clay('sparkles') +
        'دانلود و نصب آپدیت</button>' +
      '</section>' +
      '<div class="kp-sec"><h2>حریم خصوصی و حساب</h2></div>' +
      '<button class="kp-row" data-privacy><span class="ic">' + clay('lock') +
        '</span><span class="meta"><b>حریم خصوصی</b>' +
        '<span>چه داده‌ای داریم و چطور حذفش کنی</span></span>' + CHEV + '</button>' +
      '<button class="kp-btn alt kp-logout" data-logout>' + clay('logout') +
        'خروج از حساب کاربری</button>' +
      '<button class="kp-btn kp-danger" data-delete-account>' + clay('lock') +
        'حذف حساب کاربری</button>' +
      '<div class="kp-modal" data-modal hidden><div class="kp-sheet" role="dialog" aria-modal="true">' +
        '<div data-modal-body></div></div></div>';
    wireTop(el);
    wireUpdate(el);
    $('[data-logout]', el).addEventListener('click', function () {
      /* #s-logout was an old-prototype row that no longer exists in the
         .kp settings page, so clicking it did nothing and Gmail/Google
         users could not sign out at all (Mohammad 2026-12-30). Call
         the real logout directly. */
      if (window.KiaraAuth && KiaraAuth.logout) KiaraAuth.logout();
      else clickEl(document.getElementById('s-logout'));
    });
    /* privacy sheet + account deletion: real server delete via
       KiaraAuth.deleteAccount (RPC 00008), never a fake success */
    var modal = $('[data-modal]', el), mbody = $('[data-modal-body]', el);
    /* modal must escape the .kp stacking context or the bottom nav
       covers the sheet's buttons */
    document.body.appendChild(modal);
    var lastFocus = null;
    function closeModal() {
      if (modal.hidden) return false;
      modal.hidden = true; mbody.innerHTML = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus();
      lastFocus = null;
      return true; /* kiaraBack: true = sheet was open and is now closed */
    }
    function openModal(label) {
      lastFocus = document.activeElement;
      var sheet = $('.kp-sheet', modal);
      if (sheet) sheet.setAttribute('aria-label', label);
      modal.hidden = false;
      var first = $('[data-close]', mbody) || $('button', mbody); /* never focus destructive */
      if (first) first.focus();
    }
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal();
    });
    modal.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
      if (e.key !== 'Tab') return;
      var btns = $$('button', mbody).filter(function (b) { return !b.disabled; });
      if (!btns.length) return;
      var i = btns.indexOf(document.activeElement);
      e.preventDefault();
      btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
    });
    /* the sheet lives on <body>, outside every screen: without this it
       stayed open over the next screen after back/bottom-nav navigation */
    window.addEventListener('hashchange', closeModal);
    window.__kiaraCloseSheet = closeModal;
    function openPrivacy() {
      mbody.innerHTML =
        '<h2 class="kp-sheet-t">حریم خصوصی کیارا</h2>' +
        '<div class="kp-sheet-scroll">' +
        '<p><b>چه داده‌ای داریم؟</b> ایمیل و نام نمایشی حساب (با ورود گوگل: نام، ایمیل و عکس پروفایل)، پیشرفت یادگیری، شماره موبایل اختیاری پروفایل (اگر خودت وارد کنی؛ برای ورود یا پیامک استفاده نمی‌شود)، و فقط اگر خودت وصل کنی شناسه و نام کاربری تلگرام. بدون حساب، پیشرفت فقط روی گوشی خودت می‌ماند.</p>' +
        '<p><b>کجا نگه داشته می‌شود؟</b> حساب و پیشرفت ابری روی Supabase، ربات تلگرام و داده‌اش روی Cloudflare. داده‌ات را نمی‌فروشیم.</p>' +
        '<p><b>تبلیغات:</b> تبلیغ‌های داخل اپ از سرویس ادیوری (Adivery) میان. این سرویس برای نمایش تبلیغ ممکنه اطلاعات دستگاه مثل شناسه‌ی تبلیغاتی و مدل گوشی رو بخونه. ایمیل و پیشرفتت به اون داده نمی‌شه.</p>' +
        '<p><b>حذف:</b> «حذف حساب کاربری» در همین صفحه حساب، پیشرفت ابری و اتصال تلگرام را برای همیشه پاک می‌کند. داده ربات جداست و از داخل ربات با «حذف همه دیتای من» پاک می‌شود.</p>' +
        '<p>متن کامل: <b dir="ltr">privacy.html</b> کنار همین اپ منتشر می‌شود؛ سوال داشتی از ربات <b dir="ltr">@kiaraENbot</b> پیام بده.</p>' +
        '</div><button class="kp-btn" data-close>فهمیدم</button>';
      openModal('حریم خصوصی کیارا');
      $('[data-close]', mbody).addEventListener('click', closeModal);
    }
    $('[data-privacy]', el).addEventListener('click', openPrivacy);
    $('[data-delete-account]', el).addEventListener('click', function () {
      var A = window.KiaraAuth;
      if (!A || !A.isLogged || !A.isLogged()) {
        if (window.KIARA) KIARA.toast('الان حسابی نداری؛ مهمان هستی و داده‌ات فقط روی همین گوشی است');
        return;
      }
      mbody.innerHTML =
        '<h2 class="kp-sheet-t">حسابت حذف شود؟</h2>' +
        '<div class="kp-sheet-scroll"><p>حساب، پیشرفت ابری و اتصال تلگرام برای همیشه پاک می‌شود و برگشتی ندارد. داده ربات تلگرام جداست و از داخل ربات پاک می‌شود.</p></div>' +
        '<button class="kp-btn kp-danger" data-confirm-delete>آره، حسابم را حذف کن</button>' +
        '<button class="kp-btn alt" data-close style="margin-top:10px">نه، نگهش دار</button>';
      openModal('حسابت حذف شود؟');
      $('[data-close]', mbody).addEventListener('click', closeModal);
      $('[data-confirm-delete]', mbody).addEventListener('click', function () {
        var btn = this; btn.disabled = true; btn.classList.add('k-busy'); btn.setAttribute('aria-busy', 'true'); btn.textContent = 'در حال حذف…';
        A.deleteAccount().then(function () {
          closeModal();
          if (window.KIARA) KIARA.toast('حسابت حذف شد؛ خداحافظ رفیق');
          setTimeout(function () { location.reload(); }, 900);
        }).catch(function () {
          btn.disabled = false; btn.classList.remove('k-busy'); btn.removeAttribute('aria-busy'); btn.textContent = 'آره، حسابم را حذف کن';
          if (window.KIARA) KIARA.toast('حذف انجام نشد؛ اینترنت را چک کن و دوباره تلاش کن');
        });
      });
    });
    function rows() { return $$('#scr-settings .mmain .mrow'); }
    /* version is shown once, in the update card above; the mirrored
       prototype نسخه‌ی برنامه row was the third copy */
    function isVersionRow(r) {
      return txt($('.mtxt b', r)) === 'نسخه‌ی برنامه';
    }
    function rebuild() {
      var groups = [], cur = null;
      $$('#scr-settings .mmain > *').forEach(function (node) {
        if (node.classList.contains('mlab')) {
          cur = {label: txt(node), rows: []}; groups.push(cur);
        } else if (node.classList.contains('mcard')) {
          if (!cur) { cur = {label: '', rows: []}; groups.push(cur); }
          $$('.mrow', node).forEach(function (r) {
            if (r.style.display !== 'none' && !isVersionRow(r)) cur.rows.push(r);
          });
        }
      });
      var all = rows();
      $('[data-groups]', el).innerHTML = groups.map(function (g) {
        return (g.label ? '<div class="kp-sec"><h2>' + esc(g.label) + '</h2></div>' : '') +
          '<section class="kp-card kp-group">' + g.rows.map(function (r) {
            var idx = all.indexOf(r);
            var label = txt($('.mtxt b', r));
            var sub = txt($('.mtxt span', r));
            var val = txt($('.val', r));
            var ctrl = '';
            if ($('.mtoggle', r)) ctrl = '<button class="kp-toggle" data-tgl="' + idx +
              '" role="switch" aria-checked="false" aria-label="' + esc(label) + '"></button>';
            else if ($('.mseg', r)) ctrl = '<span class="kp-seg" data-seg="' + idx + '">' +
              $$('.mseg button', r).map(function (b, i) {
                return '<button data-seg-i="' + i + '" aria-pressed="false">' +
                  esc(txt(b)) + '</button>';
              }).join('') + '</span>';
            else if (val) ctrl = '<span class="val" data-val="' + idx + '">' +
              esc(val) + '</span>' + CHEV;
            else ctrl = CHEV;
            var nested = !!($('.mtoggle', r) || $('.mseg', r));
            return '<div class="kp-row' + (r.classList.contains('k-busy') ? ' k-busy' : '') +
              '" data-row="' + idx + '"' +
              (nested ? '' : ' role="button" tabindex="0"') + '>' +
              '<span class="ic">' + clay(setIcon(label)) + '</span>' +
              '<span class="meta"><b>' + esc(label) + '</b>' +
              (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span>' + ctrl + '</div>';
          }).join('') + '</section>';
      }).join('');
      $$('[data-row]', el).forEach(function (rowEl) {
        rowEl.addEventListener('click', function (e) {
          var idx = +rowEl.getAttribute('data-row');
          var orig = rows()[idx]; if (!orig) return;
          var tgl = e.target.closest ? e.target.closest('[data-tgl]') : null;
          var segBtn = e.target.closest ? e.target.closest('[data-seg-i]') : null;
          if (tgl) { clickEl($('.mtoggle', orig)); return; }
          if (segBtn) {
            clickEl($$('.mseg button', orig)[+segBtn.getAttribute('data-seg-i')]);
            return;
          }
          if (!$('.mtoggle', orig) && !$('.mseg', orig)) orig.click();
        });
        rowEl.addEventListener('keydown', function (e) {
          if (e.target !== rowEl) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault(); rowEl.click();
          }
        });
      });
    }
    rebuild();
    var setSig = '';
    el._sync = function () {
      var all = rows();
      /* auth rows change label/sub/value/visibility after login, link
         and paintAccount — rebuild when their signature moves, or the
         overlay keeps showing «ورود/ثبت‌نام» to a signed-in user */
      var sig = all.map(function (r) {
        return [txt($('.mtxt b', r)), txt($('.mtxt span', r)),
          txt($('.val', r)), r.style.display,
          r.classList.contains('k-busy')].join('|');
      }).join('~');
      if (sig !== setSig || $$('[data-row]', el).length !==
          all.filter(function (r) {
            return r.style.display !== 'none' && !isVersionRow(r);
          }).length) {
        setSig = sig; rebuild(); all = rows();
      }
      all.forEach(function (r, i) {
        var tgl = $('[data-tgl="' + i + '"]', el);
        if (tgl) {
          tgl.classList.toggle('on',
            !!($('.mtoggle', r) && $('.mtoggle', r).classList.contains('on')));
          tgl.setAttribute('aria-checked',
            $('.mtoggle', r) && $('.mtoggle', r).classList.contains('on')
              ? 'true' : 'false');
        }
        var seg = $('[data-seg="' + i + '"]', el);
        if (seg) $$('.mseg button', r).forEach(function (b, j) {
          if (seg.children[j]) {
            seg.children[j].classList.toggle('on', b.classList.contains('on'));
            seg.children[j].setAttribute('aria-pressed',
              b.classList.contains('on') ? 'true' : 'false');
          }
        });
        setText(el, '[data-val="' + i + '"]', txt($('.val', r)));
      });
    };
  }

  /* ── help: mascot hero + FAQ accordion + contact ── */
  function buildHelp() {
    var el = overlay('help'); if (!el) return;
    var faqs = $$('#scr-help .hfaq').map(function (f) {
      return {q: txt($('.hq b', f)), a: txt($('.ans p', f))};
    });
    el.innerHTML =
      top('راهنما و پشتیبانی', 'هر سوالی داری، اینجاییم', 'help') +
      '<button class="kp-hero kp-help-hero" data-guide>' +
        '<img class="mascot" src="kiara-head.png" alt="" draggable="false">' +
        '<span class="meta"><h2>راهنمای شروع سریع</h2>' +
        '<p>هر چیزی که برای روزهای اول لازم داری</p></span>' + CHEV + '</button>' +
      '<div class="kp-sec"><h2>سوال‌های پرتکرار</h2></div>' +
      faqs.map(function (f, i) {
        return '<div class="kp-faq" data-faq="' + i + '"><button aria-expanded="false">' + clay('help') +
          esc(f.q) + CHEV + '</button><div class="ans">' + esc(f.a) + '</div></div>';
      }).join('') +
      '<div class="kp-sec"><h2>تماس با ما</h2></div>' +
      '<div class="kp-row"><span class="ic">' + clay('chat') + '</span>' +
        '<span class="meta"><b>پشتیبانی kiara</b><span>از ربات تلگرام کیارا پیام بده</span></span></div>' +
      '<div class="kp-btnrow">' +
        '<button class="kp-btn" data-chat>' + clay('chat') + 'گفتگو در تلگرام</button>' +
        '<button class="kp-btn alt" data-fb>' + clay('send') + 'ارسال بازخورد</button>' +
      '</div>' +
      '<div class="kp-ver">kiara · نسخه‌ی ' + esc(fa(currentVersion())) + ' — ساخته‌شده برای یادگیری شیرین‌تر</div>';
    wireTop(el);
    /* guide opens the first FAQ (was a «به‌زودی» toast); chat/feedback go
       to the real @kiaraENbot instead of claiming a fake registration */
    $('[data-guide]', el).addEventListener('click', function () {
      var first = $('[data-faq="0"]', el);
      if (!first) return;
      $$('[data-faq]', el).forEach(function (x) {
        x.classList.remove('open');
        $('button', x).setAttribute('aria-expanded', 'false');
      });
      first.classList.add('open');
      $('button', first).setAttribute('aria-expanded', 'true');
      first.scrollIntoView({behavior: 'smooth', block: 'center'});
    });
    function openBot() {
      /* window.open('_blank') is dead in the Android WebView (no window
         creation); the native bridge opens the real browser/Telegram */
      var url = 'https://t.me/kiaraENbot?start=support'; /* deep-link straight into bot support */
      if (window.KiaraNative && KiaraNative.openExternal) {
        try { KiaraNative.openExternal(url); return; } catch (e) {}
      }
      window.open(url, '_blank');
    }
    $('[data-chat]', el).addEventListener('click', openBot);
    $('[data-fb]', el).addEventListener('click', openBot);
    $$('[data-faq]', el).forEach(function (f) {
      $('button', f).addEventListener('click', function () {
        var was = f.classList.contains('open');
        $$('[data-faq]', el).forEach(function (x) {
          x.classList.remove('open');
          $('button', x).setAttribute('aria-expanded', 'false');
        });
        if (!was) {
          f.classList.add('open');
          $('button', f).setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  /* ── login / signup: mascot hero + overlapping sheet (form moved) ── */
  function buildAuth(id, o) {
    var el = overlay(id); if (!el) return;
    el.innerHTML =
      top(o.title, '', 'key') +
      '<section class="kp-hero kp-auth-hero">' +
        '<span class="kp-headwrap"><img class="khead" src="kiara-head.png" alt="کیارا" draggable="false"></span>' +
        '<div class="kp-auth-txt"><h2>' + esc(o.hello) + '</h2>' +
        '<p>' + esc(o.sub) + '</p></div></section>' +
      '<section class="kp-card kp-auth-sheet"><div data-form></div></section>' +
      /* no alt row when there is no alt action: reset rendered an
         invisible unlabeled focusable button that cancelled recovery */
      (o.altBtn ? '<div class="kp-auth-alt">' + esc(o.altText) +
        ' <button data-alt>' + esc(o.altBtn) + '</button></div>' : '') +
      '<div data-guest></div>';
    wireTop(el);
    var form = $('#scr-' + id + ' .kform');
    if (form) $('[data-form]', el).appendChild(form);
    if (form) form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
        e.preventDefault(); clickEl($('.kbtn', form));
      }
    });
    var guest = $('#scr-' + id + ' .kguest');
    if (guest) $('[data-guest]', el).appendChild(guest);
    var altB = $('[data-alt]', el);
    if (altB) altB.addEventListener('click', function () {
      clickEl(document.getElementById(o.altId));
    });
  }

  var BUILDERS = [
    buildLearn, buildQuiz, buildWords, buildColls, buildTopic, buildLevel,
    buildReview, buildProgress, buildAwards, buildProfile, buildEdit,
    buildGoal, buildRemind, buildSettings, buildHelp,
    function () { buildAuth('login', {title: 'ورود به کیارا', hello: 'خوش برگشتی!',
      sub: 'با حسابت ادامه بده تا پیشرفتت همیشه همراهت باشه',
      altText: 'حساب نداری؟', altBtn: 'بیا یه حساب بسازیم!', altId: 'k-go-signup'}); },
    function () { buildAuth('signup', {title: 'ساخت حساب کیارا', hello: 'سلام رفیق!',
      sub: 'چند ثانیه وقت بذار تا پیشرفتت روی همه‌ی گوشی‌هات بمونه',
      altText: 'قبلاً ثبت‌نام کردی؟', altBtn: 'ورود', altId: 'k-go-login'}); },
    function () { buildAuth('forgot', {title: 'بازیابی رمز', hello: 'رمزت رو دوباره بگیر',
      sub: 'ایمیلت رو بنویس؛ لینک بازیابی می‌فرستیم. لینک رو روی همین گوشی باز کن',
      altText: 'رمزت یادت اومد؟', altBtn: 'ورود', altId: 'k-forgot-login'}); },
    function () { buildAuth('reset', {title: 'رمز تازه', hello: 'یه رمز تازه بذار',
      sub: 'حداقل ۸ حرف؛ این بار یه جای امن نگهش دار',
      altText: '', altBtn: '', altId: 'k-rcancel'}); }
  ];
  /* builder/sync failures must surface in diag, never vanish: a silent
     catch here hid the empty درس‌به‌درس page until Mohammad found it.
     Deduped per message so the 800ms tick cannot flood the queue. */
  var diagSeen = {};
  function reportPageError(where, e) {
    var msg = String((e && e.message) || e || '').slice(0, 120);
    var key = where + '|' + msg;
    if (diagSeen[key]) return;
    diagSeen[key] = 1;
    if (window.KDiag) KDiag('page.error', false, where, {msg: msg});
  }
  function buildAll() {
    BUILDERS.forEach(function (b, i) {
      try { b(); } catch (e) { reportPageError('build' + i, e); }
    });
  }
  function sync() {
    if (window.__kiaraReadAloud) {
      var onScr = $('.scr.on');
      if (!onScr || onScr.id !== 'scr-topic') {
        window.__kiaraReadAloud = false;
        if (window.KL && KL.stopSay) KL.stopSay();
      }
    }
    var cur = $('.scr.on .kp');
    if (cur && cur._sync) {
      try { cur._sync(); }
      catch (e) { reportPageError('sync:' + (cur.getAttribute('data-kp') || '?'), e); }
    }
  }
  function start() {
    buildAll();
    sync();
    /* app built: fade the CSS loading splash (kiara-shell.css) */
    document.documentElement.classList.add('kready');
    setInterval(function () { buildAll(); sync(); }, 800);
    /* fill the newly shown page at once instead of up to 800ms later
       (empty shelf/days/bars flash on navigation) */
    document.addEventListener('click', function () {
      setTimeout(function () { buildAll(); sync(); }, 60);
    }, true);
    /* timer-driven prototype changes have no click to sync on: the quiz
       advancing to the next question / done screen and the flashcard
       auto-flip showed up to 800ms late (letter chips missing, stale
       question, meaning hidden). Observe exactly those nodes; sync's
       own letter insertion re-triggers once, then settles. */
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { sync(); });
      var qopts = document.getElementById('q-opts');
      if (qopts) mo.observe(qopts, {childList: true});
      ['q-done', 'l-done', 'l-fcard', 'r-fcard'].forEach(function (id) {
        var n = document.getElementById(id);
        if (n) mo.observe(n, {attributes: true, attributeFilter: ['class']});
      });
    }
    /* Every navigation entry point gets the same immediate sync. Wrapping
       only go() left openLevel/openTopic/startQuiz showing an empty hero
       until the 800ms interval caught up. */
    if (window.KIARA) {
      ['go', 'openLevel', 'openTopic', 'startQuiz'].forEach(function (name) {
        var orig = KIARA[name];
        if (typeof orig !== 'function' || orig._kpSync) return;
        KIARA[name] = function () {
          /* go() uses pushState (no hashchange), so close the body-level
             privacy/delete sheet here too or it covers the next screen */
          if (window.__kiaraCloseSheet) {
            try { window.__kiaraCloseSheet(); } catch (e) {}
          }
          var r = orig.apply(this, arguments);
          setTimeout(function () { buildAll(); sync(); }, 0);
          setTimeout(function () { buildAll(); sync(); }, 60);
          return r;
        };
        KIARA[name]._kpSync = true;
      });
    }
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start);
  else start();
  window.KiaraPages = {build: buildAll, sync: sync, resetWords: function () {
    var w = $('#scr-words .kp');
    if (w && w._resetLessons) w._resetLessons();
  }};
})();
