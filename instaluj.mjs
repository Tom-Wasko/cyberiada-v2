#!/usr/bin/env node
// Instalator cyberiady v2.
//   node instaluj.mjs                 pytania i instalacja (ponownie: zmiana odpowiedzi)
//   node instaluj.mjs --domyslne      bez pytań
//   node instaluj.mjs --aktualizuj    pobiera nową wersję
//   node instaluj.mjs --odinstaluj    przywraca poprzednią konfigurację
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync, spawn } from 'node:child_process';
import { DOM, CLAUDE, czytajJson, zapiszJson } from './plugin/scripts/wspolne.mjs';
import { naV1, naV2, odswiez } from './plugin/scripts/wersja.mjs';

const TU = import.meta.dirname;
const USTAWIENIA = path.join(DOM, 'ustawienia.json');
const flagi = new Set(process.argv.slice(2));
const znane = ['--domyslne', '--aktualizuj', '--odinstaluj', '--bez-pluginu'];
const claude = process.env.CLAUDE_CODE_EXECPATH || 'claude';

export const PYTANIA = [
  { k: 'duet', p: 'Duet: Opus może zlecać duże zadania stałemu Sonnetowi w osobnej karcie?', o: [
    ['tak', 'Tak, i może sam otwierać tę kartę (dodaje jedną regułę uprawnień)', { duet: true, zgodaDuet: true }],
    ['pytaj', 'Tak, ale otwarcie karty mogę musieć zatwierdzić', { duet: true, zgodaDuet: false }],
    ['nie', 'Nie, sam główny model', { duet: false, zgodaDuet: false }]], d: 1 },
  { k: 'powrot', p: 'Co ma otwierać samo `claude` w folderze?', o: [
    ['tak', 'Ostatnią rozmowę z tego folderu (nową zaczyna /clear)', { powrot: true }], ['nie', 'Zawsze nową rozmowę', { powrot: false }]], d: 0 },
  { k: 'github', p: 'Zapisywanie postępów w git i na GitHubie:', o: [
    ['push', 'Commit i push po każdym etapie planu, poza planem pytaj'], ['commit', 'Commit sam, push za moją zgodą'], ['nie', 'Tylko na moją prośbę']], d: 1 },
  { k: 'podpis', p: 'Dopisek o Claude w commitach:', o: [['nie', 'Bez dopisku'], ['tak', 'Zostaw domyślny']], d: 0 },
  { k: 'dokumentacja', p: 'Dokumentacja projektów:', o: [['krotka', 'Tylko aktualny README'], ['pelna', 'Pełna, w folderze docs'], ['nie', 'Bez dokumentacji']], d: 0 },
  { k: 'tempo', p: 'Jak lubisz prowadzić projekt?', o: [['etapy', 'Duże etapy: plan, a potem Claude pracuje sam'], ['kroki', 'Małe kroki: funkcja po funkcji, decyduję o każdej']], d: 0 },
  { k: 'pamiec', p: 'Ile cyberiada ma o Tobie zapamiętywać (tylko na tym komputerze)?', o: [
    ['normalna', 'Normalnie, do 60 wpisów'], ['mala', 'Mało, do 25 wpisów'], ['duza', 'Dużo, do 100 wpisów'], ['brak', 'Nic']], d: 0 },
  { k: 'analiza', p: 'Czy Haiku może co jakiś czas analizować Twoje wiadomości, żeby poznać Twój styl? Hasła i kontakty są wycinane, a treść trafia do Anthropic jak zwykła rozmowa.', o: [
    ['tak', 'Tak, także dotychczasową historię', { analiza: true }], ['nie', 'Nie', { analiza: false }]], d: 1, gdy: u => u.pamiec !== 'brak' },
  { k: 'pasek', p: 'Pasek pod rozmową:', o: [
    ['pelny', 'Dwa wiersze: model, kontekst i limity, a pod nimi szczegóły, git i Sonnet', { pasek: ['model', 'kontekst', 'limit5h', 'limitTyg', 'szczegoly'] }],
    ['krotki', 'Kontekst i limit 5 h', { pasek: ['kontekst', 'limit5h'] }],
    ['jeden', 'Jeden wiersz: model, kontekst i limity', { pasek: ['model', 'kontekst', 'limit5h', 'limitTyg'] }],
    ['nie', 'Zostaw mój obecny pasek', { pasek: [] }]], d: 0 },
  { k: 'autocompact', p: 'Kiedy streszczać długą rozmowę?', o: [
    ['200', 'Przy 200 tys. tokenów (zalecane)', { autocompact: 200000 }], ['150', 'Przy 150 tys., oszczędniej, ale częściej', { autocompact: 150000 }],
    ['400', 'Przy 400 tys., rzadko', { autocompact: 400000 }]], d: 0 },
];

