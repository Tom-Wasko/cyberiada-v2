import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cyb-rozmowa-'));
process.env.CYBERIADA_HOME = path.join(tmp, 'dom');
process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude');
const { zapisz, zapomnij, znajdz } = await import('../plugin/scripts/rozmowa.mjs');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('wraca tylko do zamkniętej rozmowy z tego folderu', () => {
  const a = path.join(tmp, 'żółty folder'), k = path.join(tmp, 'claude', 'projects', 'x');
  fs.mkdirSync(k, { recursive: true });
  assert.equal(znajdz(a, () => []), '');
  zapisz(a, 'id-1');
  assert.equal(znajdz(a, () => []), '', 'bez zapisu na dysku nie ma do czego wracać');
  fs.writeFileSync(path.join(k, 'id-1.jsonl'), '{}');
  assert.equal(znajdz(a, () => []), 'id-1');
  assert.equal(znajdz(path.join(tmp, 'inny'), () => []), '');
  assert.equal(znajdz(a, () => ['id-1']), '', 'otwarta w innej karcie');
  zapomnij(a, 'id-2');
  assert.equal(znajdz(a, () => []), 'id-1');
  fs.writeFileSync(path.join(tmp, 'dom', 'ustawienia.json'), '{"powrot":false}');
  assert.equal(znajdz(a, () => []), '');
  fs.rmSync(path.join(tmp, 'dom', 'ustawienia.json'));
  zapomnij(a, 'id-1');
  assert.equal(znajdz(a, () => []), '');
});
