import { test, expect, mock } from 'claude-code/testing'
import { addSample, LINE, LINE_CELLS, lineColors, pace, paceText, ruNum, tips } from '../hooks/register'

const NOW = Date.parse('2026-11-08T00:00:00Z')
const SNAP = {
  tokens: 184000,
  window: 1000000,
  percent: 18,
  five: { used: 14, resetsAt: '2026-11-08T03:55:00Z' },
  week: { used: 7, resetsAt: '2026-11-09T23:00:00Z' },
}
const FOOTER = { plugin: 'footer-ag', component: 'SessionMode', props: { modes: [] } } as const
const BAND = { plugin: 'footer-ag', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false, maxRows: 20, bodyColumns: 100 } } as const
const HINT = { plugin: 'footer-ag', component: 'PromptHint', props: { isDraft: false, isWorking: false, hint: '? for shortcuts' } } as const

// stands for the engine and the person's earlier sessions: a clock the test moves, a stored reading, the engine's drawings
function seed(on: any) {
  const clock = mock.clock(on, { now: NOW })
  on('state.get', (_: any, e: any, next: any) =>
    e.key === 'snap' ? { value: { value: SNAP, version: 1 } } : next(e),
  )
  on('ui.render', { component: 'SessionMode' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>mode</Text>
  })
  on('ui.render', { component: 'AbovePrompt' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine band</Text>
  })
  on('ui.render', { component: 'PromptHint' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.hint}</Text>
  })
  return clock
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`${surface}: footer = live values + ⓘ, nothing else`, async ($, on) => {
    seed(on)
    const ui = await $.ui.mount({ ...FOOTER, surface })
    // 14% used: the bar and the number both show what is left
    expect(await ui.find({ type: 'Text', text: /86%/ })).toBeDefined()
    // no extra label: the slot is narrow and the reset time must fit whole
    expect(await ui.find({ type: 'Text', text: '5ч' })).toBeUndefined()
    expect(String((await ui.find({ key: 'footer-ag-info' }))?.props.label)).toContain('ⓘ')
    expect(await ui.find({ type: 'Text', text: /лимит|потрачено|токен|сброс/i })).toBeUndefined()
    await ui.unmount()
  })

  test(`${surface}: ⓘ unfolds the card above the prompt row by row, «Скрыть» folds it away`, async ($, on) => {
    const clock = seed(on)
    const footer = await $.ui.mount({ ...FOOTER, surface })
    const band = await $.ui.mount({ ...BAND, surface } as any)
    const below = await $.ui.mount({ ...HINT, surface } as any)

    // closed: the band is left to the engine
    expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()

    await footer.press({ key: 'footer-ag-info' } as any)
    expect(String((await footer.find({ key: 'footer-ag-info' }))?.props.label)).toContain('✕')

    // one frame in: the headings are sliding in, the reset times not yet
    await clock.advance(30)
    let card = await band.find({ key: 'footer-ag-card' })
    expect(card?.text).toContain('5 часов')
    expect(card?.text).not.toContain('сброс через')

    // half a second later: fully open
    await clock.advance(600)
    card = await band.find({ key: 'footer-ag-card' })
    expect(card?.text).toContain('Неделя')
    expect(card?.text).toContain('осталось 86%')
    expect(card?.text).toContain('сброс через 3 ч 55 мин')
    expect(card?.text).toContain('занято 184 тыс. из 1 млн токенов')
    expect(card?.text).toContain('Чат длинный')

    await band.press({ key: 'footer-ag-close' } as any)
    expect(String((await footer.find({ key: 'footer-ag-info' }))?.props.label)).toContain('ⓘ')
    await clock.advance(300)
    expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()
    // the band is the engine's again, and nothing was ever drawn under the prompt
    expect(await band.find({ type: 'Text', text: 'engine band' })).toBeDefined()
    expect(await below.find({ key: 'footer-ag-card' })).toBeUndefined()

    await footer.unmount()
    await band.unmount()
    await below.unmount()
  })
}

test('ⓘ pressed again mid-way folds it back', async ($, on) => {
  const clock = seed(on)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  await clock.advance(70)
  await footer.press({ key: 'footer-ag-info' } as any)
  await clock.advance(300)
  expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()
  await footer.unmount()
  await band.unmount()
})

test('the card yields the band to a survey', async ($, on) => {
  const clock = seed(on)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  await footer.press({ key: 'footer-ag-info' } as any)
  await clock.advance(600)
  const band = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true }, surface: 'desktop' } as any)
  expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()
  await band.unmount()
  await footer.unmount()
})

const HOUR = 3_600_000
const at = (h: number) => new Date(NOW + h * HOUR).toISOString()