// Która opcja odpowiada zapisanym ustawieniom, żeby ponowna instalacja podpowiadała Twoje odpowiedzi.
export function obecna(q, u) {
  const i = q.o.findIndex(([v, , zm]) => zm ? Object.entries(zm).every(([k, x]) => JSON.stringify(u[k]) === JSON.stringify(x)) : u[q.k] === v);
  return i < 0 ? q.d : i;
}

// Własny odczyt wierszy: readline.question gubi wiersze, gdy odpowiedzi przychodzą z pliku.
function pytacz() {
  const rl = readline.createInterface({ input: process.stdin });
  const kolejka = [], czekaja = [];
  let koniec = false;
  rl.on('line', l => czekaja.length ? czekaja.shift()(l) : kolejka.push(l));
  rl.on('close', () => { koniec = true; for (const c of czekaja.splice(0)) c(null); });
  return { zapytaj: t => { process.stdout.write(t); return kolejka.length ? Promise.resolve(kolejka.shift()) : koniec ? Promise.resolve(null) : new Promise(r => czekaja.push(r)); }, zamknij: () => rl.close() };
}

async function wybierz(we, tytul, opcje, domyslna) {
  console.log(`\n${tytul}`);
  opcje.forEach((t, i) => console.log(`  ${i + 1}. ${t}${i === domyslna ? '  [Enter]' : ''}`));
  for (;;) {
    const o = await we.zapytaj('> ');
    if (o === null) throw new Error('Przerwane, nic nie zostało zmienione.');
    if (!o.trim()) return domyslna;
    const n = Number(o.trim());
    if (Number.isInteger(n) && n >= 1 && n <= opcje.length) return n - 1;
    console.log(`Wpisz liczbę od 1 do ${opcje.length}.`);
  }
}

// Własne reguły, skille i agenci w ~/.claude, które mogłyby się mieszać z cyberiadą.
function znalezione() {
  const l = [];
  if (fs.existsSync(path.join(CLAUDE, 'CLAUDE.md'))) l.push('CLAUDE.md');
  for (const k of ['rules', 'agents', 'skills', 'commands']) {
    const d = path.join(CLAUDE, k);
    let st; try { st = fs.lstatSync(d); } catch { continue; }
    if (st.isSymbolicLink()) { l.push(k); continue; }
    for (const n of fs.readdirSync(d)) if (!n.startsWith('.') && n !== 'synced') l.push(`${k}/${n}`);
  }
  return l;
}

