import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Cache, ChatSpend, Cost, Days, Extras, Limit, Page, Sample, Snap, Turn, View } from '../types'

const snap = atom({ plugin: 'footer-ag', key: 'snap' } as const, { tokens: 0, window: 0, percent: 0, five: null, week: null } as Snap)
const view = atom({ plugin: 'footer-ag', key: 'view' } as const, 'five' as View)
const minute = atom({ plugin: 'footer-ag', key: 'minute' } as const, 0)
// asks for the footer's next frame
const tick = atom({ plugin: 'footer-ag', key: 'tick' } as const, 0)
// the turn that runs now or ran last: the light never rests during it, and its cost shows for a moment after it
const turn = atom({ plugin: 'footer-ag', key: 'turn' } as const, { busy: false, used: null, at: 0 } as Turn)
// the details card above the prompt: opened and closed by the footer's button
const open = atom({ plugin: 'footer-ag', key: 'open' } as const, false)

// what the card's lower part shows, since when, and whether it turns by itself (a press on a tab stops it)
const page = atom({ plugin: 'footer-ag', key: 'page' } as const, { id: 'chart', at: 0, turns: true } as Page)
// this chat's costliest answers, the costliest first
const costs = atom({ plugin: 'footer-ag', key: 'costs' } as const, [] as Cost[])
// the percent of the limit the last answers took, newest last: what the next one may take
const recent = atom({ plugin: 'footer-ag', key: 'recent' } as const, [] as number[])
// when this chat's prompt cache goes cold, and how much is then read again at full price
const cache = atom({ plugin: 'footer-ag', key: 'cache' } as const, null as Cache | null)
// this chat's name in the app, and the spend already written to the shared ledger
const title = atom({ plugin: 'footer-ag', key: 'title' } as const, '')
const counted = atom({ plugin: 'footer-ag', key: 'counted' } as const, null as number | null)
// every chat's spend and the week by days, as last read from the shared store
const chats = atom({ plugin: 'footer-ag', key: 'chats' } as const, [] as ChatSpend[])
const days = atom({ plugin: 'footer-ag', key: 'days' } as const, { last: null, days: {} } as Days)
// the chat is being compacted from the card's button
const squeezing = atom({ plugin: 'footer-ag', key: 'squeezing' } as const, false)

// what the card's third column and the tips need beyond the snap: read when the card opens
const extras = atom({ plugin: 'footer-ag', key: 'extras' } as const, { plugins: 0, helpers: 0, reread: 0 } as Extras)
// readings of the 5-hour limit since its window began, from every chat: the chart, and how fast the limit goes now
const samples = atom({ plugin: 'footer-ag', key: 'samples' } as const, [] as Sample[])

// The card opens at once and the figures that take a moment to count follow it.
async function setOpen($: any, to: boolean) {
  if (to) {
    // trouble: the advice first, else the chart
    const s = await read($, snap)
    const now = await $.clock.now()
    const calm = headline(s, now, pace(s.five, 'five', now, await read($, samples)), pace(s.week, 'week', now)).tone === 'success'
    // a page the person pinned stays theirs
    await update($, page, (old): Page => (old.turns ? { id: calm ? 'chart' : 'tips', at: now, turns: true } : { ...old, at: now }))
  }
  await update($, open, () => to)
  if (to) {
    await loadChats($)
    await loadExtras($)
  }
}

// ---- colours and light ----

export type Tone = 'success' | 'warning' | 'error'
export function levelColor(left: number): Tone {
  return left >= 0.4 ? 'success' : left >= 0.15 ? 'warning' : 'error'
}
// Each tone runs between two hues. All are mid-light, so they read on the light and the dark theme alike.
const HUES: Record<Tone, [number[], number[]]> = {
  success: [[22, 163, 74], [14, 165, 199]],
  warning: [[217, 138, 6], [232, 89, 12]],
  error: [[229, 72, 77], [214, 64, 159]],
}
const QUIET = [135, 137, 146]
const WHITE = [255, 255, 255]
export function mix(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => v + (b[i]! - v) * t)
}
export function hex(c: number[]): string {
  return '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
}

// ---- the footer's words ----

// The footer lives in beats: at the start of each a soft light runs over the words, then they rest, and nothing is
// redrawn until the next beat. While Claude works the light runs without a rest.
export const BEAT = 5000
export const SWEEP = 1700
const FRAME = 100
// near the end of the limit the words also glow twice after the light, so it is seen without opening the card
export const PULSE = 1600
export const isLow = (s: Snap, view: View) => {
  const main = view === 'week' ? s.week : s.five
  return main !== null && levelColor(left(main.used)) === 'error'
}
export const glow = (sinceBeat: number) =>
  sinceBeat < SWEEP || sinceBeat > SWEEP + PULSE ? 0 : Math.sin(((sinceBeat - SWEEP) / PULSE) * 2 * Math.PI) ** 2

