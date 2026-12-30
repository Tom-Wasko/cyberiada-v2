import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const skrypt = path.resolve(import.meta.dirname, '../plugin/scripts/session-start.mjs');
function dom() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb rola '));
  const hook = (we, env = {}) => {
    const e = { ...process.env, CYBERIADA_HOME: path.join(d, 'dane'), CLAUDE_CONFIG_DIR: path.join(d, 'c'), CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PID: '1', ...env };
    if (!env.CYBERIADA_ROLA) delete e.CYBERIADA_ROLA;
    const o = execFileSync('node', [skrypt], { input: JSON.stringify({ cwd: d, session_id: 's1', hook_event_name: 'SessionStart', source: 'startup', ...we }), env: e, encoding: 'utf8' });
    return o ? JSON.parse(o).hookSpecificOutput.additionalContext : '';
  };
  const dane = () => path.join(d, 'dane/projekty', fs.readdirSync(path.join(d, 'dane/projekty'))[0]);
  return { d, hook, dane };
}

test('Opus dostaje rolę, zwykły Sonnet nie', () => {
  const t = dom();
  assert.match(t.hook({ model: 'claude-opus-5-6' }), /rola to Opus[\s\S]*duet\.mjs" ensure/);
  const s = t.hook({ model: 'claude-sonnet-5-6' }, { CLAUDE_PID: '2' });
  assert.match(s, /zasady oszczędzania/); assert.doesNotMatch(s, /Twoja rola/);
});

test('po /clear bez pola model rola zależy od procesu', () => {
  const t = dom();
  t.hook({ model: 'claude-opus-5-6' });
  assert.match(t.hook({ source: 'clear', session_id: 's2' }), /rola to Opus/);
  assert.doesNotMatch(t.hook({ source: 'clear', session_id: 's3' }, { CLAUDE_PID: '9' }), /Twoja rola/);
});

test('zmiana modelu na Opusa podaje rolę raz', () => {
  const t = dom(), z = { hook_event_name: 'PostModelSwitch', source: 'command', to_model: 'claude-opus-5-6' };
  assert.match(t.hook(z), /rola to Opus/);
  assert.equal(t.hook(z), '');
});

test('Sonnet z duetu: rola, notatki i nowe ID po /clear', () => {
  const t = dom(), s = { CYBERIADA_ROLA: 'sonnet' };
  assert.match(t.hook({}, s), /rola to Sonnet/);
  fs.writeFileSync(path.join(t.dane(), 'notatki.md'), 'ustalenie-żółw');
  assert.match(t.hook({ source: 'clear', session_id: 's9' }, s), /ustalenie-żółw/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(t.dane(), 'duet.json'))).sessionId, 's9');
});

test('otwarte zadania projektu wracają w nowej sesji, ale nie u Sonneta', () => {
  const t = dom();
  t.hook({ model: 'claude-opus-5-6' });
  fs.writeFileSync(path.join(t.dane(), 'zadania.md'), '- [x] stare\n- [~] trwa-żółw\n- [ ] plan-żuk\n');
  const o = t.hook({ source: 'clear', session_id: 's4' });
  assert.match(o, /zadania\.md`[\s\S]*- \[~\] trwa-żółw\n- \[ \] plan-żuk/); assert.doesNotMatch(o, /stare/);
  assert.doesNotMatch(t.hook({}, { CYBERIADA_ROLA: 'sonnet' }), /żółw|Lista zadań/);
});

test('wznowienie nie powtarza roli, którą sesja już ma', () => {
  const t = dom(), plik = path.join(t.d, 'z.jsonl');
  const we = { source: 'resume', model: 'claude-opus-5-6', transcript_path: plik };
  fs.writeFileSync(plik, 'nic');
  assert.match(t.hook(we), /rola to Opus/);
  fs.writeFileSync(plik, '# Cyberiada: zasady oszczędzania');
  assert.equal(t.hook(we), '');
});
