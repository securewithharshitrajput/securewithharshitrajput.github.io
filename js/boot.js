/* Runs first, before the page paints. Kept external so the CSP needs no 'unsafe-inline'. */
(function () {
  var root = document.documentElement;

  // Clickjacking guard (OWASP A05): GitHub Pages cannot send X-Frame-Options or a
  // frame-ancestors header, so the page refuses to show itself inside someone else's frame.
  if (window.top !== window.self) {
    root.style.display = 'none';
    return;
  }

  root.classList.add('js');

  // Safety net: if the UI script never starts, show the page without effects.
  setTimeout(function () {
    if (!window.__uiReady) {
      root.classList.remove('js');
      var l = document.getElementById('loader');
      if (l) l.remove();
    }
  }, 6000);

  // Caching: a service worker makes repeat visits fast and the site readable offline.
  // Only on HTTPS (the live site); add ?sw to a local URL to test it.
  var wantSW = location.protocol === 'https:' || /[?&]sw\b/.test(location.search);
  if ('serviceWorker' in navigator && wantSW) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }
})();
