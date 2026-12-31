window.KIARA_ADS={yektanet:{enabled:false,publisherId:'',slotId:''}};
/* Adivery in-page banner (Mohammad 2026-12-30): five placeholder slots
   (.kiara-adslot) sit where he asked — home between the two cards and
   ادامه یادگیری, واژه‌ها above مجموعه‌های من, above هفت روز اخیر,
   من under ویرایش پروفایل, یادگیری between the جلد/یونیت pill and the
   card. Slots stay collapsed until native reports a loaded ad; then this
   reporter sends the visible slot's viewport rect to the native bridge,
   which overlays the one banner view exactly there. No bottom bar.

   Scrolling: a native view over the WebView can never move in the same
   frame as the page, so it visibly swam against its slot. It is now
   hidden while its slot moves and shown once the slot has been still for
   a few frames, so it only ever appears fixed in place. */
(function () {
  var sent = '', prev = '', stillFrames = 0;
  var HIDE = '-1,-1,0,0';
  /* true only when nothing (dialog, sheet, nav, overlay) is on top */
  function uncovered(slot, r) {
    if (!document.elementFromPoint) return true;
    var pts = [[r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 6, r.top + 6], [r.right - 6, r.top + 6],
      [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]];
    for (var i = 0; i < pts.length; i++) {
      var hit = document.elementFromPoint(pts[i][0], pts[i][1]);
      if (hit !== slot && !(hit && slot.contains(hit))) return false;
    }
    return true;
  }
  function find() {
    if (!document.body.classList.contains('kiara-ad-loaded')) return HIDE;
    if (document.querySelector('.kp-sheet.on, .modal.on')) return HIDE;
    var slots = document.querySelectorAll('.kiara-adslot');
    for (var i = 0; i < slots.length; i++) {
      var r = slots[i].getBoundingClientRect();
      if (r.height > 0 && r.width > 0 && r.top >= 8 && r.left >= 0 &&
          r.bottom <= window.innerHeight && r.right <= window.innerWidth &&
          uncovered(slots[i], r))
        return [r.left, r.top, r.width, r.height].join(',');
    }
    return HIDE;
  }
  function send(v) {
    var bridge = window.KiaraNative;
    if (!bridge || !bridge.reportAdSlot || v === sent) return;
    sent = v;
    var p = v.split(',').map(Number);
    try { bridge.reportAdSlot(p[0], p[1], p[2], p[3]); } catch (e) {}
  }
  var tracking = false;
  function track() {
    var now = find();
    if (now === prev) stillFrames++; else { stillFrames = 0; prev = now; }
    if (now !== sent && now !== HIDE && stillFrames < 8) send(HIDE);
    else send(now);
    if (stillFrames < 12) requestAnimationFrame(track);
    else tracking = false;
  }
  function startTrack() {
    if (tracking) return;
    tracking = true;
    stillFrames = 0;
    requestAnimationFrame(track);
  }
  function onScroll() {
    send(HIDE);
    prev = '';
    stillFrames = 0;
    startTrack();
  }
  /* native calls this once the banner actually loads (no fill = slots
     stay collapsed, no empty gaps) */
  window.KiaraAdLoaded = function () {
    document.body.classList.add('kiara-ad-loaded');
    sent = '';
    startTrack();
  };
  /* After login/logout/account-switch the page reloads and loses
     body.kiara-ad-loaded while the native banner stays loaded, so
     onAdLoaded never re-fires and ads vanished until app restart
     (Mohammad 2026-12-30). Ask native to re-announce/reload on every
     page show and return to foreground; native throttles reloads. */
  function refreshAds() {
    var bridge = window.KiaraNative;
    if (bridge && bridge.refreshAds) {
      try { bridge.refreshAds(); } catch (e) {}
    }
    sent = '';
    startTrack();
  }
  window.KiaraAdsRefresh = refreshAds;
  window.addEventListener('pageshow', refreshAds);
  window.addEventListener('focus', refreshAds);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshAds();
  });
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', startTrack);
  if (window.MutationObserver) {
    new MutationObserver(startTrack).observe(document.body,
      { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  setInterval(startTrack, 700);
  startTrack();
})();
