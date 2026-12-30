window.KIARA_ADS={yektanet:{enabled:false,publisherId:'',slotId:''}};
/* Adivery in-page banner (Mohammad 2026-12-30): five placeholder slots
   (.kiara-adslot) sit where he asked — home between the two cards and
   ادامه یادگیری, واژه‌ها above مجموعه‌های من, above هفت روز اخیر,
   من under ویرایش پروفایل, یادگیری between the جلد/یونیت pill and the
   card. Slots stay collapsed until native reports a loaded ad; then this
   reporter sends the visible slot's viewport rect to the native bridge,
   which overlays the one banner view exactly there. No bottom bar.

   Scroll tracking (v0.10.28): scroll events alone lag the compositor by
   a frame or two, so the overlay visibly floated/jumped while scrolling
   (Mohammad's phone). Instead, while anything is moving we run a
   requestAnimationFrame loop: rAF fires in step with the frame being
   drawn, so the rect read there is that frame's true slot position.
   The loop stops after a few stable frames. Positions are sent as
   unrounded floats (rounding made the banner step in whole pixels). */
(function () {
  var lastX = -9999, lastY = -9999, lastW = -1, lastH = -1;
  function report() {
    var bridge = window.KiaraNative;
    if (!bridge || !bridge.reportAdSlot) return false;
    var pick = null;
    /* a sheet/modal over the page must not have the banner floating on it */
    var sheet = document.querySelector('.kp-sheet.on, .modal.on');
    if (!sheet && document.body.classList.contains('kiara-ad-loaded')) {
      var slots = document.querySelectorAll('.kiara-adslot');
      for (var i = 0; i < slots.length; i++) {
        var r = slots[i].getBoundingClientRect();
        /* fully inside the viewport and clear of the bottom nav */
        if (r.height > 0 && r.width > 0 && r.top >= 8 &&
            r.bottom <= window.innerHeight - 76 && r.left >= 0 &&
            r.right <= window.innerWidth) { pick = r; break; }
      }
    }
    var x = pick ? pick.left : -1, y = pick ? pick.top : -1;
    var w = pick ? pick.width : 0, h = pick ? pick.height : 0;
    if (Math.abs(x - lastX) < 0.02 && Math.abs(y - lastY) < 0.02 &&
        w === lastW && h === lastH) return false;
    lastX = x; lastY = y; lastW = w; lastH = h;
    try { bridge.reportAdSlot(x, y, w, h); } catch (e) {}
    return true;
  }
  var tracking = false, stableFrames = 0;
  function track() {
    if (report()) stableFrames = 0; else stableFrames++;
    if (stableFrames < 10) requestAnimationFrame(track);
    else tracking = false;
  }
  function startTrack() {
    stableFrames = 0;
    if (tracking) return;
    tracking = true;
    requestAnimationFrame(track);
  }
  /* native calls this once the banner actually loads (no fill = slots
     stay collapsed, no empty gaps) */
  window.KiaraAdLoaded = function () {
    document.body.classList.add('kiara-ad-loaded');
    lastX = -9999;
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
    lastX = -9999;
    startTrack();
  }
  window.KiaraAdsRefresh = refreshAds;
  window.addEventListener('pageshow', refreshAds);
  window.addEventListener('focus', refreshAds);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshAds();
  });
  document.addEventListener('scroll', startTrack, true);
  window.addEventListener('resize', startTrack);
  if (window.MutationObserver) {
    new MutationObserver(startTrack).observe(document.body,
      { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  setInterval(startTrack, 700);
  startTrack();
})();
