// Sends a first-time visitor on the bare home page to the landing page at /welcome/.
// Anyone with saved progress, any #/ route, the installed app and offline visits go straight to the app.
// A separate file because the Content-Security-Policy blocks inline scripts.
try {
  var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (location.pathname === '/' && !location.hash && !location.search && !standalone && navigator.onLine !== false
      && !localStorage.getItem('learn-french:v1')) {
    location.replace('/welcome/');
  }
} catch (e) {}
