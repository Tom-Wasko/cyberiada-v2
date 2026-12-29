// Panel /sonnet: podgląd pracy Sonneta. Czyta jego zapis z dysku, nie zużywa tokenów.
import { pusty, dopisz, koszt, status, razem, ileTrwa } from '../scripts/podglad.mjs'

const PANEL = 'cyberiada-sonnet'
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

// Panel /stan: wszystko od włączenia Claude'a, także po /clear i powrocie do innej rozmowy.
let start = 0
const glowne = new Map(), agenci = new Map(), sonnety = new Map() // plik -> stan
let teczka = '' // zapis rozmowy otwartej teraz
let uzycie = null
let stanOtwarty = false
let liczy = false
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
      await $.ui.open({ id: PANEL, title: 'Sonnet', columns: 44 })
    }
  } finally { zajety = false }
}

// Podpowiedź tylko wtedy, gdy długa rozmowa realnie kosztuje. Pusta = wiersz znika.
export function podpowiedz(tokeny, ciepla) {
  const tys = Math.round((tokeny || 0) / 1000)
  if (tys >= 80 && !ciepla) return `Cache wygasł: następna wiadomość zapisze od nowa ok. ${tys} tys. tokenów. Nowy temat? Taniej po /clear`
  if (tys >= 150) return `Długa rozmowa (${tys} tys. tokenów). Po skończonym zadaniu: /clear albo /compact`
  return undefined
}

let ostatniaRada
async function sprawdzKontekst($) {
  const u = await $.session.usage()
  const rada = podpowiedz(u.context.tokens, u.promptCache ? u.promptCache.isWarm : true)
  if (rada !== ostatniaRada) { ostatniaRada = rada; $.ui.status(rada) }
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

function rysujStan($, e) {
  const { Box, Text } = $.ui.resolve(e)
  const szer = Math.max(20, e.props.bodyColumns || 44)
  const linia = (t, p = {}) => Text({ ...p, children: [t.length > szer ? t.slice(0, szer - 1) + '…' : t] })
  const naglowek = t => linia(t, { weight: 'bold' })
  const cicho = t => linia(t, { dimColor: true })
  if (!uzycie) return Box({ flexDirection: 'column', children: [cicho('Liczę…')] })
  const g = razem([...glowne.values()]), a = razem([...agenci.values()]), o = razem([...sonnety.values()])
  const pliki = [...new Set([...g.pliki, ...a.pliki, ...o.pliki])]
  const usd = x => `${x.usd.toFixed(2)} USD${x.pewny ? '' : ' + nieznany model'}`
  const proc = k => uzycie.rateLimits.find(x => x.kind === k)?.percentUsed
  const limity = [['5 h', proc('five_hour')], ['tydzień', proc('seven_day')]].filter(x => x[1] !== undefined).map(([n, p]) => `${n} ${Math.round(p)}%`)
  const c = uzycie.context, kroki = glowne.get(teczka)?.kroki || []
  const wiersze = Math.max(3, (e.props.scroll?.bodyRows || 24) - 17)
  return Box({
    flexDirection: 'column',
    children: [
      naglowek(`Od włączenia: ${ileTrwa(teraz - start)}`),
      linia(`Twoje polecenia: ${g.polecenia}`),
      linia(' '),
      naglowek(`Koszt razem: ${(g.usd + a.usd + o.usd).toFixed(2)} USD`),
      cicho(`ta rozmowa ${usd(g)}`),
      cicho(`Sonnet ${usd(o)}`),
      cicho(`agenci ${usd(a)}`),
      linia(' '),
      linia(`Kontekst: ${Math.round((c.tokens || 0) / 1000)} tys. tokenów`),
      linia(`Limity: ${limity.join(' · ') || 'brak danych'}`),
      linia(`Sonnet: ${zapis ? status(s, teraz).tekst : 'nie ma jeszcze zadania'}`),
      linia(' '),
      naglowek(`Zmienione pliki: ${pliki.length}`),
      cicho(pliki.slice(-4).join(', ') || 'bez zmian'),
      linia(' '),
      naglowek('Ostatnie kroki'),
      ...(kroki.length ? kroki.slice(-wiersze).map(cicho) : [cicho('brak')]),
    ],
  })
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
      await $.command.register({ name: 'sonnet', description: 'Podgląd pracy Sonneta (cyberiada)', immediate: true })
      await $.command.register({ name: 'stan', description: 'Stan całej sesji od włączenia: czas, koszt, limity, pliki (cyberiada)', immediate: true })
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

  // Po /clear nie wracamy do rozmowy, którą użytkownik właśnie zamknął.
  on('session.end', { reason: 'clear' }, async ($, e, next) => {
    await rozmowa($, 'zapomnij', await $.session.root(), e.sessionId)
    return next(e)
  })

  on('command.run', { command: 'sonnet' }, async $ => {
    otwarty = true
    await $.ui.open({ id: PANEL, title: 'Sonnet', focus: true, closeOnEscape: true, columns: 44 })
    await odswiez($)
    return {}
  })

  on('command.run', { command: 'stan' }, async $ => {
    stanOtwarty = true
    await $.ui.open({ id: STAN, title: 'Stan sesji', focus: true, closeOnEscape: true, columns: 48 })
    await odswiez($)
    await odswiezStan($)
    return {}
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId === STAN) return rysujStan($, e)
    if (e.requestId !== PANEL) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const szer = Math.max(20, e.props.bodyColumns || 40)
    const utnij = t => (t.length > szer ? t.slice(0, szer - 1) + '…' : t)
    const linia = (t, p = {}) => Text({ ...p, children: [utnij(t)] })
    if (!zapis) return Box({ flexDirection: 'column', children: [linia('Sonnet nie ma jeszcze zadania.', { dimColor: true })] })
    const st = status(s, teraz)
    const k = koszt(s)
    const pliki = [...s.pliki]
    const wiersze = Math.max(3, (e.props.scroll?.bodyRows || 16) - 9)
    return Box({
      flexDirection: 'column',
      children: [
        linia(st.tekst, { color: st.kolor, weight: 'bold' }),
        linia(s.zadanie || 'brak zadania'),
        linia(`kontekst ${Math.round(s.kontekst / 1000)} tys. · ${k.usd.toFixed(2)} USD${k.pewny ? '' : ' + nieznany model'}`, { dimColor: true }),
        linia(' '),
        linia(`Pliki: ${pliki.length}`, { weight: 'bold' }),
        linia(pliki.slice(-4).join(', ') || 'bez zmian', { dimColor: true }),
        linia(' '),
        linia('Ostatnie kroki', { weight: 'bold' }),
        ...s.kroki.slice(-wiersze).map((t, i, l) => linia(t, { dimColor: i < l.length - 1 })),
      ],
    })
  })
}
