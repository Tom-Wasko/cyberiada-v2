import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skrypty = path.resolve(import.meta.dirname, '../plugin/scripts');
const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'cyb projekty ')));
Object.assign(process.env, { CYBERIADA_HOME: path.join(d, 'h'), CLAUDE_CONFIG_DIR: path.join(d, 'c') });
const { wpisz, projekty, poPrzerwie, ostatniaPraca } = await import('../plugin/scripts/rejestr.mjs');
const { ekran, kiedy } = await import('../plugin/scripts/okno-projektow.mjs');
const DZIEN = 86400000;

function projektTestowy(nazwa, dniTemu) {
  const f = path.join(d, nazwa); fs.mkdirSync(f); fs.writeFileSync(path.join(f, '.cyberiada'), '');
  const k = path.join(d, 'c/projects', f.replace(/[^a-zA-Z0-9]/g, '-')); fs.mkdirSync(k, { recursive: true });
  fs.writeFileSync(path.join(k, 's.jsonl'), JSON.stringify({ type: 'assistant', timestamp: new Date(Date.now() - dniTemu * DZIEN).toISOString() }) + '\n{"type":"user"}\n');
  return f;
}

test('lista: kolejność, zadania, pytania, archiwum i powrót z niego', () => {
  const a = projektTestowy('alfa', 5), b = projektTestowy('beta', 1);
  const pa = wpisz(a); wpisz(b, true);
  fs.writeFileSync(path.join(pa.dane, 'zadania.md'), '- [~] Testy\n- [ ] Raport\n');
  fs.writeFileSync(path.join(pa.dane, 'pytania.md'), '# Pytania\n- Jaki kolor?\n');
  let l = projekty();
  assert.deepEqual(l.map(p => [p.nazwa, p.archiwum]), [['beta', true], ['alfa', false]]);
  assert.deepEqual([l[1].wToku, l[1].zaplanowane, l[1].pytania], [['Testy'], ['Raport'], ['Jaki kolor?']]);
  const e = ekran(l, { wybrany: 0, archiwum: false }, { szer: 80, wys: 30 });
  assert.equal(e.length, 30);
  assert.match(e.join('\n'), /alfa .*5 dni temu[\s\S]*Jaki kolor/);
  assert.doesNotMatch(e.join('\n'), /beta/);
  assert.ok(ekran(l, { wybrany: 0, archiwum: false }, { szer: 30, wys: 8 }).every(w => w.replace(/\x1b\[[\d;]*m/g, '').length <= 30));
  wpisz(b);
  assert.equal(projekty()[0].archiwum, false);
  fs.rmSync(b, { recursive: true });
  assert.deepEqual(projekty().map(p => p.nazwa), ['alfa']);
  assert.equal(wpisz(os.homedir()), null);
});

test('podsumowanie dopiero po 3 dniach przerwy', () => {
  assert.equal(poPrzerwie(0), '');
  assert.equal(poPrzerwie(Date.now() - 2.9 * DZIEN), '');
  assert.match(poPrzerwie(Date.now() - 4.2 * DZIEN), /po 4 dniach/);
  const zapisz = (f, id) => spawnSync('node', [path.join(skrypty, 'rozmowa.mjs'), 'zapisz', f, id], { encoding: 'utf8' });
  const r = zapisz(projektTestowy('gama', 6), 'x1');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /po 6 dniach/);
  assert.equal(zapisz(projektTestowy('delta', 0), 'x2').stdout, '');
  assert.equal(ostatniaPraca(path.join(d, 'nie ma')), 0);
});

test('kiedy liczy dni kalendarzowe', () => {
  const t = new Date(2027, 0, 5, 1).getTime();
  assert.deepEqual([kiedy(0), kiedy(t - 1000, t), kiedy(t - 2 * 3600000, t), kiedy(t - 4 * DZIEN, t)], ['nigdy', 'dziś', 'wczoraj', '4 dni temu']);
});
