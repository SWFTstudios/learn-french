// Parlons landing page: the playable 7-minute Sprint preview. No storage, no network.
(() => {
  const root = document.getElementById('lesson');
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const steps = [...root.querySelectorAll('.ls-step')];
  const bars = [...$('lsBars').children];
  const XP = [0, 10, 20, 30, 50];
  const ORDER = ['Je voudrais', 'une réservation', "s'il vous plaît"];
  let picked = [];

  function show(n) {
    steps.forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
    bars.forEach((b, i) => b.classList.toggle('on', i <= n));
    $('lsBars').setAttribute('aria-label', `Step ${n + 1} of ${steps.length}`);
    $('lsXp').textContent = XP[n];
    root.dataset.at = n;
  }

  function resetQuiz() {
    root.querySelectorAll('.ls-opt').forEach((o) => { o.classList.remove('good', 'bad'); });
    $('lsQuizFb').textContent = '';
    $('lsQuizFb').className = 'ls-fb';
    $('lsQuizNext').disabled = true;
  }

  function resetBuild() {
    picked = [];
    $('lsLine').textContent = 'Tap the pieces below…';
    $('lsLine').classList.remove('filled');
    root.querySelectorAll('.ls-chip').forEach((c) => { c.disabled = false; });
    $('lsBuildFb').textContent = '';
    $('lsBuildFb').className = 'ls-fb';
    $('lsBuildNext').disabled = true;
  }

  root.addEventListener('click', (e) => {
    const next = e.target.closest('[data-next]');
    if (next && !next.disabled) { show(Number(root.dataset.at) + 1); return; }

    const opt = e.target.closest('.ls-opt');
    if (opt) {
      resetQuiz();
      const good = opt.dataset.opt === 'good';
      opt.classList.add(good ? 'good' : 'bad');
      const fb = $('lsQuizFb');
      fb.className = `ls-fb ${good ? 'ok' : 'no'}`;
      fb.textContent = good
        ? 'Exactement. You just used a word nobody taught you. That is the pattern.'
        : 'Not quite. Look for the -tion ending, and remember it takes “une”.';
      $('lsQuizNext').disabled = !good;
      return;
    }

    const chip = e.target.closest('.ls-chip');
    if (chip && !chip.disabled) {
      chip.disabled = true;
      picked.push(chip.textContent.trim());
      const line = $('lsLine');
      line.classList.add('filled');
      line.textContent = picked.join(' ') + (picked.length === ORDER.length ? '.' : '');
      if (picked.length === ORDER.length) {
        const right = picked.every((w, i) => w === ORDER[i]);
        const fb = $('lsBuildFb');
        fb.className = `ls-fb ${right ? 'ok' : 'no'}`;
        fb.textContent = right ? 'Parfait. Two patterns, one real sentence.' : 'Pas tout à fait. Start with what you would like.';
        $('lsBuildNext').disabled = !right;
      }
      return;
    }

    if (e.target.closest('#lsClear')) { resetBuild(); return; }
    if (e.target.closest('#lsAgain')) { resetQuiz(); resetBuild(); show(0); }
  });

  show(0);
})();