// `strong` is what the eye should catch, `weak` stays grey until the light passes over it
export type Scene = { strong: string; weak: string; tone: Tone; strongFirst: boolean }
// What is known of the next answer: whether the chat has gone cold, and the percent the last ones took on average.
export type Next = { cold: boolean; expect: number | null }
export function nextOf(c: Cache | null, list: number[], now: number): Next {
  return {
    cold: c !== null && c.tokens >= 100_000 && now >= c.expiresAt,
    expect: list.length >= 2 ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null,
  }
}
export function scenes(s: Snap, view: View, now: number, five: Pace | null, week: Pace | null, next: Next | null = null): Scene[] {
  const main = view === 'week' ? s.week : s.five
  const other = view === 'week' ? s.five : s.week
  if (!main) return [{ strong: '—', weak: '', tone: 'success', strongFirst: true }]
  const pct = (l: Limit) => `${Math.round(left(l.used) * 100)}%`
  const until = shortLeft(main.resetsAt, now)
  const own: Scene = { strong: pct(main), weak: until, tone: levelColor(left(main.used)), strongFirst: true }
  // something is wrong: it takes most of the time
  if (main.used >= 100) return [{ strong: 'лимит всё', weak: until && `ещё ${until}`, tone: 'error', strongFirst: true }]
  if (next?.expect && s.five && next.expect >= 100 - s.five.used) return [own, ...Array(2).fill({ strong: 'может не хватить', weak: 'на ответ', tone: 'error', strongFirst: false })]
  const pc = view === 'week' ? week : five
  if (pc && !pc.ok) return [own, ...Array(2).fill({ strong: spell(pc.lastsMs), weak: 'хватит на', tone: 'error', strongFirst: false })]
  if (s.percent >= 80) return [own, ...Array(2).fill({ strong: 'сожми чат', weak: `${Math.round(100 - s.percent)}%`, tone: 'warning', strongFirst: true })]
  if (next?.cold) return [own, ...Array(2).fill({ strong: 'ответ дороже', weak: 'чат остыл', tone: 'warning', strongFirst: false })]
  // all is well: mostly the limit, now and then the rest
  const out = [own, { ...own, weak: 'осталось', strongFirst: false }]
  if (other) out.push({ strong: pct(other), weak: view === 'week' ? '5 часов' : 'неделя', tone: levelColor(left(other.used)), strongFirst: false }, own, own)
  if (s.window > 0) out.push({ strong: `${Math.round(100 - s.percent)}%`, weak: 'чат', tone: levelColor(1 - s.percent / 100), strongFirst: false })
  if (next?.expect && next.expect >= 3) out.push(own, own, { strong: `≈${next.expect}%`, weak: 'следующий ответ', tone: costTone(next.expect), strongFirst: false })
  return out
}

const costTone = (percent: number): Tone => (percent >= 10 ? 'error' : percent >= 4 ? 'warning' : 'success')
// what the last turn cost, for two beats after it
export function spentScene(t: Turn, s: Snap, now: number): Scene | null {
  if (t.busy || t.used === null || !s.five || now - t.at > 2 * BEAT) return null
  const cost = Math.round(s.five.used - t.used)
  return cost >= 1 ? { strong: `${cost}%`, weak: 'ответ съел', tone: costTone(cost), strongFirst: false } : null
}

// The letters with their colours. `p` is how far the light has run, 0 to 1. When the words have just changed, the
// ones it has not reached yet stay faint, so the new words come out from under it.
export function paint(scene: Scene, p: number, isNew: boolean, shine = 0): { ch: string; color: string; bold: boolean }[] {
  const parts = scene.strongFirst ? [[scene.strong, true], [scene.weak, false]] : [[scene.weak, false], [scene.strong, true]]
  const chars = (parts.filter(x => x[0]) as [string, boolean][]).flatMap(([text, bold], i) =>
    [...(i ? '\u00a0\u00a0' : '') + text.replace(/ /g, '\u00a0')].map((ch, at, all) => ({ ch, bold, along: at / Math.max(1, all.length - 1) })))
  const [a, b] = HUES[scene.tone]
  const head = -3 + p * (chars.length + 6)
  return chars.map(({ ch, bold, along }, i) => {
    const hue = mix(a, b, along * 0.6)
    const light = Math.exp(-(((i - head) / 1.9) ** 2))
    const rest = mix(bold ? hue : QUIET, mix(b, WHITE, 0.45), shine * 0.8)
    const lit = mix(rest, mix(b, WHITE, 0.3), light * 0.85)
    const shown = isNew ? 1 / (1 + Math.exp((i - head) * 2)) : 1
    return { ch, bold, color: hex(mix(mix(QUIET, rest, 0.15), lit, Math.max(shown, light))) }
  })
}

function startFrames($: any) {
  let beat = -1
  let resting = false
  $.clock.every(FRAME, async () => {
    const now = await $.clock.now()
    const inSweep = now % BEAT <= SWEEP + (isLow(await read($, snap), await read($, view)) ? PULSE : 0)
    const n = Math.floor(now / BEAT)
    // one more frame after the light has passed, so the words settle on their own colours
    if (!inSweep && resting && n === beat && !(await read($, turn)).busy) return
    beat = n
    resting = !inSweep
    await update($, tick, (x: number) => (x + 1) % 1e6)
  })
}

