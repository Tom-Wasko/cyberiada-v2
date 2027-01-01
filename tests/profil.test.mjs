import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skrypty = path.resolve(import.meta.dirname, '../plugin/scripts');
function dom(ust) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb profil '));
  fs.mkdirSync(path.join(d, 'c')); fs.mkdirSync(path.join(d, 'h'));
  if (ust) fs.writeFileSync(path.join(d, 'h/ustawienia.json'), JSON.stringify(ust));
  const env = { ...process.env, CYBERIADA_HOME: path.join(d, 'h'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PID: '1' };
  delete env.CYBERIADA_ROLA;
  const run = (...a) => { const r = spawnSync('node', [path.join(skrypty, 'profil.mjs'), ...a], { env, encoding: 'utf8' }); return { kod: r.status, t: r.stdout + r.stderr }; };
  const start = (we = {}, e = {}) => {
    const r = spawnSync('node', [path.join(skrypty, 'session-start.mjs')], { env: { ...env, ...e }, encoding: 'utf8', input: JSON.stringify({ cwd: d, session_id: 's', source: 'startup', hook_event_name: 'SessionStart', model: 'claude-sonnet-5-6', ...we }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : '';
  };
  const historia = l => fs.appendFileSync(path.join(d, 'c/history.jsonl'), l.map(x => JSON.stringify({ display: x }) + '\n').join(''));
  return { d, run, start, historia };
}

test('dodaj, powtórka, usuń i obecność w nowej sesji', () => {
  const t = dom();
  assert.match(t.run('dodaj', 'styl', 'Lubi krótkie  odpowiedzi').t, /Zapisane/);
  assert.match(t.run('dodaj', 'styl', 'lubi krótkie odpowiedzi.').t, /już jest/);
  assert.match(t.start(), /## Styl odpowiedzi\n- Lubi krótkie odpowiedzi/);
  assert.equal(t.run('usun', 'krótkie').kod, 0);
  assert.doesNotMatch(t.start(), /Lubi krótkie/);
});

test('sekrety, zła sekcja i pełny profil są odrzucane', () => {
  const t = dom({ pamiec: 'mala' });
  for (const s of ['Hasło: tajne123', 'Klucz sk-abcdefghijklmnop1234', 'Pisz na jan@example.com', 'tel 600 700 800'])
    assert.equal(t.run('dodaj', 'o-mnie', s).kod, 1, s);
  assert.equal(t.run('dodaj', 'inna', 'x').kod, 1);
  for (let i = 0; i < 25; i++) assert.equal(t.run('dodaj', 'styl', `wpis numer ${i}`).kod, 0);
  assert.match(t.run('dodaj', 'styl', 'za dużo').t, /ma już 25/);
});

test('licznik czyta tylko nowe wpisy i pyta raz', () => {
  const t = dom({ pasek: ['model'] });
  t.historia(Array(14).fill('/usage'));
  assert.match(t.run('nawyki').t, /\/usage 14/);
  assert.match(t.run('propozycje').t, /Brak/);
  t.historia(['/usage']);
  assert.match(t.run('nawyki').t, /\/usage 15/);
  const id = t.run('propozycje').t.slice(0, 6);
  assert.match(t.start(), new RegExp(`Propozycje[\\s\\S]*${id}`));
  t.run('odpowiedz', id, 'nie');
  t.historia(['/usage']);
  assert.match(t.run('nawyki').t, /\/usage 16/);
  assert.match(t.run('propozycje').t, /Brak/);
});

test('ustawienia zamieniają się w zasady, pamięć można wyłączyć, -p jest czyste', () => {
  const t = dom({ tempo: 'kroki', github: 'nie', pamiec: 'brak' });
  const s = t.start();
  assert.match(s, /małe kroki/); assert.match(s, /tylko na prośbę/); assert.doesNotMatch(s, /Uczenie się/);
  assert.equal(t.start({}, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }), '');
});

test('nie proponuje wskaźnika limitów, który już jest na pasku', () => {
  const t = dom();
  t.historia(Array(30).fill('/usage'));
  t.run('nawyki');
  assert.match(t.run('propozycje').t, /Brak/);
});

test('wpis czeka na zgodę, da się go zmienić, a odrzucony nie wraca', () => {
  const t = dom(), id = s => s.match(/\((\w{6})\)/)[1];
  const a = id(t.run('zaproponuj', 'styl', 'Woli krótkie odpowiedzi w tabelkach').t);
  assert.doesNotMatch(t.start(), /Woli krótkie/);
  assert.match(t.run('zaproponuj', 'styl', 'Woli krótką odpowiedź w tabelkach').t, /już czeka/);
  assert.match(t.run('zmien', a, 'Woli tabelki').t, /Zmienione/);
  t.run('odpowiedz', a, 'tak');
  assert.match(t.start(), /- Woli tabelki/);
  assert.match(t.run('zaproponuj', 'styl', 'woli tabelki.').t, /już jest/);
  t.run('odpowiedz', id(t.run('zaproponuj', 'projekt', 'Lubi pracować nocą bez przerw').t), 'nie');
  assert.match(t.run('zaproponuj', 'projekt', 'Lubi pracować nocą, bez przerwy').t, /odrzucił/);
  assert.equal(t.run('zaproponuj', 'styl', 'Hasło: tajne123').kod, 1);
});

test('notatki projektu przechodzą tą samą drogą, „wszystkie” zapisuje resztę', () => {
  const t = dom();
  t.run('zaproponuj', 'notatki', 'Testy uruchamia npm test');
  t.run('zaproponuj', 'styl', 'Woli tabelki');
  assert.match(t.run('odpowiedz', 'wszystkie', 'tak').t, /Wpisy: 2, zapisane/);
  const plik = fs.globSync(path.join(t.d, 'h/projekty/*/notatki.md').replaceAll('\\', '/'));
  assert.equal(plik.length, 1);
  assert.equal(fs.readFileSync(plik[0], 'utf8'), '- Testy uruchamia npm test\n');
  assert.match(t.run('propozycje').t, /Brak/);
});
