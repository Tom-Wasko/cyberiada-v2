// Panel /panel z zakładkami: sesja, agenci, zadania, do zapisania. Tryb nieobecności /auto. Czyta zapisy z dysku, nie zużywa tokenów.
import { pusty, dopisz, tokeny, ileTokenow, status, razem, ileTrwa, listaZadan } from '../scripts/podglad.mjs'
import * as N from '../scripts/nieobecnosc.mjs'

const PANEL = 'cyberiada-panel', SZEROKOSC = 54
const PORCJA = 2 * 1024 * 1024

let dane = null // katalog danych projektu
// Karty Sonneta: pierwsza stała, pozostałe otwierane za zgodą. zapis = plik sesji, alarm = o postoju już mówiliśmy.
const karty = [1, 2, 3, 4].map(nr => ({ nr, zapis: null, s: pusty(), alarm: false }))
const ktory = k => (k.nr > 1 ? `Sonnet ${k.nr}` : 'Sonnet')
let teraz = 0
let otwarty = false // otwieramy sami najwyżej raz na sesję
let zajety = false

const krotko = t => (t.length > 60 ? t.slice(0, 59) + '…' : t) || 'zadanie'

// Dokłada do `s` nowe wiersze zapisu. Zwraca, czy coś doszło.
async function doczytaj($, s, plik) {
  const { size } = await $.fs.stat(plik)
  let zmiana = false
  while (s.pozycja < size) {
    const tekst = await $.fs.read(plik, { offset: s.pozycja, length: Math.min(PORCJA, size - s.pozycja) })
    const koniec = tekst.lastIndexOf('\n') + 1
    if (!koniec) {
      // Niepełny wiersz: czekamy na resztę, a wiersz dłuższy niż porcja pomijamy.
      if (size - s.pozycja > PORCJA) { s.pozycja += PORCJA; continue }
      break
    }
    const cale = tekst.slice(0, koniec)
    dopisz(s, cale)
    s.pozycja += new TextEncoder().encode(cale).length
    zmiana = true
  }
  return zmiana
}

// Wszystko od włączenia Claude'a, także po /clear i powrocie do innej rozmowy.
let start = 0
const glowne = new Map(), agenci = new Map(), sonnety = new Map() // plik -> stan
let teczka = '' // zapis rozmowy otwartej teraz
let policzone = false
let stanOtwarty = false
let zakladka = 'teraz'
let liczy = false
let zadania = listaZadan('') // zadania.md projektu
let wTle = [], budziki = [] // stan z końca ostatniej tury
async function odswiezStan($) {
  if (!stanOtwarty || liczy) return
  liczy = true
  try {
    const czytaj = async (mapa, plik, agent) => {
      if (!plik || !(await $.fs.exists(plik))) return
      if (!mapa.has(plik)) mapa.set(plik, pusty(start, agent))
      await doczytaj($, mapa.get(plik), plik)
    }
    teczka = (await $.session.info()).transcriptPath
    for (const plik of new Set([...glowne.keys(), teczka])) {
      await czytaj(glowne, plik, false)
      const k = `${plik.replace(/\.jsonl$/, '')}/subagents`
      if (plik && (await $.fs.exists(k)))
        for (const x of await $.fs.list(k)) if (x.name.endsWith('.jsonl')) await czytaj(agenci, `${k}/${x.name}`, true)
    }
    for (const plik of new Set([...sonnety.keys(), ...karty.map(k => k.zapis)])) await czytaj(sonnety, plik, false)
    if (dane) zadania = listaZadan((await $.fs.exists(`${dane}/zadania.md`)) ? await $.fs.read(`${dane}/zadania.md`) : '')
    policzone = true
    teraz = await $.clock.now()
    $.ui.invalidate('ui.render')
  } finally { liczy = false }
}

async function ustalDane($) {
  if (dane) return true
  const w = await $.process.run(['node', `${$.plugin.root}/scripts/projekt.mjs`, await $.session.root()])
  if (w.exitCode === 0) dane = w.stdout.trim().replace(/\\/g, '/')
  return !!dane
}
const czytajDane = async ($, plik) => ((await $.fs.exists(`${dane}/${plik}`)) ? $.fs.read(`${dane}/${plik}`) : '')

