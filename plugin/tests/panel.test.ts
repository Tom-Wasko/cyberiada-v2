import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'cyberiada', component: 'Pane', requestId: 'cyberiada-panel', surface: 'terminal',
  viewport: { columns: 160, rows: 40 },
  props: { title: 'Panel', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const wiersz = (o: object) => JSON.stringify(o) + '\n'
const zadanie = wiersz({ type: 'user', timestamp: '1970-01-01T00:00:01Z', message: { role: 'user', content: 'Another\n<cross-session-message from="x">\nZażółć licznik\nreszta\n</cross-session-message>' } })
const krok = wiersz({ type: 'assistant', timestamp: '1970-01-01T00:00:02Z', message: { id: 'a', model: 'claude-sonnet-5-6', stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100000 }, content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'C:\\x\\żółw.mjs' } }] } })

const PAS = {
  plugin: 'cyberiada', component: 'AbovePrompt', surface: 'terminal', viewport: { columns: 160, rows: 40 },
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 155, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const
// Teksty powiadomień widocznych teraz nad polem wpisywania.
async function powiadomienia($: any) {
  const ui = await $.ui.mount(PAS), l = (await ui.findAll({ type: 'Button' })).map((b: any) => b.props?.label ?? b.label ?? b.text)
  await ui.unmount()
  return l.join('|')
}

function scena(on: any, env: Record<string, string> = {}) {
  const clock = mock.clock(on)
  const p = { tekst: '', otwarcia: 0, komendy: [] as string[], rady: [] as any[], dymki: [] as string[], rozmowa: [] as any[], wczytane: [] as string[], polecenia: [] as string[], poprzednia: '', tokeny: 0, ciepla: true, zadania: '', propozycje: '[]', pytania: '', odp: 'a', zapytane: [] as string[], powrot: '', procesy: [] as string[], wyslane: [] as any[], decyzje: [] as string[], clock }
  mock.env(on, env)
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('command.register', (_: any, e: any) => { p.komendy.push(e.name); return { value: { command: e.name } } })
  on('session.id', () => ({ value: 'nowa' }))
  on('session.surface', () => ({ value: 'terminal' }))
  on('session.messages', () => ({ value: p.rozmowa }))
  on('session.info', () => ({ value: { transcriptPath: '/g.jsonl' } }))
  on('session.load', (_: any, e: any) => { p.wczytane.push(e.id); return { skip: 'test' } })
  on('fs.list', () => ({ value: [{ name: 'a.jsonl', kind: 'file', size: 1 }] }))
  on('session.root', () => ({ value: '/p' }))
  on('process.run', (_: any, e: any) => {
    const a: string[] = e.argv ?? e.command ?? e.args ?? []
    p.procesy.push(a.join(' '))
    if (a.join(' ').includes('profil.mjs')) {
      p.decyzje.push(a.slice(2).join(' '))
      if (a[2] === 'odpowiedz') p.propozycje = '[]'
      return { value: { exitCode: 0, stdout: '', stderr: '' } }
    }
    if (!a.join(' ').includes('rozmowa.mjs')) return { value: { exitCode: 0, stdout: '/dom/projekty/p-1\n', stderr: '' } }
    p.polecenia.push(a.slice(2).join(' '))
    return { value: { exitCode: 0, stdout: a[2] === 'znajdz' ? p.poprzednia + '\n' : a[2] === 'zapisz' ? p.powrot : '', stderr: '' } }
  })
  on('fs.exists', () => ({ value: true }))
  on('fs.stat', () => ({ value: { kind: 'file', size: new TextEncoder().encode(p.tekst).length, mtimeMs: 0 } }))
  on('fs.read', (_: any, e: any) => {
    if (String(e.path).replace(/\\/g, '/').endsWith('duet.json')) return { value: JSON.stringify({ zapis: '/z.jsonl' }) }
    if (String(e.path).endsWith('propozycje.json')) return { value: p.propozycje }
    if (String(e.path).endsWith('pytania.md')) return { value: p.pytania }
    if (String(e.path).endsWith('zadania.md')) return { value: p.zadania }
    const b = new TextEncoder().encode(p.tekst)
    return { value: new TextDecoder().decode(b.slice(e.offset, e.offset + e.length)) }
  })
  on('ui.toast', (_: any, e: any) => { p.dymki.push(e.text); return { value: undefined } })
  on('ui.status', (_: any, e: any) => { p.rady.push(e.text); return { value: undefined } })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: p.tokeny, window: 1000000 }, rateLimits: [], promptCache: { isWarm: p.ciepla, ttl: '1h' } } }))
  on('ui.open', () => { p.otwarcia++; return { value: { isPlaced: true } } })
  return p
}

