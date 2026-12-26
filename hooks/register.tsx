import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Extras, Limit, Sample, Snap, View } from '../types'

const snap = atom({ plugin: 'footer-ag', key: 'snap' } as const, { tokens: 0, window: 0, percent: 0, five: null, week: null } as Snap)
const view = atom({ plugin: 'footer-ag', key: 'view' } as const, 'five' as View)
const minute = atom({ plugin: 'footer-ag', key: 'minute' } as const, 0)
// the details card above the prompt: opened and closed by the footer's button
const open = atom({ plugin: 'footer-ag', key: 'open' } as const, false)

// what the card's third column and the tips need beyond the snap: read when the card opens
const extras = atom({ plugin: 'footer-ag', key: 'extras' } as const, { plugins: 0, helpers: 0, reread: 0 } as Extras)
// limit readings of the last hour, from every chat: how fast the limit is going right now
const samples = atom({ plugin: 'footer-ag', key: 'samples' } as const, [] as Sample[])

// The card opens at once and the figures that take a moment to count follow it. Nothing here runs on a fast timer:
// every redraw makes the desktop build the footer's button anew, which flickers under the pointer and loses clicks.
async function setOpen($: any, to: boolean) {
  await update($, open, () => to)
  if (to) await loadExtras($)
}

// Theme colours by what is left, so they read on the light and the dark theme alike.
export function levelColor(left: number): 'success' | 'warning' | 'error' {
  return left >= 0.4 ? 'success' : left >= 0.15 ? 'warning' : 'error'
}

// the card's bars: brighter than text needs to be, the same on both themes, on a half-clear grey track
const FILL = { success: '#22c55e', warning: '#f59e0b', error: '#ef4444' }
const TRACK = '#80808040'
const CLEAR = '#80808000'

export function fmt(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`
}

const DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const two = (n: number) => String(n).padStart(2, '0')
export function resetText(iso: string | null, weekly: boolean): string {
  const d = new Date(iso ?? NaN)
  if (isNaN(d.getTime())) return ''
  return (weekly ? DAYS[d.getDay()] + ' ' : '') + two(d.getHours()) + ':' + two(d.getMinutes())
}
// time left until the reset, as short as the footer needs: "4:21" (hours:minutes) or "2д" (days)
export function shortLeft(iso: string | null, nowMs: number): string {
  const end = Date.parse(iso ?? '')
  if (isNaN(end)) return ''
  const mins = Math.max(0, Math.round((end - nowMs) / 60000))
  const d = Math.floor(mins / 1440)
  if (d > 0) return `${d}д`
  return `${Math.floor(mins / 60)}:${two(mins % 60)}`
}

// time left, spelled out for the hover card: "1 дн 23 ч", "4 ч 17 мин", "45 мин"
export function longLeft(iso: string | null, nowMs: number): string {
  const end = Date.parse(iso ?? '')
  if (isNaN(end)) return ''
  const mins = Math.max(0, Math.round((end - nowMs) / 60000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d} дн ${h} ч`
  if (h > 0) return `${h} ч ${m} мин`
  return `${m} мин`
}