// Powiadomienie z zakładką rysujemy sami nad polem wpisywania, bo dymek Claude Code po kliknięciu tylko znika.
let powiadomienia = [], nrPowiadomienia = 0
function powiadom($, cel, tekst) {
  const p = { key: `powiadomienie-${++nrPowiadomienia}`, cel, tekst }
  powiadomienia = [...powiadomienia, p].slice(-3)
  $.ui.invalidate('ui.render')
  $.clock.after(15000, () => { powiadomienia = powiadomienia.filter(x => x !== p); $.ui.invalidate('ui.render') })
}

function rysujPowiadomienia($, e) {
  const { Box, Button } = $.ui.resolve(e)
  const szer = Math.max(20, (e.props.bodyColumns || 80) - 6)
  return Box({ flexDirection: 'column', alignItems: 'flex-end', children: powiadomienia.map(({ key, cel, tekst }) => Button({
    key, label: tekst.length > szer ? tekst.slice(0, szer - 1) + '…' : tekst, variant: 'primary',
    onPress: () => { powiadomienia = powiadomienia.filter(p => p.cel !== cel); return otworzPanel($, cel) },
  })) })
}

// Bez podanej zakładki otwiera czekające wpisy albo ostatnio oglądaną.
async function otworzPanel($, cel) {
  stanOtwarty = true
  await odswiezZapis($)
  edytowany = ''
  if (cel) zakladka = cel
  else otworzZakladke()
  $.ui.invalidate('ui.render')
  await $.ui.open({ id: PANEL, title: 'Panel', focus: true, closeOnEscape: true, columns: SZEROKOSC })
  await odswiez($)
  await odswiezStan($)
}

// Wpisy czekające na zgodę. O nowym mówi powiadomienie, a o czekających od dawna jeden dymek na starcie.
let czekaja = [], znane = null
async function odswiezZapis($) {
  if (!(await ustalDane($))) return
  const plik = dane.replace(/\/projekty\/[^/]+$/, '/propozycje.json')
  if (!(await $.fs.exists(plik))) { znane ||= new Set(); return }
  let l
  try { l = JSON.parse(await $.fs.read(plik)) } catch { return } // trwa zapis, spróbujemy za chwilę
  const id = dane.split('/').pop()
  const nowe = l.filter(p => p.stan === 'czeka' && p.sekcja !== 'rada' && (!p.projekt || p.projekt === id))
  if (JSON.stringify(nowe) !== JSON.stringify(czekaja)) { czekaja = nowe; $.ui.invalidate('ui.render') }
  if (!znane) { if (nowe.length) przypomnij($) } else {
    const swieze = nowe.filter(p => !znane.has(p.id))
    if (swieze.length) powiadom($, 'zapis', `Zapisać? ${krotko(swieze[0].tekst)}${swieze.length > 1 ? ` (i ${swieze.length - 1} więcej)` : ''}`)
  }
  znane = new Set(nowe.map(p => p.id))
}
const przypomnij = $ => powiadom($, 'zapis', `Do zapisania: ${czekaja.length}`)

async function profil($, ...args) {
  const w = await $.process.run(['node', `${$.plugin.root}/scripts/profil.mjs`, ...args], { cwd: await $.session.root() })
  if (w.exitCode !== 0) $.ui.toast((w.stderr || 'Nie udało się zapisać').trim(), { timeoutMs: 8000 })
  return w.exitCode === 0
}
async function zdecyduj($, id, jak) {
  await profil($, 'odpowiedz', id, jak)
  await odswiezZapis($)
}

// Edycja wpisu w panelu. Enter zapisuje poprawioną treść, a przy błędzie pole zostaje otwarte.
let edytowany = ''
async function edytuj($, id) {
  edytowany = id
  $.ui.invalidate('ui.render')
  if (id) $.clock.after(100, () => $.ui.focus({ requestId: PANEL, key: `pole-${id}` }).catch(() => {}))
}
async function zapiszPoprawione($, id, tekst) {
  if (!(await profil($, 'zmien', id, tekst))) return
  if (await profil($, 'odpowiedz', id, 'tak')) edytowany = ''
  await odswiezZapis($)
  $.ui.invalidate('ui.render')
}

