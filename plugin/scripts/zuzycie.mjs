// Licznik tokenów i kosztu sesji Claude Code na podstawie jej zapisów (.jsonl).
// Użycie: node zuzycie.mjs <sessionId|plik.jsonl> [...] [--od ISO] [--do ISO] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLAUDE } from './wspolne.mjs';
import { policz } from './licz.mjs';

export { CENY, cennik, policz } from './licz.mjs';

function katalog(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return [];
    throw e;
  }
}

function jsonlePod(dir) {
  return katalog(dir).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return jsonlePod(p);
    return e.name.endsWith('.jsonl') ? [p] : [];
  });
}

// Pliki sesji: zapis główny i zapisy podagentów. Pusta lista = nie ma takiej sesji.
export function plikiSesji(arg, claude = CLAUDE) {
  if (arg.endsWith('.jsonl')) {
    if (!fs.existsSync(arg)) return [];
    return [arg, ...jsonlePod(path.join(arg.slice(0, -'.jsonl'.length), 'subagents'))];
  }
  const projekty = path.join(claude, 'projects');
  return katalog(projekty).filter((e) => e.isDirectory()).flatMap((e) => {
    const baza = path.join(projekty, e.name, arg);
    const glowny = fs.existsSync(`${baza}.jsonl`) ? [`${baza}.jsonl`] : [];
    return [...glowny, ...jsonlePod(path.join(baza, 'subagents'))];
  });
}

// Uszkodzone wiersze (np. urwany ostatni w trwającej sesji) są pomijane i zliczane.
function czytajWiersze(pliki) {
  const wiersze = [];
  let zle = 0;
  for (const plik of pliki) {
    for (const linia of fs.readFileSync(plik, 'utf8').split('\n')) {
      if (!linia.trim()) continue;
      try { wiersze.push(JSON.parse(linia)); } catch { zle++; }
    }
  }
  return { wiersze, zle };
}

function czasTrwania(od, koniec) {
  if (!od) return 'brak odpowiedzi';
  const s = Math.round((Date.parse(koniec) - Date.parse(od)) / 1000);
  return `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min ${s % 60} s (${od} – ${koniec})`;
}

function tabela(sesje) {
  const wiersze = [['sesja', 'model', 'odpowiedzi', 'wejście', 'zapis', 'odczyt', 'wyjście', 'USD']];
  for (const { sesja, modele } of sesje) {
    for (const m of modele) {
      wiersze.push([sesja, m.model, m.odpowiedzi, m.wejscie, m.zapis5m + m.zapis1h, m.odczyt, m.wyjscie,
        m.usd === null ? '?' : m.usd.toFixed(4)].map(String));
    }
  }
  const szer = wiersze[0].map((_, i) => Math.max(...wiersze.map((w) => w[i].length)));
  return wiersze.map((w) => w.map((k, i) => (i < 2 ? k.padEnd(szer[i]) : k.padStart(szer[i]))).join('  ')).join('\n');
}

function argumenty(argv) {
  const o = { sesje: [], od: null, do: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--od' || a === '--do') {
      const v = argv[++i];
      if (!v || Number.isNaN(Date.parse(v))) throw new Error(`${a} wymaga daty ISO`);
      o[a.slice(2)] = v;
    } else if (a.startsWith('--')) throw new Error(`nieznana opcja ${a}`);
    else o.sesje.push(a);
  }
  if (!o.sesje.length) throw new Error('użycie: zuzycie.mjs <sessionId|plik.jsonl> [...] [--od ISO] [--do ISO] [--json]');
  return o;
}

function main(argv) {
  const o = argumenty(argv);
  const sesje = o.sesje.map((arg) => {
    const pliki = plikiSesji(arg);
    if (!pliki.length) throw new Error(`nie ma sesji ${arg}`);
    const { wiersze, zle } = czytajWiersze(pliki);
    return { sesja: path.basename(arg, '.jsonl'), pliki: pliki.length, zleWiersze: zle, ...policz(wiersze, o) };
  });
  const usd = sesje.reduce((suma, s) => suma + s.usd, 0);
  const nieznane = [...new Set(sesje.flatMap((s) => s.nieznane))];
  for (const s of sesje) {
    if (s.zleWiersze) console.error(`Uwaga: ${s.sesja}: pominięte uszkodzone wiersze: ${s.zleWiersze}`);
  }
  if (nieznane.length) console.error(`OSTRZEŻENIE: nieznany model (${nieznane.join(', ')}): tokeny policzone, KOSZT POMINIĘTY, suma USD jest zaniżona.`);
  if (o.json) return console.log(JSON.stringify({ sesje, usd, nieznane }, null, 2));
  console.log(tabela(sesje));
  console.log(`\nSuma: ${usd.toFixed(4)} USD${nieznane.length ? ' (bez nieznanych modeli)' : ''}`);
  for (const s of sesje) console.log(`Czas ${s.sesja}: ${czasTrwania(s.pierwsza, s.ostatnia)}`);
  if (sesje.length > 1) {
    const od = sesje.map((s) => s.pierwsza).filter(Boolean).sort()[0];
    const koniec = sesje.map((s) => s.ostatnia).filter(Boolean).sort().at(-1);
    console.log(`Czas łącznie: ${czasTrwania(od, koniec)}`);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)); } catch (e) {
    console.error(`Błąd: ${e.message}`);
    process.exitCode = 1;
  }
}
