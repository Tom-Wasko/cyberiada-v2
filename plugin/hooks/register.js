// Panel /sonnet: podgląd pracy Sonneta. Czyta jego zapis z dysku, nie zużywa tokenów.
import { pusty, dopisz, koszt, status } from '../scripts/podglad.mjs'

const PANEL = 'cyberiada-sonnet'
const PORCJA = 2 * 1024 * 1024

let dane = null // katalog danych projektu
let zapis = null // plik z zapisem sesji Sonneta
let s = pusty()
let teraz = 0
let otwarty = false // otwieramy sami najwyżej raz na sesję
let zajety = false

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
    const { size } = await $.fs.stat(zapis)
    if (size < s.pozycja) s = pusty()
    let zmiana = false
    while (s.pozycja < size) {
      const tekst = await $.fs.read(zapis, { offset: s.pozycja, length: Math.min(PORCJA, size - s.pozycja) })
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
    const minuta = Math.floor(teraz / 60000)
    teraz = await $.clock.now()
    if (zmiana || Math.floor(teraz / 60000) !== minuta) $.ui.invalidate('ui.render')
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

export function register(on) {
  on('session.start', async ($, e, next) => {
    if (e.isInteractive !== false) $.clock.every(30000, () => sprawdzKontekst($))
    // W karcie samego Sonneta podgląd nie ma sensu.
    if ((await $.env.get('CYBERIADA_ROLA')) === 'sonnet') return next(e)
    if (e.isInteractive !== false) $.clock.every(3000, () => odswiez($))
    try {
      await $.command.register({ name: 'sonnet', description: 'Podgląd pracy Sonneta (cyberiada)', immediate: true })
      await $.command.register({ name: 'obok', description: 'Ustaw terminal po lewej, a Chrome po prawej (cyberiada)', immediate: true })
    } catch (b) { $.ui.log(`komendy cyberiady: ${b.message}`) }
    return next(e)
  })

  on('command.run', { command: 'sonnet' }, async $ => {
    otwarty = true
    await $.ui.open({ id: PANEL, title: 'Sonnet', focus: true, closeOnEscape: true, columns: 44 })
    await odswiez($)
    return {}
  })

  on('command.run', { command: 'obok' }, async $ => {
    const w = await $.process.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}/scripts/obok.ps1`])
    $.ui.toast((w.stdout || w.stderr).trim().split('\n')[0] || 'Gotowe')
    return {}
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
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
