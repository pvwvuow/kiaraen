/* kiara shell: scale the fixed 390x843 design to the real screen.
   Portrait phones are narrower than the design's aspect. We allow at most
   ~1% total horizontal crop (factor 1.01; refined scale, less edge crop) so edge icons and
   cards are never sliced; any leftover height is split evenly above/below
   the stage (vertically centred) instead of cropping more. Landscape keeps
   the width-fill letterbox. The status-bar inset still pushes the stage
   down when the real bar is taller than the design's 44px status row. */
(function () {
  var W = 390, H = 843, lastW = 0, lastH = 0;
  function fitFor(w, h) {
    var portrait = w <= h;
    return portrait ? Math.min(h / H, (w / W) * 1.01) : Math.min(w / W, h / H);
  }
  function fit() {
    var w = window.innerWidth, h = window.innerHeight;
    if (!w || !h) return;
    var de = document.documentElement;
    var top = window.__kiaraInsetTop || 0;
    var s0 = fitFor(w, h);
    var extra = Math.max(0, top - 44 * s0);
    var s = fitFor(w, h - extra);
    var leftover = Math.max(0, (h - extra) - H * s);
    de.style.setProperty('--ks', String(s));
    de.style.setProperty('--kt', (extra + leftover / 2) + 'px');
  }
  function onResize() {
    var w = window.innerWidth, h = window.innerHeight;
    // the keyboard only makes the window shorter: keep the scale so the screen doesn't jump.
    // Still record the shrunken height: if the window then grows back to
    // less than the pre-keyboard height (browser chrome returned), that
    // growth must refit — comparing against the stale tall height kept
    // the old scale and cropped the stage until the width changed.
    if (w === lastW && h < lastH) { lastH = h; return; }
    lastW = w; lastH = h;
    fit();
  }
  window.kiaraSetInsetTop = function (px) { window.__kiaraInsetTop = +px || 0; lastW = 0; onResize(); };
  window.addEventListener('resize', onResize);
  onResize();
})();