test('panel pokazuje zadanie, plik i tokeny, a nowe wiersze dochodzą', async ($, on) => {
  const p = scena(on)
  p.tekst = zadanie
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  p.tekst += krok.slice(0, 40) // urwany wiersz czeka na resztę
  await p.clock.advance(3000)
  p.tekst = zadanie + krok
  await p.clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /^Sonnet: pracuje$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Zażółć licznik$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^zapis żółw\.mjs$/ })).toBeDefined()
  expect(p.otwarcia).toBe(1)
  await ui.unmount()
})

test('powiadomienie po skończeniu i raz przy postoju', async ($, on) => {
  const p = scena(on)
  p.tekst = zadanie
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(400000) // stary postój sprzed sesji: cisza
  expect(await powiadomienia($)).toBe('')
  const o = (id: string, stop: string) => wiersz({ type: 'assistant', timestamp: new Date(400000).toISOString(), message: { id, model: 'claude-sonnet-5-6', stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content: [] } })
  p.tekst += o('b', 'tool_use')
  await p.clock.advance(306000)
  expect(await powiadomienia($)).toMatch(/^Sonnet stoi od 5 minut/)
  await p.clock.advance(300000) // znika i nie wraca
  expect(await powiadomienia($)).toBe('')
  p.tekst += o('c', 'end_turn')
  await p.clock.advance(6000)
  expect(await powiadomienia($)).toBe('Sonnet skończył: Zażółć licznik')
})

test('samo claude wraca do poprzedniej rozmowy, ale nie w środku nowej', async ($, on) => {
  const p = scena(on)
  p.poprzednia = 'stara'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(1000)
  expect(p.wczytane.join()).toBe('stara')
})

test('rozpoczętej rozmowy nie podmienia', async ($, on) => {
  const p = scena(on)
  p.poprzednia = 'stara'
  p.rozmowa = [{ role: 'user', text: 'hej', toolUses: [] }]
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(1000)
  expect(p.wczytane.length).toBe(0)
})

test('/panel sumuje rozmowę, Sonneta i agentów od włączenia', async ($, on) => {
  const p = scena(on)
  await p.clock.advance(1500) // zadanie z 1. sekundy jest sprzed włączenia
  p.tekst = zadanie + krok + wiersz({ type: 'user', timestamp: '1970-01-01T00:00:03Z', message: { role: 'user', content: 'zrób to' } })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'panel', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /polecenia: 1/ })).toBeDefined()
  for (const t of [/^Tokeny: 303 tys\.$/, /^rozmowa +101 tys\.$/, /^Pozostali$/, /^Sonnet: pracuje · zrób to$/])
    expect(await ui.find({ type: 'Text', text: t })).toBeDefined()
  expect(p.komendy.join()).toBe('panel,projekty,auto')
  await ui.unmount()
})

test('zakładka Plan łączy listę projektu, pracę w tle i budziki', async ($, on) => {
  const p = scena(on)
  on('classic.Stop', () => ({}))
  p.zadania = '# Lista\n- [~] Nocne testy\n- [ ] Tryb nocny\n- [x] Pasek\n'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: '1', type: 'shell', status: 'running', description: 'Serwer próbny' }, { id: '2', type: 'subagent', status: 'running', description: 'dubel' }], session_crons: [{ id: 'c', schedule: '0 9 * * *', recurring: true, prompt: 'sprawdź\nPR' }] } as any)
  await $.command.run({ command: 'panel', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'plan' })
  for (const t of [/^W toku$/, /^Nocne testy$/, /^w tle: Serwer próbny$/, /^Zaplanowane$/, /^Tryb nocny$/, /^cyklicznie: sprawdź PR$/, /^Pasek$/])
    expect(await ui.find({ type: 'Text', text: t })).toBeDefined()
  p.zadania = Array.from({ length: 60 }, (_, i) => `- [ ] z${i}`).join('\n')
  await p.clock.advance(3000)
  expect(await ui.find({ type: 'Text', text: /^i jeszcze \d+$/ })).toBeDefined()
  await ui.unmount()
})

test('limit: jeden dymek na próg, od nowa po odnowieniu', async ($, on) => {
  const p = scena(on)
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  const zuzyte = (n: number, kind = 'five_hour') => $.session.measure({ context: { tokens: 0, window: 1 }, rateLimits: [{ kind, percentUsed: n, resetsAt: '2026-12-30T02:20:00' }], changed: ['rateLimits'] } as any)
  for (const n of [79, 80, 90, 95, 99]) await zuzyte(n)
  expect(await powiadomienia($)).toBe('Limit 5 h: zużyte 80%. Odnowi się o 2:20|Limit 5 h: zużyte 95%. Odnowi się o 2:20')
  await zuzyte(3)
  await zuzyte(81)
  await zuzyte(96, 'seven_day')
  expect((await powiadomienia($)).split('|').at(-1)).toBe('Limit tygodnia: zużyte 96%. Odnowi się 30.12 o 2:20')
})

