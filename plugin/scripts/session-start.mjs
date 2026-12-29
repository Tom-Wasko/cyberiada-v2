#!/usr/bin/env node
// Podaje sesji jej rolę i notatki projektu: przy starcie, /clear, po streszczeniu i po przejściu na Opusa.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOM, projekt, czytajJson, zapiszJson } from './wspolne.mjs';

let d = '';
for await (const x of process.stdin) d += x;
const we = JSON.parse(d || '{}');
const tu = path.dirname(fileURLToPath(import.meta.url));
const p = projekt(we.cwd);
const plikNotatek = path.join(p.dane, 'notatki.md');
const plikModelu = path.join(p.dane, 'opusy.json');
const sonnet = process.env.CYBERIADA_ROLA === 'sonnet';

const zmiana = we.hook_event_name === 'PostModelSwitch';

// Po /clear pole model może nie przyjść, więc pamiętamy, które procesy pracują na Opusie.
let opus = false;
if (!sonnet && !process.env.CYBERIADA_BEZ_DUETU) {
  const pid = process.env.CLAUDE_PID || we.session_id;
  const opusy = czytajJson(plikModelu, []);
  const model = zmiana ? we.to_model : we.model;
  opus = model ? /opus/i.test(model) : opusy.includes(pid);
  if (opus !== opusy.includes(pid))
    zapiszJson(plikModelu, opus ? [...opusy, pid].slice(-20) : opusy.filter(x => x !== pid));
  // Rolę po zmianie modelu podajemy tylko, gdy zmienił go użytkownik i rola jest nowa.
  if (zmiana && (we.source === 'resume' || we.source === 'auto' || opusy.includes(pid))) opus = false;
}

if ((sonnet && !zmiana) || opus) {
  if (sonnet) {
    // /clear nadaje nowe ID, a duet ma dalej trafiać do tej karty.
    const plik = path.join(p.dane, 'duet.json');
    const duet = czytajJson(plik, {});
    if (duet.sessionId !== we.session_id) zapiszJson(plik, { ...duet, sessionId: we.session_id });
  }
  // Stały adres skryptu: katalog pluginu zmienia się przy każdej wersji, a rola zostaje w historii rozmowy.
  const skrot = path.join(DOM, 'bin', 'duet.mjs');
  const tresc = `import { main } from ${JSON.stringify(pathToFileURL(path.join(tu, 'duet.mjs')).href)};\nawait main(process.argv[2]);\n`;
  fs.mkdirSync(path.dirname(skrot), { recursive: true });
  if (!fs.existsSync(skrot) || fs.readFileSync(skrot, 'utf8') !== tresc) fs.writeFileSync(skrot, tresc);
  const popraw = s => s.split(path.sep).join('/');
  let tekst = fs.readFileSync(path.join(tu, '..', 'roles', sonnet ? 'sonnet.md' : 'opus.md'), 'utf8')
    .replaceAll('{{DUET}}', popraw(skrot)).replaceAll('{{NOTATKI}}', popraw(plikNotatek));
  if (fs.existsSync(plikNotatek))
    tekst += `\n## Notatki projektu\n${fs.readFileSync(plikNotatek, 'utf8').slice(0, 6000)}\n`;
  // Wznowiona sesja zwykle ma rolę w historii, więc nie płacimy za nią drugi raz.
  let maRole = false;
  if (we.source === 'resume') try { maRole = fs.readFileSync(we.transcript_path, 'utf8').includes('# Cyberiada: duet, Twoja rola'); } catch { /* brak zapisu */ }
  if (!maRole)
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: we.hook_event_name || 'SessionStart', additionalContext: tekst } }));
}
