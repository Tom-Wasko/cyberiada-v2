#!/usr/bin/env node
// Pasek: model, kontekst, limit 5 h i tygodniowy. Nie zużywa tokenów.
let d = '';
for await (const x of process.stdin) d += x;
let j = {};
try { j = JSON.parse(d); } catch { /* pusty pasek jest lepszy niż błąd */ }
const kolor = (p, t) => `\x1b[${p >= 85 ? 31 : p >= 60 ? 33 : 32}m${t}\x1b[0m`;
const c = j.context_window || {}, r = j.rate_limits || {};
const cz = [j.model?.display_name].filter(Boolean);
if (c.used_percentage != null)
  cz.push(`kontekst ${kolor(c.used_percentage, Math.round(c.used_percentage) + '%')} (${Math.round((c.total_input_tokens || 0) / 1000)} tys.)`);
const limit = (l, nazwa, opcje) => {
  if (l?.used_percentage == null) return;
  const reset = l.resets_at ? ` do ${new Date(l.resets_at * 1000).toLocaleString('pl-PL', opcje)}` : '';
  cz.push(`${nazwa} ${kolor(l.used_percentage, Math.round(l.used_percentage) + '%')}${reset}`);
};
limit(r.five_hour, '5 h', { hour: '2-digit', minute: '2-digit' });
limit(r.seven_day, 'tydzień', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
console.log(cz.join(' · '));
