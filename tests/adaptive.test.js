import test from 'node:test';
import assert from 'node:assert/strict';
import { recordEvidence,priorityIds,statusOf } from '../public/js/adaptive.js';
import { buildSession } from '../public/js/session.js';
test('chat exposure schedules review without granting mastery',()=>{const s={cards:{}};assert.equal(recordEvidence(s,'intent.1','seen',100),true);assert.equal(s.cards['intent.1'].reps,0);assert.equal(s.cards['intent.1'].due,100);assert.equal(statusOf(s,'intent.1'),'Encountered in conversation');});
test('assisted use is separate and invalid ids are rejected',()=>{const s={cards:{}};assert.equal(recordEvidence(s,'__proto__','help',100),false);recordEvidence(s,'intent.1','help',100);recordEvidence(s,'intent.2','independent',101);assert.equal(s.skillEvidence['intent.1'].independent,0);assert.equal(priorityIds(s)[0],'intent.1');assert.equal(buildSession({cards:s.cards,track:'adaptive',priorities:priorityIds(s),rand:()=>0.5}).map(q=>q.type)[0],'intro');});
