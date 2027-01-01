import { test, expect, mock } from 'claude-code/testing'
import { addDay, addSample, addSpend, barSvg, BEAT, chart, chartSvg, dateKey, dayNorm, daysSvg, facts, forecast, glow, headline, live, nameOf, pace, paceText, paint, payday, payText, ruNum, scenes, shares, spentScene, squeezed, SWEEP, wordsSvg } from '../hooks/register'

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
function seed(on: any, snap: any = SNAP) {
  const clock = mock.clock(on, { now: NOW })
  on('state.get', (_: any, e: any, next: any) =>
    e.key === 'snap' ? { value: { value: snap, version: 1 } } : next(e),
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
  test(`${surface}: the footer is one button with the percent and the time`, async ($, on) => {
    seed(on)
    const ui = await $.ui.mount({ ...FOOTER, surface })
    const button = await ui.find({ key: 'footer-ag-info' })
    // 14% used: the number shows what is left
    expect(button?.text).toContain('86%')
    expect(button?.text).toContain('3:55')
    // the desktop drops pictures there and moves loose text behind the button
    expect(await ui.find({ type: 'Svg' } as any)).toBeUndefined()
    await ui.unmount()
  })

  test(`${surface}: a press opens the whole card at once, another press or «Скрыть» closes it`, async ($, on) => {
    seed(on)
    const footer = await $.ui.mount({ ...FOOTER, surface })
    const band = await $.ui.mount({ ...BAND, surface } as any)
    expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()

    await footer.press({ key: 'footer-ag-info' } as any)
    // no clock moved: nothing waits for a frame. The figures are in the pictures on the desktop, in text elsewhere
    const card = JSON.stringify(await band.find({ key: 'footer-ag-card' }))
    for (const words of ['Всё спокойно', '5 часов', 'Неделя', '86%', '93%', '82%', 'осталось', 'свободно', 'сброс через 3 ч 55 мин', 'занято 184 тыс. из 1 млн', 'Чаты']) {
      expect(card).toContain(words)
    }
    expect(card.includes('<svg')).toBe(surface === 'desktop')

    await band.press({ key: 'footer-ag-close' } as any)
    expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()
    expect(await band.find({ type: 'Text', text: 'engine band' })).toBeDefined()

    await footer.press({ key: 'footer-ag-info' } as any)
    expect(await band.find({ key: 'footer-ag-card' })).toBeDefined()
    await footer.press({ key: 'footer-ag-info' } as any)
    expect(await band.find({ key: 'footer-ag-card' })).toBeUndefined()
    await footer.unmount()
    await band.unmount()
  })
}

test('a footer redraw keeps the button and its words', async ($, on) => {
  const clock = seed(on)
  const ui = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  for (let i = 0; i < 5; i++) {
    await clock.advance(700)
    expect(await ui.find({ key: 'footer-ag-info' })).toBeDefined()
  }
  await ui.unmount()
})

test('the footer says what matters now', () => {
  const words = (s: any, five: any = null) => scenes(s, 'five', NOW, five, null).map(x => (x.strongFirst ? [x.strong, x.weak] : [x.weak, x.strong]).filter(Boolean).join(' '))
  expect(words(SNAP)).toEqual(['86% 3:55', 'осталось 86%', 'неделя 93%', '86% 3:55', '86% 3:55', 'чат 82%'])
  const fast = pace({ used: 90, resetsAt: at(3) }, 'five', NOW)
  expect(words({ ...SNAP, five: { used: 90, resetsAt: at(3) } }, fast)).toEqual(['10% 3:00', 'хватит на 13 мин', 'хватит на 13 мин'])
  expect(words({ ...SNAP, five: { used: 100, resetsAt: at(1) } })).toEqual(['лимит кончился до сброса 1:00'])
  expect(words({ ...SNAP, percent: 84 })[1]).toBe('сожми чат 16%')
  expect(words({ ...SNAP, five: null })).toEqual(['—'])
})

test('the cost of the last answer shows for a moment', () => {
  const t = { busy: false, used: 10, at: NOW }
  expect(spentScene(t, SNAP, NOW + 1000)?.strong).toBe('4%')
  expect(spentScene(t, SNAP, NOW + 60_000)).toBe(null)
  expect(spentScene({ ...t, busy: true }, SNAP, NOW)).toBe(null)
  expect(spentScene({ ...t, used: 14 }, SNAP, NOW)).toBe(null)
  expect(spentScene({ ...t, used: 80 }, SNAP, NOW)).toBe(null) // the window started over in between
})

test('the letters: same words at every moment, still at both ends of the run', () => {
  const [scene] = scenes(SNAP, 'five', NOW, null, null)
  const at0 = paint(scene!, 0, false), mid = paint(scene!, 0.5, false), end = paint(scene!, 1, false)
  expect(mid.map(c => c.ch).join('')).toBe(end.map(c => c.ch).join(''))
  expect(mid).not.toEqual(end)
  // new words are faint until the light has reached them
  expect(paint(scene!, 0, true)[0]!.color).not.toBe(at0[0]!.color)
  expect(SWEEP).toBeLessThan(BEAT)
})

test('the headline names the trouble and lights its column', () => {
  const calm = headline(SNAP, NOW, null, null)
  expect(calm).toEqual({ text: 'Всё спокойно, лимита хватает', tone: 'success', focus: 'chat' })
  const bad = pace({ used: 90, resetsAt: at(3) }, 'five', NOW)
  expect(headline(SNAP, NOW, bad, null)).toEqual({ text: 'Притормози: лимита хватит на 13 мин', tone: 'error', focus: 'five' })
  expect(headline({ ...SNAP, percent: 84 }, NOW, null, null).focus).toBe('chat')
  expect(headline({ ...SNAP, five: null, week: null }, NOW, null, null).focus).toBe(null)
})

test('the pictures: well-formed text, an empty bar has no fill, no outside links', () => {
  expect(wordsSvg('a < b & c', 'error', 20, 100)).toContain('a &lt; b &amp; c')
  expect(barSvg(0)).not.toContain('class="f"')
  expect(barSvg(50)).toContain('width="120"')
  for (const svg of [wordsSvg('x', 'success', 20, 100), barSvg(50)]) expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:|data:|@import/)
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

test('a limit whose reset has passed is full again, without waiting for an answer', async ($, on) => {
  const spent = { ...SNAP, five: { used: 100, resetsAt: at(-0.1) } }
  expect(live(spent, NOW).five).toEqual({ used: 0, resetsAt: null })
  expect(live(spent, NOW).week).toEqual(SNAP.week)
  expect(live(SNAP, NOW)).toEqual(SNAP)
  seed(on, spent)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'terminal' })
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' } as any)
  expect((await footer.find({ key: 'footer-ag-info' }))?.text).toContain('100%')
  await footer.press({ key: 'footer-ag-info' } as any)
  const card = JSON.stringify(await band.find({ key: 'footer-ag-card' }))
  expect(card).toContain('лимит полный')
  expect(card).not.toContain('Лимит кончился')
  await footer.unmount()
  await band.unmount()
})

