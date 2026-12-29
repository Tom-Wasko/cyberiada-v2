// Licznik tokenów i kosztu sesji Claude Code na podstawie jej zapisów (.jsonl).
// Użycie: node zuzycie.mjs <sessionId|plik.jsonl> [...] [--od ISO] [--do ISO] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLAUDE } from './wspolne.mjs';

// USD za 1 mln tokenów.
const OPUS = { wejscie: 4, zapis5m: 5, zapis1h: 8, odczyt: 0.20, wyjscie: 20 };
const SONNET = { wejscie: 2, zapis5m: 2.50, zapis1h: 4, odczyt: 0.10, wyjscie: 10 };
const HAIKU = { wejscie: 0.10, zapis5m: 0.125, zapis1h: 0.20, odczyt: 0.01, wyjscie: 0.50, prog: 100000, mnoznik: 5 };

export const CENY = {
  'opus-5-5': OPUS, 'opus-5-6': OPUS,
  'sonnet-5-5': SONNET, 'sonnet-5-6': SONNET,
  'haiku-5-5': HAIKU,
};

const POLA = ['odpowiedzi', 'wejscie', 'zapis5m', 'zapis1h', 'odczyt', 'wyjscie'];

export function cennik(model) {
  const nazwa = String(model).replace(/^claude-/, '').replace(/-\d{8}$/, '');
  return Object.hasOwn(CENY, nazwa) ? CENY[nazwa] : null;
}

function tokeny(u) {
  const c = u.cache_creation;
  return {
    odpowiedzi: 1,
    wejscie: u.input_tokens || 0,
    zapis5m: (c ? c.ephemeral_5m_input_tokens : u.cache_creation_input_tokens) || 0,
    zapis1h: c?.ephemeral_1h_input_tokens || 0,
    odczyt: u.cache_read_input_tokens || 0,
    wyjscie: u.output_tokens || 0,
  };
}

function koszt(t, c) {
  const prompt = t.wejscie + t.odczyt + t.zapis5m + t.zapis1h;
  const razy = c.prog && prompt > c.prog ? c.mnoznik : 1;
  return razy * (t.wejscie * c.wejscie + t.zapis5m * c.zapis5m + t.zapis1h * c.zapis1h
    + t.odczyt * c.odczyt + t.wyjscie * c.wyjscie) / 1e6;
}

// Czysta funkcja: z wierszy zapisu (obiektów) liczy zużycie na model.
// Jedna odpowiedź to jedno message.id; liczy się jej ostatni wiersz.
export function policz(wiersze, { od = null, do: koniec = null } = {}) {
  const odpowiedzi = new Map();
  for (const w of wiersze) {
    const m = w?.message;
    if (w?.type !== 'assistant' || !m?.usage || m.model === '<synthetic>') continue;
    odpowiedzi.set(m.id ?? w, w);
  }
  const min = od === null ? -Infinity : Date.parse(od);
  const max = koniec === null ? Infinity : Date.parse(koniec);
  const modele = new Map();
  let pierwsza = Infinity, ostatnia = -Infinity;
  for (const w of odpowiedzi.values()) {
    const czas = Date.parse(w.timestamp);
    // Wiersz bez czasu nie mieści się w żadnym zadanym przedziale.
    if (Number.isNaN(czas) ? od !== null || koniec !== null : czas < min || czas > max) continue;
    if (!Number.isNaN(czas)) { pierwsza = Math.min(pierwsza, czas); ostatnia = Math.max(ostatnia, czas); }
    const { model = '?', usage } = w.message;
    const c = cennik(model);
    let s = modele.get(model);
    if (!s) modele.set(model, s = { model, ...Object.fromEntries(POLA.map((p) => [p, 0])), usd: c ? 0 : null });
    const t = tokeny(usage);
    for (const p of POLA) s[p] += t[p];
    if (c) s.usd += koszt(t, c);
  }
  const lista = [...modele.values()].sort((a, b) => a.model.localeCompare(b.model));
  return {
    modele: lista,
    usd: lista.reduce((suma, s) => suma + (s.usd ?? 0), 0),
    nieznane: lista.filter((s) => s.usd === null).map((s) => s.model),
    pierwsza: pierwsza === Infinity ? null : new Date(pierwsza).toISOString(),
    ostatnia: ostatnia === -Infinity ? null : new Date(ostatnia).toISOString(),
  };
}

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
