window.KIARA_ADS={yektanet:{enabled:false,publisherId:'',slotId:''}};
/* Adivery in-page banner (Mohammad 2026-12-30): five placeholder slots
   (.kiara-adslot) sit where he asked — home between the two cards and
   ادامه یادگیری, واژه‌ها above مجموعه‌های من, above هفت روز اخیر,
   من under ویرایش پروفایل, یادگیری between the جلد/یونیت pill and the
   card. Slots stay collapsed until native reports a loaded ad; then this
   reporter sends the visible slot's viewport rect to the native bridge,
   which overlays the one banner view exactly there. No bottom bar. */
(function () {
  var last = '';
  function report() {
    var bridge = window.KiaraNative;
    if (!bridge || !bridge.reportAdSlot) return;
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
    var key = pick ? [Math.round(pick.left), Math.round(pick.top),
      Math.round(pick.width), Math.round(pick.height)].join(',') : 'hide';
    if (key === last) return;
    last = key;
    try {
      if (pick) bridge.reportAdSlot(pick.left, pick.top, pick.width, pick.height);
      else bridge.reportAdSlot(-1, -1, 0, 0);
    } catch (e) {}
  }
  var queued = false;
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; report(); });
  }
  /* native calls this once the banner actually loads (no fill = slots
     stay collapsed, no empty gaps) */
  window.KiaraAdLoaded = function () {
    document.body.classList.add('kiara-ad-loaded');
    last = '';
    requestAnimationFrame(function(){requestAnimationFrame(report);});
  };
  document.addEventListener('scroll', report, true);
  window.addEventListener('resize', queue);
  if (window.MutationObserver) {
    new MutationObserver(queue).observe(document.body,
      { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  setInterval(report, 700);
  queue();
})();
