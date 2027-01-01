#!/usr/bin/env node
// Pamięta ostatnią główną rozmowę w każdym folderze, żeby samo `claude` do niej wracało.
//   zapisz <folder> <id> (po kilku dniach przerwy wypisuje prośbę o podsumowanie) | zapomnij <folder> <id> | znajdz <folder>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DOM, CLAUDE, czytajJson, zapiszJson, ustawienia } from './wspolne.mjs';
import { wpisz, ostatniaPraca, poPrzerwie } from './rejestr.mjs';

// Osobny plik na folder: dwie sesje nie nadpiszą sobie wpisów.
function plik(folder) {
  const f = path.resolve(folder), klucz = process.platform === 'win32' ? f.toLowerCase() : f;
  return path.join(DOM, 'rozmowy', `${createHash('sha256').update(klucz).digest('hex').slice(0, 16)}.json`);
}

const otwarte = () => JSON.parse(execFileSync(process.env.CLAUDE_CODE_EXECPATH || 'claude', ['agents', '--json'], { encoding: 'utf8', windowsHide: true })).map(s => s.sessionId);
const maZapis = id => {
  const baza = path.join(CLAUDE, 'projects');
  return fs.existsSync(baza) && fs.readdirSync(baza).some(k => fs.existsSync(path.join(baza, k, `${id}.jsonl`)));
};

export const zapisz = (folder, id) => zapiszJson(plik(folder), { folder: path.resolve(folder), id });
export function zapomnij(folder, id) {
  if (czytajJson(plik(folder), {}).id === id) fs.rmSync(plik(folder), { force: true });
}
// Rozmowy otwartej w innej karcie nie ruszamy: wtedy zostaje nowa.
export function znajdz(folder, sesje = otwarte) {
  if (ustawienia().powrot === false) return '';
  const { id } = czytajJson(plik(folder), {});
  return id && maZapis(id) && !sesje().includes(id) ? id : '';
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [co, folder, id] = process.argv.slice(2);
  if (co === 'zapisz') {
    zapisz(folder, id);
    const p = wpisz(folder);
    if (p) process.stdout.write(poPrzerwie(Math.max(ostatniaPraca(p.dir), ostatniaPraca(path.resolve(folder)))));
  }
  else if (co === 'zapomnij') zapomnij(folder, id);
  else if (co === 'znajdz') console.log(znajdz(folder));
  else { console.error('Użycie: node rozmowa.mjs zapisz|zapomnij|znajdz <folder> [id]'); process.exitCode = 1; }
}
