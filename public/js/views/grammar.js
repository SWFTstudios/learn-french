// Library → How French works: the shelf (four groups), a group's list, and one page
// per tense, contrast, irregular verb or word pattern. Tables come from the engine.

import { GRAMMAR, GRAMMAR_BY_ID, GRAMMAR_GROUPS, GRAMMAR_GROUP_BY_ID, FAMILY_EN } from '../data/grammar.js';
import { conjugate, table, imperative, stems, DRILL_TENSES, PERSONS, TENSES } from '../conjugate.js';
import { TRACKS } from '../content.js';
import { state } from '../store.js';
import { esc, fr, icon, playBtn, plural } from '../ui.js';

// French text, marked as French for screen readers and speech.
const F = (s) => `<span lang="fr">${fr(s)}</span>`;
const say = (s) => `${F(s)} ${playBtn(s)}`;
// "drop -ons" must not wrap after the hyphen: use a non-breaking hyphen before endings.
const nb = (s) => esc(s).replace(/(^|[\s(,/])-(?=\p{L})/gu, '$1\u2011');
const back = (href, label) => `<a href="${href}" class="back">${icon('back')}${esc(label)}</a>`;
const setTitle = (t) => () => setTimeout(() => (document.title = `${t} · Parlons`));

const itemsOf = (group) => GRAMMAR.filter((g) => g.group === group);
const drillBtn = (d) => (d ? `<div class="gm-drill"><a class="btn go big" href="#/practice/go?track=${esc(d.track)}">${icon('go')}${esc(d.label || 'Drill this')}</a></div>` : '');

// --- The shelf --------------------------------------------------------------------------------

export function renderGrammar(head) {
  const conj = TRACKS.filter((t) => t.group === 'Conjugation' && !t.hidden);
  const next = conj.find((t) => t.ids.some((id) => !state.cards[id])) || conj[0];
  const learned = conj.reduce((n, t) => n + t.ids.filter((id) => state.cards[id]?.reps > 0).length, 0);
  const html = `
  ${head}
  <p class="lede">The patterns under the phrases: how each tense is built, where the choice changes the meaning, the verbs that break the rules, and how words are made.</p>
  <div class="shelves gm-groups">
    ${GRAMMAR_GROUPS.map((g) => `<a href="#/grammar/${g.id}" class="shelf glow-${g.glow}"><span class="shelf-ic">${icon(g.icon)}</span><span><strong>${esc(g.title)}</strong><span>${esc(g.line)}</span></span></a>`).join('')}
  </div>
  <a class="row-card glow-teal gm-drill-card" href="#/practice/go?track=${esc(next.id)}">
    <span><strong>Conjugation drill</strong><span>${esc(next.name)} next · ${learned ? `${learned} forms learned` : 'pick the form, then type it'}</span></span>${icon('next', 'chev')}
  </a>`;
  return { html };
}

// --- A group, or one page ---------------------------------------------------------------------

export function renderGrammarPage(id) {
  if (GRAMMAR_GROUP_BY_ID.has(id)) return groupPage(GRAMMAR_GROUP_BY_ID.get(id));
  const g = GRAMMAR_BY_ID.get(id);
  if (!g) return { html: '' };
  const group = GRAMMAR_GROUP_BY_ID.get(g.group);
  const top = back(`#/grammar/${group.id}`, group.title);
  const body = { tenses: tensePage, contrasts: contrastPage, verbs: verbPage, words: wordsPage }[g.group](g);
  return { html: `${top}${body}`, bind: setTitle(g.title) };
}

function groupPage(group) {
  const items = itemsOf(group.id);
  const card = (g) =>
    `<a class="row-card glow-${group.glow}" href="#/grammar/${g.id}"><span><strong${g.group === 'verbs' || g.group === 'tenses' ? ' lang="fr"' : ''}>${esc(g.title)}</strong><span>${esc(g.line)}</span></span>${icon('next', 'chev')}</a>`;
  return {
    html: `
    ${back('#/library/grammar', 'How French works')}
    <header class="page-head"><h1>${esc(group.title)}</h1><p class="lede">${esc(group.line)} · ${plural(items.length, 'page')}</p></header>
    <div class="gm-list${group.id === 'verbs' ? ' gm-verbs' : ''}">${items.map(card).join('')}</div>`,
    bind: setTitle(group.title),
  };
}

// --- Pieces --------------------------------------------------------------------------------------

const head = (g, lede) => `<header class="page-head"><h1${g.group === 'tenses' || g.group === 'verbs' ? ' lang="fr"' : ''}>${esc(g.title)}</h1><p class="lede">${esc(lede)}</p></header>`;

const examplesHtml = (list, title = 'Examples') =>
  list?.length
    ? `<h2 class="section-title">${esc(title)}</h2><ul class="phrases gm-examples">${list
        .map((e) => `<li class="phrase"><div class="phrase-main"><div class="phrase-text"><div class="phrase-fr">${F(e.fr)}</div><div class="phrase-en">${esc(e.en)}</div></div><div class="phrase-tools">${playBtn(e.fr)}</div></div></li>`)
        .join('')}</ul>`
    : '';

const trapHtml = (t, label = 'Watch out', cls = '') => (t ? `<p class="note gm-trap${cls}"><strong>${esc(label)}.</strong> ${nb(t)}</p>` : '');

// One tense of one verb: six rows with a play button each.
function conjTable(verb, tense, caption = `${verb}`) {
  const rows = tense === 'imperatif' ? imperativeRows(verb) : table(verb, tense);
  return `<figure class="gm-conj"><figcaption lang="fr">${esc(caption)}</figcaption><table class="compare"><tbody>${rows
    .map((f) => `<tr><td>${say(f)}</td></tr>`)
    .join('')}</tbody></table></figure>`;
}
const imperativeRows = (verb) => {
  const [tu, nous, vous] = imperative(verb);
  return [`${tu} !`, `${nous} !`, `${vous} !`];
};

// --- Tenses -------------------------------------------------------------------------------------

function tensePage(g) {
  return `
  ${head(g, g.use)}
  <section class="glass gm-card">
    <h2 class="gm-h">How it’s built</h2>
    <p>${nb(g.build)}</p>
    <table class="compare gm-endings"><tbody>${g.endings.map(([k, v]) => `<tr><th scope="row">${nb(k)}</th><td lang="fr">${nb(v)}</td></tr>`).join('')}</tbody></table>
  </section>
  <h2 class="section-title">The pattern in full</h2>
  <div class="gm-tables">${g.models.map((v) => conjTable(v, g.tense)).join('')}</div>
  ${g.tense === 'passe-compose' || g.tense === 'plus-que-parfait' || g.tense === 'conditionnel-passe' ? `<p class="hint">With être, the participle agrees: (e) feminine, (s) plural. <a class="link" href="#/grammar/etre-vs-avoir">Être or avoir?</a></p>` : ''}
  <h2 class="section-title">Signal words</h2>
  <div class="gm-chips">${g.signals.map((s) => `<span class="chip" lang="fr">${esc(s)}</span>`).join('')}</div>
  ${examplesHtml(g.examples)}
  ${trapHtml(g.trap)}
  ${drillBtn(g.drill)}`;
}

// --- Contrasts ----------------------------------------------------------------------------------

function contrastPage(g) {
  const half = (x, i) => `<div class="gm-half gm-half-${i}"><span class="gm-half-k">${esc(g.heads[i])}</span><div class="gm-half-fr">${say(x.fr)}</div><span class="gm-half-en">${esc(x.en)}</span></div>`;
  const pairs = g.pairs?.length
    ? `<h2 class="section-title">Side by side</h2>
      <div class="gm-pairs">${g.pairs.map(([a, b]) => `<div class="glass gm-pair">${half(a, 0)}${half(b, 1)}</div>`).join('')}</div>`
    : '';
  const etre = g.etre
    ? `<h2 class="section-title">The house of être</h2>
      <p class="muted">DR MRS VANDERTRAMP: each letter starts one verb. Their compounds (revenir, devenir, rentrer) join them.</p>
      <div class="gm-etre">${g.etre.map(([v, pp]) => `<span class="gm-etre-v" lang="fr"><b>${esc(v[0].toUpperCase())}</b>${esc(v.slice(1))}<small>${esc(pp)}</small></span>`).join('')}</div>`
    : '';
  const triggers = g.triggers
    ? `<h2 class="section-title">Common triggers</h2>
      <div class="gm-triggers">${g.triggers
        .map((t) => `<div class="glass gm-trig"><div class="gm-trig-top"><strong lang="fr">${esc(t.t)}</strong><span class="pill gm-mood ${t.mood}">${t.mood === 'subj' ? 'subjonctif' : 'indicatif'}</span></div><div class="gm-half-fr">${say(t.fr)}</div><span class="gm-half-en">${esc(t.en)}</span></div>`)
        .join('')}</div>`
    : '';
  return `
  ${head(g, g.line)}
  <section class="glass gm-card"><h2 class="gm-h">The rule</h2><p>${nb(g.rule)}</p></section>
  ${pairs}
  ${etre}
  ${triggers}
  ${examplesHtml(g.examples, 'In context')}
  ${trapHtml(g.trap)}
  ${drillBtn(g.drill)}`;
}

// --- Irregular verbs ------------------------------------------------------------------------------

function verbPage(g) {
  const v = g.verb;
  const s = stems(v);
  const tiles = [
    ['Futur & conditionnel', `${s.fut}-`, `${conjugate(v, 'futur', 0)} · ${conjugate(v, 'conditionnel', 0)}`],
    ['Passé composé', `${s.aux} + ${s.pp}`, conjugate(v, 'passe-compose', 0)],
    ['Imparfait', `${s.imp}-`, conjugate(v, 'imparfait', 0)],
    s.subj.startsWith('que') ? ['Subjonctif (irregular)', conjugate(v, 'subjonctif', 0), conjugate(v, 'subjonctif', 3)] : ['Subjonctif', s.subj, `${conjugate(v, 'subjonctif', 0)} · ${conjugate(v, 'subjonctif', 3)}`],
  ];
  const all = `<div class="gm-scroll gm-all"><table class="compare"><thead><tr>${DRILL_TENSES.map((t) => `<th>${esc(TENSES[t].short)}</th>`).join('')}</tr></thead><tbody>${PERSONS.map(
    (_, i) => `<tr>${DRILL_TENSES.map((t) => `<td>${F(conjugate(v, t, i))}</td>`).join('')}</tr>`,
  ).join('')}</tbody></table></div>`;
  const family = g.family?.length
    ? `<h2 class="section-title">Same pattern</h2>
      <ul class="phrases gm-family">${g.family
        .map((f) => {
          const fs = stems(f);
          return `<li class="phrase"><div class="phrase-main"><div class="phrase-text"><div class="phrase-fr">${F(`${conjugate(f, 'present', 0)} · ${conjugate(f, 'present', 5)}`)}</div><div class="phrase-en"><span lang="fr">${esc(f)}</span> · ${esc(FAMILY_EN[f] || '')} · ${esc(`${fs.aux} + ${fs.pp}`)}</div></div><div class="phrase-tools">${playBtn(conjugate(f, 'present', 0))}</div></div></li>`;
        })
        .join('')}</ul>`
    : '';
  return `
  ${head(g, g.en)}
  <div class="gm-tables gm-verb-top">
    ${conjTable(v, 'present', 'présent')}
    <div class="gm-stems">${tiles.map(([k, stem, ex]) => `<div class="glass gm-stem"><span class="gm-stem-k">${esc(k)}</span><strong lang="fr">${esc(stem)}</strong><span>${F(ex)}</span></div>`).join('')}</div>
  </div>
  ${trapHtml(g.note, 'Good to know', ' gm-tip')}
  ${examplesHtml(g.examples, 'In context')}
  <h2 class="section-title">All six tenses</h2>
  ${all}
  ${family}
  ${drillBtn(g.drill)}`;
}

// "un/une artiste" → "un artiste", "l'erreur (f)" → "l'erreur": what the voice should read.
const spoken = (f) => f.replace(/ \((f|m)\)$/, '').replace(/^un\/une /, 'un ');

// --- Word patterns ----------------------------------------------------------------------------------

function wordsPage(g) {
  let body = '';
  if (g.endings) {
    body = `<div class="gm-patterns">${g.endings
      .map(
        (e) => `<article class="glass gm-pattern">
        <div class="gm-swap"><span>${esc(e.en)}</span><span class="dec-arrow">→</span><strong lang="fr">${esc(e.fr)}</strong>${e.g ? `<span class="pill gm-g ${e.g}">${e.g === 'f' ? 'feminine' : 'masculine'}</span>` : ''}</div>
        <ul class="gm-pairs-list">${e.pairs.map(([en, f]) => `<li><span>${esc(en)}</span><span class="dec-arrow">→</span>${F(f)} ${playBtn(spoken(f))}</li>`).join('')}</ul>
        <p class="note">${esc(e.warn)}</p>
      </article>`,
      )
      .join('')}</div>`;
  } else if (g.fem) {
    const rows = (list) =>
      `<div class="gm-scroll"><table class="compare gm-gender"><thead><tr><th>Ending</th><th>Examples</th><th>Exceptions</th></tr></thead><tbody>${list
        .map((r) => `<tr><td><strong lang="fr">${esc(r.end)}</strong></td><td>${r.ex.map((x) => say(x)).join('<br>')}</td><td class="w">${r.except.length ? r.except.map((x) => F(x)).join(', ') : '—'}</td></tr>`)
        .join('')}</tbody></table></div>`;
    body = `<h2 class="section-title">Usually feminine</h2>${rows(g.fem)}<h2 class="section-title">Usually masculine</h2>${rows(g.masc)}`;
  } else if (g.prefixes) {
    const affixes = (list) =>
      `<div class="gm-patterns">${list
        .map(
          (a) => `<article class="glass gm-pattern">
          <div class="gm-swap"><strong lang="fr">${esc(a.affix)}</strong><span class="muted">${esc(a.means)}</span></div>
          <ul class="gm-pairs-list">${a.pairs.map(([b, d, en]) => `<li><span lang="fr">${esc(b)}</span><span class="dec-arrow">→</span>${say(d)}<span class="muted gm-en">${esc(en)}</span></li>`).join('')}</ul>
        </article>`,
        )
        .join('')}</div>`;
    body = `<h2 class="section-title">Prefixes</h2>${affixes(g.prefixes)}<h2 class="section-title">Suffixes</h2>${affixes(g.suffixes)}
      <h2 class="section-title">One root, many words</h2>
      ${g.roots.map((r) => `<section class="glass gm-card"><h3 class="gm-h" lang="fr">${esc(r.root)}</h3><div class="gm-chips">${r.words.map((w) => `<span class="chip" lang="fr">${esc(w)}</span>`).join('')}</div><p class="muted">${esc(r.note)}</p></section>`).join('')}`;
  }
  return `
  ${head(g, g.line)}
  <section class="glass gm-card"><p>${nb(g.rule)}</p></section>
  ${body}
  ${examplesHtml(g.examples, 'In context')}
  ${trapHtml(g.trap)}`;
}
