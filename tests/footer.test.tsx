import { test, expect, mock } from 'claude-code/testing'
import { addCost, addDay, addSample, addSpend, answerName, barSvg, BEAT, chart, chartSvg, costOf, dateKey, dayNorm, daysSvg, forecast, glow, headline, nameOf, nextOf, pace, paceText, PAGE_MS, pagesOf, paint, ruNum, scenes, shares, spentScene, stay, squeezed, SWEEP, tips, wordsSvg } from '../hooks/register'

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
    for (const words of ['Всё спокойно', '5 часов', 'Неделя', '86%', '93%', '82%', 'осталось', 'свободно', 'сброс через 3 ч 55 мин', 'занято 184 тыс. из 1 млн', 'Советы']) {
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
  expect(words({ ...SNAP, five: { used: 100, resetsAt: at(1) } })).toEqual(['лимит всё ещё 1:00'])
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

test('tips: at most two, the costliest first; none needed says so', () => {
  const none = { plugins: 0, helpers: 0, reread: 0 }
  const good = pace({ used: 10, resetsAt: at(2) }, 'five', NOW)
  const bad = pace({ used: 90, resetsAt: at(3) }, 'five', NOW)
  const calm = { ...SNAP, tokens: 20000, percent: 2 }
  expect(tips(calm, none, good, null)).toEqual(['Расход в норме.'])
  expect(tips(calm, none, null, null)).toEqual([])
  const all = tips(SNAP, { plugins: 60000, helpers: 0.5, reread: 0 }, bad, null)
  expect(all).toHaveLength(2)
  expect(all[0]).toContain('Снизь усилие')
  expect(all[1]).toContain('Чат длинный')
  expect(tips(calm, { ...none, plugins: 60000 }, good, null)[0]).toContain('Плагины и навыки берут 60 тыс.')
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

test('the costliest answers: named by the request, three at most', () => {
  expect(nameOf('<system-reminder>x</system-reminder> Проверь  футер')).toBe('Проверь футер')
  expect(nameOf('<task-notification>done</task-notification>')).toBe('продолжение работы')
  expect(nameOf('слово '.repeat(60)).length).toBeLessThan(142)
  expect(answerName('**Колёсико убрал: теперь это низкая плашка.** Приложение даёт меньше.')).toBe('Колёсико убрал: теперь это низкая плашка')
  expect(answerName('```\nкод\n```\n\n## Готово, лежит в [запросе №2](https://x.y). Дальше')).toBe('Готово, лежит в запросе №2')
  expect(answerName('')).toBe('')
  const t = { busy: true, used: 10, at: NOW, usd: 1, name: 'а' }
  expect(costOf(t, { used: 16, resetsAt: null }, 3)).toEqual({ name: 'запрос «а»', percent: 6, usd: 2, at: 0 })
  expect(costOf(t, { used: 16, resetsAt: null }, 3, 'Починил футер. Проверь.', NOW)).toEqual({ name: 'Починил футер', percent: 6, usd: 2, at: NOW })
  expect(costOf(t, { used: 2, resetsAt: null }, 3)?.percent).toBe(2) // a new window began meanwhile
  expect(costOf({ busy: true, used: 10, at: NOW }, { used: 16, resetsAt: null }, 3)).toBe(null)
  const c = (percent: number, usd = 0) => ({ name: 'x', percent, usd })
  expect([c(0, 1), c(5), c(0, 3), c(2)].reduce(addCost, [] as any[])).toEqual([c(5), c(2), c(0, 3)])
})

test('near the end the words glow after the light, and rest again', () => {
  expect(glow(SWEEP - 1)).toBe(0)
  expect(glow(SWEEP + 400)).toBeGreaterThan(0.9)
  expect(glow(BEAT - 1)).toBe(0)
})

test('a turn lands in the list, «Сжать чат» compacts between turns only', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  let used = 14, compacted = 0
  const toasts: string[] = []
  on('state.get', (_: any, e: any, next: any) => (e.key === 'snap' ? { value: { value: { ...SNAP, five: { ...SNAP.five, used } }, version: 1 } } : next(e)))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: any, e: any) => ({ text: e.answer }))
  on('ui.toast', (_: any, e: any) => { toasts.push(e.text); return { value: undefined } })
  on('session.compact', () => { compacted++; return { skip: 'проверка' } }) // a test has no conversation to compact
  on('ui.render', { component: 'SessionMode' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>mode</Text> })
  on('ui.render', { component: 'AbovePrompt' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>band</Text> })
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  await $.turn.start({ text: 'Проверь футер', turnId: 'a' } as any)
  await band.press({ key: 'footer-ag-squeeze' } as any)
  expect(compacted).toBe(0)
  expect(toasts[0]).toContain('дождись')
  used = 20
  await $.turn.complete({ answer: 'Починил футер. Проверь.', durationMs: 1, isAborted: false, turnId: 'a', reason: 'answer' } as any)
  await clock.advance(100)
  const list = (await band.press({ key: 'footer-ag-tab-eaters' } as any), JSON.stringify(await band.find({ key: 'page' } as any)))
  expect(list).toContain('Починил футер')
  expect(list).toContain('6%')
  await band.press({ key: 'footer-ag-squeeze' } as any)
  expect(compacted).toBe(1)
  expect(toasts[1]).toBe('Чат не сжат: проверка')
  expect(squeezed({ tokensBefore: 184000, tokensAfter: 30000 })).toBe('Чат сжат: было 184 тыс., стало 30 тыс.')
  await footer.unmount()
  await band.unmount()
})