test('no alarm while more than half of the limit is left', () => {
  // 12% in the first 27 minutes: too fast to last, too early to shout
  const lim = { used: 12, resetsAt: at(4.55) }
  const early = pace(lim, 'five', NOW)!
  expect([early.ok, early.alarm]).toEqual([false, false])
  const s = { ...SNAP, five: lim }
  expect(scenes(s, 'five', NOW, early, null).some(x => x.tone === 'error')).toBe(false)
  expect(forecast(lim, early, NOW)).toContain('при таком темпе кончится в')
  expect(headline(s, NOW, early, null).text).toBe('Всё спокойно, лимита хватает')
  expect(pace({ used: 50, resetsAt: at(3) }, 'five', NOW)!.alarm).toBe(true)
  expect(pace({ used: 20, resetsAt: at(144) }, 'week', NOW)!.alarm).toBe(false)
})

test('the footer also warns about the limit it does not show', () => {
  const text = (s: any, view: any, five: any, week: any) => scenes(s, view, NOW, five, week).map(x => (x.strongFirst ? [x.strong, x.weak] : [x.weak, x.strong]).filter(Boolean).join(' '))
  const week = { used: 69, resetsAt: at(72) }
  const pw = pace(week, 'week', NOW)
  expect(text({ ...SNAP, week }, 'five', null, pw)).toEqual(['86% 3:55', 'недели хватит на 1 дн 19 ч'])
  const five = { used: 90, resetsAt: at(3) }
  expect(text({ ...SNAP, five }, 'week', pace(five, 'five', NOW), null)[1]).toBe('5 часов: хватит на 13 мин')
  // both at once, and the chat is full too: nothing hides the rest
  expect(text({ ...SNAP, five, week, percent: 84 }, 'five', pace(five, 'five', NOW), pw)).toEqual(['10% 3:00', 'хватит на 13 мин', 'хватит на 13 мин', 'недели хватит на 1 дн 19 ч', 'сожми чат 16%', 'сожми чат 16%'])
  // the other one has run out: the work has stopped, whatever this one says
  expect(text({ ...SNAP, week: { used: 100, resetsAt: at(50) } }, 'five', null, null)).toEqual(['неделя кончилась до сброса 2д'])
})

