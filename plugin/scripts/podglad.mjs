// Czyta zapis sesji Sonneta przyrostowo i składa z niego stan do panelu. Bez importów Node.
import { policz } from './licz.mjs';

// od: pomija wiersze starsze niż ten czas; agent: zapis podagenta.
export const pusty = (od = 0, agent = false) => ({ od, agent, polecenia: 0, pozycja: 0, odpowiedzi: new Map(), kroki: [], pliki: new Set(), zadanie: '', stan: 'gotowy', ostatnio: 0, kontekst: 0 });

const nazwaPliku = p => String(p || '').split(/[\\/]/).pop();
const skroc = t => String(t || '').replace(/\s+/g, ' ').trim();

export function opisKroku(n, w = {}) {
  if (['Write', 'Edit', 'NotebookEdit'].includes(n)) return `zapis ${nazwaPliku(w.file_path || w.notebook_path)}`;
  if (n === 'Read') return `czyta ${nazwaPliku(w.file_path)}`;
  if (n === 'Bash' || n === 'PowerShell') return skroc(w.description || w.command);
  if (n === 'Grep' || n === 'Glob') return `szuka ${skroc(w.pattern)}`;
  if (n === 'SendMessage') return 'odpisuje Opusowi';
  return n;
}

// Pierwszy wiersz zadania: z wiadomości Opusa albo wpisany przez użytkownika.
function trescZadania(c) {
  if (typeof c !== 'string') c = Array.isArray(c) && !c.some(x => x.type === 'tool_result') ? c.map(x => x.text || '').join('\n') : '';
  const m = c.match(/<cross-session-message[^>]*>\s*([\s\S]*?)<\/cross-session-message>/);
  const t = (m ? m[1] : c).replace(/<system-reminder[\s\S]*?<\/system-reminder[^>]*>/g, '').trim();
  return t.startsWith('<') ? '' : skroc(t.split('\n')[0]);
}

export function dopisz(s, tekst) {
  for (const linia of tekst.split('\n')) {
    if (!linia.includes('"type":"assistant"') && !linia.includes('"type":"user"')) continue;
    let w; try { w = JSON.parse(linia); } catch { continue; }
    if ((w.isSidechain && !s.agent) || w.isMeta || w.isCompactSummary || !w.message) continue;
    if (s.od && !(Date.parse(w.timestamp) >= s.od)) continue;
    if (w.type !== 'assistant' && w.type !== 'user') continue;
    s.ostatnio = Date.parse(w.timestamp) || s.ostatnio;
    if (w.type === 'user') {
      const t = trescZadania(w.message.content);
      if (t) {
        s.zadanie = t; s.stan = 'pracuje';
        if (!JSON.stringify(w.message.content).includes('<cross-session-message')) s.polecenia++;
      }
      continue;
    }
    const u = w.message.usage;
    if (u && w.message.model !== '<synthetic>') {
      s.odpowiedzi.set(w.message.id, { type: 'assistant', timestamp: w.timestamp, message: { id: w.message.id, model: w.message.model, usage: u } });
      s.kontekst = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    }
    for (const c of w.message.content || []) {
      if (c.type !== 'tool_use') continue;
      s.kroki = [...s.kroki, opisKroku(c.name, c.input)].slice(-50);
      if (['Write', 'Edit', 'NotebookEdit'].includes(c.name)) s.pliki.add(nazwaPliku(c.input?.file_path || c.input?.notebook_path));
    }
    s.stan = ['end_turn', 'stop_sequence', 'refusal'].includes(w.message.stop_reason) ? 'gotowy' : 'pracuje';
  }
  return s;
}

// Wszystkie tokeny razem z ponownym czytaniem rozmowy z cache, które jest osobno w `cache`.
export function tokeny(s) {
  const suma = { tokeny: 0, cache: 0 };
  for (const m of policz([...s.odpowiedzi.values()]).modele) {
    suma.tokeny += m.wejscie + m.zapis5m + m.zapis1h + m.odczyt + m.wyjscie;
    suma.cache += m.odczyt;
  }
  return suma;
}

export function ileTokenow(n) {
  if (n < 1000) return String(n);
  if (n < 999500) return `${Math.round(n / 1000)} tys.`;
  return `${(n / 1e6).toFixed(1).replace('.', ',')} mln`;
}

// Suma kilku zapisów. Ta sama odpowiedź w dwóch plikach (np. po /branch) liczy się raz.
export function razem(lista) {
  const odpowiedzi = new Map(), pliki = new Set();
  let polecenia = 0;
  for (const s of lista) {
    for (const [id, w] of s.odpowiedzi) odpowiedzi.set(id, w);
    for (const p of s.pliki) pliki.add(p);
    polecenia += s.polecenia;
  }
  return { odpowiedzi, pliki, polecenia, ...tokeny({ odpowiedzi }) };
}

export function ileTrwa(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

// Lista zadań projektu: `- [~]` w toku, `- [ ]` zaplanowane, `- [x]` zrobione.
export function listaZadan(tekst) {
  const l = { '~': [], ' ': [], x: [] };
  for (const [, z, t] of String(tekst || '').matchAll(/^\s*[-*] \[([ ~xX])\] +(.+?)\s*$/gm)) l[z.toLowerCase()].push(t);
  return { wToku: l['~'], zaplanowane: l[' '], zrobione: l.x };
}

// Od kilku minut bez ruchu: zwykle czeka na zgodę w swojej karcie.
export function status(s, teraz) {
  const min = Math.floor((teraz - s.ostatnio) / 60000);
  if (s.stan === 'gotowy') return { tekst: 'czeka na zadanie', kolor: 'green' };
  if (min >= 5) return { tekst: `bez ruchu od ${min} min, zajrzyj do karty`, kolor: 'yellow' };
  return { tekst: 'pracuje', kolor: 'cyan' };
}