async function odswiez($) {
  if (zajety) return
  zajety = true
  try {
    await odswiezZapis($)
    if (!dane) return
    for (const k of karty) await odswiezKarte($, k)
  } finally { zajety = false }
}

async function odswiezKarte($, k) {
  const plik = `${dane}/duet${k.nr > 1 ? `-${k.nr}` : ''}.json`
  if (!(await $.fs.exists(plik))) return
  let duet
  try { duet = JSON.parse(await $.fs.read(plik)) } catch { return } // trwa zapis, spróbujemy za chwilę
  if (!duet.zapis) return
  if (duet.zapis !== k.zapis) { k.zapis = duet.zapis; k.s = pusty() }
  if (!(await $.fs.exists(k.zapis))) return
  const pierwszy = k.s.pozycja === 0
  const przedtem = k.s.stan
  if ((await $.fs.stat(k.zapis)).size < k.s.pozycja) k.s = pusty()
  const s = k.s
  const zmiana = await doczytaj($, s, k.zapis)
  const minuta = Math.floor(teraz / 60000)
  teraz = await $.clock.now()
  if (zmiana || Math.floor(teraz / 60000) !== minuta) $.ui.invalidate('ui.render')
  if (zmiana) k.alarm = pierwszy // starego postoju sprzed tej sesji nie zgłaszamy
  if (zmiana && !pierwszy && przedtem === 'pracuje' && s.stan === 'gotowy') powiadom($, 'teraz', `${ktory(k)} skończył: ${krotko(s.zadanie)}`)
  if (!k.alarm && status(s, teraz).kolor === 'yellow') {
    k.alarm = true
    powiadom($, 'teraz', `${ktory(k)} stoi od 5 minut. Zajrzyj do jego karty, może czeka na zgodę`)
  }
  if (zmiana && !pierwszy && s.stan === 'pracuje' && !otwarty) {
    otwarty = true
    if (!stanOtwarty) {
      zakladka = 'teraz'
      stanOtwarty = true
      await $.ui.open({ id: PANEL, title: 'Panel', columns: SZEROKOSC })
    }
  }
}

// Podpowiedź tylko wtedy, gdy długa rozmowa realnie kosztuje. Pusta = wiersz znika.
export function podpowiedz(tokeny, ciepla) {
  const tys = Math.round((tokeny || 0) / 1000)
  if (tys >= 80 && !ciepla) return `Cache wygasł: następna wiadomość zapisze od nowa ok. ${tys} tys. tokenów. Nowy temat? Taniej po /clear`
  return undefined
}

let ostatniaRada
async function sprawdzKontekst($) {
  const u = await $.session.usage()
  const rada = podpowiedz(u.context.tokens, u.promptCache ? u.promptCache.isWarm : true)
  if (rada !== ostatniaRada) { ostatniaRada = rada; $.ui.status(rada) }
}

// Jeden dymek na próg. Po odnowieniu limitu procent spada i progi działają od nowa.
const progi = {}
function pilnujLimitow($, limity) {
  for (const { kind, percentUsed, resetsAt } of limity || []) {
    const nazwa = { five_hour: '5 h', seven_day: 'tygodnia' }[kind]
    if (!nazwa) continue
    const prog = percentUsed >= 95 ? 95 : percentUsed >= 80 ? 80 : 0
    if (prog > (progi[kind] || 0)) {
      const d = new Date(resetsAt || NaN), dwie = n => String(n).padStart(2, '0')
      const dzien = kind === 'seven_day' ? `${dwie(d.getDate())}.${dwie(d.getMonth() + 1)} ` : ''
      const kiedy = Number.isNaN(d.getTime()) ? '' : `. Odnowi się ${dzien}o ${d.getHours()}:${dwie(d.getMinutes())}`
      powiadom($, 'teraz', `Limit ${nazwa}: zużyte ${Math.round(percentUsed)}%${kiedy}`)
    }
    progi[kind] = prog
  }
}