test('pace: the average since the window began, or the last hour when known', () => {
  // two hours in, 40% gone: 20% an hour, exactly enough for the three hours left
  const even = pace({ used: 40, resetsAt: at(3) }, 'five', NOW)!
  expect(Math.round(even.rate)).toBe(20)
  expect(even.ok).toBe(true)
  // the same limit, but 15% went in the last half hour: 30% an hour, two hours left
  const fast = pace({ used: 40, resetsAt: at(3) }, 'five', NOW, [{ t: NOW - HOUR / 2, used: 25, resetsAt: at(3) }])!
  expect(fast.ok).toBe(false)
  expect(paceText(fast, 'five', 40)).toBe('темп 30% в час, кончится через 2 ч 0 мин')
  // a reading from the window before does not count
  expect(Math.round(pace({ used: 40, resetsAt: at(3) }, 'five', NOW, [{ t: NOW - HOUR / 2, used: 5, resetsAt: at(-0.4) }])!.rate)).toBe(20)
  // too early, already reset, no reading
  expect(pace({ used: 2, resetsAt: at(4.9) }, 'five', NOW)).toBe(null)
  expect(pace({ used: 2, resetsAt: at(-1) }, 'five', NOW)).toBe(null)
  expect(pace(null, 'week', NOW)).toBe(null)
})

test('pace in words', () => {
  expect(paceText(pace({ used: 68, resetsAt: at(48) }, 'week', NOW), 'week', 68)).toBe('темп 14% в день, можно до 16%')
  expect(paceText(pace({ used: 10, resetsAt: at(0.5) }, 'five', NOW), 'five', 10)).toBe('темп 2% в час, хватит до сброса')
  expect(paceText(pace({ used: 0, resetsAt: at(1) }, 'five', NOW), 'five', 0)).toContain('меньше 1%')
  expect(paceText(null, 'five', 3)).toBe('темп пока не ясен')
  expect(paceText(null, 'five', 100)).toBe('лимит исчерпан')
})

test('readings: one every two minutes, an hour of them', () => {
  const s = (min: number) => ({ t: NOW + min * 60_000, used: 1, resetsAt: null })
  expect(addSample([s(0)], s(1))).toHaveLength(1)
  expect(addSample([s(0)], s(3))).toHaveLength(2)
  expect(addSample([s(0), s(3)], s(62))).toHaveLength(2)
})

test('tips: at most two, the costliest first; none needed says so', () => {
  const none = { plugins: 0, helpers: 0, reread: 0 }
  const good = pace({ used: 10, resetsAt: at(2) }, 'five', NOW)
  const bad = pace({ used: 90, resetsAt: at(3) }, 'five', NOW)
  const calm = { ...SNAP, tokens: 20000, percent: 2 }
  expect(tips(calm, none, good, null)).toEqual(['Расход в норме.'])
  expect(tips(calm, none, null, null)).toEqual([])
  const all = tips(SNAP, { plugins: 60000, helpers: 0.5, reread: 0 }, bad, null)
  expect(all).toHaveLength(2)
  expect(all[0]).toContain('кончится раньше сброса')
  expect(all[1]).toContain('Чат длинный')
  expect(tips(calm, { ...none, plugins: 60000 }, good, null)[0]).toContain('Плагины и навыки занимают 60 тыс.')
})

test('the desktop bar: as long as what is left, moving, grey and still with no reading', () => {
  const grey = lineColors(1, false, 0)
  expect(new Set(grey).size).toBe(1)
  expect(lineColors(1, false, 5)).toEqual(grey)
  expect(lineColors(0, true, 3)).toEqual(grey)
  expect(lineColors(0.5, true, 0).filter(c => c !== grey[0])).toHaveLength(LINE_CELLS / 2)
  expect(lineColors(0.02, true, 0)[0]).not.toBe(grey[0]!) // a little left still shows
  expect(lineColors(0.9, true, 2)).not.toEqual(lineColors(0.9, true, 5))
  expect(lineColors(0.1, true, 2)).not.toEqual(lineColors(0.1, true, 5))
})

test('the footer draws text only: its slot on the desktop shows no pictures', async ($, on) => {
  const clock = seed(on)
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  expect(await ui.find({ type: 'Svg' } as any)).toBeUndefined()
  const bar = async () => JSON.stringify((await ui.find({ key: 'bar' } as any)))
  const before = await bar()
  expect(before.split(LINE).length - 1).toBeGreaterThan(LINE_CELLS - 1)
  await clock.advance(600)
  expect(await bar()).not.toBe(before)
  await ui.unmount()
})

test('numbers in words', () => {
  expect(ruNum(184000)).toBe('184 тыс.')
  expect(ruNum(1000000)).toBe('1 млн')
  expect(ruNum(1500000)).toBe('1.5 млн')
})
