// Panel /stan z zakładkami: sesja, agenci, zadania. Czyta zapisy z dysku, nie zużywa tokenów.
import { pusty, dopisz, tokeny, ileTokenow, status, razem, ileTrwa, listaZadan } from '../scripts/podglad.mjs'

const STAN = 'cyberiada-stan'
const PORCJA = 2 * 1024 * 1024

let dane = null // katalog danych projektu
let zapis = null // plik z zapisem sesji Sonneta
let s = pusty()
let teraz = 0
let otwarty = false // otwieramy sami najwyżej raz na sesję
let zajety = false
let alarm = false // o postoju mówimy raz, do następnego ruchu Sonneta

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
let uzycie = null
let stanOtwarty = false
let zakladka = 'sesja'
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
    for (const plik of new Set([...sonnety.keys(), zapis])) await czytaj(sonnety, plik, false)
    if (dane) zadania = listaZadan((await $.fs.exists(`${dane}/zadania.md`)) ? await $.fs.read(`${dane}/zadania.md`) : '')
    uzycie = await $.session.usage()
    teraz = await $.clock.now()
    $.ui.invalidate('ui.render')
  } finally { liczy = false }
}

async function odswiez($) {
  if (zajety) return
  zajety = true
  try {
    if (!dane) {
      const w = await $.process.run(['node', `${$.plugin.root}/scripts/projekt.mjs`, await $.session.root()])
      if (w.exitCode !== 0) return
      dane = w.stdout.trim()
    }
    const plik = `${dane}/duet.json`
    if (!(await $.fs.exists(plik))) return
    let duet
    try { duet = JSON.parse(await $.fs.read(plik)) } catch { return } // trwa zapis, spróbujemy za chwilę
    if (!duet.zapis) return
    if (duet.zapis !== zapis) { zapis = duet.zapis; s = pusty() }
    if (!(await $.fs.exists(zapis))) return
    const pierwszy = s.pozycja === 0
    const przedtem = s.stan
    if ((await $.fs.stat(zapis)).size < s.pozycja) s = pusty()
    const zmiana = await doczytaj($, s, zapis)
    const minuta = Math.floor(teraz / 60000)
    teraz = await $.clock.now()
    if (zmiana || Math.floor(teraz / 60000) !== minuta) $.ui.invalidate('ui.render')
    if (zmiana) alarm = pierwszy // starego postoju sprzed tej sesji nie zgłaszamy
    if (zmiana && !pierwszy && przedtem === 'pracuje' && s.stan === 'gotowy') $.ui.toast(`Sonnet skończył: ${krotko(s.zadanie)}`, { timeoutMs: 8000 })
    if (!alarm && status(s, teraz).kolor === 'yellow') {
      alarm = true
      $.ui.toast('Sonnet stoi od 5 minut. Zajrzyj do jego karty, może czeka na zgodę', { timeoutMs: 8000 })
    }
    if (zmiana && !pierwszy && s.stan === 'pracuje' && !otwarty) {
      otwarty = true
      if (!stanOtwarty) {
        zakladka = 'agenci'
        stanOtwarty = true
        await $.ui.open({ id: STAN, title: 'Stan', columns: 48 })
      }
    }
  } finally { zajety = false }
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
      $.ui.toast(`Limit ${nazwa}: zużyte ${Math.round(percentUsed)}%${kiedy}`, { timeoutMs: 8000 })
    }
    progi[kind] = prog
  }
}

const rozmowa = ($, ...a) => $.process.run(['node', `${$.plugin.root}/scripts/rozmowa.mjs`, ...a])
const pusta = async $ => { const m = await $.session.messages(); return Array.isArray(m) && !m.some(x => x.role === 'user' || x.role === 'assistant') }
let zapamietana = null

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

const ZAKLADKI = [['sesja', 'Sesja'], ['agenci', 'Agenci'], ['zadania', 'Zadania']]

function rysujStan($, e) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const szer = Math.max(20, e.props.bodyColumns || 44)
  const linia = (t, p = {}) => Text({ ...p, children: [t.length > szer ? t.slice(0, szer - 1) + '…' : t] })
  const w = { linia, naglowek: t => linia(t, { weight: 'bold' }), cicho: t => linia(t, { dimColor: true }), wysokosc: (e.props.scroll?.bodyRows || 24) - 2 }
  const guziki = ZAKLADKI.map(([key, label], i) => Button({
    key, label, hotkey: String(i + 1),
    ...(key === zakladka ? { variant: 'primary' } : { dimColor: true }),
    onPress: () => { zakladka = key; $.ui.invalidate('ui.render') },
  }))
  const tresc = { sesja: trescSesji, agenci: trescAgentow, zadania: trescZadan }[zakladka](w)
  return Box({ flexDirection: 'column', children: [Box({ flexDirection: 'row', gap: 1, children: guziki }), linia(' '), ...tresc] })
}