const rozmowa = ($, ...a) => $.process.run(['node', `${$.plugin.root}/scripts/rozmowa.mjs`, ...a])
const pusta = async $ => { const m = await $.session.messages(); return Array.isArray(m) && !m.some(x => x.role === 'user' || x.role === 'assistant') }
let zapamietana = null, ostatniWpis = 0
const PRZERWA = 3 * 86400000

// Samo `claude` w folderze wraca do ostatniej rozmowy. Gdy użytkownik zdążył coś napisać, nic nie zmieniamy.
async function wroc($, cwd) {
  if (!(await pusta($))) return
  const w = await rozmowa($, 'znajdz', cwd)
  const id = w.exitCode === 0 ? w.stdout.trim() : ''
  if (!id) return
  for (let i = 0; i < 5; i++) {
    if (!(await pusta($))) return
    try {
      const r = await $.session.load({ id })
      if (r.id) $.ui.toast('Wróciła poprzednia rozmowa. Nowa: /clear', { timeoutMs: 8000 })
      return
    } catch (b) { $.ui.log(`powrót do rozmowy: ${b.message}`) }
    await $.clock.sleep(500)
  }
}

// --- /auto: praca bez użytkownika ---
let auto = null // { od, doKiedy, zapytal, podsumowal, limit, wznow, lista, bezZmian }
const powiedz = ($, text, wait = true) => { $.prompt.submit({ text, wait }).catch(b => $.ui.log(`/auto: ${b.message}`)) }

async function poleceniaAuto($, args) {
  const co = String(args || '').trim(), t = await $.clock.now()
  if (/^(stop|wy[łl][ąa]cz|koniec)$/i.test(co)) {
    const byl = auto; auto = null
    return { text: byl ? 'Tryb nieobecności wyłączony.' : 'Tryb nieobecności nie był włączony.' }
  }
  if (!co && auto) return { text: `Pracuję sam do ${N.godzina(auto.doKiedy)}. Wyłącza to /auto stop albo dowolna wiadomość.` }
  const doKiedy = N.godzinaPowrotu(co, t)
  if (!doKiedy) return { text: 'Podaj godzinę powrotu, np. /auto 11:00' }
  if (!(await ustalDane($))) return { text: 'Nie udało się ustalić projektu. Spróbuj ponownie.' }
  auto = { od: t, doKiedy, zapytal: false, podsumowal: false, limit: false, wznow: 0, lista: null, bezZmian: 0 }
  const text = N.naStart(doKiedy, `${dane}/pytania.md`)
  // Polecenie spoza klawiatury nie może czekać na turę, więc wysyłamy je chwilę później.
  try { await $.prompt.submit({ text, consent: `Wpisane /auto ${co}` }) } catch { $.clock.after(100, () => powiedz($, text)) }
  return { text: `Pracuję sam do ${N.godzina(doKiedy)}. Zostań chwilę: pytania zadam od razu. Wyłącza to dowolna wiadomość.` }
}

async function pilnujAuto($) {
  if (!auto) return
  const t = await $.clock.now()
  if (t >= auto.doKiedy) { auto = null; return }
  if (auto.wznow && t >= auto.wznow) { auto.wznow = 0; auto.limit = false; powiedz($, N.POWTORKA) }
  if (!auto.podsumowal && t >= N.kiedyPodsumowac(auto.od, auto.doKiedy)) {
    auto.podsumowal = true
    // Przy wyczerpanym limicie wiadomość i tak by nie przeszła, a stan jest już zapisany.
    if (!auto.limit) powiedz($, N.naKoniecCzasu(auto.doKiedy), false)
  }
}

function limitAuto($, limity) {
  const przy = (rodzaj, prog) => (limity || []).find(x => x.kind === rodzaj && x.percentUsed >= prog)
  const tydzien = przy('seven_day', 95), l = tydzien || przy('five_hour', 90)
  if (!auto || auto.limit || !l) return
  const odnowa = Date.parse(l.resetsAt) + 60000
  auto.limit = true
  auto.wznow = odnowa < N.kiedyPodsumowac(auto.od, auto.doKiedy) ? odnowa : 0
  powiedz($, N.naLimit(tydzien ? 'tygodniowy' : '5 h', l.percentUsed, auto.wznow), false)
}

