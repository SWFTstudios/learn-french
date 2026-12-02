import test from 'node:test';
import assert from 'node:assert/strict';

test('onboarding: every step renders text and a visual, and the example sentence has marks to tap', async () => {
  const { ONBOARDING_STEPS, exampleHasMarks } = await import('../public/js/views/onboarding.js');
  assert.equal(ONBOARDING_STEPS.length, 12);
  for (const s of ONBOARDING_STEPS) {
    assert.ok(s.title && s.body && s.eyebrow, `step ${s.id} has copy`);
    const html = s.visual();
    assert.ok(html.length > 40, `step ${s.id} renders a visual`);
  }
  assert.ok(exampleHasMarks());
  const start = ONBOARDING_STEPS.at(-1).visual();
  assert.match(start, /#\/placement/);
  assert.match(start, /#\/sprint/);
});
