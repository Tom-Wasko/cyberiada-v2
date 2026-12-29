#!/usr/bin/env node
// Przełącznik: v2 = cyberiada v2, v1 = poprzednia konfiguracja ~/.claude.
//   node wersja.mjs status
//   node wersja.mjs v2 [wpis ...]   wpisy względem ~/.claude, np. rules/baza.md skills/hej
//                                   (podane zastępują zapamiętane, bez podania użyte są zapamiętane)
//   node wersja.mjs v1
//   node wersja.mjs zgoda-duet tak|nie   czy Opus może sam otwierać kartę Sonneta (tylko w v2)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOM, CLAUDE, czytajJson, zapiszJson, ustawienia } from './wspolne.mjs';

const ARCH = path.join(DOM, 'archiwum-v1');
const STAN = path.join(ARCH, 'stan.json');
const SETTINGS = path.join(CLAUDE, 'settings.json');
const PLUGIN = 'cyberiada@cyberiada';

// Jedyne polecenie, na które pozwala zgoda. Musi być takie samo jak w roles/opus.md.
export const REGULA = `Bash(node "${path.join(DOM, 'bin', 'duet.mjs').split(path.sep).join('/')}" ensure)`;
function ustawRegule(s, ma) {
  const allow = s.permissions?.allow || [];
  if (ma === allow.includes(REGULA)) return;
  if (ma) { s.permissions = { ...s.permissions, allow: [...allow, REGULA] }; return; }
  s.permissions.allow = allow.filter(r => r !== REGULA);
  if (!s.permissions.allow.length) delete s.permissions.allow;
  if (!Object.keys(s.permissions).length) delete s.permissions;
}

const jest = p => { try { fs.lstatSync(p); return true; } catch { return false; } };
const klucze = s => [
  ['statusLine'], ['autoCompactWindow'], ['enabledPlugins', PLUGIN],
  ...Object.keys(s.modelSettings || {})
    .filter(m => 'autoCompactWindow' in s.modelSettings[m]).map(m => ['modelSettings', m, 'autoCompactWindow']),
];
const wez = (o, k) => k.reduce((x, c) => x?.[c], o);
function ustaw(o, k, v) {
  const ost = k.at(-1);
  let x = o;
  for (const c of k.slice(0, -1)) {
    if (x[c] === undefined) { if (v === undefined) return; x[c] = {}; }
    x = x[c];
  }
  if (v === undefined) delete x[ost]; else x[ost] = v;
}

function sprawdzWpis(w) {
  const cel = path.resolve(CLAUDE, w);
  const wzgl = path.relative(CLAUDE, cel);
  if (!wzgl || wzgl.startsWith('..') || path.isAbsolute(wzgl)) throw new Error(`Wpis poza ~/.claude: ${w}`);
  // Gdy katalog nadrzędny jest linkiem, przenosilibyśmy prawdziwe pliki z jego celu.
  for (let d = path.dirname(cel); d !== path.resolve(CLAUDE); d = path.dirname(d))
    if (jest(d) && fs.lstatSync(d).isSymbolicLink())
      throw new Error(`${path.relative(CLAUDE, d)} jest linkiem. Podaj sam link zamiast ${w}`);
  return wzgl.split(path.sep).join('/');
}

// rename przenosi sam link, nigdy jego cel. Przy błędzie cofa wszystko.
function przenies(wpisy, z, doo) {
  for (const w of wpisy) {
    if (!jest(path.join(z, w))) throw new Error(`Brak: ${path.join(z, w)}`);
    if (jest(path.join(doo, w))) throw new Error(`Miejsce zajęte: ${path.join(doo, w)}`);
  }
  const zrobione = [];
  try {
    for (const w of wpisy) {
      fs.mkdirSync(path.dirname(path.join(doo, w)), { recursive: true });
      fs.renameSync(path.join(z, w), path.join(doo, w));
      zrobione.push(w);
    }
  } catch (e) {
    for (const w of zrobione.reverse()) fs.renameSync(path.join(doo, w), path.join(z, w));
    throw e;
  }
}

// Usuwa tylko puste katalogi (rmdir odmawia przy zawartości), linków nie dotyka.
function usunPuste(dir) {
  if (!jest(dir) || !fs.lstatSync(dir).isDirectory()) return;
  for (const n of fs.readdirSync(dir)) usunPuste(path.join(dir, n));
  if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
}