// Czy po skończonej turze kazać brać następne zadanie. Dwa razy bez zmian na liście = naprawdę nie ma co robić.
async function czyDalej($) {
  if (!auto || auto.limit || auto.podsumowal || wTle.length || budziki.length || karty.some(k => k.s.stan === 'pracuje')) return false
  const tekst = await czytajDane($, 'zadania.md'), l = listaZadan(tekst)
  if (!l.wToku.length && !l.zaplanowane.length) return false
  auto.bezZmian = tekst === auto.lista ? auto.bezZmian + 1 : 0
  auto.lista = tekst
  return auto.bezZmian < 2
}

const ZAKLADKI = [['teraz', 'Teraz'], ['plan', 'Plan'], ['zapis', 'Zapis']]
const otworzZakladke = () => { if (czekaja.length) zakladka = 'zapis'; else if (zakladka === 'zapis') zakladka = 'teraz' }

// Osobne okno z listą wszystkich projektów.
async function otworzProjekty($) {
  const w = await $.process.run(['node', `${$.plugin.root}/scripts/okno-projektow.mjs`, 'otworz'])
  if (w.exitCode !== 0) $.ui.toast((w.stderr || 'Nie udało się otworzyć okna projektów').trim(), { timeoutMs: 8000 })
}

function rysujPanel($, e) {
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  const szer = Math.max(20, e.props.bodyColumns || 44)
  const linia = (t, p = {}) => Text({ ...p, children: [t.length > szer ? t.slice(0, szer - 1) + '…' : t] })
  const w = { decyzja: (id, jak) => zdecyduj($, id, jak), edycja: id => edytuj($, id), wybor: id => { wybrany = id; $.ui.invalidate('ui.render') }, poprawione: (id, t) => zapiszPoprawione($, id, t), Box, Button, Input, szer, linia, naglowek: t => linia(t, { weight: 'bold' }), cicho: t => linia(t, { dimColor: true }), wysokosc: (e.props.scroll?.bodyRows || 24) - 2 }
  const edycjaTrwa = zakladka === 'zapis' && czekaja.some(p => p.id === edytowany) // cyfry to wtedy treść
  const ile = { plan: zadania.wToku.length + zadania.zaplanowane.length, zapis: czekaja.length }
  const guziki = ZAKLADKI.map(([key, label], i) => Button({
    key, label: ile[key] ? `${label} ${ile[key]}` : label, ...(edycjaTrwa ? {} : { hotkey: String(i + 1) }),
    ...(key === zakladka ? { variant: 'primary' } : { dimColor: true }),
    onPress: () => { zakladka = key; $.ui.invalidate('ui.render') },
  }))
  const tresc = { teraz: trescTeraz, plan: trescPlanu, zapis: trescZapisu }[zakladka](w)
  return Box({ flexDirection: 'column', children: [
    Box({ flexDirection: 'row', flexWrap: 'wrap', gap: 1, children: guziki }), linia(' '), ...tresc,
  ] })
}

const modelZ = (a, brak) => [...a.odpowiedzi.values()].pop()?.message.model?.match(/haiku|sonnet|opus|fable/)?.[0] || brak
const duza = t => t[0].toUpperCase() + t.slice(1)