// The card's lower part turns to the next page by itself while the card is open. The chart stays twice as long.
export type PageId = Page['id']
export const PAGE_MS = 8000
export const stay = (id: PageId) => (id === 'chart' ? 2 * PAGE_MS : PAGE_MS)
// pages with something to show, in order; `all` adds the ones a press may still open
export function pagesOf(has: { chart: boolean; days: boolean; eaters: boolean; chats: boolean }, all = false): PageId[] {
  return [...(has.chart ? ['chart'] : []), ...(has.days ? ['days'] : []), ...(has.eaters || all ? ['eaters'] : []), ...(has.chats || all ? ['chats'] : []), 'tips'] as PageId[]
}
function startPages($: any) {
  $.clock.every(1000, async () => {
    if (!(await read($, open))) return
    const now = await $.clock.now()
    const cur = await read($, page)
    if (!cur.turns || now - cur.at < stay(cur.id)) return
    const s = await read($, snap)
    const list = pagesOf({ chart: !!s.five?.resetsAt, days: !!s.week, eaters: (await read($, costs)).length > 0, chats: (await read($, chats)).length > 1 })
    await update($, page, () => ({ id: list[(list.indexOf(cur.id) + 1) % list.length]!, at: now, turns: true }))
  })
}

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
    await update($, squeezing, () => false)
    await noteCache($, u.promptCache)
    // what a resumed chat spent before is not today's
    await update($, counted, old => old ?? u.cost?.usd ?? 0)
    const week = (await $.store.get('days')) as Days | undefined
    if (week?.days) await update($, days, () => week)
    $.clock.every(60_000, async () => {
      await update($, minute, n => n + 1)
      if (await read($, open)) await loadChats($)
    })
    startFrames($)
    startPages($)
    return result
  })

  on('session.measure', async ($, e, next) => {
    const fresh = pick(e.context, e.rateLimits)
    if (fresh.five) await $.store.set('five', fresh.five)
    if (fresh.week) await $.store.set('week', fresh.week)
    await warn($, 'five', fresh.five)
    await warn($, 'week', fresh.week)
    await remember($, fresh)
    await bookReturn($, 'five', fresh.five)
    await bookReturn($, 'week', fresh.week)
    await noteCache($, e.promptCache)
    await noteSpend($, e.cost?.usd, fresh.five)
    await noteDay($, fresh.week)
    if (await read($, open)) {
      await loadChats($)
      await loadExtras($)
    }
    await update($, snap, old => ({ ...fresh, five: fresh.five ?? old.five, week: fresh.week ?? old.week }))
    return next(e)
  })

  // the chat's name in the app comes with each prompt
  on('classic.UserPromptSubmit', async ($, e, next) => {
    if (e.session_title) await update($, title, () => e.session_title!)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId) return next(e) // a helper's run, not this chat's own
    const s = await read($, snap)
    const now = await $.clock.now()
    const usd = await spentUsd($)
    await update($, turn, () => ({ busy: true, used: s.five?.used ?? null, at: now, usd, name: nameOf(e.text) }))
    if (!(await read($, title))) await update($, title, () => nameOf(e.text))
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId) return next(e)
    const now = await $.clock.now()
    const t = await read($, turn)
    await update($, turn, () => ({ ...t, busy: false, at: now }))
    const cost = costOf(t, (await read($, snap)).five, await spentUsd($), e.answer, now)
    if (cost) {
      await update($, costs, list => addCost(list, cost))
      await update($, recent, list => [...list, cost.percent].slice(-3))
    }
    return next(e)
  })

  // The footer slot is one narrow row, and the desktop keeps only text and buttons there, buttons first and without
  // pictures. So the whole reading is one button of coloured letters. A press opens the card, another closes it.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const modes = await next(e)
    const s = await read($, snap)
    const v = await read($, view)
    const t = await read($, turn)
    const isOpen = await read($, open)
    const list = await read($, samples)
    await read($, tick)
    const now = await $.clock.now()
    const { Box, Text, Button } = $.ui.resolve(e)
    const all = scenes(s, v, now, pace(s.five, 'five', now, list), pace(s.week, 'week', now), t.busy ? null : nextOf(await read($, cache), await read($, recent), now))
    const beat = Math.floor(now / BEAT)
    const spent = spentScene(t, s, now)
    const scene = spent ?? all[beat % all.length]!
    const isNew = !spent && scene !== all[(beat - 1) % all.length] && now % BEAT <= SWEEP
    const p = t.busy && !isNew ? (now % SWEEP) / SWEEP : Math.min(1, (now % BEAT) / SWEEP)
    const known = (v === 'week' ? s.week : s.five) !== null
    const label = `${isOpen ? 'Скрыть' : 'Показать'} лимиты: ${[scene.weak, scene.strong].filter(Boolean).join(' ')}`
    return (
      <Box flexDirection="row" flexGrow={1} justifyContent="space-between" gap={2}>
        <Button key="footer-ag-info" plain label={label} onPress={() => setOpen($, !isOpen)}>
          {known
            ? paint(scene, p, isNew, scene.tone === 'error' && isLow(s, v) ? glow(now % BEAT) : 0).map((c, i) => <Text key={String(i)} color={c.color} weight={c.bold ? 'semibold' : undefined} tabular>{c.ch}</Text>)
            : <Text key="none" dimColor>—</Text>}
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

// Readings kept: five hours of them, at most one every two minutes, shared by every chat through $.store.
export function addSample(list: Sample[], s: Sample): Sample[] {
  const kept = list.filter(x => s.t - x.t <= SPAN.five && x.t <= s.t)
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
  if (five && !five.ok) out.push('Снизь усилие или возьми модель полегче: так лимит дотянет до сброса.')
  else if (week && !week.ok) out.push('Сильную модель оставь для сложных задач: так неделя дотянет до сброса.')
  if (s.percent >= 80) out.push('Чат почти заполнен. Сожми его или начни новый.')
  else if (x.reread >= 100_000) out.push('После перерыва следующий ответ обойдётся дороже. Новую задачу лучше начать в новом чате.')
  else if (s.tokens >= 150_000) out.push('Чат длинный, каждый шаг стоит дороже. Новую задачу начни в новом чате.')
  if (x.helpers >= 0.4) out.push(`Помощники съели ${Math.round(x.helpers * 100)}% расхода этого чата. Зови их только на большие задачи.`)
  if (x.plugins >= 25_000) out.push(`Плагины и навыки берут ${ruNum(x.plugins)} в каждом чате. Отключи ненужные.`)
  if (!out.length && (five || week)) out.push('Расход в норме.')
  if (week && week.ok && s.week) out.push(`Неделя: ${paceText(week, 'week', s.week.used)}.`)
  return out.slice(0, 2)
}

// ---- the costliest answers ----

async function spentUsd($: any): Promise<number> {
  try {
    return (await $.session.usage()).cost?.usd ?? 0
  } catch {
    return 0
  }
}
const short = (text: string, max = 140) => {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : max).replace(/[\s.,:;!?–-]+$/, '') + '…'
}
// What was asked. Text the app itself puts in tags is no part of it.
export function nameOf(text: string): string {
  return short(text.replace(/<([a-z][\w-]*)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/\s+/g, ' ').trim()) || 'продолжение работы'
}
// What the answer says was done: its first sentence, without the markup.
export function answerName(answer: string): string {
  const line = answer.replace(/```[\s\S]*?(```|$)/g, ' ').split('\n').map(x => x.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s#>*+-]+|[*`_]+/g, '').trim()).find(x => /[\p{L}\d]/u.test(x)) ?? ''
  return short((/^.{12,}?[.!?](?=\s|$)/u.exec(line)?.[0] ?? line).replace(/[.:]$/, ''))
}
// The limit's percent that went during the turn. When a new window began meanwhile, what it holds so far.
export function costOf(t: Turn, five: Limit | null, usd: number, answer = '', at = 0): Cost | null {
  if (!t.name || t.used === null || !five) return null
  return { name: answerName(answer) || `запрос «${t.name}»`, percent: Math.round(five.used >= t.used ? five.used - t.used : five.used), usd: Math.max(0, usd - (t.usd ?? 0)), at }
}
export function addCost(list: Cost[], c: Cost): Cost[] {
  return [...list, c].sort((a, b) => b.percent - a.percent || b.usd - a.usd).slice(0, 3)
}

