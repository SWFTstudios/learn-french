import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// A merge marker left in a shipped file breaks it quietly (in CSS it swallows the next rule).
const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

test('no merge-conflict markers in shipped files', () => {
  const bad = [];
  for (const f of [...files('public'), ...files('src'), ...files('migrations'), 'wrangler.jsonc', 'package.json']) {
    if (!/\.(js|css|html|json|jsonc|sql|webmanifest)$/.test(f) && !f.endsWith('_headers')) continue;
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^(<{7}|={7}|>{7})( |$)/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});
