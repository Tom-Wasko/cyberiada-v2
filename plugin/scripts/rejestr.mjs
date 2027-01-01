// Spis projektów: w katalogu danych każdego leży projekt.json z adresem jego folderu.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DOM, CLAUDE, projekt, czytajJson, zapiszJson } from './wspolne.mjs';
import { listaZadan } from './podglad.mjs';

const DZIEN = 86400000, OGON = 512 * 1024;
const katalog = path.join(DOM, 'projekty');

// Praca w projekcie wyjmuje go z archiwum. Katalog domowy nie jest projektem.
export function wpisz(folder, archiwum = false) {
  const p = projekt(folder), plik = path.join(p.dane, 'projekt.json');
  if (p.dir.toLowerCase() === os.homedir().toLowerCase()) return null;
  const stary = czytajJson(plik, {}), nowy = { folder: p.dir, ...(archiwum ? { archiwum: true } : {}) };
  if (JSON.stringify(stary) !== JSON.stringify(nowy)) zapiszJson(plik, nowy);
  return p;
}

// Czas ostatniej odpowiedzi w zapisie rozmowy. Czytamy tylko koniec pliku i tylko po zmianie.
const pamiec = new Map();
function ostatniaOdpowiedz(plik, { size, mtimeMs }) {
  const klucz = `${size} ${mtimeMs}`, z = pamiec.get(plik);
  if (z?.klucz === klucz) return z.czas;
  const ile = Math.min(size, OGON), b = Buffer.alloc(ile), f = fs.openSync(plik, 'r');
  try { fs.readSync(f, b, 0, ile, size - ile); } finally { fs.closeSync(f); }
  let czas = size > OGON ? mtimeMs : 0;
  for (const linia of b.toString('utf8').split('\n').reverse()) {
    if (!linia.includes('"type":"assistant"')) continue;
    try { const t = Date.parse(JSON.parse(linia).timestamp); if (t) { czas = t; break; } } catch { /* urwany wiersz */ }
  }
  pamiec.set(plik, { klucz, czas });
  return czas;
}

// Kiedy ostatnio Claude pracował w tym folderze (0 = nigdy).
export function ostatniaPraca(folder) {
  const k = path.join(CLAUDE, 'projects', folder.replace(/[^a-zA-Z0-9]/g, '-'));
  if (!fs.existsSync(k)) return 0;
  const pliki = fs.readdirSync(k).filter(n => n.endsWith('.jsonl')).map(n => ({ plik: path.join(k, n), st: fs.statSync(path.join(k, n)) }))
    .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, 5);
  return Math.max(0, ...pliki.map(x => ostatniaOdpowiedz(x.plik, x.st)));
}

// Tekst dla Claude'a, gdy użytkownik wraca po co najmniej 3 dniach.
export function poPrzerwie(ostatnio, teraz = Date.now()) {
  const dni = Math.floor((teraz - ostatnio) / DZIEN);
  if (!ostatnio || dni < 3) return '';
  return `Użytkownik wraca do tego projektu po ${dni} dniach. Zacznij odpowiedź od trzech krótkich zdań: co było ostatnio robione, co zostało i co proponujesz teraz. Weź to z listy zadań, notatek, rozmowy i historii gita, bez długiego szukania. Potem zajmij się jego wiadomością.`;
}

const tekst = plik => { try { return fs.readFileSync(plik, 'utf8'); } catch { return ''; } };

// Wszystkie projekty, najświeższe na górze. Foldery, których już nie ma, pomijamy.
export function projekty() {
  if (!fs.existsSync(katalog)) return [];
  const propozycje = czytajJson(path.join(DOM, 'propozycje.json'), []);
  const l = [];
  for (const id of fs.readdirSync(katalog)) {
    const dane = path.join(katalog, id);
    let w; try { w = czytajJson(path.join(dane, 'projekt.json')); } catch { continue; }
    if (!w?.folder || !fs.existsSync(w.folder)) continue;
    const { wToku, zaplanowane } = listaZadan(tekst(path.join(dane, 'zadania.md')));
    l.push({
      id, folder: w.folder, nazwa: path.basename(w.folder), archiwum: !!w.archiwum, ostatnio: ostatniaPraca(w.folder), wToku, zaplanowane,
      pytania: tekst(path.join(dane, 'pytania.md')).split(/\r?\n/).map(x => x.replace(/^\s*[-*]\s+/, '').trim()).filter(x => x && !x.startsWith('#')),
      doZapisania: propozycje.filter(p => p.stan === 'czeka' && p.projekt === id).length,
    });
  }
  return l.sort((a, b) => b.ostatnio - a.ostatnio);
}
