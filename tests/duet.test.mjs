import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stanKontekstu, potrzebaSwiezej, argumenty } from '../plugin/scripts/duet.mjs';
import { projekt, DOMYSLNE } from '../plugin/scripts/wspolne.mjs';

test('kontekst liczony z ostatniej odpowiedzi głównej rozmowy', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cyb-')), 'a.jsonl');
  const w = (min, n, bok) => JSON.stringify({ type: 'assistant', isSidechain: bok, timestamp: new Date(1e12 - min * 60000).toISOString(), message: { usage: { input_tokens: 1, cache_read_input_tokens: n } } });
  fs.writeFileSync(f, [w(200, 5), w(90, 150000), w(1, 7, true), '{"type":"user"}', ''].join('\n'));
  const k = stanKontekstu(f, 1e12);
  assert.deepEqual([k.tokeny, Math.round(k.minuty)], [150001, 90]);
  assert.equal(potrzebaSwiezej(k, DOMYSLNE.swiezaSesja), true);
  assert.equal(potrzebaSwiezej({ ...k, minuty: 30 }, DOMYSLNE.swiezaSesja), false);
  assert.equal(potrzebaSwiezej({ ...k, tokeny: 40000 }, DOMYSLNE.swiezaSesja), false);
  assert.equal(potrzebaSwiezej(null, DOMYSLNE.swiezaSesja), false);
});

test('karta dostaje autocompact i właściwe ID', () => {
  const a = argumenty({ p: { slug: 'x', dir: 'C:/a b' }, u: DOMYSLNE, id: 'ID', wznow: true, plikUstawien: 's.json', nazwa: 'n' });
  assert.equal(a[a.indexOf('--resume') + 1], 'ID');
  assert.equal(a[a.indexOf('--autocompact') + 1], '200000');
});

test('podkatalog należy do tego samego projektu', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'Żółty Projekt '));
  fs.mkdirSync(path.join(d, '.git')); fs.mkdirSync(path.join(d, 'src/a'), { recursive: true });
  assert.equal(projekt(d).id, projekt(path.join(d, 'src/a')).id);
  assert.match(projekt(d).slug, /^zolty-projekt/);
});

test('plik .cyberiada wydziela projekt wewnątrz repo', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mono-')), a = path.join(d, 'a');
  fs.mkdirSync(path.join(d, '.git')); fs.mkdirSync(a);
  assert.equal(projekt(a).id, projekt(d).id);
  fs.writeFileSync(path.join(a, '.cyberiada'), '');
  assert.notEqual(projekt(a).id, projekt(d).id);
});

test('folder .cyberiada z danymi nie jest znacznikiem projektu', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dom-')), a = path.join(d, 'a');
  fs.mkdirSync(path.join(d, '.cyberiada')); fs.mkdirSync(a);
  assert.notEqual(projekt(a).id, projekt(d).id);
  assert.match(projekt(a).slug, /^a$/);
});