function polecenie(argi, opis) {
  const r = spawnSync(claude, argi, { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`${opis}: ${(r.stderr || r.stdout || r.error?.message || '').trim().slice(0, 400)}`);
  return r.stdout;
}
function plugin() {
  if (flagi.has('--bez-pluginu')) return;
  const rynki = polecenie(['plugin', 'marketplace', 'list'], 'Lista źródeł');
  if (/\bcyberiada\b/.test(rynki)) polecenie(['plugin', 'marketplace', 'update', 'cyberiada'], 'Aktualizacja źródła');
  else polecenie(['plugin', 'marketplace', 'add', TU], 'Dodanie źródła');
  const jest = czytajJson(path.join(CLAUDE, 'plugins', 'installed_plugins.json'), {}).plugins?.['cyberiada@cyberiada'];
  polecenie(['plugin', jest ? 'update' : 'install', 'cyberiada@cyberiada'], 'Instalacja pluginu');
}

function wymagania() {
  const [a, b] = process.versions.node.split('.').map(Number);
  if (a < 20 || (a === 20 && b < 11)) throw new Error(`Potrzebny Node 20.11 lub nowszy, jest ${process.versions.node}.`);
  if (flagi.has('--bez-pluginu')) return;
  const w = polecenie(['--version'], 'Nie znalazłem Claude Code').match(/(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
  if (w && (w[0] - 2 || w[1] - 1 || w[2] - 296) < 0) throw new Error(`Potrzebny Claude Code 2.1.296 lub nowszy, jest ${w.join('.')}. Uruchom: claude update`);
}

async function instaluj() {
  wymagania();
  const stare = czytajJson(USTAWIENIA, {});
  const u = { ...stare };
  const v2 = czytajJson(path.join(DOM, 'archiwum-v1', 'stan.json'), {}).aktywna === 'v2';
  let odloz = [];
  if (flagi.has('--domyslne')) {
    for (const q of PYTANIA) { const [v, , zm] = q.o[obecna(q, stare)]; Object.assign(u, zm ?? { [q.k]: v }); }
  } else {
    console.log('Cyberiada v2: kilka pytań. Enter wybiera zaznaczoną odpowiedź, a uruchomienie ponownie pozwala ją zmienić.');
    const we = pytacz();
    try {
      for (const q of PYTANIA) {
        if (q.gdy && !q.gdy(u)) continue;
        const [v, , zm] = q.o[await wybierz(we, q.p, q.o.map(x => x[1]), obecna(q, stare))];
        Object.assign(u, zm ?? { [q.k]: v });
      }
      const l = v2 ? [] : znalezione();
      if (l.length) {
        const i = await wybierz(we, `W ~/.claude masz już własne wpisy: ${l.join(', ')}.\nCo z nimi zrobić na czas używania cyberiady?`,
          ['Zostaw, mają działać razem', 'Odłóż wszystkie (wrócą po przełączeniu na v1)'], 0);
        if (i === 1) odloz = l;
      }
    } finally { we.zamknij(); }
  }
  zapiszJson(USTAWIENIA, u);
  plugin();
  console.log(`\n${v2 ? odswiez() : naV2(odloz)}`);
  if (u.analiza && u.pamiec !== 'brak' && !czytajJson(path.join(DOM, 'nawyki.json'), {}).analiza && !flagi.has('--bez-pluginu')) {
    spawn(process.execPath, [path.join(TU, 'plugin/scripts/profil.mjs'), 'analizuj'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    console.log('Analiza Twojego stylu trwa w tle, zwykle do minuty.');
  }
  console.log(`Gotowe. Otwórz nową sesję Claude Code. Nie usuwaj folderu ${TU}, bo działa z niego pasek.`);
}

function aktualizuj() {
  const r = spawnSync('git', ['-C', TU, 'pull', '--ff-only'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git pull: ${r.stderr.trim()}`);
  console.log(r.stdout.trim());
  plugin();
  console.log(odswiez());
}

function odinstaluj() {
  console.log(naV1());
  if (!flagi.has('--bez-pluginu')) {
    polecenie(['plugin', 'uninstall', 'cyberiada@cyberiada'], 'Usunięcie pluginu');
    polecenie(['plugin', 'marketplace', 'remove', 'cyberiada'], 'Usunięcie źródła');
  }
  console.log(`Odinstalowane. Twój profil i notatki zostały w ${DOM}. Usuń ten folder ręcznie, jeśli ich nie chcesz.`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(import.meta.filename)) {
  try {
    const zla = [...flagi].find(f => !znane.includes(f));
    if (zla) throw new Error(`Nieznana opcja ${zla}. Dostępne: ${znane.slice(0, 3).join(', ')}`);
    if (flagi.has('--odinstaluj')) odinstaluj(); else if (flagi.has('--aktualizuj')) aktualizuj(); else await instaluj();
  } catch (e) { console.error(`\nBłąd: ${e.message}`); process.exitCode = 1; }
}
