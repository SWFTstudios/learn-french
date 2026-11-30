// Applies the saved theme (Settings → Appearance) before the first paint, so there's no flash.
// A separate file because the Content-Security-Policy blocks inline scripts.
try {
  var t = ((JSON.parse(localStorage.getItem('learn-french:v1')) || {}).settings || {}).theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) {}
