import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'cyberiada', component: 'Pane', requestId: 'cyberiada-stan', surface: 'terminal',
  viewport: { columns: 160, rows: 40 },
  props: { title: 'Stan', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const wiersz = (o: object) => JSON.stringify(o) + '\n'
const zadanie = wiersz({ type: 'user', timestamp: '1970-01-01T00:00:01Z', message: { role: 'user', content: 'Another\n<cross-session-message from="x">\nZażółć licznik\nreszta\n</cross-session-message>' } })
const krok = wiersz({ type: 'assistant', timestamp: '1970-01-01T00:00:02Z', message: { id: 'a', model: 'claude-sonnet-5-6', stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100000 }, content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'C:\\x\\żółw.mjs' } }] } })

function scena(on: any, env: Record<string, string> = {}) {
  const clock = mock.clock(on)
  const p = { tekst: '', otwarcia: 0, komendy: [] as string[], rady: [] as any[], dymki: [] as string[], rozmowa: [] as any[], wczytane: [] as string[], polecenia: [] as string[], poprzednia: '', tokeny: 0, ciepla: true, zadania: '', clock }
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
    if (!a.join(' ').includes('rozmowa.mjs')) return { value: { exitCode: 0, stdout: '/dane\n', stderr: '' } }
    p.polecenia.push(a.slice(2).join(' '))
    return { value: { exitCode: 0, stdout: a[2] === 'znajdz' ? p.poprzednia + '\n' : '', stderr: '' } }
  })
  on('fs.exists', () => ({ value: true }))
  on('fs.stat', () => ({ value: { kind: 'file', size: new TextEncoder().encode(p.tekst).length, mtimeMs: 0 } }))
  on('fs.read', (_: any, e: any) => {
    if (String(e.path).replace(/\\/g, '/').endsWith('duet.json')) return { value: JSON.stringify({ zapis: '/z.jsonl' }) }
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
  expect(await ui.find({ type: 'Text', text: /zużyte 101 tys\./ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^zapis żółw\.mjs$/ })).toBeDefined()
  expect(p.otwarcia).toBe(1)
  await ui.unmount()
})

test('powiadomienie po skończeniu i raz przy postoju', async ($, on) => {
  const p = scena(on)
  p.tekst = zadanie
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(400000) // stary postój sprzed sesji: cisza
  expect(p.dymki.length).toBe(0)
  const o = (id: string, stop: string) => wiersz({ type: 'assistant', timestamp: new Date(400000).toISOString(), message: { id, model: 'claude-sonnet-5-6', stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content: [] } })
  p.tekst += o('b', 'tool_use')
  await p.clock.advance(700000)
  expect(p.dymki.length).toBe(1)
  expect(p.dymki[0]).toMatch(/stoi/)
  p.tekst += o('c', 'end_turn')
  await p.clock.advance(6000)
  expect(p.dymki.length).toBe(2)
  expect(p.dymki[1]).toBe('Sonnet skończył: Zażółć licznik')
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

test('/stan sumuje rozmowę, Sonneta i agentów od włączenia', async ($, on) => {
  const p = scena(on)
  await p.clock.advance(1500) // zadanie z 1. sekundy jest sprzed włączenia
  p.tekst = zadanie + krok + wiersz({ type: 'user', timestamp: '1970-01-01T00:00:03Z', message: { role: 'user', content: 'zrób to' } })
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'stan', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /polecenia: 1/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Tokeny razem: 303 tys\./ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Zmienione pliki: 1/ })).toBeDefined()
  await ui.press({ key: 'agenci' })
  expect(await ui.find({ type: 'Text', text: /pliki 1$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Pozostali: 1$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Sonnet: pracuje · 101 tys\.$/ })).toBeDefined()
  expect(p.komendy.join()).toBe('stan')
  await ui.unmount()
})

test('zakładka Zadania łączy listę projektu, pracę w tle i budziki', async ($, on) => {
  const p = scena(on)
  on('classic.Stop', () => ({}))
  p.zadania = '# Lista\n- [~] Nocne testy\n- [ ] Tryb nocny\n- [x] Pasek\n'
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: '1', type: 'shell', status: 'running', description: 'Serwer próbny' }, { id: '2', type: 'subagent', status: 'running', description: 'dubel' }], session_crons: [{ id: 'c', schedule: '0 9 * * *', recurring: true, prompt: 'sprawdź\nPR' }] } as any)
  await $.command.run({ command: 'stan', args: '' } as any)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'zadania' })
  for (const t of [/^Teraz: 2$/, /^Nocne testy$/, /^w tle: Serwer próbny$/, /^Zaplanowane: 2$/, /^Tryb nocny$/, /^cyklicznie: sprawdź PR$/, /^Pasek$/])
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
  expect(p.dymki.join('|')).toBe('Limit 5 h: zużyte 80%. Odnowi się o 2:20|Limit 5 h: zużyte 95%. Odnowi się o 2:20')
  await zuzyte(3)
  await zuzyte(81)
  await zuzyte(96, 'seven_day')
  expect(p.dymki.length).toBe(4)
  expect(p.dymki[3]).toBe('Limit tygodnia: zużyte 96%. Odnowi się 30.12 o 2:20')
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
