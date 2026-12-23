// Screen routing self-check. Run: node tests/screens.test.js
// Screens live in browser history by name, so a misspelled name only fails when someone clicks it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
const table = ui.slice(ui.indexOf('const SCREENS = {'), ui.indexOf('};', ui.indexOf('const SCREENS = {')));
const screens = new Map([...table.matchAll(/(\w+): (render\w+)/g)].map((m) => [m[1], m[2]]));

test('every screen in the table has a renderer', () => {
  assert.ok(screens.size > 5);
  for (const fn of screens.values()) assert.ok(ui.includes(`function ${fn}(`), fn);
});

test('every screen the app moves to is in the table', () => {
  const used = [...ui.matchAll(/\bgo\('(\w+)'/g), ...ui.matchAll(/receipt\.go = (.*);|go: (\[\[.*\]\])/g)]
    .flatMap((m) => (m[0].startsWith("go('") ? [m[1]] : [...m[0].matchAll(/\['(\w+)'/g)].map((x) => x[1])));
  assert.ok(used.length > 15);
  for (const name of used) assert.ok(screens.has(name), `no screen called ${name}`);
});