test('w karcie Sonneta panel się nie rejestruje', async ($, on) => {
  const p = scena(on, { CYBERIADA_ROLA: 'sonnet' })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(9000)
  expect(p.komendy.length).toBe(0)
  expect(p.otwarcia).toBe(0)
})

test('podpowiedź pojawia się przy drogim kontekście i znika', async ($, on) => {
  const p = scena(on)
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  p.tokeny = 90000
  await p.clock.advance(30000)
  expect(p.rady.length).toBe(0)
  p.ciepla = false
  await p.clock.advance(60000)
  expect(p.rady.length).toBe(1)
  expect(p.rady[0]).toMatch(/90 tys.*\/clear/)
  p.tokeny = 20000
  await p.clock.advance(30000)
  expect(p.rady[1]).toBe(undefined)
})

const wpis = (id: string, tekst: string, o = {}) => ({ id, sekcja: 'styl', tekst, stan: 'czeka', ...o })

test('Do zapisania: dymek o nowym wpisie, panel otwiera się na nim, przycisk zapisuje', async ($, on) => {
  const p = scena(on)
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  expect(await powiadomienia($)).toBe('')
  p.propozycje = JSON.stringify([wpis('a1', 'Woli krótkie odpowiedzi'), wpis('b2', 'Testy przez npm', { sekcja: 'notatki', projekt: 'p-1' }), wpis('c3', 'cudze', { projekt: 'inny' }), wpis('d4', 'rada', { sekcja: 'rada' }), wpis('e5', 'stare', { stan: 'nie' })])
  await p.clock.advance(6000)
  expect(await powiadomienia($)).toBe('Zapisać? Woli krótkie odpowiedzi (i 1 więcej)')
  await $.command.run({ command: 'panel', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /^Woli krótkie odpowiedzi$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /cudze|rada|stare/ })).toBeUndefined()
  await ui.press({ key: 'wybierz-b2' })
  expect(await ui.find({ type: 'Text', text: /^Testy przez npm$/ })).toBeDefined()
  await ui.press({ key: 'edytuj-b2' })
  await ui.press({ key: 'anuluj' })
  await ui.press({ key: 'wybierz-a1' })
  await ui.press({ key: 'edytuj-a1' })
  await ui.input({ key: 'pole-a1', text: 'Woli tabelki' })
  expect(p.decyzje.join()).toBe('zmien a1 Woli tabelki,odpowiedz a1 tak')
  expect(await ui.find({ type: 'Text', text: /^Nic nie czeka na zgodę$/ })).toBeDefined()
  await ui.unmount()
})

const pytanie = { tool: 'AskUserQuestion', input: { questions: [{ question: 'Jak?', header: 'x', multiSelect: false, options: [{ label: 'a', description: 'a' }, { label: 'b', description: 'b' }] }] } } as any
function scenaAuto(on: any) {
  const p = scena(on)
  on('prompt.submit', (_: any, e: any) => { p.wyslane.push(e); return { text: e.text, context: e.context } })
  on('classic.Stop', () => ({}))
  // $.ui.ask idzie przez to samo narzędzie, odpowiada p.odp
  on('tool.call', (_: any, e: any) => {
    const q = (e.questions ?? e.input?.questions)?.[0]
    if (!q) return { result: {} }
    p.zapytane.push(q.question)
    return { result: { questions: [q], answers: { [q.question]: p.odp } } }
  })
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  return p
}
const stop = ($: any, o = {}) => $.classic.Stop({ stop_hook_active: false, background_tasks: [], session_crons: [], ...o })
const za = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }

test('/auto: jedno pole pytań, następne zadanie, podsumowanie przed powrotem', async ($, on) => {
  const p = scenaAuto(on)
  p.zadania = '- [ ] jedno\n'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  expect((await $.command.run({ command: 'auto', args: 'jutro' } as any)).text).toMatch(/Podaj godzinę/)
  await $.command.run({ command: 'auto', args: za(600000) } as any)
  await p.clock.advance(200)
  expect(p.wyslane.length).toBe(1)
  expect(p.wyslane[0].text).toMatch(/tryb nieobecności/)
  expect((await $.tool.call(pytanie)).deny).toBeUndefined()
  expect((await $.tool.call(pytanie)).deny).toMatch(/pytania\.md/)
  expect((await stop($)).block).toMatch(/następne/)
  expect((await stop($, { background_tasks: [{ id: '1', type: 'shell', status: 'running' }] })).block).toBeUndefined()
  expect((await stop($)).block).toMatch(/następne/)
  expect((await stop($)).block).toBeUndefined() // lista stoi w miejscu
  await p.clock.advance(490000)
  expect(p.wyslane.length).toBe(2)
  expect(p.wyslane[1].text).toMatch(/podsumowanie/)
  await p.clock.advance(120000)
  expect((await $.tool.call(pytanie)).deny).toBeUndefined()
})

