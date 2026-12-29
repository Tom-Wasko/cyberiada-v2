import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skrypt = path.resolve(import.meta.dirname, '../instaluj.mjs');
function dom() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb inst '));
  const c = path.join(d, 'c'), h = path.join(d, 'h');
  fs.mkdirSync(path.join(c, 'rules'), { recursive: true });
  fs.writeFileSync(path.join(c, 'rules/moja.md'), 'x');
  fs.writeFileSync(path.join(c, 'settings.json'), '{"model":"opus","statusLine":{"type":"command","command":"moj"}}');
  const run = (we, ...a) => spawnSync('node', [skrypt, '--bez-pluginu', ...a], { env: { ...process.env, CLAUDE_CONFIG_DIR: c, CYBERIADA_HOME: h }, input: we, encoding: 'utf8' });
  const j = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  return { c, run, s: () => j(path.join(c, 'settings.json')), u: () => j(path.join(h, 'ustawienia.json')), regula: () => fs.existsSync(path.join(c, 'rules/moja.md')), h };
}

test('same Entery: ostrożne domyślne, własne reguły zostają', () => {
  const t = dom(), r = t.run('\n'.repeat(12));
  assert.equal(r.status, 0, r.stderr);
  const u = t.u();
  assert.deepEqual([u.zgodaDuet, u.github, u.analiza, u.autocompact], [false, 'commit', false, 200000]);
  assert.equal(t.s().permissions, undefined);
  assert.ok(t.regula());
});

test('wybory, zmiana odpowiedzi i pełny powrót', () => {
  const t = dom(), przed = t.s();
  let r = t.run('1\n2\n1\n1\n1\n2\n4\n4\n2\n2\n');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual([t.u().github, t.u().tempo, t.u().pamiec, t.u().pasek.length, t.u().autocompact], ['push', 'kroki', 'brak', 0, 150000]);
  assert.equal(t.u().powrot, false);
  assert.equal(t.s().permissions.allow.length, 1);
  assert.equal(t.s().statusLine.command, 'moj');
  assert.equal(t.regula(), false);
  r = t.run('3\n\n\n\n\n\n\n1\n\n');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(t.u().tempo, 'kroki', 'Enter zachowuje poprzednią odpowiedź');
  assert.equal(t.s().permissions, undefined);
  assert.match(t.s().statusLine.command, /statusline\.mjs/);
  assert.equal(t.run('', '--odinstaluj').status, 0);
  const po = t.s(); delete po.enabledPlugins;
  assert.deepEqual(po, przed);
  assert.ok(t.regula());
});

test('przerwanie w połowie niczego nie zmienia', () => {
  const t = dom(), przed = t.s();
  assert.equal(t.run('1\n9\nabc\n').status, 1);
  assert.deepEqual(t.s(), przed);
  assert.equal(fs.existsSync(path.join(t.h, 'ustawienia.json')), false);
});
