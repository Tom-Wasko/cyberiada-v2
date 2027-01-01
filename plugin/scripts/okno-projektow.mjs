#!/usr/bin/env node
// Projekty: osobne okno z listą wszystkich projektów. Czyta pliki z dysku, nie zużywa tokenów.
//   otworz              nowe okno Windows Terminal (albo to już otwarte)
//   pokaz               lista w bieżącym oknie
//   dodaj <folder>      wpisuje projekt na listę
//   archiwizuj <folder> wpisuje go do archiwum; folder projektu zostaje bez zmian
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DOM } from './wspolne.mjs';
import { projekty, wpisz } from './rejestr.mjs';

const TEN = fileURLToPath(import.meta.url), ZNAK_ZYCIA = path.join(DOM, 'projekty.otwarte');
const TYTUL = 'Projekty';
const s = (kod, t) => `\x1b[${kod}m${t}\x1b[0m`;

export function kiedy(t, teraz = Date.now()) {
  if (!t) return 'nigdy';
  const polnoc = x => new Date(x).setHours(0, 0, 0, 0), dni = Math.round((polnoc(teraz) - polnoc(t)) / 86400000);
  return dni <= 0 ? 'dziś' : dni === 1 ? 'wczoraj' : `${dni} dni temu`;
}

// Składa ekran jako listę wierszy. `stan`: { wybrany, archiwum }.
export function ekran(wszystkie, stan, { szer = 100, wys = 30, teraz = Date.now() } = {}) {
  const lista = wszystkie.filter(p => p.archiwum === stan.archiwum), ile = wszystkie.filter(p => p.archiwum).length;
  const utnij = (t, n = szer - 2) => (t.length > n ? t.slice(0, Math.max(0, n - 1)) + '…' : t);
  const klawisze = ['↑↓ wybór', 'Enter otwórz', stan.archiwum ? 'a przywróć' : 'a do archiwum', stan.archiwum ? 'Tab bieżące' : `Tab archiwum (${ile})`, 'q zamknij'].join('  ·  ');
  const w = ['', ' ' + s('1', utnij(stan.archiwum ? `${TYTUL}: archiwum` : TYTUL)), ''];
  if (!lista.length) w.push(' ' + s('2', utnij(stan.archiwum ? 'Archiwum jest puste.' : 'Nie ma jeszcze projektów. Pojawią się po pierwszej wiadomości w folderze.')));
  const p = lista[Math.min(stan.wybrany, lista.length - 1)];
  // Lista zajmuje najwyżej połowę okna i przewija się za wyborem.
  const okno = Math.max(3, Math.floor(wys / 2) - 4), od = Math.max(0, Math.min(stan.wybrany - okno + 1, lista.length - okno));
  const nazwa = Math.min(24, Math.max(8, ...lista.map(x => x.nazwa.length)));
  for (const x of lista.slice(od, od + okno)) {
    const czeka = x.pytania.length + x.doZapisania;
    const t = utnij(`${x === p ? '▸' : ' '} ${utnij(x.nazwa, nazwa).padEnd(nazwa)}  ${kiedy(x.ostatnio, teraz).padEnd(12)}  w toku ${x.wToku.length}  plan ${x.zaplanowane.length}${czeka ? `  czeka na Ciebie ${czeka}` : ''}`);
    w.push(' ' + (x === p ? s('1;36', t) : czeka ? s('33', t) : t));
  }
  if (lista.length > okno) w.push(' ' + s('2', `${lista.length} projektów, przewijaj strzałkami`));
  if (p) {
    w.push('', ' ' + s('2', '─'.repeat(Math.max(0, szer - 2))), ' ' + s('1', utnij(p.nazwa)) , ' ' + s('2', utnij(p.folder)));
    const dzial = (tytul, l, kolor) => { if (l.length) w.push('', ' ' + s('1', tytul), ...l.map(t => ' ' + (kolor ? s(kolor, utnij(`  ${t}`)) : utnij(`  ${t}`)))); };
    dzial('W toku', p.wToku, '36');
    dzial('Zaplanowane', p.zaplanowane);
    dzial('Czeka na Ciebie', [...p.pytania, ...(p.doZapisania ? [`Do zapisania: ${p.doZapisania} (w /panel tego projektu)`] : [])], '33');
    if (!p.wToku.length && !p.zaplanowane.length) w.push('', ' ' + s('2', 'Lista zadań jest pusta.'));
  }
  const miejsce = wys - 2;
  if (w.length > miejsce) w.splice(miejsce - 1, Infinity, ' ' + s('2', '  i więcej, powiększ okno'));
  while (w.length < miejsce) w.push('');
  return [...w, '', ' ' + s('2', utnij(klawisze))].slice(-wys);
}