test('/auto: przy 90% limitu staje i wraca po odnowieniu, wiadomość wyłącza tryb', async ($, on) => {
  const p = scenaAuto(on)
  p.zadania = '- [ ] jedno\n'
  p.pytania = 'Jaki kolor?'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'auto', args: za(1200000) } as any)
  await p.clock.advance(200)
  await $.session.measure({ context: { tokens: 0, window: 1 }, rateLimits: [{ kind: 'five_hour', percentUsed: 91, resetsAt: new Date(120000).toISOString() }], changed: ['rateLimits'] } as any)
  await p.clock.advance(100)
  expect(p.wyslane[1].text).toMatch(/Limit 5 h .*91%.*[\s\S]*wznowi się sama/)
  expect((await stop($)).block).toBeUndefined()
  await p.clock.advance(190000)
  expect(p.wyslane[2].text).toMatch(/odnowił/)
  expect((await stop($)).block).toMatch(/następne/)
  await $.prompt.submit({ text: 'jestem', origin: { kind: 'composer' } } as any)
  expect(p.wyslane.at(-1).context.join()).toMatch(/Jaki kolor/)
  expect((await stop($)).block).toBeUndefined()
})

test('dodatkowy Sonnet tylko po zgodzie, a stały bez p.zapytane', async ($, on) => {
  const p = scenaAuto(on)
  p.odp = 'Tak, otwórz'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  const wolaj = (reszta: string) => $.tool.call({ tool: 'Bash', command: `node "C:/x/bin/duet.mjs" ensure${reszta}` } as any)
  expect((await wolaj('')).deny).toBeUndefined()
  expect((await wolaj(' 2>&1')).deny).toBeUndefined()
  expect(p.zapytane.length).toBe(0)
  expect((await wolaj(' 2 "Testy panelu"')).deny).toBeUndefined()
  expect(p.zapytane.length).toBe(1)
  expect(p.zapytane[0]).toMatch(/Testy panelu/)
  p.odp = 'Nie, wystarczy jeden'
  expect((await wolaj(' 3 "Dokumentacja"')).deny).toMatch(/nie zgodził/)
  p.zadania = '- [ ] jedno\n'
  await $.command.run({ command: 'auto', args: za(600000) } as any)
  await p.clock.advance(200)
  p.odp = 'Tak, otwórz'
  expect((await wolaj(' 2 "x"')).deny).toMatch(/Użytkownika nie ma/)
  expect(p.zapytane.length).toBe(2)
})

test('po przerwie pierwsza wiadomość dostaje prośbę o podsumowanie', async ($, on) => {
  const p = scenaAuto(on)
  p.powrot = 'Użytkownik wraca do tego projektu po 5 dniach.'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'hej', origin: { kind: 'composer' } } as any)
  expect(p.wyslane.at(-1).context.join()).toMatch(/po 5 dniach/)
  await $.prompt.submit({ text: 'dalej', origin: { kind: 'composer' } } as any)
  expect(p.wyslane.at(-1).context).toBeUndefined()
})

test('/projekty otwiera osobne okno', async ($, on) => {
  const p = scena(on)
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'projekty', args: '' } as any)
  expect(p.procesy.some(x => /okno-projektow\.mjs otworz$/.test(x))).toBe(true)
})

test('kliknięcie powiadomienia otwiera jego zakładkę', async ($, on) => {
  const p = scena(on)
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'plan' })
  await $.session.measure({ context: { tokens: 0, window: 1 }, rateLimits: [{ kind: 'five_hour', percentUsed: 81 }], changed: ['rateLimits'] } as any)
  p.propozycje = JSON.stringify([wpis('a1', 'Woli tabelki')])
  await p.clock.advance(3000)
  const pas = await $.ui.mount(PAS)
  await pas.press({ key: 'powiadomienie-2' })
  expect(p.otwarcia).toBe(1)
  expect(await ui.find({ type: 'Text', text: /^Woli tabelki$/ })).toBeDefined()
  expect(await powiadomienia($)).toMatch(/^Limit 5 h: zużyte 81%$/)
  await pas.press({ key: 'powiadomienie-1' })
  expect(await ui.find({ type: 'Text', text: /^Woli tabelki$/ })).toBeUndefined()
  expect(await powiadomienia($)).toBe('')
  await pas.unmount()
  await ui.unmount()
})