test('what went between two readings is spread over the days between them', () => {
  const noon = new Date(NOW).setHours(12, 0, 0, 0)
  const key = (n: number) => dateKey(noon + n * 24 * HOUR)
  const r = new Date(noon + 72 * HOUR).toISOString()
  const week = (used: number) => ({ used, resetsAt: r })
  let d = addDay({ last: null, days: {} }, week(20), noon)
  d = addDay(d, week(20), noon + 6 * HOUR) // nothing spent, but seen later
  // from 18:00 to 06:00 two days on: 6 + 24 + 6 hours
  d = addDay(d, week(56), noon + 42 * HOUR)
  expect(Object.fromEntries(Object.entries(d.days).map(([k, v]) => [k, Math.round(v)]))).toEqual({ [key(0)]: 6, [key(1)]: 24, [key(2)]: 6 })
  // a new week: only since it began, nothing before
  const fresh = addDay({ last: { used: 90, resetsAt: new Date(noon).toISOString(), at: noon - 48 * HOUR }, days: {} }, { used: 8, resetsAt: new Date(noon + 168 * HOUR).toISOString() }, noon + 2 * HOUR)
  expect(fresh.days).toEqual({ [key(0)]: 8 })
  // a reading kept by an older version has no time: as before, it is today's
  expect(addDay({ last: week(20), days: {} }, week(25), noon).days).toEqual({ [key(0)]: 5 })
})