function trescSesji({ linia, naglowek, cicho, wysokosc }) {
  if (!uzycie) return [cicho('Liczę…')]
  const g = razem([...glowne.values()]), a = razem([...agenci.values()]), o = razem([...sonnety.values()])
  const pliki = [...new Set([...g.pliki, ...a.pliki, ...o.pliki])]
  const proc = k => uzycie.rateLimits.find(x => x.kind === k)?.percentUsed
  const limity = [['5 h', proc('five_hour')], ['tydzień', proc('seven_day')]].filter(x => x[1] !== undefined).map(([n, p]) => `${n} ${Math.round(p)}%`)
  const c = uzycie.context, kroki = glowne.get(teczka)?.kroki || []
  return [
    naglowek(`Od włączenia: ${ileTrwa(teraz - start)}`),
    linia(`Twoje polecenia: ${g.polecenia}`),
    linia(' '),
    naglowek(`Tokeny razem: ${ileTokenow(g.tokeny + a.tokeny + o.tokeny)}`),
    cicho(`ta rozmowa ${ileTokenow(g.tokeny)}`),
    cicho(`Sonnet ${ileTokenow(o.tokeny)}`),
    cicho(`agenci ${ileTokenow(a.tokeny)}`),
    cicho(`w tym z cache ${ileTokenow(g.cache + a.cache + o.cache)}`),
    linia(' '),
    linia(`Kontekst: ${Math.round((c.tokens || 0) / 1000)} tys. tokenów`),
    linia(`Limity: ${limity.join(' · ') || 'brak danych'}`),
    linia(' '),
    naglowek(`Zmienione pliki: ${pliki.length}`),
    cicho(pliki.slice(-4).join(', ') || 'bez zmian'),
    linia(' '),
    naglowek('Ostatnie kroki'),
    ...(kroki.length ? kroki.slice(-Math.max(3, wysokosc - 16)).map(cicho) : [cicho('brak')]),
  ]
}

const modelZ = (a, brak) => [...a.odpowiedzi.values()].pop()?.message.model?.match(/haiku|sonnet|opus|fable/)?.[0] || brak
const duza = t => t[0].toUpperCase() + t.slice(1)

// Kto co robi: główna rozmowa, Sonnet z duetu, a niżej wszyscy pozostali, najnowsi na górze.
function trescAgentow({ linia, naglowek, cicho, wysokosc }) {
  const zuzycie = a => `zużyte ${ileTokenow(tokeny(a).tokeny)} · kontekst ${Math.round(a.kontekst / 1000)} tys.`
  const g = glowne.get(teczka), pracuje = g?.stan === 'pracuje'
  const opus = [
    linia(`${duza(g ? modelZ(g, 'opus') : 'opus')}: ${pracuje ? 'pracuje' : 'czeka na Ciebie'}`, { color: pracuje ? 'cyan' : 'green', weight: 'bold' }),
    ...(g?.ostatnio ? [linia(g.zadanie || 'ta rozmowa'), cicho(zuzycie(g)), cicho(g.kroki.at(-1) || 'bez kroków')] : [cicho('jeszcze nic nie robił')]),
  ]
  const st = status(s, teraz)
  const sonnet = zapis
    ? [linia(`Sonnet: ${st.tekst}`, { color: st.kolor, weight: 'bold' }), linia(s.zadanie || 'brak zadania'), cicho(`${zuzycie(s)} · pliki ${s.pliki.size}`), ...s.kroki.slice(-3).map(cicho)]
    : [naglowek('Sonnet'), cicho('nie ma jeszcze zadania')]
  const inni = [...agenci.values()].filter(a => a.ostatnio).sort((a, b) => b.ostatnio - a.ostatnio)
  const wolne = Math.max(1, Math.floor((wysokosc - opus.length - sonnet.length - 4) / 2))
  return [
    ...opus, linia(' '), ...sonnet, linia(' '),
    naglowek(`Pozostali: ${inni.length}`),
    ...(inni.length ? [] : [cicho('nikt więcej nie pracował')]),
    ...inni.slice(0, wolne).flatMap(a => {
      const sa = status(a, teraz)
      return [
        linia(`${duza(modelZ(a, 'agent'))}: ${a.stan === 'gotowy' ? 'skończył' : sa.tekst} · ${ileTokenow(tokeny(a).tokeny)}`, { color: sa.kolor }),
        cicho(a.zadanie || 'brak opisu'),
      ]
    }),
    ...(inni.length > wolne ? [cicho(`i jeszcze ${inni.length - wolne}`)] : []),
  ]
}

