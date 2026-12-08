// Fixes taps landing in the wrong place after the phone rotates.
// iOS can leave the page scrolled or zoomed after landscape → portrait,
// so buttons are drawn in one place but hit-tested in another.
(function () {
  var meta = document.querySelector('meta[name="viewport"]');
  var base = meta ? meta.getAttribute('content') : '';
  function locked() {
    var b = document.body, h = document.documentElement;
    return !!b && (getComputedStyle(b).overflow === 'hidden' || getComputedStyle(h).overflow === 'hidden');
  }
  function snap() {
    if (!locked()) return; // pages that scroll normally keep their position
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    var se = document.scrollingElement || document.documentElement;
    if (se.scrollTop) se.scrollTop = 0;
    if (document.body && document.body.scrollTop) document.body.scrollTop = 0;
  }
  function resetZoom() {
    if (!meta) return;
    var vv = window.visualViewport;
    if (vv && Math.abs(vv.scale - 1) < 0.01 && !vv.offsetTop && !vv.offsetLeft) return;
    // re-applying the viewport tag makes iOS drop the leftover zoom
    meta.setAttribute('content', base.replace(/maximum-scale=[^,]*,?\s*/g, '') + ', maximum-scale=1');
    setTimeout(function () { meta.setAttribute('content', base); }, 50);
  }
  function fix() {
    snap(); resetZoom();
    [60, 250, 600, 1200].forEach(function (t) { setTimeout(snap, t); });
  }
  window.addEventListener('orientationchange', fix);
  if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', fix);
  var lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    var w = window.innerWidth, h = window.innerHeight;
    if ((w > h) !== (lastW > lastH)) fix(); else snap();
    lastW = w; lastH = h;
  });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', snap);
  window.addEventListener('pageshow', snap);
})();
