#!/usr/bin/env node
// Pasek pod rozmową. Elementy wybiera ustawienie `pasek`. Nie zużywa tokenów.
import path from 'node:path';
import { ustawienia } from './wspolne.mjs';

let d = '';
for await (const x of process.stdin) d += x;
let j = {};
try { j = JSON.parse(d); } catch { /* pusty pasek jest lepszy niż błąd */ }
const kolor = (p, t) => `\x1b[${p >= 85 ? 31 : p >= 60 ? 33 : 32}m${t}\x1b[0m`;
let el = ['model', 'kontekst', 'limit5h', 'limitTyg'];
try { el = ustawienia().pasek ?? el; } catch { /* zepsute ustawienia nie mogą ukryć paska */ }
const c = j.context_window || {}, r = j.rate_limits || {};
const cz = [];
if (el.includes('katalog') && j.workspace?.current_dir) cz.push(path.basename(j.workspace.current_dir));
if (el.includes('model') && j.model?.display_name) cz.push(j.model.display_name);
if (el.includes('kontekst') && c.used_percentage != null)
  cz.push(`kontekst ${kolor(c.used_percentage, Math.round(c.used_percentage) + '%')} (${Math.round((c.total_input_tokens || 0) / 1000)} tys.)`);
const limit = (l, nazwa, opcje) => {
  if (l?.used_percentage == null) return;
  const reset = l.resets_at ? ` do ${new Date(l.resets_at * 1000).toLocaleString('pl-PL', opcje)}` : '';
  cz.push(`${nazwa} ${kolor(l.used_percentage, Math.round(l.used_percentage) + '%')}${reset}`);
};
if (el.includes('limit5h')) limit(r.five_hour, '5 h', { hour: '2-digit', minute: '2-digit' });
if (el.includes('limitTyg')) limit(r.seven_day, 'tydzień', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
if (el.includes('koszt') && j.cost?.total_cost_usd != null) cz.push(`${j.cost.total_cost_usd.toFixed(2)} USD`);
console.log(cz.join(' · '));