test('pace: the average since the window began, or the last hour when known', () => {
  // two hours in, 40% gone: 20% an hour, exactly enough for the three hours left
  const even = pace({ used: 40, resetsAt: at(3) }, 'five', NOW)!
  expect(Math.round(even.rate)).toBe(20)
  expect(even.ok).toBe(true)
  // the same limit, but 15% went in the last half hour: 30% an hour, two hours left
  const fast = pace({ used: 40, resetsAt: at(3) }, 'five', NOW, [{ t: NOW - HOUR / 2, used: 25, resetsAt: at(3) }])!
  expect(fast.ok).toBe(false)
  expect(paceText(fast, 'five', 40)).toBe('кончится через 2 ч 0 мин')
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

test('readings: one every two minutes, five hours of them', () => {
  const s = (min: number) => ({ t: NOW + min * 60_000, used: 1, resetsAt: null })
  expect(addSample([s(0)], s(1))).toHaveLength(1)
  expect(addSample([s(0)], s(3))).toHaveLength(2)
  expect(addSample([s(0), s(3)], s(302))).toHaveLength(2)
})

test('numbers in words', () => {
  expect(ruNum(184000)).toBe('184 тыс.')
  expect(ruNum(1000000)).toBe('1 млн')
  expect(ruNum(1500000)).toBe('1.5 млн')
})

test('the chart: this window only, the forecast ends at the reset or at zero', () => {
  const lim = { used: 40, resetsAt: at(3) }
  const list = [{ t: NOW - 6 * HOUR, used: 90, resetsAt: at(-3) }, { t: NOW - HOUR, used: 20, resetsAt: at(3) }]
  const calm = chart(lim, pace(lim, 'five', NOW), list, NOW)!
  expect(calm.points).toEqual([{ x: 0.2, y: 0.8 }, { x: 0.4, y: 0.6 }])
  expect(calm.to?.x).toBe(1)
  const fast = pace({ used: 90, resetsAt: at(3) }, 'five', NOW)
  expect(chart({ used: 90, resetsAt: at(3) }, fast, [], NOW)!.to!.y).toBe(0)
  expect(forecast({ used: 90, resetsAt: at(3) }, fast, NOW)).toContain('кончится в')
  expect(chart({ used: 5, resetsAt: null }, null, [], NOW)).toBe(null)
  // the line draws itself in only as the card opens
  expect(chartSvg(calm.points, calm.to, 'success', true)).toContain('@keyframes draw')
  expect(chartSvg(calm.points, calm.to, 'success', false)).not.toContain('@keyframes draw')
  expect(chartSvg(calm.points, null, 'success', true)).not.toContain('NaN')
})

test('near the end the words glow after the light, and rest again', () => {
  expect(glow(SWEEP - 1)).toBe(0)
  expect(glow(SWEEP + 400)).toBeGreaterThan(0.9)
  expect(glow(BEAT - 1)).toBe(0)
})

test('«Сжать чат» runs /compact, also when pressed during an answer', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let used = 14, compacted = 0
  const toasts: string[] = []
  on('state.get', (_: any, e: any, next: any) => (e.key === 'snap' ? { value: { value: { ...SNAP, five: { ...SNAP.five, used } }, version: 1 } } : next(e)))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('ui.toast', (_: any, e: any) => { toasts.push(e.text); return { value: undefined } })
  on('command.run', { command: 'compact' }, () => { if (++compacted === 3) throw new Error('занято'); return { text: compacted === 2 ? 'Error during compaction: нет сети' : '' } })
  on('session.usage', () => ({ value: { startedAt: NOW, context: { tokens: 30000, window: 1000000, percent: 3 }, rateLimits: [] } }))
  on('ui.render', { component: 'SessionMode' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>mode</Text> })
  on('ui.render', { component: 'AbovePrompt' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>band</Text> })
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  await $.turn.start({ text: 'Проверь футер', turnId: 'a' } as any)
  await band.press({ key: 'footer-ag-squeeze' } as any)
  expect(compacted).toBe(1)
  expect(toasts).toEqual(['Сожму чат, как только закончится ответ', 'Чат сжат: было 184 тыс., стало 30 тыс.'])
  used = 20
  await $.turn.complete({ answer: 'Починил футер. Проверь.', durationMs: 1, isAborted: false, turnId: 'a', reason: 'answer' } as any)
  await clock.advance(100)
  await band.press({ key: 'footer-ag-squeeze' } as any)
  expect(compacted).toBe(2)
  expect(toasts[2]).toBe('Чат не сжат: Error during compaction: нет сети')
  await band.press({ key: 'footer-ag-squeeze' } as any)
  expect(toasts[3]).toContain('Чат не сжат') // the button is free again after a refusal
  expect(squeezed('', 184000, 0)).toBe('Чат сжат')
  await footer.unmount()
  await band.unmount()
})

test('every chat keeps its own spend, the page shows the shares of this window', () => {
  const a = addSpend(undefined, 2, 'Рутина', at(3), NOW)
  expect(addSpend(a, 1, 'Рутина', at(3), NOW)).toMatchObject({ usd: 3, today: 3 })
  expect(addSpend(a, 1, 'Рутина', at(8), NOW)).toMatchObject({ usd: 1, today: 3 }) // a new window, the same day
  const b = addSpend(undefined, 6, 'Сайт', at(3), NOW)
  const past = addSpend(undefined, 9, 'Старый', at(-2), NOW)
  expect(shares([{ ...a, isOwn: true }, b, past], at(3))).toEqual([{ name: 'Сайт', percent: 75, isOwn: false }, { name: 'Рутина', percent: 25, isOwn: true }])
  expect(shares([], at(3))).toEqual([])
})

test('the week by days: differences between readings, a new week starts from nothing', () => {
  const DAY = 24 * HOUR
  const today = dateKey(NOW), next = dateKey(NOW + DAY)
  let d = addDay({ last: null, days: {} }, { used: 60, resetsAt: at(72) }, NOW)
  expect(d.days).toEqual({ [today]: 0 }) // what went before the first reading belongs to no day
  d = addDay(d, { used: 64, resetsAt: at(72) }, NOW)
  d = addDay(d, { used: 71, resetsAt: at(72) }, NOW + DAY)
  expect(Math.round(d.days[today]! + d.days[next]!)).toBe(11) // the 7 of the day between are spread over both
  expect(addDay(d, { used: 3, resetsAt: at(240) }, NOW + DAY).days[next]).toBe(d.days[next]! + 3)
  // no more than seven days are kept
  const later = addDay(d, { used: 2, resetsAt: at(15 * 24) }, NOW + 9 * DAY).days
  expect(Object.keys(later).length).toBeLessThan(8)
  expect(today in later).toBe(false)
  expect(dayNorm({ used: 100, resetsAt: at(72) }, 0, NOW)).toBe(0)
  expect(dayNorm({ used: 50, resetsAt: null }, 0, NOW)).toBe(null)
  const svg = daysSvg(d, 16, NOW + DAY, true)
  expect(svg.match(/<rect/g)).toHaveLength(7)
  expect(svg).not.toContain('NaN')
})

test('a chat goes by its first request', () => {
  expect(nameOf('<system-reminder>x</system-reminder> Проверь  футер')).toBe('Проверь футер')
  expect(nameOf('слово '.repeat(60)).length).toBeLessThan(62)
})

test('the tabs change by a press alone, and the card opens on the one it was left at', async ($, on) => {
  const clock = seed(on)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  const shown = async () => JSON.stringify(await band.find({ key: 'page' } as any))
  await footer.press({ key: 'footer-ag-info' } as any)
  expect(await shown()).toContain('Остаток лимита')
  await clock.advance(60_000)
  expect(await shown()).toContain('Остаток лимита')
  await band.press({ key: 'footer-ag-tab-days' } as any)
  expect(await shown()).toContain('Сегодня ушло')
  await footer.press({ key: 'footer-ag-info' } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  expect(await shown()).toContain('Сегодня ушло')
  await footer.unmount()
  await band.unmount()
})

test('a column opens its details, «Назад» and a second press bring the tabs back', async ($, on) => {
  seed(on)
  on('session.usage', () => ({ value: { startedAt: NOW, context: { tokens: 184000, window: 1000000, percent: 18, breakdown: BREAKDOWN }, rateLimits: [] } }))
  for (const surface of ['desktop', 'terminal'] as const) {
    const footer = await $.ui.mount({ ...FOOTER, surface })
    const band = await $.ui.mount({ ...BAND, surface } as any)
    const shown = async () => JSON.stringify(await band.find({ key: 'more' } as any))
    await footer.press({ key: 'footer-ag-info' } as any)
    expect(await shown()).toContain('Чаты')
    await band.press({ key: 'footer-ag-col-week' } as any)
    expect(await shown()).toContain('Сегодня ушло')
    expect(await shown()).toContain('Назад')
    expect(await shown()).not.toContain('"Чаты"')
    // straight from one to another
    await band.press({ key: 'footer-ag-col-five' } as any)
    expect(await shown()).toContain('Началось')
    await band.press({ key: 'footer-ag-col-chat' } as any)
    expect(await shown()).toContain('Сожмётся сам')
    await band.press({ key: 'footer-ag-back' } as any)
    expect(await shown()).toContain('Чаты')
    await band.press({ key: 'footer-ag-col-five' } as any)
    await band.press({ key: 'footer-ag-col-five' } as any)
    expect(await shown()).toContain('Чаты')
    // closed in the details, opened again: the tabs first
    await band.press({ key: 'footer-ag-col-week' } as any)
    await band.press({ key: 'footer-ag-close' } as any)
    await footer.press({ key: 'footer-ag-info' } as any)
    expect(await shown()).toContain('Чаты')
    await footer.press({ key: 'footer-ag-info' } as any)
    await footer.unmount()
    await band.unmount()
  }
})

test('where a button cannot hold a column, the column stays and its name is the button', async ($, on) => {
  seed(on)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'mobile' } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  expect(JSON.stringify(await band.find({ key: 'five' } as any))).toContain('сброс через')
  await band.press({ key: 'footer-ag-col-five' } as any)
  expect(JSON.stringify(await band.find({ key: 'more' } as any))).toContain('Началось')
  await footer.unmount()
  await band.unmount()
})

const BREAKDOWN: any = {
  autoCompactThreshold: 367000, isAutoCompactEnabled: true, modelLabel: 'Opus 5.6', model: 'x',
  categories: [['system_prompt', 4000], ['memory_files', 6000], ['system_tools', 12000], ['mcp_tools', 5000], ['skills', 8000], ['messages', 149000], ['free_space', 816000], ['mcp_tools_deferred', 90000]]
    .map(([id, tokens]) => ({ id, name: String(id), tokens, color: 'x', isDeferred: id === 'mcp_tools_deferred', kind: id === 'free_space' ? 'free' : id === 'mcp_tools_deferred' ? 'deferred' : 'used' })),
}

test('the details of each column', () => {
  const five = { used: 40, resetsAt: at(3) }, week = { used: 69, resetsAt: at(72) }
  const now = { s: { ...SNAP, five, week }, now: NOW, five: pace(five, 'five', NOW), week: pace(week, 'week', NOW),
    shared: [{ name: 'Сайт', percent: 75, isOwn: false }, { name: 'Рутина', percent: 25, isOwn: true }],
    days: { last: null, days: { [dateKey(NOW)]: 3, [dateKey(NOW - 24 * HOUR)]: 23 } }, pay: 12, inside: null }
  const f = Object.fromEntries(facts('five', now))
  expect(f['Потрачено']).toBe('40%')
  expect(f['Сброс']).toContain('через 3 ч 0 мин')
  expect(f['Скорость']).toBe('20% в час')
  expect(f['Чтобы хватило']).toBe('до 20% в час')
  expect(f['Прогноз']).toContain('к сбросу останется 0%')
  expect(f['Больше всех']).toBe('75%, Сайт')
  expect(f['Этот чат']).toBe('25% расхода')
  const w = Object.fromEntries(facts('week', now))
  expect(w['Скорость']).toBe('17% в день')
  expect(w['Прогноз']).toBe('хватит на 1 дн 19 ч')
  expect(w['Сегодня ушло']).toMatch(/^3%, норма \d+%$/)
  expect(w['Самый дорогой день']).toContain('23%')
  expect(w['Оплата Claude']).toBe(payText(12, NOW))
  expect('Оплата Claude' in Object.fromEntries(facts('week', { ...now, pay: null }))).toBe(false)
  const c = Object.fromEntries(facts('chat', { ...now, inside: BREAKDOWN }))
  expect(c['Занято']).toBe('184 тыс. из 1 млн')
  expect(c['Сожмётся сам']).toBe('на 367 тыс., ещё 183 тыс.')
  expect(c['Переписка']).toBe('149 тыс.')
  expect(c['Инструменты и навыки']).toBe('25 тыс.')
  expect(c['Правила и память']).toBe('10 тыс.')
  expect(c['Модель']).toBe('Opus 5.6')
  // no figures yet: no empty or broken words
  const none = { ...now, s: { ...SNAP, five: { used: 0, resetsAt: null }, week: null }, five: null, week: null, shared: [], inside: null }
  for (const k of ['five', 'week', 'chat'] as const) for (const [, v] of facts(k, none as any)) expect(v).not.toMatch(/NaN|undefined|null|^$/)
})

test('the day to pay: the same day of each month, the last one in a short month', () => {
  const on = (y: number, m: number, d: number) => new Date(y, m - 1, d, 15).getTime()
  expect(payText(6, on(2027, 1, 2))).toBe('6 января, через 4 дня')
  expect(payText(6, on(2027, 1, 5))).toBe('6 января, завтра')
  expect(payText(6, on(2027, 1, 6))).toBe('6 января, сегодня')
  expect(payText(6, on(2027, 1, 7))).toBe('6 февраля, через 30 дней')
  expect(payText(31, on(2027, 2, 7))).toBe('28 февраля, через 21 день')
  expect(payText(31, on(2026, 12, 31))).toBe('31 декабря, сегодня')
  expect(payday('{"oauthAccount":{"subscriptionCreatedAt":"2026-11-06T12:00:00.1Z"}}')).toBe(6)
  expect(payday('{"oauthAccount":{}}')).toBe(null)
  expect(payday('не json')).toBe(null)
})

test('/limit оплата sets the day, hides it, and refuses nonsense', async ($, on) => {
  mock.clock(on, { now: NOW })
  const store = new Map<string, unknown>()
  on('store.get', (_: any, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: any, e: any) => { store.set(e.key, e.value); return { value: undefined } })
  const say = async (args: string) => ((await $.command.run({ command: 'limit', args } as any)) as any).text
  expect(await say('оплата 12')).toContain('Оплата Claude: 12')
  expect(store.get('payday')).toBe(12)
  expect(await say('оплата 45')).toContain('от 1 до 31')
  expect(store.get('payday')).toBe(12)
  expect(await say('оплата нет')).toContain('не показываю')
  expect(store.get('payday')).toBe(0)
  expect(await say('неделя')).toContain('недельный')
})

test('the day to pay is read from the account at the start, unless the person gave one', async ($, on) => {
  const clock = mock.clock(on, { now: new Date(2027, 0, 2, 15).getTime() })
  const store = new Map<string, unknown>()
  let asked = ''
  on('store.get', (_: any, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: any, e: any) => { store.set(e.key, e.value); return { value: undefined } })
  on('env.get', (_: any, e: any) => ({ value: e.name === 'USERPROFILE' ? 'C:/Users/x' : undefined }))
  on('fs.read', (_: any, e: any) => { asked = e.path; return { value: '{"oauthAccount":{"subscriptionCreatedAt":"2026-11-06T12:00:00Z"}}' } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1000000 }, rateLimits: [] } }))
  on('command.register', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.close', () => ({ value: undefined }))
  const start = () => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  const text = async () => ((await $.command.run({ command: 'limit', args: 'оплата' } as any)) as any).text
  await start()
  expect(asked.replace(/\\/g, '/')).toContain('C:/Users/x/.claude.json')
  expect(await text()).toBe('Оплата Claude: 6 января, через 4 дня.')
  store.set('payday', 20)
  await start()
  expect(await text()).toContain('20 января')
  store.set('payday', 0)
  await start()
  expect(await text()).toContain('неизвестен')
  await clock.advance(1)
})