// ---- what goes cold, every chat's spend, the week by days ----

async function noteCache($: any, c: any) {
  if (c?.expiresAt) await update($, cache, () => ({ expiresAt: c.expiresAt, tokens: c.recacheTokens ?? 0 }))
}

export function dateKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
// Each chat writes only its own key, so chats that work at once do not overwrite each other.
export function addSpend(old: ChatSpend | undefined, delta: number, name: string, resetsAt: string | null, now: number): ChatSpend {
  const date = dateKey(now)
  return {
    name, at: now, resetsAt, date,
    usd: (old && sameWindow(old.resetsAt, resetsAt) ? old.usd : 0) + delta,
    today: (old?.date === date ? old.today : 0) + delta,
  }
}
async function noteSpend($: any, usd: number | undefined, five: Limit | null) {
  if (usd === undefined) return
  const before = await read($, counted)
  if (before !== null && usd >= before && usd - before < 0.005) return
  await update($, counted, () => usd)
  if (before === null || usd < before) return
  const key = `chat:${await $.session.id()}`
  const name = (await read($, title)) || 'без названия'
  await $.store.set(key, addSpend((await $.store.get(key)) as ChatSpend | undefined, usd - before, name, five?.resetsAt ?? null, await $.clock.now()))
}
async function loadChats($: any) {
  try {
    const now = await $.clock.now()
    const own = `chat:${await $.session.id()}`
    const list: ChatSpend[] = []
    for (const key of await $.store.keys()) {
      if (!key.startsWith('chat:')) continue
      const c = (await $.store.get(key)) as ChatSpend | undefined
      if (!c || now - c.at > 2 * 24 * HOUR) await $.store.delete(key)
      else list.push({ ...c, isOwn: key === own })
    }
    await update($, chats, () => list)
  } catch {
    // no shared store here: the page says there is nothing yet
  }
}
// Each chat's share of what the chats on this computer spent in the window.
export function shares(list: ChatSpend[], resetsAt: string | null): { name: string; percent: number; isOwn: boolean }[] {
  const now = list.filter(c => c.usd > 0 && sameWindow(c.resetsAt, resetsAt)).sort((a, b) => b.usd - a.usd)
  const all = now.reduce((n, c) => n + c.usd, 0)
  return now.slice(0, 3).map(c => ({ name: c.name, percent: Math.round((c.usd / all) * 100), isOwn: !!c.isOwn }))
}