const czyste = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE(CODE|_CODE|_PID|_EFFORT|_PLUGIN)|CYBERIADA_ROLA|CYBERIADA_NR)/i.test(k)));
const wt = argi => new Promise((ok, zle) => {
  const w = spawn('wt.exe', argi, { env: czyste(), detached: true, stdio: 'ignore' });
  w.on('error', e => zle(new Error(`Nie udało się otworzyć Windows Terminal: ${e.message}`)));
  w.on('spawn', () => { w.unref(); ok(); });
});

async function otworz() {
  const otwarty = Date.now() - (fs.statSync(ZNAK_ZYCIA, { throwIfNoEntry: false })?.mtimeMs || 0) < 10000;
  if (otwarty) return wt(['-w', 'projekty', 'focus-tab', '-t', '0']);
  return wt(['-w', 'projekty', 'new-tab', '--suppressApplicationTitle', '--title', TYTUL, process.execPath, TEN, 'pokaz', process.env.CLAUDE_CODE_EXECPATH || 'claude']);
}

function pokaz(claude = 'claude') {
  const wyj = process.stdout, stan = { wybrany: 0, archiwum: false };
  let lista = [], blad = '';
  const widoczne = () => lista.filter(p => p.archiwum === stan.archiwum);
  const rysuj = () => {
    stan.wybrany = Math.max(0, Math.min(stan.wybrany, widoczne().length - 1));
    const w = ekran(lista, stan, { szer: wyj.columns || 100, wys: wyj.rows || 30 });
    if (blad) w[w.length - 2] = ' ' + s('31', blad);
    wyj.write('\x1b[H' + w.map(x => x + '\x1b[K').join('\n') + '\x1b[J');
  };
  const odswiez = () => {
    try { lista = projekty(); fs.mkdirSync(DOM, { recursive: true }); fs.writeFileSync(ZNAK_ZYCIA, ''); } catch (e) { blad = e.message; }
    rysuj();
  };
  const koniec = () => { fs.rmSync(ZNAK_ZYCIA, { force: true }); wyj.write('\x1b[?25h\x1b[?1049l'); process.exit(0); };
  wyj.write('\x1b[?1049h\x1b[?25l');
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.on('keypress', async (znak, k) => {
    const p = widoczne()[stan.wybrany];
    blad = '';
    if (k.name === 'q' || k.name === 'escape' || (k.ctrl && k.name === 'c')) koniec();
    else if (k.name === 'up') stan.wybrany--;
    else if (k.name === 'down') stan.wybrany++;
    else if (k.name === 'tab') { stan.archiwum = !stan.archiwum; stan.wybrany = 0; }
    else if (k.name === 'a' && p) { wpisz(p.folder, !p.archiwum); lista = projekty(); }
    else if (k.name === 'return' && p) await wt(['-w', '0', 'new-tab', '-d', p.folder, claude]).catch(e => { blad = e.message; });
    rysuj();
  });
  wyj.on('resize', rysuj);
  for (const z of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.on(z, koniec);
  setInterval(odswiez, 3000);
  odswiez();
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(TEN)) {
  const [co, arg] = process.argv.slice(2);
  try {
    if (co === 'otworz') await otworz();
    else if (!co || co === 'pokaz') {
      if (!process.stdin.isTTY) throw new Error('Lista projektów potrzebuje okna terminala.');
      pokaz(arg);
    } else if ((co === 'dodaj' || co === 'archiwizuj') && arg) {
      if (!fs.existsSync(arg)) throw new Error(`Nie ma folderu: ${arg}`);
      const p = wpisz(arg, co === 'archiwizuj');
      console.log(p ? `${co === 'dodaj' ? 'Na liście' : 'W archiwum'}: ${p.dir}` : 'Katalog domowy nie jest projektem.');
    } else throw new Error('Użycie: node okno-projektow.mjs otworz | pokaz | dodaj <folder> | archiwizuj <folder>');
  } catch (e) { console.error(`Błąd: ${e.message}`); process.exitCode = 1; }
}