test('before sending: a cold chat, an answer that may not fit', () => {
  const words = (next: any, s: any = SNAP) => scenes(s, 'five', NOW, null, null, next).map(x => `${x.weak} ${x.strong}`)
  const cold = nextOf({ expiresAt: NOW - 1, tokens: 184000 }, [], NOW)
  expect(cold).toEqual({ cold: true, expect: null })
  expect(words(cold)[1]).toBe('чат остыл ответ дороже')
  expect(nextOf({ expiresAt: NOW - 1, tokens: 20000 }, [], NOW).cold).toBe(false) // a short chat costs little either way
  expect(nextOf({ expiresAt: NOW + 1, tokens: 184000 }, [4, 5, 6], NOW)).toEqual({ cold: false, expect: 5 })
  expect(words({ cold: false, expect: 5 }).at(-1)).toBe('следующий ответ ≈5%')
  expect(words({ cold: false, expect: 5 }, { ...SNAP, five: { used: 96, resetsAt: at(1) } })[1]).toBe('на ответ может не хватить')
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
  expect(d.days).toEqual({ [today]: 4, [next]: 7 })
  expect(addDay(d, { used: 3, resetsAt: at(240) }, NOW + DAY).days[next]).toBe(10)
  expect(Object.keys(addDay(d, { used: 72, resetsAt: at(72) }, NOW + 9 * DAY).days)).toHaveLength(1)
  expect(dayNorm({ used: 100, resetsAt: at(72) }, 0, NOW)).toBe(0)
  expect(dayNorm({ used: 50, resetsAt: null }, 0, NOW)).toBe(null)
  const svg = daysSvg(d, 16, NOW + DAY, true)
  expect(svg.match(/<rect/g)).toHaveLength(7)
  expect(svg).not.toContain('NaN')
})

test('pages: empty ones are not turned to, the chart stays longer', () => {
  const none = { chart: false, days: false, eaters: false, chats: false }
  expect(pagesOf(none)).toEqual(['tips'])
  expect(pagesOf({ ...none, chart: true }, true)).toEqual(['chart', 'eaters', 'chats', 'tips'])
  expect(stay('chart')).toBe(2 * PAGE_MS)
})

test('the lower part turns by itself, a press on a tab stops it, one more lets it go', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  on('ui.render', { component: 'SessionMode' }, ($: any, e: any) => { const { Text } = $.ui.resolve(e); return <Text>mode</Text> })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: NOW, context: { tokens: 184000, window: 1000000, percent: 18 }, rateLimits: [{ kind: 'five_hour', percentUsed: 14, resetsAt: SNAP.five.resetsAt }] } }))
  on('command.register', () => ({ value: { command: 'limit' } }))
  on('store.get', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.close', () => ({ value: undefined }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  const footer = await $.ui.mount({ ...FOOTER, surface: 'desktop' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as any)
  const shown = async () => JSON.stringify(await band.find({ key: 'page' } as any))
  const press = (id: string) => band.press({ key: `footer-ag-tab-${id}` } as any)
  await footer.press({ key: 'footer-ag-info' } as any)
  expect(await shown()).toContain('Остаток лимита')
  await clock.advance(stay('chart') + 1000)
  expect(await shown()).toContain('Чат длинный')
  await press('chart')
  await clock.advance(5 * PAGE_MS)
  expect(await shown()).toContain('Остаток лимита')
  await press('chart')
  await clock.advance(stay('chart') + 1000)
  expect(await shown()).toContain('Чат длинный')
  await footer.unmount()
  await band.unmount()
})