// Wpisuje ustawienia cyberiady do obiektu settings. Używane też po zmianie odpowiedzi w instalatorze.
function zastosuj(s, poprzednie) {
  const u = ustawienia();
  for (const { k } of poprzednie) if (k.at(-1) === 'autoCompactWindow') ustaw(s, k, u.autocompact);
  if (u.pasek?.length === 0) ustaw(s, ['statusLine'], poprzednie.find(p => p.k[0] === 'statusLine')?.v);
  else {
    const pasek = path.join(path.dirname(fileURLToPath(import.meta.url)), 'statusline.mjs').split(path.sep).join('/');
    s.statusLine = { type: 'command', command: `node "${pasek}"` };
  }
  ustaw(s, ['enabledPlugins', PLUGIN], true);
  ustawRegule(s, u.zgodaDuet === true && u.duet !== false);
}

export function odswiez() {
  const stan = czytajJson(STAN);
  if (stan?.aktywna !== 'v2') return 'Cyberiada v2 nie jest włączona.';
  const s = czytajJson(SETTINGS, {});
  zastosuj(s, stan.poprzednie);
  zapiszJson(SETTINGS, s);
  return 'Ustawienia odświeżone. Działają w nowych sesjach.';
}

export function naV2(noweWpisy = []) {
  const stan = czytajJson(STAN, { aktywna: 'v1', wpisy: [] });
  if (stan.aktywna === 'v2') return 'Cyberiada v2 jest już włączona.';
  const wpisy = [...new Set((noweWpisy.length ? noweWpisy : stan.wpisy).map(sprawdzWpis))];
  const s = czytajJson(SETTINGS, {});
  if (jest(SETTINGS)) {
    fs.mkdirSync(ARCH, { recursive: true });
    fs.copyFileSync(SETTINGS, path.join(ARCH, `settings-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
  }
  const poprzednie = klucze(s).map(k => {
    let v = wez(s, k);
    // Instalacja włącza plugin, zanim ruszy przełącznik, a w v1 ma być wyłączony.
    if (k.at(-1) === PLUGIN && v) v = false;
    return v === undefined ? { k } : { k, v };
  });
  przenies(wpisy, CLAUDE, path.join(ARCH, 'wpisy'));
  try {
    zastosuj(s, poprzednie);
    zapiszJson(STAN, { aktywna: 'v2', wpisy, poprzednie });
    zapiszJson(SETTINGS, s);
  } catch (e) {
    przenies(wpisy, path.join(ARCH, 'wpisy'), CLAUDE);
    zapiszJson(STAN, stan);
    throw e;
  }
  return `Włączona cyberiada v2. Odłożone wpisy: ${wpisy.length}. Działa w nowych sesjach.`;
}

export function naV1() {
  const stan = czytajJson(STAN);
  if (!stan || stan.aktywna !== 'v2') return 'Poprzednia konfiguracja jest już włączona.';
  const s = czytajJson(SETTINGS, {});
  przenies(stan.wpisy, path.join(ARCH, 'wpisy'), CLAUDE);
  try {
    for (const { k, v } of stan.poprzednie) ustaw(s, k, v);
    ustawRegule(s, false);
    if (s.enabledPlugins && !Object.keys(s.enabledPlugins).length) delete s.enabledPlugins;
    zapiszJson(SETTINGS, s);
    zapiszJson(STAN, { aktywna: 'v1', wpisy: stan.wpisy });
    usunPuste(path.join(ARCH, 'wpisy'));
  } catch (e) {
    przenies(stan.wpisy, CLAUDE, path.join(ARCH, 'wpisy'));
    throw e;
  }
  return `Przywrócona poprzednia konfiguracja (${stan.wpisy.length} wpisów). Działa w nowych sesjach.`;
}

export function zgodaDuet(tak) {
  const plik = path.join(DOM, 'ustawienia.json');
  zapiszJson(plik, { ...czytajJson(plik, {}), zgodaDuet: tak });
  if (czytajJson(STAN, {}).aktywna === 'v2') {
    const s = czytajJson(SETTINGS, {});
    ustawRegule(s, tak);
    zapiszJson(SETTINGS, s);
  }
  return tak ? `Zgoda zapisana. Reguła w v2: ${REGULA}` : 'Zgoda cofnięta, reguła usunięta.';
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [co, ...reszta] = process.argv.slice(2);
  try {
    if (co === 'v2') console.log(naV2(reszta));
    else if (co === 'v1') console.log(naV1());
    else if (co === 'zgoda-duet' && ['tak', 'nie'].includes(reszta[0])) console.log(zgodaDuet(reszta[0] === 'tak'));
    else if (!co || co === 'status') {
      const st = czytajJson(STAN, { aktywna: 'v1', wpisy: [] });
      console.log(`Aktywna: ${st.aktywna}. Zapamiętane wpisy v1: ${st.wpisy.length ? st.wpisy.join(', ') : 'brak'}`);
    } else throw new Error('Użycie: node wersja.mjs status | v2 [wpis ...] | v1 | zgoda-duet tak|nie');
  } catch (e) { console.error(`Błąd: ${e.message}`); process.exitCode = 1; }
}
