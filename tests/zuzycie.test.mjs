import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { policz, cennik } from '../plugin/scripts/zuzycie.mjs';

const skrypt = path.resolve(import.meta.dirname, '../plugin/scripts/zuzycie.mjs');
const blisko = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

const wiersz = (id, model, usage, timestamp = '2026-05-01T10:00:00.000Z') =>
  ({ type: 'assistant', timestamp, message: { id, model, usage } });

test('ten sam message.id liczy się raz, z ostatniego wiersza', () => {
  const w = policz([
    wiersz('a', 'claude-opus-5-5', { input_tokens: 10, output_tokens: 1 }),
    wiersz('a', 'claude-opus-5-5', { input_tokens: 10, output_tokens: 1000 }),
    { type: 'user', message: { usage: { input_tokens: 999 } } },
    wiersz('s', '<synthetic>', { input_tokens: 999 }),
  ]);
  assert.equal(w.modele.length, 1);
  assert.equal(w.modele[0].odpowiedzi, 1);
  assert.equal(w.modele[0].wyjscie, 1000);
  blisko(w.usd, (10 * 4 + 1000 * 20) / 1e6);
});

test('zapis 5m i 1h; bez cache_creation całość jako 5m', () => {
  const w = policz([
    wiersz('a', 'claude-sonnet-5-6', {
      cache_creation_input_tokens: 3000, cache_read_input_tokens: 5000,
      cache_creation: { ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 2000 },
    }),
    wiersz('b', 'claude-sonnet-5-6', { cache_creation_input_tokens: 400 }),
  ]);
  assert.equal(w.modele[0].zapis5m, 1400);
  assert.equal(w.modele[0].zapis1h, 2000);
  blisko(w.usd, (1400 * 2.5 + 2000 * 4 + 5000 * 0.1) / 1e6);
});

test('próg Haiku: ponad 100 000 pięć razy tyle za całą odpowiedź', () => {
  const haiku = 'claude-haiku-5-5-20260101';
  const rowno = policz([wiersz('a', haiku, { input_tokens: 40000, cache_read_input_tokens: 60000, output_tokens: 100 })]);
  blisko(rowno.usd, (40000 * 0.1 + 60000 * 0.01 + 100 * 0.5) / 1e6);
  const ponad = policz([wiersz('a', haiku, {
    input_tokens: 40000, cache_read_input_tokens: 60000, cache_creation_input_tokens: 1, output_tokens: 100,
  })]);
  blisko(ponad.usd, 5 * (40000 * 0.1 + 60000 * 0.01 + 0.125 + 100 * 0.5) / 1e6);
});

test('nieznany model: tokeny są, kosztu nie ma', () => {
  const w = policz([
    wiersz('a', 'claude-nowy-9', { input_tokens: 7 }),
    wiersz('b', 'claude-opus-5-6', { input_tokens: 1000 }),
  ]);
  assert.equal(w.modele[0].wejscie, 7);
  assert.equal(w.modele[0].usd, null);
  assert.deepEqual(w.nieznane, ['claude-nowy-9']);
  blisko(w.usd, 0.004);
  assert.equal(cennik('constructor'), null);
});

test('filtr --od/--do i czas pierwszej oraz ostatniej odpowiedzi', () => {
  const wiersze = ['10', '11', '12', '13'].map((h) =>
    wiersz(h, 'claude-opus-5-5', { output_tokens: Number(h) }, `2026-05-01T${h}:00:00.000Z`));
  const w = policz(wiersze, { od: '2026-05-01T11:00:00Z', do: '2026-05-01T12:00:00Z' });
  assert.equal(w.modele[0].wyjscie, 23);
  assert.equal(w.pierwsza, '2026-05-01T11:00:00.000Z');
  assert.equal(w.ostatnia, '2026-05-01T12:00:00.000Z');
});

test('CLI: podagenci po ID i po pliku, brak sesji to kod 1', () => {
  const claude = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb żółw '));
  const projekt = path.join(claude, 'projects', 'p');
  const zapisz = (plik, id) => {
    fs.mkdirSync(path.dirname(plik), { recursive: true });
    fs.writeFileSync(plik, JSON.stringify(wiersz(id, 'claude-opus-5-5', { input_tokens: 100 })) + '\n{urwany');
  };
  const glowny = path.join(projekt, 'abc.jsonl');
  zapisz(glowny, 'a');
  zapisz(path.join(projekt, 'abc', 'subagents', 'agent-1.jsonl'), 'b');
  zapisz(path.join(projekt, 'abc', 'subagents', 'workflows', 'w1', 'agent-2.jsonl'), 'c');
  const run = (...a) => spawnSync('node', [skrypt, ...a], {
    env: { ...process.env, CLAUDE_CONFIG_DIR: claude }, encoding: 'utf8',
  });
  for (const arg of ['abc', glowny]) {
    const r = run(arg, '--json');
    assert.equal(r.status, 0, r.stderr);
    const [s] = JSON.parse(r.stdout).sesje;
    assert.equal(s.pliki, 3);
    assert.equal(s.modele[0].odpowiedzi, 3);
    assert.equal(s.zleWiersze, 3);
  }
  assert.match(run('abc').stdout, /Suma: 0\.0012 USD/);
  const brak = run('nie-ma');
  assert.equal(brak.status, 1);
  assert.match(brak.stderr, /nie ma sesji nie-ma/);
  assert.equal(run('abc', '--od', 'wczoraj').status, 1);
});