// How many percent of the weekly limit went on each day, by the difference between readings.
export function addDay(old: Days, week: Limit, now: number): Days {
  const date = dateKey(now)
  const spent = !old.last ? 0 : sameWindow(old.last.resetsAt, week.resetsAt) ? Math.max(0, week.used - old.last.used) : week.used
  const kept = Object.entries(old.days).filter(([d]) => d > dateKey(now - 7 * 24 * HOUR))
  return { last: week, days: { ...Object.fromEntries(kept), [date]: (old.days[date] ?? 0) + spent } }
}
async function noteDay($: any, week: Limit | null) {
  if (!week) return
  const now = await $.clock.now()
  const old = ((await $.store.get('days')) as Days | undefined) ?? { last: null, days: {} }
  const same = old.last && old.last.used === week.used && sameWindow(old.last.resetsAt, week.resetsAt) && dateKey(now) in old.days
  const next = same ? old : addDay(old, week, now)
  if (!same) await $.store.set('days', next)
  await update($, days, () => next)
}
// What today may take so that the week lasts evenly until its reset.
export function dayNorm(week: Limit, today: number, now: number): number | null {
  const end = Date.parse(week.resetsAt ?? '')
  if (isNaN(end) || end <= now) return null
  const start = new Date(now).setHours(0, 0, 0, 0)
  return Math.floor((100 - week.used + today) / Math.max(1, (end - start) / (24 * HOUR)))
}
export function daysSvg(d: Days, norm: number | null, now: number, intro: boolean): string {
  const list = [6, 5, 4, 3, 2, 1, 0].map(n => {
    const at = new Date(new Date(now).setHours(12, 0, 0, 0) - n * 24 * HOUR)
    return { name: DAYS[at.getDay()]!, spent: d.days[dateKey(at.getTime())] ?? null, isToday: n === 0 }
  })
  const top = Math.max(5, norm ?? 0, ...list.map(x => x.spent ?? 0))
  const today = list[6]!.spent ?? 0
  const [a, b] = HUES[!norm || today <= norm ? 'success' : today <= norm * 1.5 ? 'warning' : 'error'].map(hex)
  const y = (v: number) => 34 - (v / top) * 30
  return `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="50" viewBox="0 0 250 50"><style>` +
    (intro ? `@keyframes up{from{transform:scaleY(0)}}.u{transform-origin:0 34px;animation:up .7s cubic-bezier(.2,.7,.2,1) backwards}` : '') +
    `@keyframes breathe{50%{opacity:.7}}.t{animation:breathe 3s ease-in-out infinite}${STILL}</style>` +
    `<defs><linearGradient id="g" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    list.map((x, i) => {
      const h = x.spent === null ? 1.5 : Math.max(2, 34 - y(x.spent))
      return `<g class="u" style="animation-delay:${(i * 0.06).toFixed(2)}s"><rect ${x.isToday ? 'class="t" ' : ''}x="${i * 36 + 4}" y="${(34 - h).toFixed(1)}" width="24" height="${h.toFixed(1)}" rx="${Math.min(4, h / 2).toFixed(1)}" fill="${x.isToday ? 'url(#g)' : x.spent === null ? '#808080' : b}" fill-opacity="${x.isToday ? 1 : x.spent === null ? 0.35 : 0.5}"/></g>` +
        `<text x="${i * 36 + 16}" y="47" font-size="11" text-anchor="middle" fill="${x.isToday ? b : hex(QUIET)}" font-weight="${x.isToday ? 650 : 400}">${x.name}</text>`
    }).join('') +
    (norm ? `<path d="M0 ${y(norm).toFixed(1)}H248" stroke="#808080" stroke-opacity=".8" stroke-dasharray="3 4"/>` : '') + `</svg>`
}

// ---- the chart of the 5-hour window ----

export type Point = { x: number; y: number } // both 0 to 1: the window's time, the limit's rest
export function chart(lim: Limit, pc: Pace | null, list: Sample[], nowMs: number): { points: Point[]; to: Point | null } | null {
  const end = Date.parse(lim.resetsAt ?? '')
  if (isNaN(end) || end <= nowMs) return null
  const start = end - SPAN.five
  const now = Math.floor(nowMs / 60_000) * 60_000 // the same picture for a whole minute
  const x = (t: number) => Math.max(0, Math.min(1, (t - start) / SPAN.five))
  const points = list
    .filter(s => s.t >= start && s.t < now && sameWindow(s.resetsAt, lim.resetsAt))
    .map(s => ({ x: x(s.t), y: left(s.used) }))
  points.push({ x: x(now), y: left(lim.used) })
  if (!pc || lim.used >= 100) return { points, to: null }
  return { points, to: pc.ok ? { x: 1, y: left(lim.used + (pc.rate * (end - now)) / HOUR) } : { x: x(now + pc.lastsMs), y: 0 } }
}
export function forecast(lim: Limit, pc: Pace | null, now: number): string {
  if (lim.used >= 100) return `вернётся в ${resetText(lim.resetsAt, false)}`
  if (!pc) return 'прогноз чуть позже'
  if (!pc.ok) return `кончится в ${resetText(new Date(now + pc.lastsMs).toISOString(), false)}`
  return `к сбросу останется ${Math.round(100 * left(lim.used + (pc.rate * (Date.parse(lim.resetsAt!) - now)) / HOUR))}%`
}
// Solid: readings. Dots: before the first of them. Dashes: where it goes at this pace.
export function chartSvg(points: Point[], to: Point | null, tone: Tone, intro: boolean): string {
  const W = 560, H = 50
  const at = (p: Point) => `${(6 + p.x * (W - 12)).toFixed(1)} ${(6 + (1 - p.y) * (H - 12)).toFixed(1)}`
  const [a, b] = HUES[tone].map(hex)
  const first = points[0]!, last = points[points.length - 1]!
  const line = 'M' + points.map(at).join('L')
  const [lx, ly] = at(last).split(' ')
  const end = to && to.y <= 0 ? hex(HUES.error[0]) : b
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><style>` +
    (intro ? `@keyframes draw{from{stroke-dashoffset:100}}@keyframes in{from{opacity:0}}.l{animation:draw 1.1s cubic-bezier(.4,0,.2,1) backwards}.d{animation:in .5s .9s backwards}` : '') +
    `@keyframes flow{to{stroke-dashoffset:-16}}.w{animation:flow 1.6s linear infinite}` +
    `@keyframes ring{from{transform:scale(1);opacity:.55}70%,to{transform:scale(2.6);opacity:0}}.p{transform-origin:${lx}px ${ly}px;animation:ring 2.4s ease-out infinite}` +
    `@media (prefers-reduced-motion:reduce){.r,.p{display:none}}${STILL}</style>` +
    `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="${lx}" y1="0" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` +
    `<linearGradient id="s" gradientUnits="userSpaceOnUse" x1="0" x2="70" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>` +
    `<animateTransform attributeName="gradientTransform" type="translate" values="-80 0;${lx} 0;${lx} 0" keyTimes="0;.6;1" dur="4.5s" repeatCount="indefinite"/></linearGradient>` +
    `<linearGradient id="f" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${b}" stop-opacity=".28"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></linearGradient></defs>` +
    `<path d="M6 ${H - 6}H${W - 6}" stroke="#808080" stroke-opacity=".35"/>` +
    (first.x > 0.01 ? `<path d="M${at({ x: 0, y: 1 })}L${at(first)}" fill="none" stroke="#808080" stroke-opacity=".7" stroke-width="1.5" stroke-dasharray="1 5" stroke-linecap="round"/>` : '') +
    (points.length > 1 ? `<path class="d" d="${line}V${H - 6}H${at(first).split(' ')[0]}Z" fill="url(#f)"/>` +
      `<path class="l" d="${line}" pathLength="100" stroke-dasharray="100" fill="none" stroke="url(#g)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<path class="r" d="${line}" fill="none" stroke="url(#s)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : '') +
    (to ? `<g class="d"><path class="w" d="M${at(last)}L${at(to)}" fill="none" stroke="${end}" stroke-opacity=".8" stroke-width="2" stroke-dasharray="4 4"/>` +
      `<circle cx="${at(to).split(' ')[0]}" cy="${at(to).split(' ')[1]}" r="3" fill="${end}"/></g>` : '') +
    `<g class="d"><circle class="p" cx="${lx}" cy="${ly}" r="4" fill="${b}"/><circle cx="${lx}" cy="${ly}" r="4" fill="${b}"/></g></svg>`
}

// ---- the card's button and the notice that the limit is back ----

export const isLong = (s: Snap) => s.percent >= 50 || s.tokens >= 150_000
export function squeezed(done: { skip?: string; tokensBefore?: number; tokensAfter?: number }): string {
  if (done.skip) return `Чат не сжат: ${done.skip}`
  return done.tokensBefore && done.tokensAfter ? `Чат сжат: было ${ruNum(done.tokensBefore)}, стало ${ruNum(done.tokensAfter)}` : 'Чат сжат'
}
async function squeeze($: any) {
  if (await read($, squeezing)) return
  if ((await read($, turn)).busy) return void $.ui.toast('Сначала дождись конца ответа, потом нажми ещё раз')
  await update($, squeezing, () => true)
  try {
    $.ui.toast(squeezed(await $.session.compact()))
  } catch {
    $.ui.toast('Не получилось сжать чат. Дождись конца ответа и попробуй ещё раз')
  }
  await update($, squeezing, () => false)
}

// The limit has run out: the app is handed a notification for a minute after the reset, once per window for all chats.
async function bookReturn($: any, kind: View, lim: Limit | null) {
  const end = Date.parse(lim?.resetsAt ?? '')
  if (!lim || lim.used < 99 || isNaN(end)) return
  const at = end + 60_000
  const wait = at - (await $.clock.now())
  if (wait <= 0 || wait > 7 * 24 * HOUR) return
  const key = kind === 'five' ? 'back-five' : 'back-week'
  if (sameWindow(((await $.store.get(key)) as string | undefined) ?? null, lim.resetsAt)) return
  try {
    const sent = await $.ui.notify(kind === 'five' ? 'Лимит на 5 часов снова полный, можно работать.' : 'Недельный лимит снова полный, можно работать.', { title: 'Лимит вернулся', key, at })
    if (sent.isSent) await $.store.set(key, lim.resetsAt)
  } catch {
    // no way to notify here: the footer still shows the time
  }
}

// ---- the card ----

// One line for the whole picture, and which column it is about.
export type Head = { text: string; tone: Tone; focus: 'five' | 'week' | 'chat' | null }
export function headline(s: Snap, now: number, five: Pace | null, week: Pace | null): Head {
  if (!s.five && !s.week) return { text: 'Жду первые данные', tone: 'success', focus: null }
  if (s.five && s.five.used >= 100) return { text: `Лимит кончился, вернётся через ${longLeft(s.five.resetsAt, now)}`, tone: 'error', focus: 'five' }
  if (s.week && s.week.used >= 100) return { text: `Неделя кончилась, вернётся через ${longLeft(s.week.resetsAt, now)}`, tone: 'error', focus: 'week' }
  if (five && !five.ok) return { text: `Притормози: лимита хватит на ${spell(five.lastsMs)}`, tone: 'error', focus: 'five' }
  if (week && !week.ok) return { text: `Береги неделю: хватит на ${spell(week.lastsMs)}`, tone: 'warning', focus: 'week' }
  if (s.percent >= 80) return { text: 'Чат почти полный, пора его сжать', tone: 'warning', focus: 'chat' }
  // all is well: the light goes to what is closest to its end
  const rest: [Head['focus'], number][] = [['five', s.five ? 100 - s.five.used : 101], ['week', s.week ? 100 - s.week.used : 101], ['chat', s.window > 0 ? 100 - s.percent : 101]]
  const [focus, least] = rest.reduce((a, b) => (b[1] < a[1] ? b : a))
  return { text: 'Всё спокойно, лимита хватает', tone: levelColor(least / 100) === 'error' ? 'warning' : 'success', focus }
}

// The card's pictures move by themselves, inside the picture: the plugin draws each once and the app plays it at the
// screen's own rate. Under Reduce Motion they stand still.
const STILL = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
export function wordsSvg(text: string, tone: Tone, size: number, width: number, delay = 0): string {
  const [a, b] = HUES[tone].map(hex)
  const h = Math.round(size * 1.35)
  const span = Math.max(60, Math.round(text.length * size * 0.3))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}"><style>` +
    `@keyframes in{from{opacity:0}}text{animation:in .5s ${delay}s cubic-bezier(.2,.7,.2,1) backwards}` +
    `${STILL}</style>` +
    `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="${span}" y1="0" y2="0" spreadMethod="reflect">` +
    `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>` +
    `<animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="${span * 2} 0" dur="5s" repeatCount="indefinite"/></linearGradient></defs>` +
    `<text x="0" y="${Math.round(size * 0.98)}" font-size="${size}" font-weight="650" fill="url(#g)">${xml(text)}</text></svg>`
}
export function barSvg(rest: number, delay = 0): string {
  const [a, b] = HUES[levelColor(rest / 100)].map(hex)
  const w = rest <= 0 ? 0 : Math.max(8, Math.round(rest * 2.4))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 8"><style>` +
    `@keyframes grow{from{transform:translateX(-${w}px)}}.f{animation:grow 1s ${delay}s cubic-bezier(.2,.7,.2,1) backwards}` +
    `@keyframes glint{0%{transform:translateX(-70px)}55%,100%{transform:translateX(${w}px)}}.s{animation:glint 4s ${delay + 1}s ease-in-out infinite backwards}${STILL}</style>` +
    `<defs><linearGradient id="g"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` +
    `<linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="t"><rect width="240" height="8" rx="4"/></clipPath><clipPath id="c"><rect width="${w}" height="8" rx="4"/></clipPath></defs>` +
    `<rect width="240" height="8" rx="4" fill="#808080" fill-opacity=".25"/>` +
    (w ? `<g clip-path="url(#t)"><g class="f"><g clip-path="url(#c)"><rect width="${w}" height="8" fill="url(#g)"/><rect class="s" width="70" height="8" fill="url(#s)"/></g></g></g>` : '') + `</svg>`
}

// The card above the prompt. The app gives it at most 15 lines or half the window and scrolls the rest, so it is a low
// plate of one height: a headline with the buttons, three columns with the one that matters now lit up, and one lower
// part where the chart, the days, the costliest answers, the chats and the tips take turns.
async function drawCard($: any, e: any) {
  if (!(await read($, open))) return null
  const s = await read($, snap)
  const x = await read($, extras)
  const list = await read($, samples)
  const top = await read($, costs)
  const busy = await read($, squeezing)
  const cur = await read($, page)
  const everyone = await read($, chats)
  const calendar = await read($, days)
  await read($, minute)
  const now = await $.clock.now()
  const { Box, Text, Button, Svg: Picture } = $.ui.resolve(e) as any
  const Svg = e.surface === 'terminal' ? undefined : Picture // the terminal draws no pictures
  const narrow = (e.props?.bodyColumns ?? 100) < 75
  const five = pace(s.five, 'five', now, list)
  const week = pace(s.week, 'week', now)
  const head = headline(s, now, five, week)

  const words = (key: string, text: string, tone: Tone, size: number, width: number, delay: number) =>
    Svg ? <Svg key={key} alt={text} source={wordsSvg(text, tone, size, width, delay)} /> : <Text key={key} bold color={tone}>{text}</Text>
  const bar = (rest: number, delay: number) =>
    Svg ? (
      <Box key="bar" height={0.45} flexShrink={0} overflow="hidden"><Svg key="b" alt="" source={barSvg(rest, delay)} /></Box>
    ) : (
      <Box key="bar" width="100%" height={1} backgroundColor="userMessageBackground">
        <Box width={`${rest}%`} height={1} backgroundColor={hex(HUES[levelColor(rest / 100)][0])} />
      </Box>
    )
  const note = (key: string, text: string, color?: string) =>
    <Text key={key} size="footnote" wrap="truncate" color={color} dimColor={!color}>{text}</Text>
  const block = (key: string, order: number, name: string, rest: number | null, line: any) => {
    const lit = head.focus === key
    const colour = hex(HUES[rest === null ? 'success' : levelColor(rest / 100)][0])
    return (
      <Box key={key} flexDirection="column" width="33%" flexShrink={1} gap={Svg ? 0.2 : 0} paddingX={1} paddingY={Svg ? 0.4 : 0}
        borderStyle="round" borderColor={Svg ? colour + (lit ? '99' : '00') : lit ? colour : 'promptBorder'} backgroundColor={Svg ? colour + (lit ? '1f' : '00') : undefined}>
        <Box key="value" flexDirection="row" justifyContent="space-between" alignItems="center" gap={1}>
          <Text key="name" weight={lit ? 'semibold' : undefined} dimColor={!lit} wrap="truncate">{name}</Text>
          <Box key="left" flexDirection="row" alignItems="center" flexShrink={0} gap={0.8}>
            {rest !== null && !narrow ? <Text key="w" size="footnote" dimColor>{key === 'chat' ? 'свободно' : 'осталось'}</Text> : null}
            {rest === null ? <Text key="n">—</Text> : words('n', `${rest}%`, levelColor(rest / 100), 20, String(rest).length * 12 + 19, order * 0.12)}
          </Box>
        </Box>
        {bar(rest ?? 0, order * 0.12)}
        {line}
      </Box>
    )
  }
  const limit = (kind: View, order: number, name: string, lim: Limit | null, pc: Pace | null) => {
    if (!lim) return block(kind, order, name, null, note('n', 'после первого ответа'))
    const until = longLeft(lim.resetsAt, now)
    const bad = lim.used < 100 && pc !== null && !pc.ok
    return block(kind, order, name, Math.max(0, 100 - Math.round(lim.used)),
      bad ? note('p', narrow ? `ещё ${spell(pc!.lastsMs)}` : paceText(pc, kind, lim.used), 'error') : note('r', until ? (narrow ? until : `сброс через ${until}`) : 'лимит полный'))
  }

  const plot = s.five && Svg ? chart(s.five, five, list, now) : null
  const shared = shares(everyone, s.five?.resetsAt ?? null)
  const tabs = pagesOf({ chart: !!plot, days: !!s.week && !!Svg, eaters: top.length > 0, chats: shared.length > 1 }, true)
  const id = tabs.includes(cur.id) ? cur.id : tabs[0]!
  const tab = (to: PageId, name: string) => (
    <Button key={`footer-ag-tab-${to}`} plain label={name} onPress={async () => {
      const at = await $.clock.now()
      // a press stops the turning on that page; one more on the same page lets it turn again
      await update($, page, old => ({ id: to, at, turns: !old.turns && old.id === to }))
    }}>
      <Text key="t" size="footnote" weight={id === to ? 'semibold' : undefined} color={id === to ? hex(HUES[head.tone][1]) : undefined} dimColor={id !== to}>{name}</Text>
    </Button>
  )
  const TABS: Record<PageId, string> = { chart: 'График', days: 'Дни', eaters: 'Ответы', chats: 'Чаты', tips: 'Советы' }
  const aside = id === 'eaters' ? 'сколько лимита съел ответ' : id === 'chats' ? 'доля расхода за 5 часов' : id === 'days' ? 'расход недели по дням' : s.five ? forecast(s.five, five, now) : ''
  const line = (key: string, before: string, name: string, percent: number, color: string | undefined, rows: number) => (
    <Box key={key} flexDirection="row" justifyContent="space-between" gap={2}>
      <Box key="n" flexDirection="row" flexShrink={1} gap={1}>
        {before ? <Box key="b" flexShrink={0}><Text size="footnote" dimColor tabular>{before}</Text></Box> : null}
        {rows > 1 ? <Text key="t" size="footnote" maxLines={rows}>{name}</Text> : <Text key="t" size="footnote" wrap="truncate">{name}</Text>}
      </Box>
      <Box key="p" flexShrink={0}><Text size="footnote" weight="semibold" tabular color={color}>{percent >= 1 ? `${percent}%` : '<1%'}</Text></Box>
    </Box>
  )
  const body = () => {
    if (id === 'chart' && plot && s.five) {
      return (
        <Box key="chart" flexDirection="row" alignItems="flex-end" gap={1}>
          <Box key="a" flexShrink={0}>{note('a', resetText(new Date(Date.parse(s.five.resetsAt!) - SPAN.five).toISOString(), false))}</Box>
          <Box key="p" flexGrow={1} flexShrink={1}>
            <Svg key="svg" alt={`Остаток лимита за 5 часов, ${forecast(s.five, five, now)}`} source={chartSvg(plot.points, plot.to, levelColor(left(s.five.used)), now - cur.at < 1500)} />
          </Box>
          <Box key="b" flexShrink={0}>{note('b', resetText(s.five.resetsAt, false))}</Box>
        </Box>
      )
    }
    if (id === 'days' && s.week && Svg) {
      const today = Math.round(calendar.days[dateKey(now)] ?? 0)
      const norm = dayNorm(s.week, today, now)
      const most = everyone.filter(c => c.date === dateKey(now) && c.today > 0).sort((a, b) => b.today - a.today)[0]
      return (
        <Box key="days" flexDirection="row" gap={2}>
          <Box key="p" flexShrink={0}><Svg key="svg" alt={`Расход недели по дням, сегодня ${today}%`} source={daysSvg(calendar, norm, now, now - cur.at < 1500)} /></Box>
          <Box key="w" flexDirection="column" flexShrink={1}>
            <Text key="t" size="footnote" weight="semibold" wrap="truncate">{`Сегодня ушло ${today}% недели`}</Text>
            {norm !== null ? note('n', today > norm ? `это больше нормы, она ${norm}% в день` : `норма ${norm}% в день, ещё есть ${norm - today}%`, today > norm ? 'error' : undefined) : null}
            {most ? note('m', `больше всего: ${most.name}`) : null}
          </Box>
        </Box>
      )
    }
    if (id === 'eaters') {
      return top.length
        ? top.map((c, i) => line(String(i), c.at ? resetText(new Date(c.at).toISOString(), false) : '', c.at ? c.name : `запрос «${c.name}»`, c.percent, hex(HUES[costTone(c.percent)][0]), top.length === 1 ? 3 : 1))
        : note('none', 'Появится после следующего ответа.')
    }
    if (id === 'chats') {
      return shared.length
        ? shared.map((c, i) => line(String(i), '', c.isOwn ? `${c.name} (этот чат)` : c.name, c.percent, undefined, 1))
        : note('none', 'Появится после следующего ответа.')
    }
    return tips(s, x, five, week).slice(0, narrow ? 1 : 2).map((line, i) => <Text key={String(i)} size="footnote" maxLines={narrow ? 2 : 1}>{line}</Text>)
  }

  return (
    <Box key="footer-ag-card" flexDirection="column" gap={Svg ? 0.6 : 0} width="100%">
      <Box key="head" flexDirection="row" justifyContent="space-between" alignItems="center" gap={2} paddingX={1}>
        <Box key="t" flexShrink={1}>{words('t', head.text, head.tone, 17, Math.ceil(head.text.length * 9.6) + 12, 0)}</Box>
        <Box key="buttons" flexDirection="row" flexShrink={0} gap={1}>
          {isLong(s) || busy ? <Button key="footer-ag-squeeze" label={busy ? 'Сжимаю…' : 'Сжать чат'} variant={s.percent >= 80 ? 'primary' : undefined} onPress={() => squeeze($)} /> : null}
          <Button key="footer-ag-close" label="Скрыть" onPress={() => setOpen($, false)} />
        </Box>
      </Box>
      <Box key="columns" flexDirection="row" gap={1}>
        {limit('five', 0, '5 часов', s.five, five)}
        {limit('week', 1, 'Неделя', s.week, week)}
        {s.window > 0 ? block('chat', 2, narrow ? 'Чат' : 'Этот чат', Math.max(0, 100 - Math.round(s.percent)), note('t', narrow ? ruNum(s.tokens) : `занято ${ruNum(s.tokens)} из ${ruNum(s.window)}`)) : null}
      </Box>
      <Box key="more" flexDirection="column" gap={Svg ? 0.3 : 0} paddingX={1}>
        <Box key="tabs" flexDirection="row" justifyContent="space-between" alignItems="center" gap={2}>
          <Box key="names" flexDirection="row" flexShrink={0} gap={2}>
            {tabs.map(to => tab(to, TABS[to]))}
          </Box>
          {aside && !narrow ? note('f', aside, (id === 'chart' || id === 'tips') && five && !five.ok ? 'error' : undefined) : null}
        </Box>
        <Box key="page" flexDirection="column" height={Svg ? 2.6 : undefined}>{body()}</Box>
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