// Kto co robi i ile to zużyło. Kto nic nie robił, nie zajmuje miejsca. Kontekst i limity są na dolnym pasku.
function trescTeraz({ linia, naglowek, cicho, wysokosc }) {
  const g = glowne.get(teczka), pracuje = g?.stan === 'pracuje'
  // Dodatkowy Sonnet znika z listy pół godziny po skończeniu pracy.
  const czynne = karty.filter(k => k.zapis && (k.nr === 1 || k.s.stan === 'pracuje' || teraz - k.s.ostatnio < 1800000))
  const inni = [...agenci.values()].filter(a => a.ostatnio).sort((a, b) => b.ostatnio - a.ostatnio)
  const suma = [['rozmowa', glowne], ['Sonnet', sonnety], ['agenci', agenci]].map(([n, m]) => [n, razem([...m.values()])])
  const zuzycie = policzone ? [
    naglowek(`Tokeny: ${ileTokenow(suma.reduce((a, [, r]) => a + r.tokeny, 0))}`),
    ...suma.filter(([, r]) => r.tokeny).map(([n, r]) => cicho(`${n.padEnd(8)} ${ileTokenow(r.tokeny)}`)),
    cicho(`${ileTrwa(teraz - start)} · polecenia: ${suma[0][1].polecenia}`),
  ] : [cicho('Liczę…')]
  const pozostali = inni.length ? [
    linia(' '), naglowek('Pozostali'),
    ...inni.slice(0, 3).map(a => linia(`${duza(modelZ(a, 'agent'))}: ${a.stan === 'gotowy' ? 'skończył' : status(a, teraz).tekst} · ${a.zadanie || 'brak opisu'}`, a.stan === 'gotowy' ? { dimColor: true } : { color: status(a, teraz).kolor })),
    ...(inni.length > 3 ? [cicho(`i jeszcze ${inni.length - 3}`)] : []),
  ] : []
  // Kroki dostają miejsce, które zostało, najwyżej 5 na osobę.
  const stale = 2 + czynne.length * 3 + pozostali.length + 1 + zuzycie.length
  const kroki = Math.max(1, Math.min(5, Math.floor((wysokosc - stale) / (1 + czynne.length))))
  const osoba = (kto, st, a) => [linia(`${kto}: ${st.tekst}`, { color: st.kolor, weight: 'bold' }), ...(a?.zadanie ? [linia(a.zadanie)] : []), ...(a?.kroki || []).slice(-kroki).map(cicho)]
  return [
    ...osoba(duza(g ? modelZ(g, 'opus') : 'opus'), pracuje ? { tekst: 'pracuje', kolor: 'cyan' } : { tekst: 'czeka na Ciebie', kolor: 'green' }, g),
    ...czynne.flatMap(k => [linia(' '), ...osoba(ktory(k), status(k.s, teraz), k.s)]),
    ...pozostali, linia(' '), ...zuzycie,
  ]
}

function trescPlanu({ linia, naglowek, cicho, wysokosc }) {
  const jeden = t => t.replace(/\s+/g, ' ')
  const trwa = [...zadania.wToku, ...wTle.filter(t => t.type !== 'subagent').map(t => `w tle: ${t.description || t.command || t.type}`)].map(jeden)
  const plan = [...zadania.zaplanowane, ...budziki.map(b => `${b.recurring ? 'cyklicznie' : 'budzik'}: ${b.prompt}`)].map(jeden)
  const zrobione = zadania.zrobione.slice(-3)
  // Dłuższa lista kończy się wierszem „i jeszcze N”, żeby nic nie znikało po cichu.
  const miejsce = Math.max(4, wysokosc - 5 - zrobione.length), ileTeraz = Math.max(2, Math.min(trwa.length, Math.floor(miejsce / 2)))
  const lista = (l, ile, f) => (l.length > ile ? [...l.slice(0, ile - 1).map(f), cicho(`i jeszcze ${l.length - ile + 1}`)] : l.map(f))
  const dzialy = [
    ['W toku', lista(trwa, ileTeraz, t => linia(t, { color: 'cyan' }))],
    ['Zaplanowane', lista(plan, Math.max(2, miejsce - ileTeraz), t => linia(t))],
    ['Zrobione', zrobione.map(cicho)],
  ].filter(d => d[1].length)
  if (!dzialy.length) return [cicho('Lista zadań jest pusta')]
  return dzialy.flatMap(([t, l], i) => [...(i ? [linia(' ')] : []), naglowek(t), ...l])
}

function zawin(tekst, szer) {
  const l = ['']
  for (const x of tekst.split(' ')) {
    const n = l.at(-1) ? `${l.at(-1)} ${x}` : x
    if (n.length <= szer) l[l.length - 1] = n; else l.push(x)
  }
  return l.filter(Boolean)
}

