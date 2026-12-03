// Forgiving answer checking for typed French: accents, capitals, punctuation,
// "…" and "(e)" endings don't count against you, and small typos are accepted.

export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

// "Je suis soulagé(e)." → ["Je suis soulagé.", "Je suis soulagée."]; "Bah… / Ben…" → both.
export function variants(fr) {
  const out = new Set();
  for (const alt of String(fr).split(/\s+\/\s+/)) {
    const parts = [alt];
    const withParens = parts.flatMap((p) => (/\((e|s|es)\)/.test(p) ? [p.replace(/\((e|s|es)\)/g, ''), p.replace(/\(([a-z]+)\)/g, '$1')] : [p]));
    // "(qqn)", "(de…)", "(un sujet)" are optional complements.
    for (const p of withParens) {
      out.add(p.replace(/\s*\([^)]*\)/g, ''));
      out.add(p.replace(/[()]/g, ''));
    }
  }
  return [...out].map((s) => s.trim()).filter(Boolean);
}

// The right words in the wrong order ("vas y" for "y va") is a grammar mistake, not a
// slip of the fingers. Takes two normalized strings.
export function reordered(got, want) {
  const g = got.split(' ');
  const w = want.split(' ');
  if (g.length !== w.length) return false;
  const near = (a, b) => a === b || (Math.min(a.length, b.length) > 1 && levenshtein(a, b) <= 1);
  if (g.every((x, i) => near(x, w[i]))) return false;
  const left = [...w];
  const rest = g.filter((x) => {
    const i = left.indexOf(x);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
  return rest.every((x) => {
    const i = left.findIndex((y) => near(x, y));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}

// Returns 'correct', 'typo' (close enough: counted right, spelling shown) or 'wrong'.
export function checkTyped(input, accepted) {
  const got = normalize(input);
  if (!got) return 'wrong';
  const wants = accepted.flatMap(variants).map(normalize);
  if (wants.includes(got)) return 'correct';
  for (const want of wants) {
    const allowed = want.length >= 4 ? Math.max(1, Math.floor(want.length / 7)) : 0;
    if (levenshtein(got, want) <= allowed && !reordered(got, want)) return 'typo';
  }
  return 'wrong';
}

// The core of a phrase for finding it inside an example: "Ça te dirait de… ?" → "Ça te dirait de".
export function core(fr) {
  return String(fr)
    .split(/\s+\/\s+/)[0]
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^[…\s,.]+/, '')
    .replace(/[\s…,.!?:;]+$/g, '')
    .trim();
}

// 0–1: how close a spoken or typed attempt is to the model sentence.
export function similarity(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  return Math.max(0, 1 - levenshtein(x, y) / Math.max(x.length, y.length));
}
