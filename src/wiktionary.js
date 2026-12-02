// Dictionary entries from Wiktionary, for when the AI can't (or needn't) write them: a learner
// who is signed out, out of their AI allowance, or on a server with no AI key still gets a real
// definition. Text is from Wiktionary (CC BY-SA 4.0); every entry carries `credit` so the app can
// show where it came from. Uses Wiktionary's public definition endpoint; nothing about the
// learner is sent, only the word. Never throws: `null` means Wiktionary has no French entry for
// it, `undefined` means it couldn't be reached (so callers don't give up on the word).

const BASE = 'https://en.wiktionary.org';
const UA = 'Parlons/1.0 (French learning app; dictionary lookups)';
const TIMEOUT_MS = 5000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…' };

// Wiktionary sends definitions as small HTML snippets: flatten to plain text.
export function plain(html) {
  return String(html ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const clip = (s, n = 140) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

const REGISTER = [
  [/\((?:very )?(?:informal|colloquial|familiar)[^)]*\)/i, 'casual'],
  [/\((?:slang|argot|verlan)[^)]*\)/i, 'slang'],
  [/\((?:vulgar|offensive)[^)]*\)/i, 'vulgar'],
  [/\((?:literary|poetic|archaic|dated|obsolete)[^)]*\)/i, 'literary'],
  [/\((?:formal)[^)]*\)/i, 'formal'],
];

// "third-person singular present indicative of manger": an inflected form, with its lemma.
const FORM = /^((?:[a-z-]+ ){0,8}(?:form|participle|plural|singular|feminine|masculine|indicative|subjunctive|imperative|conditional|infinitive|inflection|person)[a-z ,-]*?) of (?:the )?(\p{L}[\p{L}' -]*?)\s*\.?$/iu;

async function fetchJson(base, word, fetchFn) {
  try {
    const res = await fetchFn(`${base}/api/rest_v1/page/definition/${encodeURIComponent(word.replace(/ /g, '_'))}`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

// The French sections of the response: [{ pos, defs: [{ text, examples: [{ fr, en }] }] }].
function frenchSections(json) {
  const sections = Array.isArray(json?.fr) ? json.fr : [];
  return sections
    .map((s) => ({
      pos: plain(s.partOfSpeech).toLowerCase(),
      defs: (s.definitions || [])
        .map((d) => ({
          text: plain(d.definition),
          examples: [
            ...(d.parsedExamples || []).map((x) => ({ fr: plain(x.example), en: plain(x.translation) })),
            ...(d.parsedExamples?.length ? [] : (d.examples || []).map((x) => ({ fr: plain(x), en: '' }))),
          ].filter((x) => x.fr && x.fr.length <= 200),
        }))
        .filter((d) => d.text),
    }))
    .filter((s) => s.defs.length);
}

// One entry in the same shape the AI writes; null: no French entry; undefined: unreachable.
export async function wiktionaryEntry(word, { base = BASE, fetchFn = fetch, depth = 0 } = {}) {
  const json = await fetchJson(base, word, fetchFn);
  if (json === undefined) return undefined;
  const sections = frenchSections(json);
  if (!sections.length) return null;
  const first = sections[0];
  const lead = first.defs[0].text;

  // An inflected form: say which, and explain it through its dictionary form.
  const m = depth === 0 ? lead.match(FORM) : null;
  if (m) {
    const lemma = await wiktionaryEntry(m[2].trim(), { base, fetchFn, depth: 1 });
    if (lemma?.translations.length) {
      return { ...lemma, headword: m[2].trim(), pos: lemma.pos, form: clip(`${m[1].trim()} of ${m[2].trim()}`, 120), ipa: '', examples: lemma.examples };
    }
  }

  const translations = [];
  const examples = [];
  const pos = [];
  for (const s of sections.slice(0, 3)) {
    if (!pos.includes(s.pos)) pos.push(s.pos);
    for (const d of s.defs) {
      if (translations.length < 4) translations.push(clip(d.text.replace(/^\([^)]*\)\s*/, '') || d.text));
      for (const x of d.examples) if (examples.length < 2) examples.push(x);
    }
  }
  const register = REGISTER.find(([re]) => re.test(lead))?.[1] || '';
  return {
    headword: word,
    pos: pos.filter(Boolean).slice(0, 2).join(' / '),
    gender: '',
    ipa: '',
    translations: translations.filter(Boolean),
    form: m ? clip(lead, 120) : '',
    register,
    note: '',
    examples,
    related: [],
    credit: { name: 'Wiktionary', url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, '_'))}#French` },
  };
}