let wybrany = '' // wpis z przyciskami; reszta to jednowierszowa lista
const SEKCJE = { 'o-mnie': 'O Tobie', styl: 'Styl odpowiedzi', pisownia: 'Jak piszesz', projekt: 'Sposób pracy', notatki: 'Ten projekt' }
function trescZapisu({ wybor, decyzja, edycja, poprawione, Box, Button, Input, szer, linia, naglowek, cicho, wysokosc }) {
  if (!czekaja.length) return [naglowek('Nic nie czeka na zgodę'), ...zawin('Gdy Claude zauważy coś wartego zapamiętania, pojawi się to tutaj.', szer).map(cicho)]
  const wEdycji = czekaja.find(p => p.id === edytowany)
  if (wEdycji) return [
    naglowek('Popraw i naciśnij Enter'), cicho(SEKCJE[wEdycji.sekcja] || wEdycji.sekcja),
    Input({ key: `pole-${wEdycji.id}`, value: wEdycji.tekst, rows: Math.min(6, zawin(wEdycji.tekst, szer).length + 1), submitLabel: 'zapisz', autoFocus: true, onSubmit: t => poprawione(wEdycji.id, t) }),
    linia(' '), Button({ key: 'anuluj', label: 'Anuluj', onPress: () => edycja('') }),
  ]
  const p = czekaja.find(x => x.id === wybrany) || czekaja[0], reszta = czekaja.filter(x => x !== p), tresc = zawin(p.tekst, szer)
  const przycisk = (key, label, onPress, o = {}) => Button({ key, label, ...o, onPress })
  const ile = Math.max(1, wysokosc - tresc.length - 7), widac = reszta.slice(0, ile), skrot = t => (t.length > szer - 4 ? t.slice(0, szer - 5) + '…' : t)
  return [
    cicho(SEKCJE[p.sekcja] || p.sekcja), ...tresc.map(x => linia(x)),
    Box({ flexDirection: 'row', gap: 1, children: [przycisk(`tak-${p.id}`, 'Zapisz', () => decyzja(p.id, 'tak'), { variant: 'primary' }), przycisk(`edytuj-${p.id}`, 'Edytuj', () => edycja(p.id)), przycisk(`nie-${p.id}`, 'Odrzuć', () => decyzja(p.id, 'nie'))] }),
    ...(reszta.length ? [
      linia(' '), naglowek('Czekają też'),
      ...widac.map(x => przycisk(`wybierz-${x.id}`, skrot(x.tekst), () => wybor(x.id), { dimColor: true })),
      ...(reszta.length > ile ? [cicho(`i jeszcze ${reszta.length - ile}`)] : []),
      linia(' '), przycisk('wszystkie', `Zapisz wszystkie: ${czekaja.length}`, () => decyzja('wszystkie', 'tak')),
    ] : []),
  ]
}

