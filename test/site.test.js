import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../site/', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

test('the service worker stores every file the game needs', () => {
  const listed = [...read('sw.js').match(/FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './').sort();
  const present = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('.'))
    .map((f) => `${f.parentPath}/${f.name}`.split('/site/')[1].replace(/^\/+/, ''))
    .sort();
  assert.deepEqual(listed, present);
});

test('nothing loads from another site', () => {
  for (const f of ['index.html', 'style.css', 'js/main.js', 'js/view.js', 'js/sound.js']) {
    assert.doesNotMatch(read(f), /(src|href|url\(|import|fetch\()[^\n]*https?:\/\//);
  }
});
