#!/usr/bin/env node
// Pasek pod rozmową: kreski, a pod nimi szczegóły w tych samych kolumnach. Elementy wybiera ustawienie `pasek`. Nie zużywa tokenów.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ustawienia, projekt, czytajJson, plikDuetu } from './wspolne.mjs';
import { pusty, dopisz, status } from './podglad.mjs';

let d = '';
for await (const x of process.stdin) d += x;
let j = {};
try { j = JSON.parse(d); } catch { /* pusty pasek jest lepszy niż błąd */ }
let el = ['model', 'kontekst', 'limit5h', 'limitTyg', 'szczegoly'];
try { el = ustawienia().pasek ?? el; } catch { /* zepsute ustawienia nie mogą ukryć paska */ }

const teraz = Date.now();
const farba = (k, t) => (t ? `\x1b[${k}m${t}\x1b[0m` : '');
const szary = t => farba(90, t);
const dlugosc = t => t.replace(/\x1b\[\d+m/g, '').length;
const kreski = (nazwa, p) => {
  const n = Math.min(10, Math.max(p > 0 ? 1 : 0, Math.round(p / 10)));
  const k = p >= 85 ? 31 : p >= 60 ? 33 : 32;
  return `${nazwa} ${farba(k, '━'.repeat(n))}${szary('─'.repeat(10 - n))} ${farba(k, `${Math.round(p)}%`)}`;
};
const godzina = (ms, opcje = {}) => new Date(ms).toLocaleString('pl-PL', { hour: '2-digit', minute: '2-digit', ...opcje });
const zaIle = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

// Kiedy limit 5 h skończy się przy dotychczasowym tempie. Pusto, gdy wystarczy do odnowienia albo za wcześnie na prognozę.
function koniecLimitu(p, reset) {
  const start = reset - 5 * 3600e3, minelo = teraz - start;
  if (p < 20 || p >= 100 || minelo < 15 * 60e3) return;
  const koniec = start + minelo * 100 / p;
  return koniec < reset ? koniec : undefined;
}

function galaz(cwd) {
  const g = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain', '--branch'], { cwd, encoding: 'utf8', timeout: 1000, windowsHide: true });
  if (g.status !== 0) return '';
  const [glowa, ...zmiany] = g.stdout.trimEnd().split('\n');
  const nazwa = glowa.replace(/^## (No commits yet on )?/, '').split('...')[0];
  return `${nazwa} · ${zmiany.length ? `zmienione pliki: ${zmiany.length}` : 'bez zmian'}`;
}

// Stan Sonneta z końcówki jego zapisu. Pokazujemy tylko, gdy ma zadanie w toku.
function stanSonneta(dane, nr) {
  const plik = czytajJson(path.join(dane, plikDuetu(nr)), {}).zapis;
  if (!plik || !fs.existsSync(plik)) return '';
  const f = fs.openSync(plik, 'r');
  try {
    const { size } = fs.fstatSync(f), ile = Math.min(size, 256 * 1024), b = Buffer.alloc(ile);
    fs.readSync(f, b, 0, ile, size - ile);
    const s = dopisz(pusty(), b.toString('utf8'));
    return s.stan === 'gotowy' ? '' : status(s, teraz).kolor;
  } finally { fs.closeSync(f); }
}
function sonnet(cwd) {
  const { dane } = projekt(cwd), stany = [1, 2, 3, 4].map(nr => stanSonneta(dane, nr)).filter(Boolean);
  if (!stany.length) return '';
  if (stany.includes('yellow')) return farba(33, 'Sonnet stoi, zajrzyj do karty');
  return farba(36, stany.length > 1 ? `Sonnety pracują: ${stany.length}` : 'Sonnet pracuje');
}
const bezBledu = f => { try { return f(); } catch { return ''; } };

const cwd = j.workspace?.current_dir, c = j.context_window || {}, r = j.rate_limits || {};
const kolumny = []; // [góra, dół]
if (el.includes('model') && j.model?.display_name) kolumny.push([j.model.display_name, szary(cwd ? path.basename(cwd) : '')]);
if (el.includes('kontekst') && c.used_percentage != null)
  kolumny.push([kreski('kontekst', c.used_percentage), szary(`${Math.round((c.total_input_tokens || 0) / 1000)} tys. tokenów`)]);
if (el.includes('limit5h') && r.five_hour?.used_percentage != null) {
  const p = r.five_hour.used_percentage, reset = r.five_hour.resets_at * 1000;
  const koniec = reset ? koniecLimitu(p, reset) : undefined;
  kolumny.push([kreski('5 h', p), koniec ? farba(33, `starczy do ok. ${godzina(koniec)}`) : szary(reset ? `odnowa za ${zaIle(reset - teraz)}` : '')]);
}
if (el.includes('limitTyg') && r.seven_day?.used_percentage != null) {
  const reset = r.seven_day.resets_at * 1000;
  kolumny.push([kreski('tydzień', r.seven_day.used_percentage), szary(reset ? `odnowa ${godzina(reset, { weekday: 'short' })}` : '')]);
}
const dwa = el.includes('szczegoly');
if (dwa && cwd) {
  const praca = [szary(bezBledu(() => galaz(cwd))), bezBledu(() => sonnet(cwd))];
  // Kreska oddziela limity od pracy w projekcie. Bez gita i Sonneta nie ma czego oddzielać.
  if (praca.some(dlugosc)) kolumny.push(praca.map(t => `${szary('│')}  ${t}`));
}

const wiersz = i => kolumny.map(k => k[i] + ' '.repeat(Math.max(dlugosc(k[0]), dwa ? dlugosc(k[1]) : 0) - dlugosc(k[i]))).join('   ').trimEnd();
console.log(dwa ? `${wiersz(0)}\n${wiersz(1)}` : wiersz(0));
