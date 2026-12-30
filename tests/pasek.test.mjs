import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SKRYPT = path.resolve('plugin/scripts/statusline.mjs');
function pasek(wejscie, ust) {
  const dom = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb-pasek-'));
  if (ust) fs.writeFileSync(path.join(dom, 'ustawienia.json'), JSON.stringify(ust));
  const w = spawnSync('node', [SKRYPT], { input: typeof wejscie === 'string' ? wejscie : JSON.stringify(wejscie), encoding: 'utf8', env: { ...process.env, CYBERIADA_HOME: dom } });
  assert.equal(w.status, 0, w.stderr);
  return w.stdout.replace(/\x1b\[\d+m/g, '').split('\n');
}
const dane = (p, zaMin) => ({
  model: { display_name: 'Opus' }, context_window: { used_percentage: 42, total_input_tokens: 84000 },
  rate_limits: { five_hour: { used_percentage: p, resets_at: Date.now() / 1000 + zaMin * 60 } },
});

test('dwa wiersze w równych kolumnach', () => {
  const [a, b] = pasek(dane(20, 60));
  assert.match(a, /^Opus\s+kontekst ━━━━────── 42%\s+5 h ━━──────── 20%$/);
  assert.match(b, /84 tys\. tokenów\s+odnowa za 1 h 0 min$/);
  assert.equal(a.indexOf('kontekst'), b.indexOf('84 tys.'));
  assert.equal(a.indexOf('5 h'), b.indexOf('odnowa'));
});

test('ostrzega, gdy limit nie starczy do odnowienia', () => {
  assert.match(pasek(dane(80, 180))[1], /starczy do ok\. \d\d:\d\d$/);
});

test('jeden wiersz bez szczegółów i odporność na złe dane', () => {
  assert.deepEqual(pasek(dane(20, 60), { pasek: ['kontekst'] }), ['kontekst ━━━━────── 42%', '']);
  pasek('to nie json');
});

test('kreska oddziela gałąź od limitów w obu wierszach', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb-pasek-repo-'));
  const j = { ...dane(20, 60), workspace: { current_dir: repo } };
  assert.ok(!pasek(j).join('').includes('│'));
  spawnSync('git', ['init', '-b', 'main'], { cwd: repo });
  const [a, b] = pasek(j);
  assert.match(a, /20%\s+│  main · bez zmian$/);
  assert.equal(a.indexOf('│'), b.indexOf('│'));
});
