// Applies the saved theme (Settings → Appearance) and colorway before the first paint, so
// there's no flash. A separate file because the Content-Security-Policy blocks inline scripts.
try {
  var st = (JSON.parse(localStorage.getItem('learn-french:v1')) || {}).settings || {};
  var t = st.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  if (st.lava === false) document.documentElement.dataset.still = '';
  // The colorway's colours, as colorways.js last applied them (light and dark).
  var cw = JSON.parse(localStorage.getItem('parlons:colorway'));
  if (cw && cw.light && cw.dark) {
    var dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    var vars = dark ? cw.dark : cw.light;
    if (/^(sheen|flash|shimmer)$/.test(cw.fx || '')) document.documentElement.dataset.fx = cw.fx;
    for (var k in vars) if (/^--[a-z0-9-]+$/.test(k)) document.documentElement.style.setProperty(k, String(vars[k]));
  }
} catch (e) {}
