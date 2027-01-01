#!/usr/bin/env node
// Podaje sesji zasady, profil i rolę: przy starcie, /clear, po streszczeniu i po przejściu na Opusa.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOM, projekt, czytajJson, zapiszJson, ustawienia, plikDuetu } from './wspolne.mjs';
import { tekstProfilu, propozycje, nawyki } from './profil.mjs';
import { preferencje } from './preferencje.mjs';
import { listaZadan } from './podglad.mjs';

const ZNAK = '# Cyberiada: zasady';
const PO_ILU_WPISACH = 150;

let d = '';
for await (const x of process.stdin) d += x;
const we = JSON.parse(d || '{}');
// Skrypty z `claude -p` mają działać bez naszych dodatków.
if (!/^sdk/.test(process.env.CLAUDE_CODE_ENTRYPOINT || '')) glowna();

function glowna() {
  const tu = path.dirname(fileURLToPath(import.meta.url));
  const u = ustawienia(), p = projekt(we.cwd);
  const sonnet = process.env.CYBERIADA_ROLA === 'sonnet';
  const zmiana = we.hook_event_name === 'PostModelSwitch';
  const opus = !sonnet && u.duet !== false && !process.env.CYBERIADA_BEZ_DUETU && czyOpus(p, zmiana);
  if (zmiana && !opus) return;

  if (sonnet) {
    // /clear nadaje nowe ID, a duet ma dalej trafiać do tej karty.
    const plik = path.join(p.dane, plikDuetu(process.env.CYBERIADA_NR)), duet = czytajJson(plik, {});
    if (duet.sessionId !== we.session_id || duet.zapis !== we.transcript_path)
      zapiszJson(plik, { ...duet, sessionId: we.session_id, zapis: we.transcript_path });
  }

  // Wznowiona sesja zwykle ma to już w historii, więc nie płacimy drugi raz.
  if (we.source === 'resume' && !zmiana)
    try { if (fs.readFileSync(we.transcript_path, 'utf8').includes(ZNAK)) return; } catch { /* brak zapisu */ }

  const notatki = path.join(p.dane, 'notatki.md'), zadania = path.join(p.dane, 'zadania.md');
  const rola = n => fs.readFileSync(path.join(tu, '..', 'roles', n), 'utf8').trim()
    .replaceAll('{{DUET}}', skrot('duet')).replaceAll('{{PROFIL}}', skrot('profil')).replaceAll('{{NOTATKI}}', prosto(notatki)).replaceAll('{{ZADANIA}}', prosto(zadania));

  // Kolejność jest stała, żeby wspólny początek trafiał do cache.
  const cz = [];
  if (!zmiana) {
    cz.push(rola('wspolne.md'));
    if (!sonnet) {
      cz.push(rola('zadania.md'));
      cz.push(preferencje(u));
      const profil = u.pamiec === 'brak' ? '' : tekstProfilu();
      if (profil) cz.push(`# Profil użytkownika\n${profil}`);
      if (u.pamiec !== 'brak') cz.push(rola('profil.md'));
    }
  }
  if (sonnet || opus) cz.push(rola(sonnet ? 'sonnet.md' : 'opus.md'));
  if (!zmiana && fs.existsSync(notatki)) cz.push(`# Notatki projektu\n${fs.readFileSync(notatki, 'utf8').slice(0, 6000).trim()}`);
  if (!zmiana && !sonnet && fs.existsSync(zadania)) {
    const l = listaZadan(fs.readFileSync(zadania, 'utf8'));
    const otwarte = [...l.wToku.map(x => `- [~] ${x}`), ...l.zaplanowane.map(x => `- [ ] ${x}`)].slice(0, 30);
    if (otwarte.length) cz.push(`# Otwarte zadania projektu\n${otwarte.join('\n')}`);
  }
  if (!zmiana && !sonnet && u.pamiec !== 'brak') cz.push(nauka(u, tu));
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: we.hook_event_name || 'SessionStart', additionalContext: cz.filter(Boolean).join('\n\n') } }));
}

function prosto(s) { return s.split(path.sep).join('/'); }

// Stały adres skryptu: katalog pluginu zmienia się z wersją, a rola zostaje w historii rozmowy.
function skrot(nazwa) {
  const tu = path.dirname(fileURLToPath(import.meta.url)), plik = path.join(DOM, 'bin', `${nazwa}.mjs`);
  const argi = nazwa === 'duet' ? '...process.argv.slice(2)' : 'process.argv.slice(2)';
  const tresc = `import { main } from ${JSON.stringify(pathToFileURL(path.join(tu, `${nazwa}.mjs`)).href)};\nawait main(${argi});\n`;
  fs.mkdirSync(path.dirname(plik), { recursive: true });
  if (!fs.existsSync(plik) || fs.readFileSync(plik, 'utf8') !== tresc) fs.writeFileSync(plik, tresc);
  return prosto(plik);
}

// Po /clear pole model może nie przyjść, więc pamiętamy, które procesy pracują na Opusie.
function czyOpus(p, zmiana) {
  const plik = path.join(p.dane, 'opusy.json'), pid = process.env.CLAUDE_PID || we.session_id;
  const opusy = czytajJson(plik, []), model = zmiana ? we.to_model : we.model;
  const opus = model ? /opus/i.test(model) : opusy.includes(pid);
  if (opus !== opusy.includes(pid)) zapiszJson(plik, opus ? [...opusy, pid].slice(-20) : opusy.filter(x => x !== pid));
  // Po zmianie modelu rolę podajemy raz i tylko, gdy zmienił go użytkownik.
  return opus && !(zmiana && (we.source === 'resume' || we.source === 'auto' || opusy.includes(pid)));
}

// Zlicza nawyki, w tle uruchamia okresową analizę i podaje najwyżej 2 propozycje do zapytania.
function nauka(u, tu) {
  try {
    const s = nawyki();
    if (u.analiza !== false && s.analiza && s.odAnalizy >= PO_ILU_WPISACH && we.source === 'startup')
      spawn(process.execPath, [path.join(tu, 'profil.mjs'), 'analizuj'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    const l = propozycje().filter(x => x.stan === 'czeka' && x.sekcja === 'rada').slice(0, 2); // reszta czeka w panelu
    if (!l.length) return '';
    return `# Propozycje do użytkownika\nPrzy dobrej okazji (po skończonym zadaniu, nie w trakcie) zapytaj o nie w polu pytania. Odpowiedź zapisz: \`node "${skrot('profil')}" odpowiedz <id> tak|nie\`.\n${l.map(x => `- ${x.id}: ${x.tekst}`).join('\n')}`;
  } catch { return ''; } // nauka nigdy nie może zepsuć startu sesji
}