function trescZadan({ linia, naglowek, cicho, wysokosc }) {
  // Kto nad czym pracuje, pokazuje zakładka Agenci.
  const trwa = [...zadania.wToku, ...wTle.filter(t => t.type !== 'subagent').map(t => `w tle: ${t.description || t.command || t.type}`)]
  const plan = [...zadania.zaplanowane, ...budziki.map(b => `${b.recurring ? 'cyklicznie' : 'budzik'}: ${b.prompt}`)].map(t => t.replace(/\s+/g, ' '))
  const zrobione = zadania.zrobione.slice(-3)
  // Dłuższa lista kończy się wierszem „i jeszcze N”, żeby nic nie znikało po cichu.
  const miejsce = Math.max(4, wysokosc - 7 - zrobione.length), ileTeraz = Math.max(2, Math.min(trwa.length, Math.floor(miejsce / 2)))
  const lista = (l, ile, f) => (l.length > ile ? [...l.slice(0, ile - 1).map(f), cicho(`i jeszcze ${l.length - ile + 1}`)] : l.map(f))
  return [
    naglowek(`Teraz: ${trwa.length}`),
    ...(trwa.length ? lista(trwa, ileTeraz, t => linia(t.replace(/\s+/g, ' '), { color: 'cyan' })) : [cicho('nic nie trwa')]),
    linia(' '),
    naglowek(`Zaplanowane: ${plan.length}`),
    ...(plan.length ? lista(plan, Math.max(2, miejsce - ileTeraz), t => linia(t)) : [cicho('brak')]),
    ...(zrobione.length ? [linia(' '), naglowek('Ostatnio zrobione'), ...zrobione.map(cicho)] : []),
  ]
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    if (e.isInteractive !== false) $.clock.every(30000, () => sprawdzKontekst($))
    // W karcie samego Sonneta podgląd nie ma sensu.
    if ((await $.env.get('CYBERIADA_ROLA')) === 'sonnet') return next(e)
    start ||= await $.clock.now()
    if (e.isInteractive !== false) $.clock.every(3000, async () => { await odswiez($); await odswiezStan($) })
    if (e.isInteractive && e.surface === 'terminal') $.clock.after(100, () => wroc($, e.cwd))
    try {
      await $.command.register({ name: 'stan', description: 'Stan od włączenia: sesja, agenci i zadania w zakładkach (cyberiada)', immediate: true })
    } catch (b) { $.ui.log(`komendy cyberiady: ${b.message}`) }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const id = await $.session.id()
    if (id !== zapamietana && (await $.session.surface()) === 'terminal' && (await $.env.get('CYBERIADA_ROLA')) !== 'sonnet') {
      zapamietana = id
      await rozmowa($, 'zapisz', await $.session.root(), id)
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if ((await $.env.get('CYBERIADA_ROLA')) !== 'sonnet') pilnujLimitow($, e.rateLimits)
    return next(e)
  })

  // Tylko tu Claude Code podaje polecenia działające w tle i zaplanowane budziki.
  on('classic.Stop', async ($, e, next) => {
    wTle = e.background_tasks || []
    budziki = e.session_crons || []
    return next(e)
  })

  // Po /clear nie wracamy do rozmowy, którą użytkownik właśnie zamknął.
  on('session.end', { reason: 'clear' }, async ($, e, next) => {
    await rozmowa($, 'zapomnij', await $.session.root(), e.sessionId)
    return next(e)
  })

  on('command.run', { command: 'stan' }, async $ => {
    stanOtwarty = true
    await $.ui.open({ id: STAN, title: 'Stan', focus: true, closeOnEscape: true, columns: 48 })
    await odswiez($)
    await odswiezStan($)
    return {}
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => (e.requestId === STAN ? rysujStan($, e) : next(e)))
}