// time left until the reset, in full: "5ч 20м", "2д 3ч", "45м"
export function untilText(iso: string | null, nowMs: number): string {
  const end = Date.parse(iso ?? '')
  if (isNaN(end)) return ''
  const mins = Math.max(0, Math.round((end - nowMs) / 60000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}д ${h}ч`
  if (h > 0) return `${h}ч ${m}м`
  return `${m}м`
}
// numbers the way people say them: "184 тыс.", "1 млн", "1.5 млн"
export function ruNum(n: number): string {
  if (n >= 1e6) return `${Number.isInteger(n / 1e6) ? n / 1e6 : (n / 1e6).toFixed(1)} млн`
  if (n >= 1e3) return `${Math.round(n / 1e3)} тыс.`
  return `${n}`
}

const left = (used: number) => Math.max(0, Math.min(1, 1 - used / 100))

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const u = await $.session.usage()
    const fresh = pick(u.context, u.rateLimits)
    // a new chat has no limit reading until its first reply: show the last one seen in any chat
    if (!fresh.five) fresh.five = restore((await $.store.get('five')) as Limit | undefined, await $.clock.now())
    if (!fresh.week) fresh.week = restore((await $.store.get('week')) as Limit | undefined, await $.clock.now())
    await update($, snap, () => fresh)
    $.ui.status(undefined)
    await $.ui.close({ id: 'footer-ag' })
    const past = await $.store.get('samples')
    const saved = await $.store.get('view')
    if (saved === 'five' || saved === 'week') await update($, view, () => saved)
    await $.command.register({ name: 'limit', description: 'Лимиты: /limit 5ч или /limit неделя — что показывает полоска (без аргумента — переключить)' })
    await update($, samples, () => (Array.isArray(past) ? past : []))
    $.clock.every(60_000, () => update($, minute, n => n + 1))
    return result
  })

  on('session.measure', async ($, e, next) => {
    const fresh = pick(e.context, e.rateLimits)
    if (fresh.five) await $.store.set('five', fresh.five)
    if (fresh.week) await $.store.set('week', fresh.week)
    await warn($, 'five', fresh.five)
    await warn($, 'week', fresh.week)
    await remember($, fresh)
    if (await read($, open)) await loadExtras($)
    await update($, snap, old => ({ ...fresh, five: fresh.five ?? old.five, week: fresh.week ?? old.week }))
    return next(e)
  })

  // The footer slot is one narrow row, and the desktop keeps only text and buttons there, buttons first. So the whole
  // reading is one button: percent left and time to the reset. A press opens the card, another closes it.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const modes = await next(e)
    const s = await read($, snap)
    const lim = (await read($, view)) === 'week' ? s.week : s.five
    const isOpen = await read($, open)
    await read($, minute) // the time left moves on once a minute
    const { Box, Text, Button } = $.ui.resolve(e)
    const r = left(lim?.used ?? 0)
    const face = lim ? shortLeft(lim.resetsAt, await $.clock.now()) : ''
    const pct = lim ? `${Math.round(r * 100)}%` : '—'
    const label = `${isOpen ? 'Скрыть' : 'Показать'} лимиты: ${lim ? `осталось ${pct}` : 'данных пока нет'}`
    return (
      <Box flexDirection="row" flexGrow={1} justifyContent="space-between" gap={2}>
        <Button key="footer-ag-info" plain label={label} onPress={() => setOpen($, !isOpen)}>
          <Text key="pct" weight="semibold" tabular color={lim ? levelColor(r) : undefined} dimColor={!lim}>{pct}</Text>
          {face ? <Text key="face" tabular>{`\u00a0\u00a0${face}`}</Text> : null}
          <Text key="arrow" dimColor>{`\u00a0\u00a0${isOpen ? '▾' : '▴'}`}</Text>
        </Button>
        {modes}
      </Box>
    )
  })

  // above the prompt: the band, unless a survey holds it
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    return (await drawCard($, e)) ?? next(e)
  })

  on('command.run', { command: 'limit' }, async ($, e) => {
    const next = pickView(e.args, await read($, view))
    await update($, view, () => next)
    await $.store.set('view', next)
    return { text: next === 'week' ? 'Внизу теперь недельный лимит (все модели).' : 'Внизу теперь лимит на 5 часов.' }
  })
}

// ---- how fast the limits go ----

const HOUR = 3_600_000
const SPAN = { five: 5 * HOUR, week: 7 * 24 * HOUR }

// Readings kept: the last hour, at most one every two minutes, shared by every chat through $.store.
export function addSample(list: Sample[], s: Sample): Sample[] {
  const kept = list.filter(x => s.t - x.t <= HOUR && x.t <= s.t)
  const last = kept[kept.length - 1]
  if (last && s.t - last.t < 120_000) return kept
  return [...kept, s]
}
async function remember($: any, s: Snap) {
  if (!s.five) return
  const now = await $.clock.now()
  const past = await $.store.get('samples')
  const next = addSample(Array.isArray(past) ? past : [], { t: now, used: s.five.used, resetsAt: s.five.resetsAt })
  await $.store.set('samples', next)
  await update($, samples, () => next)
}

export type Pace = {
  rate: number // percent of the limit per hour
  allowed: number // the fastest rate that still lasts until the reset
  lastsMs: number // how long the rest lasts at `rate`
  ok: boolean // lasts until the reset
}
// The 5-hour limit: the last hour's speed when readings cover ten minutes of it, else the average since the
// window began. The week: always the average. Null while it is too early to tell.
export function pace(lim: Limit | null, kind: View, now: number, list: Sample[] = []): Pace | null {
  const end = Date.parse(lim?.resetsAt ?? '')
  if (!lim || isNaN(end) || end <= now) return null
  const since = now - (end - SPAN[kind])
  let rate: number | null = null
  if (kind === 'five') {
    const first = list.find(x => now - x.t <= HOUR && sameWindow(x.resetsAt, lim.resetsAt) && x.used <= lim.used)
    if (first && now - first.t >= 10 * 60_000) rate = ((lim.used - first.used) / (now - first.t)) * HOUR
  }
  if (rate === null) {
    if (since < (kind === 'five' ? 15 * 60_000 : 6 * HOUR)) return null
    rate = (lim.used / since) * HOUR
  }
  const rest = Math.max(0, 100 - lim.used)
  const lastsMs = rate > 0 ? (rest / rate) * HOUR : Infinity
  return { rate, allowed: (rest / (end - now)) * HOUR, lastsMs, ok: lastsMs >= end - now }
}

// "темп 12% в час, можно до 20%", or, when it runs out before the reset, "кончится через 1 ч 13 мин"
export function paceText(p: Pace | null, kind: View, used: number): string {
  if (used >= 100) return 'лимит исчерпан'
  if (!p) return 'темп пока не ясен'
  const k = kind === 'five' ? 1 : 24
  const unit = kind === 'five' ? 'в час' : 'в день'
  const rate = Math.round(p.rate * k)
  if (!p.ok) return `кончится через ${spell(p.lastsMs)}`
  const allowed = Math.floor(p.allowed * k)
  return `темп ${rate < 1 ? 'меньше 1' : rate}% ${unit}, ${allowed >= 100 ? 'хватит до сброса' : `можно до ${allowed}%`}`
}
const spell = (ms: number) => longLeft(new Date(ms).toISOString(), 0)

// ---- what eats the limit, and what to do about it ----

const PLUGIN_ROWS = ['mcp_tools', 'mcp_instructions', 'skills', 'custom_agents', 'memory_files']
async function loadExtras($: any) {
  const x: Extras = { plugins: 0, helpers: 0, reread: 0 }
  try {
    // "summary" is counted locally: it sends nothing and spends nothing
    const u = await $.session.usage({ breakdown: 'summary' })
    for (const row of u.context.breakdown?.categories ?? []) {
      if (row.kind === 'used' && PLUGIN_ROWS.includes(row.id)) x.plugins += row.tokens
    }
    const cache = u.promptCache
    if (cache && !cache.isWarm) x.reread = cache.recacheTokens ?? 0
    const total = u.cost?.usd ?? 0
    if (total >= 0.5) {
      let helpers = 0
      for (const a of await $.agent.list()) helpers += a.cost?.usd ?? 0
      x.helpers = Math.min(1, helpers / total)
    }
  } catch {
    // no figures here: the card shows what it has, with fewer tips
  }
  await update($, extras, () => x)
}

// At most two, the costliest problem first; nothing to fix, one line that says so.
export function tips(s: Snap, x: Extras, five: Pace | null, week: Pace | null): string[] {
  const out: string[] = []
  if (five && !five.ok) out.push('Лимит на 5 часов кончится раньше сброса. Снизь усилие или возьми модель полегче.')
  else if (week && !week.ok) out.push('Недельный лимит кончится раньше сброса. Сильную модель оставь для сложных задач.')
  if (s.percent >= 80) out.push('Чат почти заполнен. Сожми его командой /compact или начни новый.')
  else if (x.reread >= 100_000) out.push('После перерыва следующий ответ обойдётся дороже. Новую задачу лучше начать в новом чате.')
  else if (s.tokens >= 150_000) out.push('Чат длинный, каждый шаг стоит дороже. Новую задачу начни в новом чате.')
  if (x.helpers >= 0.4) out.push(`Помощники съели ${Math.round(x.helpers * 100)}% расхода этого чата. Зови их только на большие задачи.`)
  if (x.plugins >= 25_000) out.push(`Плагины и навыки берут ${ruNum(x.plugins)} токенов в каждом чате. Отключи ненужные.`)
  if (!out.length && (five || week)) out.push('Расход в норме.')
  return out.slice(0, 2)
}

// The details card above the prompt: three columns (5 hours, week, this chat), each a big number, a bar and two short
// lines, then up to two tips. In a narrow window the columns stack.
async function drawCard($: any, e: any) {
  if (!(await read($, open))) return null
  const s = await read($, snap)
  const x = await read($, extras)
  const list = await read($, samples)
  await read($, minute)
  const now = await $.clock.now()
  const { Box, Text, Button } = $.ui.resolve(e)
  const terminal = e.surface === 'terminal'
  const narrow = (e.props?.bodyColumns ?? 100) < 60

  // a rounded track with a rounded fill: the desktop rounds a Box only together with its border
  const bar = (rest: number) => {
    const color = FILL[levelColor(rest / 100)]
    return terminal ? (
      <Box key="bar" width="100%" height={1} backgroundColor="userMessageBackground">
        <Box width={`${rest}%`} height={1} backgroundColor={color} />
      </Box>
    ) : (
      <Box key="bar" width="100%" height={0.4} padding={0} borderStyle="round" borderColor={CLEAR} backgroundColor={TRACK} overflow="hidden">
        {rest > 0 ? <Box width={`${Math.max(3, rest)}%`} height="100%" padding={0} borderStyle="round" borderColor={color} backgroundColor={color} /> : null}
      </Box>
    )
  }
  const note = (key: string, text: string, color?: string) =>
    color ? <Text key={key} size="footnote" color={color}>{text}</Text> : <Text key={key} size="footnote" dimColor>{text}</Text>
  const block = (key: string, name: string, rest: number | null, word: string, lines: any[]) => (
    <Box key={key} flexDirection="column" width={narrow ? '100%' : '33%'} flexShrink={1} gap={terminal ? 0 : 0.6}>
      <Text key="name" weight="semibold">{name}</Text>
      <Box key="value" flexDirection="row" alignItems="flex-end" gap={1}>
        <Text key="n" size="title" weight="semibold" tabular color={rest === null ? undefined : levelColor(rest / 100)}>{rest === null ? '—' : `${rest}%`}</Text>
        <Text key="w" dimColor>{word}</Text>
      </Box>
      {bar(rest ?? 0)}
      <Box key="notes" flexDirection="column">{lines}</Box>
    </Box>
  )
  const limit = (kind: View, name: string, lim: Limit | null, pc: Pace | null) => {
    if (!lim) return block(kind, name, null, '', [note('n', 'появится после первого ответа')])
    const until = longLeft(lim.resetsAt, now)
    const bad = lim.used >= 100 || (pc !== null && !pc.ok)
    return block(kind, name, Math.max(0, 100 - Math.round(lim.used)), 'осталось', [
      until ? note('r', `сброс через ${until}, ${resetText(lim.resetsAt, kind === 'week')}`) : null,
      note('p', paceText(pc, kind, lim.used), bad ? 'error' : undefined),
    ])
  }

  const five = pace(s.five, 'five', now, list)
  const week = pace(s.week, 'week', now)
  return (
    <Box key="footer-ag-card" flexDirection="column" gap={1} width="100%">
      <Box key="columns" flexDirection={narrow ? 'column' : 'row'} gap={narrow ? 1 : 3}>
        {limit('five', '5 часов', s.five, five)}
        {limit('week', 'Неделя', s.week, week)}
        {s.window > 0
          ? block('chat', 'Этот чат', Math.max(0, 100 - Math.round(s.percent)), 'свободно', [
              note('t', `занято ${ruNum(s.tokens)} из ${ruNum(s.window)} токенов`),
              x.plugins > 0 ? note('p', `плагины и навыки: ${ruNum(x.plugins)}`) : null,
            ])
          : null}
      </Box>
      <Box key="foot" flexDirection="row" justifyContent="space-between" alignItems="flex-end" gap={2}>
        <Box key="tips" flexDirection="column" flexShrink={1}>
          {tips(s, x, five, week).map((t, i) => <Text key={String(i)}>{t}</Text>)}
        </Box>
        <Button key="footer-ag-close" label="Скрыть" onPress={() => setOpen($, false)} />
      </Box>
    </Box>
  )
}

// "/limit" toggles; "/limit 5ч" or "/limit неделя" picks.
export function pickView(args: string, current: View): View {
  const a = args.trim().toLowerCase()
  if (/^(5|5ч|5h|час|five)/.test(a)) return 'five'
  if (/^(нед|week|7|w)/.test(a)) return 'week'
  return current === 'five' ? 'week' : 'five'
}

function pick(c: { tokens?: number; window: number; percent?: number }, limits: { kind: string; percentUsed: number; resetsAt?: string }[]): Snap {
  const get = (k: string): Limit | null => {
    const l = limits.find(x => x.kind === k)
    return l ? { used: l.percentUsed, resetsAt: l.resetsAt ?? null } : null
  }
  return { tokens: c.tokens ?? 0, window: c.window, percent: c.percent ?? 0, five: get('five_hour'), week: get('seven_day') }
}

// Toasts when a limit passes 50%, 80% and 95% used: once per level and window, remembered across chats in
// $.store so every open chat does not repeat it. A window is the same while its reset time stays within half
// an hour of the one remembered (the reported time can drift a little between replies).
export const LEVELS = [50, 80, 95]
type Warned = { resetsAt: string | null; level: number }
export function sameWindow(a: string | null, b: string | null): boolean {
  if (!a || !b) return a === b
  return Math.abs(Date.parse(a) - Date.parse(b)) < 30 * 60_000
}
// the highest level `used` has reached above the one already warned about, or 0
export function crossed(warnedLevel: number, used: number): number {
  let hit = 0
  for (const lv of LEVELS) if (used >= lv && lv > warnedLevel) hit = lv
  return hit
}
async function warn($: any, kind: View, lim: Limit | null) {
  if (!lim) return
  const key = kind === 'five' ? 'warned-five' : 'warned-week'
  const saved = (await $.store.get(key)) as Warned | undefined
  const prev = saved && sameWindow(saved.resetsAt, lim.resetsAt) ? saved.level : 0
  const hit = crossed(prev, lim.used)
  if (!hit) return
  await $.store.set(key, { resetsAt: lim.resetsAt, level: hit } satisfies Warned)
  const until = longLeft(lim.resetsAt, await $.clock.now())
  const name = kind === 'five' ? 'Лимит на 5 часов' : 'Недельный лимит'
  const text = `${name}: потрачено ${Math.round(lim.used)}%, осталось ${100 - Math.round(lim.used)}%${until ? ` · сброс через ${until}` : ''}`
  $.ui.toast(text, { timeoutMs: hit >= 95 ? 10_000 : 6_000 })
}

// A saved reading whose window already reset means the limit is back to zero.
export function restore(saved: Limit | undefined, nowMs: number): Limit | null {
  if (!saved) return null
  return saved.resetsAt && Date.parse(saved.resetsAt) <= nowMs ? { used: 0, resetsAt: null } : saved
}
