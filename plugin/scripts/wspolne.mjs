// Wspólne ścieżki i drobne funkcje. Dane prywatne leżą w ~/.cyberiada, nigdy w repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const DOM = process.env.CYBERIADA_HOME || path.join(os.homedir(), '.cyberiada');
export const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

export const DOMYSLNE = {
  autocompact: 200000,
  sonnet: { model: 'sonnet', effort: 'medium' },
  swiezaSesja: { poMinutach: 60, odTokenow: 100000 },
};

export function czytajJson(plik, brak = null) {
  let tekst;
  try { tekst = fs.readFileSync(plik, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return brak; throw e; }
  return JSON.parse(tekst.replace(/^\uFEFF/, ''));
}

// Zapis przez plik tymczasowy, żeby przerwany zapis nie zepsuł pliku.
export function zapiszJson(plik, dane) {
  fs.mkdirSync(path.dirname(plik), { recursive: true });
  const tmp = `${plik}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dane, null, 2) + '\n');
  fs.renameSync(tmp, plik);
}

export function ustawienia() {
  const u = czytajJson(path.join(DOM, 'ustawienia.json'), {});
  return {
    ...DOMYSLNE, ...u,
    sonnet: { ...DOMYSLNE.sonnet, ...u.sonnet },
    swiezaSesja: { ...DOMYSLNE.swiezaSesja, ...u.swiezaSesja },
  };
}

// Stały Sonnet ma duet.json, dodatkowi (2–4) własne pliki.
export const plikDuetu = nr => (+nr > 1 ? `duet-${+nr}.json` : 'duet.json');

// Projekt = najbliższy katalog z .git albo plikiem .cyberiada (kilka projektów w jednym repo), inaczej bieżący.
export function projekt(cwd = process.cwd()) {
  let dir = path.resolve(cwd);
  for (let d = dir; ; d = path.dirname(d)) {
    // Folder .cyberiada to dane w katalogu domowym, a nie znacznik projektu.
    if (fs.existsSync(path.join(d, '.git')) || fs.statSync(path.join(d, '.cyberiada'), { throwIfNoEntry: false })?.isFile()) { dir = d; break; }
    if (path.dirname(d) === d) break;
  }
  try { dir = fs.realpathSync.native(dir); } catch { /* katalog mógł zniknąć */ }
  const klucz = process.platform === 'win32' ? dir.toLowerCase() : dir;
  const skrot = createHash('sha256').update(klucz).digest('hex').slice(0, 8);
  const slug = path.basename(dir).normalize('NFKD').replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projekt';
  const id = `${slug}-${skrot}`;
  return { dir, slug, id, dane: path.join(DOM, 'projekty', id) };
}
