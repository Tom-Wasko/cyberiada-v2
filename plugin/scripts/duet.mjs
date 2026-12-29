#!/usr/bin/env node
// node duet.mjs ensure   znajduje, wznawia albo otwiera Sonneta tego projektu i wypisuje JSON
// node duet.mjs status   tylko sprawdza
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CLAUDE, projekt, czytajJson, zapiszJson, ustawienia } from './wspolne.mjs';

const spij = ms => new Promise(r => setTimeout(r, ms));
const claude = process.env.CLAUDE_CODE_EXECPATH || 'claude';
const sesje = () => JSON.parse(execFileSync(claude, ['agents', '--json'], { encoding: 'utf8', windowsHide: true }));

function zapisSesji(id) {
  const baza = path.join(CLAUDE, 'projects');
  if (!id || !fs.existsSync(baza)) return null;
  for (const k of fs.readdirSync(baza)) {
    const f = path.join(baza, k, `${id}.jsonl`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// Ostatni rozmiar kontekstu i wiek ostatniej odpowiedzi.
export function stanKontekstu(plik, teraz = Date.now()) {
  const linie = fs.readFileSync(plik, 'utf8').split('\n');
  for (let i = linie.length - 1; i >= 0; i--) {
    if (!linie[i].includes('"usage"')) continue;
    let w; try { w = JSON.parse(linie[i]); } catch { continue; }
    const u = w.type === 'assistant' && !w.isSidechain && w.message?.usage;
    if (!u) continue;
    return {
      tokeny: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
      minuty: (teraz - Date.parse(w.timestamp)) / 60000,
    };
  }
  return null;
}

export const potrzebaSwiezej = (k, u) => !!k && k.minuty > u.poMinutach && k.tokeny > u.odTokenow;

export function argumenty({ p, u, id, wznow, plikUstawien, nazwa }) {
  return ['-w', '0', 'new-tab', '--suppressApplicationTitle', '--title', `Sonnet · ${p.slug}`, '-d', p.dir,
    claude, wznow ? '--resume' : '--session-id', id, '--name', nazwa, '--model', u.sonnet.model,
    '--effort', u.sonnet.effort, '--autocompact', String(u.autocompact), '--settings', plikUstawien];
}

async function ensure() {
  const p = projekt(), u = ustawienia(), plik = path.join(p.dane, 'duet.json');
  const nazwa = `sonnet-${p.id}`;
  let duet = czytajJson(plik, {});
  const zywa = id => sesje().find(s => s.sessionId === id);
  const jest = duet.sessionId && zywa(duet.sessionId);
  if (jest) return { stan: 'działa', nazwa: jest.name, status: jest.status };

  // Blokada, żeby dwa Opusy nie otworzyły dwóch kart naraz.
  const blokada = path.join(p.dane, 'start.lock');
  fs.mkdirSync(p.dane, { recursive: true });
  try { if (Date.now() - fs.statSync(blokada).mtimeMs > 120000) fs.rmdirSync(blokada); } catch { /* brak blokady */ }
  try { fs.mkdirSync(blokada); } catch { return { stan: 'uruchamia się', nazwa, rada: 'Inna sesja właśnie otwiera kartę. Spróbuj ponownie za chwilę.' }; }
  try {
    const zapis = zapisSesji(duet.sessionId);
    const kontekst = zapis && stanKontekstu(zapis);
    const swieza = potrzebaSwiezej(kontekst, u.swiezaSesja);
    const wznow = !!kontekst && !swieza;
    const id = wznow ? duet.sessionId : randomUUID();
    duet = { sessionId: id, nazwa, start: new Date().toISOString() };
    zapiszJson(plik, duet);
    const plikUstawien = path.join(p.dane, 'sonnet-settings.json');
    zapiszJson(plikUstawien, { env: { CYBERIADA_ROLA: 'sonnet' } });
    // Bez zmiennych tej sesji, inaczej nowa uznałaby się za jej dziecko.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(CODE|_CODE|_PID|_EFFORT|_PLUGIN)/i.test(k)));
    await new Promise((ok, zle) => {
      const w = spawn('wt.exe', argumenty({ p, u, id, wznow, plikUstawien, nazwa }), { env, detached: true, stdio: 'ignore' });
      w.on('error', e => zle(new Error(`Nie udało się otworzyć Windows Terminal: ${e.message}`)));
      w.on('spawn', () => { w.unref(); ok(); });
    });
    for (let i = 0; i < 30; i++) {
      await spij(1000);
      const s = zywa(id);
      if (s) return { stan: wznow ? 'wznowiony' : swieza ? 'świeża sesja z notatkami' : 'nowy', nazwa: s.name };
    }
    return { stan: 'czeka', nazwa, rada: 'Karta jest otwarta, ale Sonnet nie zgłosił gotowości. Zwykle czeka na pytanie o zaufanie do folderu: poproś użytkownika, żeby zajrzał do karty, potem uruchom ensure ponownie.' };
  } finally { fs.rmdirSync(blokada); }
}

export async function main(co) {
  try {
    if (co === 'ensure') console.log(JSON.stringify(await ensure()));
    else if (co === 'status') {
      const d = czytajJson(path.join(projekt().dane, 'duet.json'), {});
      const s = sesje().find(x => x.sessionId === d.sessionId);
      console.log(JSON.stringify(s ? { stan: 'działa', nazwa: s.name, status: s.status } : { stan: 'zamknięty' }));
    } else throw new Error('Użycie: node duet.mjs ensure | status');
  } catch (e) { console.error(`Błąd: ${e.message}`); process.exitCode = 1; }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  await main(process.argv[2]);
