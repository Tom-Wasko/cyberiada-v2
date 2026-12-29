import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const skrypt = path.resolve(import.meta.dirname, '../plugin/scripts/wersja.mjs');

function dom() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb żółw '));
  const claude = path.join(d, '.claude'), cel = path.join(d, 'stara');
  for (const k of ['rules', 'skills/inny', 'agents']) fs.mkdirSync(path.join(claude, k), { recursive: true });
  fs.mkdirSync(cel); fs.writeFileSync(path.join(cel, 'SKILL.md'), 'cel');
  fs.writeFileSync(path.join(claude, 'rules/baza.md'), 'reguła');
  fs.writeFileSync(path.join(claude, 'skills/inny/SKILL.md'), 'zostaje');
  fs.symlinkSync(cel, path.join(claude, 'skills/hej'), 'junction');
  fs.writeFileSync(path.join(claude, 'settings.json'), JSON.stringify({
    model: 'sonnet', statusLine: { type: 'command', command: 'stary' },
    modelSettings: { a: { effortLevel: 'high', autoCompactWindow: 'auto' }, b: { effortLevel: 'medium' } },
    enabledPlugins: { x: true },
  }, null, 2) + '\n');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: claude, CYBERIADA_HOME: path.join(d, '.cyberiada') };
  const run = (...a) => execFileSync('node', [skrypt, ...a], { env, encoding: 'utf8' });
  const zle = (...a) => spawnSync('node', [skrypt, ...a], { env, encoding: 'utf8' });
  const ust = () => JSON.parse(fs.readFileSync(path.join(claude, 'settings.json'), 'utf8'));
  return { d, claude, cel, run, zle, ust };
}

test('v1 → v2 → v1 przywraca stan i nie rusza celu linku', () => {
  const t = dom(), przed = t.ust();
  t.run('v2', 'rules/baza.md', 'skills/hej');
  assert.equal(fs.existsSync(path.join(t.claude, 'rules/baza.md')), false);
  assert.equal(fs.existsSync(path.join(t.claude, 'skills/hej')), false);
  assert.equal(fs.readFileSync(path.join(t.cel, 'SKILL.md'), 'utf8'), 'cel');
  assert.equal(fs.existsSync(path.join(t.claude, 'skills/inny/SKILL.md')), true);
  const s = t.ust();
  assert.equal(s.autoCompactWindow, 200000);
  assert.equal(s.modelSettings.a.autoCompactWindow, 200000);
  assert.deepEqual(s.modelSettings.b, { effortLevel: 'medium' });
  assert.match(s.statusLine.command, /statusline\.mjs/);
  t.run('v1');
  assert.deepEqual(t.ust(), przed);
  assert.equal(fs.readFileSync(path.join(t.claude, 'skills/hej/SKILL.md'), 'utf8'), 'cel');
  assert.ok(fs.lstatSync(path.join(t.claude, 'skills/hej')).isSymbolicLink());
  t.run('v2');
  assert.equal(fs.existsSync(path.join(t.claude, 'skills/hej')), false, 'lista wpisów jest pamiętana');
});

test('zmiany użytkownika zrobione w v2 przetrwają powrót', () => {
  const t = dom(); t.run('v2');
  const f = path.join(t.claude, 'settings.json');
  fs.writeFileSync(f, JSON.stringify({ ...t.ust(), theme: 'dark' }));
  t.run('v1');
  assert.equal(t.ust().theme, 'dark');
});

test('zły wpis niczego nie zmienia', () => {
  const t = dom(), przed = t.ust();
  for (const w of ['../stara', 'rules/brak.md', '.']) {
    const r = t.zle('v2', 'rules/baza.md', w);
    assert.equal(r.status, 1);
  }
  assert.deepEqual(t.ust(), przed);
  assert.equal(fs.existsSync(path.join(t.claude, 'rules/baza.md')), true);
});

test('zajęte miejsce blokuje powrót bez strat', () => {
  const t = dom(); t.run('v2', 'rules/baza.md');
  fs.writeFileSync(path.join(t.claude, 'rules/baza.md'), 'nowa');
  assert.equal(t.zle('v1').status, 1);
  assert.equal(fs.readFileSync(path.join(t.claude, 'rules/baza.md'), 'utf8'), 'nowa');
  assert.match(t.run('status'), /Aktywna: v2/);
});

test('powrót do v1 wyłącza zainstalowany plugin', () => {
  const t = dom(), f = path.join(t.claude, 'settings.json'), s = t.ust();
  s.enabledPlugins['cyberiada@cyberiada'] = true;
  fs.writeFileSync(f, JSON.stringify(s));
  t.run('v2'); assert.equal(t.ust().enabledPlugins['cyberiada@cyberiada'], true);
  t.run('v1'); assert.equal(t.ust().enabledPlugins['cyberiada@cyberiada'], false);
});

test('nie sięga przez katalog będący linkiem', () => {
  const t = dom(), link = path.join(t.claude, 'linkowany');
  fs.symlinkSync(t.cel, link, 'junction');
  assert.equal(t.zle('v2', 'linkowany/SKILL.md').status, 1);
  assert.equal(fs.existsSync(path.join(t.cel, 'SKILL.md')), true);
  t.run('v2', 'linkowany');
  assert.equal(fs.existsSync(link), false);
  assert.equal(fs.existsSync(path.join(t.cel, 'SKILL.md')), true);
  t.run('v1');
  assert.equal(fs.existsSync(path.join(t.d, '.cyberiada/archiwum-v1/wpisy')), false, 'puste katalogi posprzątane');
  assert.ok(fs.lstatSync(link).isSymbolicLink());
});

test('reguła duetu: tylko za zgodą, znika w v1, cudze reguły zostają', () => {
  const t = dom(), f = path.join(t.claude, 'settings.json');
  fs.writeFileSync(f, JSON.stringify({ ...t.ust(), permissions: { allow: ['Bash(ls)'], defaultMode: 'auto' } }));
  t.run('v2');
  assert.deepEqual(t.ust().permissions.allow, ['Bash(ls)']);
  t.run('zgoda-duet', 'tak');
  assert.equal(t.ust().permissions.allow.length, 2);
  assert.match(t.ust().permissions.allow[1], /^Bash\(node "[^"]+\/bin\/duet\.mjs" ensure\)$/);
  t.run('v1');
  assert.deepEqual(t.ust().permissions, { allow: ['Bash(ls)'], defaultMode: 'auto' });
  t.run('v2');
  assert.equal(t.ust().permissions.allow.length, 2, 'zgoda jest pamiętana');
  t.run('zgoda-duet', 'nie');
  assert.deepEqual(t.ust().permissions.allow, ['Bash(ls)']);
});
