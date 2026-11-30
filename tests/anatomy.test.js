import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, annotate, verbSignal } from '../public/js/anatomy.js';
import { FRAMES, frameSentence } from '../public/js/data/frames.js';
import { ITEMS } from '../public/js/content.js';
import { pickType, makeQuestion } from '../public/js/session.js';

const marks = (t) => {
  const { structure, signal } = analyse(t);
  return [...structure, ...signal].map((m) => `${m.kind}${m.verb ? ':' + m.verb : ''}:${t.slice(m.start, m.end)}`);
};

test('a frame and its slot are found, and the slot stops at the clause', () => {
  const m = marks('Ça te dit de prendre un verre après le boulot ?');
  assert.ok(m.includes('frame:Ça te dit de'));
  assert.ok(m.includes('slot:prendre un verre après le boulot'));
  assert.ok(m.includes('slang:boulot'));
  assert.ok(marks("En fait, je voulais t'appeler hier, mais j'ai oublié.").includes("slot:t'appeler hier"));
});

test('elided frames are matched too', () => {
  assert.ok(marks("Ça te dit d'aller au ciné ?").includes("frame:Ça te dit d'"));
  assert.ok(marks('Il faut que tu viennes.').includes('frame:Il faut que'));
  assert.ok(marks('Il faut que tu viennes.').includes('slot:tu viennes'));
  // A whole library phrase is matched as one chunk.
  assert.ok(marks("Il faut que j'y aille.").includes("frame:Il faut que j'y aille"));
});

test('verb forms that change the meaning are marked', () => {
  const m = marks("Je voulais t'appeler, j'ai oublié. Je pourrais passer ? Je vais y réfléchir.");
  assert.ok(m.includes('verb:imp:voulais'));
  assert.ok(m.includes("verb:pc:j'ai oublié"));
  assert.ok(m.includes('verb:cond:pourrais'));
  assert.ok(m.some((x) => x.startsWith('verb:fp:Je vais y réfléchir')));
});

test('common look-alikes are not mistaken for verb forms', () => {
  for (const w of ['mais', 'jamais', 'français', 'fait', 'vrais', 'frais', 'connais', 'palais']) assert.equal(verbSignal(w), null, w);
  assert.equal(verbSignal('parlerait'), 'cond');
  assert.equal(verbSignal("j'étais"), 'imp');
  assert.ok(!marks('Je suis désolé.').some((x) => x.startsWith('verb:pc')));
});

test('spoken shortcuts: t\'as, y a (but not il y a) and a dropped ne', () => {
  assert.ok(marks("T'as vu ? Y a du monde.").includes("spoken:T'as"));
  assert.ok(marks("T'as vu ? Y a du monde.").includes('spoken:Y a'));
  assert.ok(!marks('Il y a du monde.').some((x) => x.startsWith('spoken')));
  assert.ok(marks('Mon travail est pas dur.').includes('spoken:pas'));
  assert.ok(!marks("Ce n'est pas dur.").includes('spoken:pas'));
  assert.ok(!marks('Pourquoi pas ?').includes('spoken:pas'));
});

test('annotated HTML is escaped', () => {
  const html = annotate('<img src=x onerror=alert(1)> du coup');
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
  assert.match(html, /class="an[^"]*an-slang/);
});

test('frame swaps build correct sentences, with elision', () => {
  const f = FRAMES.find((x) => x.id === 'ca-te-dit');
  assert.equal(frameSentence(f, 'aller au ciné ce soir'), "Ça te dit d'aller au ciné ce soir ?");
  assert.equal(frameSentence(f, 'passer à la maison'), 'Ça te dit de passer à la maison ?');
  for (const fr of FRAMES) assert.equal(fr.swaps.length, 3, fr.id);
});

test('frame drills are practice items asked as fill-the-frame', () => {
  const items = ITEMS.filter((i) => i.kind === 'frame');
  assert.equal(items.length, FRAMES.length * 3);
  const q = makeQuestion(items[0], pickType(items[0], null));
  assert.equal(q.type, 'fill');
  assert.equal(q.answer, items[0].fill);
});
