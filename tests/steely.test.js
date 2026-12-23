// Steely self-check. Run: node tests/steely.test.js
// He is decorative, so he must never lean on the reader. These are the ways he once did.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POSES, REACTIONS, draw } from '../src/steely.js';

const FACE = ['smile', 'mw', 'mo', 'skew', 'tilt', 'happy'];
const face = (r) => FACE.map((k) => r[k] ?? 0);

test('yes, no and does not apply are met with the same face', () => {
  const { yes, no, na } = REACTIONS.ANSWER;
  assert.deepEqual(face(yes), face(no));
  assert.deepEqual(face(yes), face(na));
});

test('every option is weighed with the same face, "it looks fine to me" included', () => {
  const [a, b] = REACTIONS.WEIGH;
  assert.deepEqual({ ...a, tx: 0 }, { ...b, tx: 0 });
  assert.equal(Math.abs(a.tx), Math.abs(b.tx));
});

test('he never drops the argument: one hand on the beam in every pose, both when nothing was named', () => {
  for (const [name, p] of Object.entries(POSES)) assert.ok(p.ly < 46, `${name} lets go of the beam`);
  for (const name of ['checklist', 'easy', 'unsure']) assert.ok(POSES[name].ry < 46, `${name} needs both hands`);
});

test('every pose draws without a broken number', () => {
  for (const [name, p] of Object.entries(POSES)) assert.doesNotMatch(draw(p), /NaN|undefined|Infinity/, name);
});