// Rozpoznaje `duet.mjs ensure 2 "zadanie"`. Samo `ensure` albo numer 1 to stały Sonnet.
export function dodatkowySonnet(polecenie) {
  const m = String(polecenie || '').match(/duet\.mjs["']?\s+["']?ensure["']?[ \t]+["']?(?!1\b|\d*[<>])([^\s"';&|>]+)["']?(?:[ \t]+"([^"]*)"|[ \t]+'([^']*)')?/)
  return m && { zadanie: (m[2] || m[3] || '').slice(0, 200) }
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    if (e.isInteractive !== false) $.clock.every(30000, () => sprawdzKontekst($))
    // W karcie samego Sonneta podgląd nie ma sensu.
    if ((await $.env.get('CYBERIADA_ROLA')) === 'sonnet') return next(e)
    start ||= await $.clock.now()
    if (e.isInteractive !== false) $.clock.every(3000, async () => { await odswiez($); await odswiezStan($); await pilnujAuto($) })
    if (e.isInteractive && e.surface === 'terminal') $.clock.after(100, () => wroc($, e.cwd))
    try {
      await $.command.register({ name: 'panel', description: 'Kto co robi, plan i wpisy do zapisania (cyberiada)', immediate: true })
      await $.command.register({ name: 'projekty', description: 'Osobne okno ze wszystkimi projektami (cyberiada)', immediate: true })
      await $.command.register({ name: 'auto', description: 'Praca bez Ciebie do podanej godziny (cyberiada)', argumentHint: '11:00' })
    } catch (b) { $.ui.log(`komendy cyberiady: ${b.message}`) }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const id = await $.session.id(), t = await $.clock.now()
    const poPrzerwie = ostatniWpis && t - ostatniWpis >= PRZERWA
    ostatniWpis = t
    if ((id !== zapamietana || poPrzerwie) && (await $.session.surface()) === 'terminal' && (await $.env.get('CYBERIADA_ROLA')) !== 'sonnet') {
      zapamietana = id
      // Po kilku dniach przerwy skrypt zwraca prośbę o krótkie podsumowanie.
      const w = await rozmowa($, 'zapisz', await $.session.root(), id)
      if (w.exitCode === 0 && w.stdout.trim()) e = { ...e, context: [...(e.context ?? []), w.stdout.trim()] }
    }
    // Wiadomość od użytkownika (nie powiadomienie ani nasza) znaczy, że wrócił.
    if (auto && ['composer', 'bridge'].includes(e.origin?.kind)) {
      auto = null
      $.ui.toast('Tryb nieobecności wyłączony', { timeoutMs: 8000 })
      return next({ ...e, context: [...(e.context ?? []), N.naPowrot((await czytajDane($, 'pytania.md')).trim())] })
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if ((await $.env.get('CYBERIADA_ROLA')) !== 'sonnet') { pilnujLimitow($, e.rateLimits); limitAuto($, e.rateLimits) }
    return next(e)
  })

  // Pod nieobecność jest jedno pole pytań na początku, następne trafiają do pliku.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    if (!auto) return next(e)
    if (auto.zapytal) return { deny: N.BEZ_PYTAN(`${dane}/pytania.md`) }
    auto.zapytal = true
    return next(e)
  })

  // Dodatkowy Sonnet tylko za zgodą użytkownika, pytaną za każdym razem.
  for (const tool of ['Bash', 'PowerShell']) on('tool.call', { tool }, async ($, e, next) => {
    const m = dodatkowySonnet(e.input?.command ?? e.command)
    if (!m) return next(e)
    if (auto) return { deny: 'Użytkownika nie ma, więc nie ma kto zgodzić się na dodatkowego Sonneta. Pracuj z jednym.' }
    let odp
    try { odp = await $.ui.ask(`Otworzyć dodatkowego Sonneta w nowej karcie? Zadanie: ${m.zadanie || 'nie podano'}. Kilka Sonnetów naraz skraca czas, ale szybciej zużywa limity.`, { options: ['Tak, otwórz', 'Nie, wystarczy jeden'], header: 'Sonnet' }) } catch { odp = '' }
    return odp === 'Tak, otwórz' ? next(e) : { deny: `Użytkownik nie zgodził się na dodatkowego Sonneta${odp && !odp.startsWith('Nie') ? ` i napisał: ${odp}` : ''}. Nie otwieraj go inaczej.` }
  })

  // Tylko tu Claude Code podaje polecenia działające w tle i zaplanowane budziki.
  on('classic.Stop', async ($, e, next) => {
    wTle = e.background_tasks || []
    budziki = e.session_crons || []
    const w = await next(e)
    return !w?.block && !w?.preventContinuation && (await czyDalej($)) ? { ...w, block: N.NASTEPNE } : w
  })

  // Po /clear nie wracamy do rozmowy, którą użytkownik właśnie zamknął.
  on('session.end', { reason: 'clear' }, async ($, e, next) => {
    await rozmowa($, 'zapomnij', await $.session.root(), e.sessionId)
    auto = null
    if (czekaja.length) przypomnij($)
    return next(e)
  })

  on('command.run', { command: 'auto' }, ($, e) => poleceniaAuto($, e.args))

  on('command.run', { command: 'projekty' }, async $ => {
    await otworzProjekty($)
    return {}
  })

  on('command.run', { command: 'panel' }, async $ => {
    await otworzPanel($)
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => (powiadomienia.length && !e.props.hasSurvey ? rysujPowiadomienia($, e) : next(e)))
  on('ui.render', { component: 'Pane' }, async ($, e, next) => (e.requestId === PANEL ? rysujPanel($, e) : next(e)))
}
