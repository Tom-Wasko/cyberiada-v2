import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'cyberiada', component: 'Pane', requestId: 'cyberiada-sonnet', surface: 'terminal',
  viewport: { columns: 160, rows: 40 },
  props: { title: 'Sonnet', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const wiersz = (o: object) => JSON.stringify(o) + '\n'
const zadanie = wiersz({ type: 'user', timestamp: '1970-01-01T00:00:01Z', message: { role: 'user', content: 'Another\n<cross-session-message from="x">\nZażółć licznik\nreszta\n</cross-session-message>' } })
const krok = wiersz({ type: 'assistant', timestamp: '1970-01-01T00:00:02Z', message: { id: 'a', model: 'claude-sonnet-5-6', stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100000 }, content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'C:\\x\\żółw.mjs' } }] } })

function scena(on: any, env: Record<string, string> = {}) {
  const clock = mock.clock(on)
  const p = { tekst: '', otwarcia: 0, komendy: [] as string[], rady: [] as any[], tokeny: 0, ciepla: true, clock }
  mock.env(on, env)
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('command.register', (_: any, e: any) => { p.komendy.push(e.name); return { value: { command: e.name } } })
  on('session.root', () => ({ value: '/p' }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '/dane\n', stderr: '' } }))
  on('fs.exists', () => ({ value: true }))
  on('fs.stat', () => ({ value: { kind: 'file', size: new TextEncoder().encode(p.tekst).length, mtimeMs: 0 } }))
  on('fs.read', (_: any, e: any) => {
    if (String(e.path).replace(/\\/g, '/').endsWith('duet.json')) return { value: JSON.stringify({ zapis: '/z.jsonl' }) }
    const b = new TextEncoder().encode(p.tekst)
    return { value: new TextDecoder().decode(b.slice(e.offset, e.offset + e.length)) }
  })
  on('ui.status', (_: any, e: any) => { p.rady.push(e.text); return { value: undefined } })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: p.tokeny, window: 1000000 }, rateLimits: [], promptCache: { isWarm: p.ciepla, ttl: '1h' } } }))
  on('ui.open', () => { p.otwarcia++; return { value: { isPlaced: true } } })
  return p
}

test('panel pokazuje zadanie, plik i koszt, a nowe wiersze dochodzą', async ($, on) => {
  const p = scena(on)
  p.tekst = zadanie
  await $.session.start({ cwd: '/p', surface: 'terminal', isInteractive: true })
  await p.clock.advance(3000)
  p.tekst += krok.slice(0, 40) // urwany wiersz czeka na resztę
  await p.clock.advance(3000)
  p.tekst = zadanie + krok
  await p.clock.advance(3000)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /^pracuje$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Zażółć licznik$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1\.00 USD/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^zapis żółw\.mjs$/ })).toBeDefined()
  expect(p.otwarcia).toBe(1)
  await ui.unmount()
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
