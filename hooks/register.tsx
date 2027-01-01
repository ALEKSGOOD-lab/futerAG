import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { ChatSpend, Days, Detail, Inside, Limit, Page, Sample, Snap, Turn, View } from '../types'
import { withPrompt } from './compact-prompt'

const snap = atom({ plugin: 'footer-ag', key: 'snap' } as const, { tokens: 0, window: 0, percent: 0, five: null, week: null } as Snap)
const view = atom({ plugin: 'footer-ag', key: 'view' } as const, 'five' as View)
const minute = atom({ plugin: 'footer-ag', key: 'minute' } as const, 0)
// asks for the footer's next frame
const tick = atom({ plugin: 'footer-ag', key: 'tick' } as const, 0)
// the turn that runs now or ran last: the light never rests during it, and its cost shows for a moment after it
const turn = atom({ plugin: 'footer-ag', key: 'turn' } as const, { busy: false, used: null, at: 0 } as Turn)
// the details card above the prompt: opened and closed by the footer's button
const open = atom({ plugin: 'footer-ag', key: 'open' } as const, false)

// the tab the card's lower part shows, and since when
const page = atom({ plugin: 'footer-ag', key: 'page' } as const, { id: 'chart', at: 0 } as Page)
// the column whose details stand in place of the tabs, and what this chat is filled with
const detail = atom({ plugin: 'footer-ag', key: 'detail' } as const, null as Detail | null)
const inside = atom({ plugin: 'footer-ag', key: 'inside' } as const, null as Inside | null)
// the day of the month the subscription is paid on
const pay = atom({ plugin: 'footer-ag', key: 'pay' } as const, null as number | null)
// this chat's name in the app, and the spend already written to the shared ledger
const title = atom({ plugin: 'footer-ag', key: 'title' } as const, '')
const counted = atom({ plugin: 'footer-ag', key: 'counted' } as const, null as number | null)
// every chat's spend and the week by days, as last read from the shared store
const chats = atom({ plugin: 'footer-ag', key: 'chats' } as const, [] as ChatSpend[])
const days = atom({ plugin: 'footer-ag', key: 'days' } as const, { last: null, days: {} } as Days)
// the chat is being compacted from the card's button
const squeezing = atom({ plugin: 'footer-ag', key: 'squeezing' } as const, false)

// readings of the 5-hour limit since its window began, from every chat: the chart, and how fast the limit goes now
const samples = atom({ plugin: 'footer-ag', key: 'samples' } as const, [] as Sample[])

// The card opens at once, on the tab it was left at, with no details open.
async function setOpen($: any, to: boolean) {
  if (to) {
    const now = await $.clock.now()
    await update($, page, old => ({ ...old, at: now }))
    await update($, detail, () => null)
  }
  await update($, open, () => to)
  if (to) await loadChats($)
}

// A column pressed again closes its details.
async function setDetail($: any, to: Detail | null) {
  const next = to === (await read($, detail)) ? null : to
  if (next === 'chat') await lookInside($)
  const now = await $.clock.now()
  await update($, page, old => ({ ...old, at: now }))
  await update($, detail, () => next)
}
// Counted on this computer from the last answer's figures: asks nobody and spends nothing.
async function lookInside($: any) {
  try {
    const b = (await $.session.usage({ breakdown: 'summary' })).context?.breakdown
    await update($, inside, () => b ? {
      categories: b.categories.map((c: any) => ({ id: c.id, tokens: c.tokens, kind: c.kind })),
      ...(b.isAutoCompactEnabled && b.autoCompactThreshold ? { autoCompactThreshold: b.autoCompactThreshold } : {}),
      ...(b.modelLabel ? { modelLabel: b.modelLabel } : {}),
    } : null)
  } catch {
    // no breakdown here: the details go without it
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
// a reading whose window has ended since means the limit is full again: no need to wait for the next answer
export const live = (s: Snap, now: number): Snap => ({ ...s, five: restore(s.five, now), week: restore(s.week, now) })
export const isLow = (s: Snap, view: View) => {
  const main = view === 'week' ? s.week : s.five
  return main !== null && levelColor(left(main.used)) === 'error'
}
export const glow = (sinceBeat: number) =>
  sinceBeat < SWEEP || sinceBeat > SWEEP + PULSE ? 0 : Math.sin(((sinceBeat - SWEEP) / PULSE) * 2 * Math.PI) ** 2

// `strong` is what the eye should catch, `weak` stays grey until the light passes over it
export type Scene = { strong: string; weak: string; tone: Tone; strongFirst: boolean }
export function scenes(s: Snap, view: View, now: number, five: Pace | null, week: Pace | null): Scene[] {
  const main = view === 'week' ? s.week : s.five
  const other = view === 'week' ? s.five : s.week
  if (!main) return [{ strong: '—', weak: '', tone: 'success', strongFirst: true }]
  const pct = (l: Limit) => `${Math.round(left(l.used) * 100)}%`
  const until = shortLeft(main.resetsAt, now)
  const own: Scene = { strong: pct(main), weak: until, tone: levelColor(left(main.used)), strongFirst: true }
  const gone = (name: string, l: Limit): Scene[] => {
    const back = shortLeft(l.resetsAt, now)
    return [{ strong: name, weak: back && `до сброса ${back}`, tone: 'error', strongFirst: true }]
  }
  // either limit at its end stops the work, whichever one is shown
  if (main.used >= 100) return gone('лимит кончился', main)
  if (other && other.used >= 100) return gone(view === 'week' ? '5 часов кончились' : 'неделя кончилась', other)
  // something is wrong: it takes most of the time
  const [pc, otherPc] = view === 'week' ? [week, five] : [five, week]
  const alarms: Scene[] = []
  if (pc?.alarm) alarms.push(...Array(2).fill({ strong: spell(pc.lastsMs), weak: 'хватит на', tone: 'error', strongFirst: false }))
  if (otherPc?.alarm) alarms.push({ strong: spell(otherPc.lastsMs), weak: view === 'week' ? '5 часов: хватит на' : 'недели хватит на', tone: 'warning', strongFirst: false })
  if (s.percent >= 80) alarms.push(...Array(2).fill({ strong: 'сожми чат', weak: `${Math.round(100 - s.percent)}%`, tone: 'warning', strongFirst: true }))
  if (alarms.length) return [own, ...alarms]
  // all is well: mostly the limit, now and then the rest
  const out = [own, { ...own, weak: 'осталось', strongFirst: false }]
  if (other) out.push({ strong: pct(other), weak: view === 'week' ? '5 часов' : 'неделя', tone: levelColor(left(other.used)), strongFirst: false }, own, own)
  if (s.window > 0) out.push({ strong: `${Math.round(100 - s.percent)}%`, weak: 'чат', tone: levelColor(1 - s.percent / 100), strongFirst: false })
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
    const inSweep = now % BEAT <= SWEEP + (isLow(live(await read($, snap), now), await read($, view)) ? PULSE : 0)
    const n = Math.floor(now / BEAT)
    // one more frame after the light has passed, so the words settle on their own colours
    if (!inSweep && resting && n === beat && !(await read($, turn)).busy) return
    beat = n
    resting = !inSweep
    await update($, tick, (x: number) => (x + 1) % 1e6)
  })
}

export type PageId = Page['id']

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
    await $.command.register({ name: 'limit', description: 'Лимиты: /limit 5ч или /limit неделя — что показывает полоска (без аргумента — переключить); /limit оплата 6 — день оплаты' })
    await findPayday($)
    await update($, samples, () => (Array.isArray(past) ? past : []))
    await update($, squeezing, () => false)
    // what a resumed chat spent before is not today's
    await update($, counted, old => old ?? u.cost?.usd ?? 0)
    const week = (await $.store.get('days')) as Days | undefined
    if (week?.days) await update($, days, () => week)
    $.clock.every(60_000, async () => {
      await update($, minute, n => n + 1)
      if (await read($, open)) await loadChats($)
    })
    startFrames($)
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
    await noteSpend($, e.cost?.usd, fresh.five)
    await noteDay($, fresh.week)
    if (await read($, open)) await loadChats($)
    if ((await read($, open)) && (await read($, detail)) === 'chat') await lookInside($)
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
    const now = await $.clock.now()
    const s = live(await read($, snap), now)
    await update($, turn, () => ({ busy: true, used: s.five?.used ?? null, at: now }))
    if (!(await read($, title))) await update($, title, () => nameOf(e.text))
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId) return next(e)
    const now = await $.clock.now()
    await update($, turn, t => ({ ...t, busy: false, at: now }))
    return next(e)
  })

  // The footer slot is one narrow row, and the desktop keeps only text and buttons there, buttons first and without
  // pictures. So the whole reading is one button of coloured letters. A press opens the card, another closes it.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const modes = await next(e)
    const now = await $.clock.now()
    const s = live(await read($, snap), now)
    const v = await read($, view)
    const t = await read($, turn)
    const isOpen = await read($, open)
    const list = await read($, samples)
    await read($, tick)
    const { Box, Text, Button } = $.ui.resolve(e)
    const all = scenes(s, v, now, pace(s.five, 'five', now, list), pace(s.week, 'week', now))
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

  // every compaction of this chat gets the long prompt: the button, a typed `/compact`, the engine's own, one made ahead
  on('session.compact', async ($, e, next) => (e.agentId ? next(e) : next({ ...e, instructions: withPrompt(e.instructions) })))

  on('command.run', { command: 'limit' }, async ($, e) => {
    if (/^\s*оплат/i.test(e.args)) return { text: await setPayday($, e.args) }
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
  alarm: boolean // does not, and it is time to say so
}
// With more left than this the speed so far says little: a quick start would raise a false alarm.
const ALARM_FROM = 50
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
  const ok = lastsMs >= end - now
  return { rate, allowed: (rest / (end - now)) * HOUR, lastsMs, ok, alarm: !ok && lim.used >= ALARM_FROM }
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

// ---- every chat's spend, the week by days ----

// A chat without a name in the app goes by its first request. Text the app itself puts in tags is no part of it.
export function nameOf(text: string): string {
  const plain = text.replace(/<([a-z][\w-]*)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/\s+/g, ' ').trim()
  return plain.length > 60 ? plain.slice(0, 60).trimEnd() + '…' : plain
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

// How many percent of the weekly limit went on each day, by the difference between readings. What was spent between
// two readings on different days (on another computer, or while this one was off) is spread evenly over that time:
// nobody knows when exactly it went, but it was not all today.
export function addDay(old: Days, week: Limit, now: number): Days {
  const same = old.last !== null && sameWindow(old.last.resetsAt, week.resetsAt)
  const spent = !old.last ? 0 : same ? Math.max(0, week.used - old.last.used) : week.used
  const began = same ? NaN : Date.parse(week.resetsAt ?? '') - SPAN.week
  const from = Math.max(old.last?.at ?? now, now - SPAN.week, isNaN(began) ? 0 : began)
  const days: Record<string, number> = { ...old.days, [dateKey(now)]: old.days[dateKey(now)] ?? 0 }
  if (from >= now) days[dateKey(now)]! += spent
  for (let t = from; t < now;) {
    const next = Math.min(now, new Date(t).setHours(24, 0, 0, 0))
    days[dateKey(t)] = (days[dateKey(t)] ?? 0) + (spent * (next - t)) / (now - from)
    t = next
  }
  const kept = Object.entries(days).filter(([d]) => d > dateKey(now - SPAN.week))
  return { last: { ...week, at: now }, days: Object.fromEntries(kept) }
}
async function noteDay($: any, week: Limit | null) {
  if (!week) return
  const now = await $.clock.now()
  const old = ((await $.store.get('days')) as Days | undefined) ?? { last: null, days: {} }
  const next = addDay(old, week, now)
  await $.store.set('days', next)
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

// ---- the day to pay ----

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10, b = n % 100
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`
}
// The next payment of a monthly plan: the same day of each month, or the month's last where it has no such day.
export function nextPay(day: number, now: number): { date: string; days: number } {
  const t = new Date(now)
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  const inMonth = (n: number) => {
    const last = new Date(t.getFullYear(), t.getMonth() + n + 1, 0).getDate()
    return new Date(t.getFullYear(), t.getMonth() + n, Math.min(day, last))
  }
  const at = inMonth(0) >= today ? inMonth(0) : inMonth(1)
  return { date: `${at.getDate()} ${MONTHS[at.getMonth()]}`, days: Math.round((at.getTime() - today.getTime()) / (24 * HOUR)) }
}
const inDays = (n: number) => (n === 0 ? 'сегодня' : n === 1 ? 'завтра' : `через ${plural(n, 'день', 'дня', 'дней')}`)
export function payText(day: number, now: number): string {
  const { date, days } = nextPay(day, now)
  return `${date}, ${inDays(days)}`
}
// The day of the month the subscription began on, from the account's own file. Nothing else in it is looked at.
export function payday(file: string): number | null {
  const at = new Date(file.match(/"subscriptionCreatedAt"\s*:\s*"([^"]+)"/)?.[1] ?? NaN)
  return isNaN(at.getTime()) ? null : at.getDate()
}
// The day the person gave comes first (0: do not show), then the account's.
async function findPayday($: any) {
  const own = await $.store.get('payday')
  let day = typeof own === 'number' ? own || null : null
  if (typeof own !== 'number') {
    try {
      const home = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
      if (home) day = payday(await $.fs.read(`${home}/.claude.json`))
    } catch {
      // no such file here: the day stays unknown until it is given
    }
  }
  await update($, pay, () => day)
}
async function setPayday($: any, args: string): Promise<string> {
  const word = args.trim().split(/\s+/)[1] ?? ''
  const day = Number(word)
  if (/^(нет|убери|скрой)/i.test(word)) {
    await $.store.set('payday', 0)
    await update($, pay, () => null)
    return 'День оплаты больше не показываю. Вернуть: /limit оплата 6'
  }
  if (word && !(Number.isInteger(day) && day >= 1 && day <= 31)) return 'Напишите число месяца от 1 до 31, например: /limit оплата 6'
  if (word) {
    await $.store.set('payday', day)
    await update($, pay, () => day)
  }
  const now = word ? day : await read($, pay)
  return now ? `Оплата Claude: ${payText(now, await $.clock.now())}.` : 'День оплаты неизвестен. Задать: /limit оплата 6'
}

// ---- a column's details ----

export type Known = { s: Snap; now: number; five: Pace | null; week: Pace | null; shared: ReturnType<typeof shares>; days: Days; pay: number | null; inside: Inside | null }
// Pairs of a name and its figure; what is not known yet is left out.
export function facts(kind: Detail, k: Known): [string, string][] {
  const { s, now } = k
  if (kind === 'chat') {
    const sum = (...ids: string[]) => (k.inside?.categories ?? []).filter(c => c.kind === 'used' && ids.includes(c.id ?? '')).reduce((n, c) => n + c.tokens, 0)
    const limit = k.inside?.autoCompactThreshold
    const out: [string, string][] = [['Занято', `${ruNum(s.tokens)} из ${ruNum(s.window)}`]]
    if (limit) out.push(['Сожмётся сам', s.tokens < limit ? `на ${ruNum(limit)}, ещё ${ruNum(limit - s.tokens)}` : 'после этого ответа'])
    const parts: [string, number][] = [
      ['Переписка', sum('messages')],
      ['Инструменты и навыки', sum('system_tools', 'mcp_tools', 'mcp_instructions', 'custom_agents', 'skills')],
      ['Правила и память', sum('system_prompt', 'memory_files')],
    ]
    for (const [name, n] of parts) if (n > 0) out.push([name, ruNum(n)])
    const own = k.shared.find(c => c.isOwn)
    if (own) out.push(['Взял за 5 часов', `${Math.max(1, own.percent)}% расхода`])
    if (k.inside?.modelLabel) out.push(['Модель', k.inside.modelLabel])
    return out
  }
  const weekly = kind === 'week'
  const lim = weekly ? s.week : s.five
  const pc = weekly ? k.week : k.five
  const out: [string, string][] = []
  if (!lim) out.push(['Лимит', 'появится после первого ответа'])
  else {
    const end = Date.parse(lim.resetsAt ?? '')
    out.push(['Потрачено', `${Math.round(lim.used)}%`])
    if (isNaN(end)) out.push(['Сброс', 'лимит полный'])
    else {
      if (!weekly) out.push(['Началось', `в ${resetText(new Date(end - SPAN.five).toISOString(), false)}`])
      out.push(['Сброс', `${weekly ? '' : 'в '}${resetText(lim.resetsAt, weekly)}, через ${longLeft(lim.resetsAt, now)}`])
    }
    if (pc && lim.used < 100) {
      const unit = weekly ? 24 : 1, per = weekly ? 'в день' : 'в час'
      const rate = Math.round(pc.rate * unit), allowed = Math.floor(pc.allowed * unit)
      out.push(['Скорость', `${rate < 1 ? 'меньше 1' : rate}% ${per}`])
      if (allowed < 100) out.push(['Чтобы хватило', `до ${allowed}% ${per}`])
      const rest = Math.round(100 * left(lim.used + (pc.rate * (end - now)) / HOUR))
      out.push(['Прогноз', pc.ok ? `к сбросу останется ${rest}%` : `хватит на ${spell(pc.lastsMs)}`])
    }
  }
  if (!weekly) {
    const top = k.shared[0], own = k.shared.find(c => c.isOwn)
    if (top && !top.isOwn) out.push(['Больше всех', `${top.percent}%, ${top.name}`])
    if (own) out.push(['Этот чат', `${Math.max(1, own.percent)}% расхода`])
    return out
  }
  const today = Math.round(k.days.days[dateKey(now)] ?? 0)
  const norm = lim && dayNorm(lim, today, now)
  out.push(['Сегодня ушло', `${today}%${norm === null ? '' : `, норма ${norm}%`}`])
  const [day, most] = Object.entries(k.days.days).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])
  if (most >= 1) out.push(['Самый дорогой день', `${DAYS[new Date(`${day}T12:00:00`).getDay()]}, ${Math.round(most)}%`])
  if (k.pay) out.push(['Оплата Claude', payText(k.pay, now)])
  return out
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
  if (!pc.ok) return `${pc.alarm ? '' : 'при таком темпе '}кончится в ${resetText(new Date(now + pc.lastsMs).toISOString(), false)}`
  return `к сбросу останется ${Math.round(100 * left(lim.used + (pc.rate * (Date.parse(lim.resetsAt!) - now)) / HOUR))}%`
}
// Solid: readings. Dots: before the first of them. Dashes: where it goes at this pace.
// The app stretches a picture to the full width and its height with it, so `W` follows the window and the height holds.
export function chartSvg(points: Point[], to: Point | null, tone: Tone, intro: boolean, W = 560): string {
  const H = 44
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
// `said` is what `/compact` printed: on success nothing to show, else why it did not work.
export function squeezed(said: string, before: number, after: number): string {
  if (/error|fail|cancel|not enough|unchanged/i.test(said)) return `Чат не сжат: ${said.slice(0, 160)}`
  return after > 0 && after < before ? `Чат сжат: было ${ruNum(before)}, стало ${ruNum(after)}` : 'Чат сжат'
}
// The app has no `$.session.compact` ("not available in a headless session yet"), so the button runs `/compact` itself:
// the engine queues it and runs it once the answer ends.
async function squeeze($: any) {
  if (await read($, squeezing)) return
  await update($, squeezing, () => true)
  if ((await read($, turn)).busy) $.ui.toast('Сожму чат, как только закончится ответ')
  const before = (await read($, snap)).tokens
  try {
    const said = (await $.command.run({ command: 'compact' }))?.text ?? ''
    const after = await $.session.usage().then((u: any) => u.context?.tokens ?? 0, () => 0)
    $.ui.toast(squeezed(said, before, after))
  } catch (err) {
    $.ui.toast(`Чат не сжат: ${String((err as any)?.message ?? err).slice(0, 160)}`)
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
  if (five?.alarm) return { text: `Притормози: лимита хватит на ${spell(five.lastsMs)}`, tone: 'error', focus: 'five' }
  if (week?.alarm) return { text: `Береги неделю: хватит на ${spell(week.lastsMs)}`, tone: 'warning', focus: 'week' }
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
export function barSvg(rest: number, delay = 0, W = 240): string {
  const [a, b] = HUES[levelColor(rest / 100)].map(hex)
  const w = rest <= 0 ? 0 : Math.max(8, Math.round((rest * W) / 100))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 8"><style>` +
    `@keyframes grow{from{transform:translateX(-${w}px)}}.f{animation:grow 1s ${delay}s cubic-bezier(.2,.7,.2,1) backwards}` +
    `@keyframes glint{0%{transform:translateX(-70px)}55%,100%{transform:translateX(${w}px)}}.s{animation:glint 4s ${delay + 1}s ease-in-out infinite backwards}${STILL}</style>` +
    `<defs><linearGradient id="g"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` +
    `<linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="t"><rect width="${W}" height="8" rx="4"/></clipPath><clipPath id="c"><rect width="${w}" height="8" rx="4"/></clipPath></defs>` +
    `<rect width="${W}" height="8" rx="4" fill="#808080" fill-opacity=".25"/>` +
    (w ? `<g clip-path="url(#t)"><g class="f"><g clip-path="url(#c)"><rect width="${w}" height="8" fill="url(#g)"/><rect class="s" width="70" height="8" fill="url(#s)"/></g></g></g>` : '') + `</svg>`
}

// The card above the prompt. The app gives it at most 15 lines or half the window and scrolls the rest, so it is a low
// plate of one height: a headline with the buttons, three columns with the one that matters now lit up, and one lower
// part with tabs: the chart, the days, the chats.
async function drawCard($: any, e: any) {
  if (!(await read($, open))) return null
  const now = await $.clock.now()
  const s = live(await read($, snap), now)
  const list = await read($, samples)
  const busy = await read($, squeezing)
  const cur = await read($, page)
  const everyone = await read($, chats)
  const calendar = await read($, days)
  const opened = await read($, detail)
  const filling = await read($, inside)
  const payDay = await read($, pay)
  await read($, minute)
  const { Box, Text, Button, Svg: Picture } = $.ui.resolve(e) as any
  const Svg = e.surface === 'terminal' ? undefined : Picture // the terminal draws no pictures
  const columns = e.props?.bodyColumns ?? 100
  const narrow = columns < 75
  const five = pace(s.five, 'five', now, list)
  const week = pace(s.week, 'week', now)
  const head = headline(s, now, five, week)

  const words = (key: string, text: string, tone: Tone, size: number, width: number, delay: number) =>
    Svg ? <Svg key={key} alt={text} source={wordsSvg(text, tone, size, width, delay)} /> : <Text key={key} bold color={tone}>{text}</Text>
  const bar = (rest: number, delay: number) =>
    Svg ? (
      <Box key="bar" height={0.45} flexShrink={0} overflow="hidden"><Svg key="b" alt="" source={barSvg(rest, delay, Math.round(columns * 3))} /></Box>
    ) : (
      <Box key="bar" width="100%" height={1} backgroundColor="userMessageBackground">
        <Box width={`${rest}%`} height={1} backgroundColor={hex(HUES[levelColor(rest / 100)][0])} />
      </Box>
    )
  const note = (key: string, text: string, color?: string) =>
    <Text key={key} size="footnote" wrap="truncate" color={color} dimColor={!color}>{text}</Text>
  // A press anywhere on a column opens its details. Only these two surfaces draw a button around a whole column;
  // elsewhere the column's name is the button.
  const pressable = e.surface === 'desktop' || e.surface === 'terminal'
  const block = (key: Detail, order: number, name: string, rest: number | null, line: any) => {
    const lit = (opened ?? head.focus) === key
    const label = `${name}: ${opened === key ? 'скрыть подробности' : 'подробнее'}`
    const press = () => setDetail($, key)
    const colour = hex(HUES[rest === null ? 'success' : levelColor(rest / 100)][0])
    const title = <Text key="name" weight={lit ? 'semibold' : undefined} dimColor={!lit} wrap="truncate">{narrow ? name : `${name} ${opened === key ? '▾' : '›'}`}</Text>
    const column = (
      <Box key="column" flexDirection="column" gap={Svg ? 0.2 : 0} paddingX={1} paddingY={Svg ? 0.4 : 0}
        borderStyle="round" borderColor={Svg ? colour + (lit ? '99' : '00') : lit ? colour : 'promptBorder'} backgroundColor={Svg ? colour + (lit ? '1f' : '00') : undefined}>
        <Box key="value" flexDirection="row" justifyContent="space-between" alignItems="center" gap={1}>
          {pressable ? title : <Button key={`footer-ag-col-${key}`} plain label={name} onPress={press} />}
          <Box key="left" flexDirection="row" alignItems="center" flexShrink={0} gap={0.8}>
            {rest !== null && !narrow ? <Text key="w" size="footnote" dimColor>{key === 'chat' ? 'свободно' : 'осталось'}</Text> : null}
            {rest === null ? <Text key="n">—</Text> : words('n', `${rest}%`, levelColor(rest / 100), 20, String(rest).length * 12 + 19, order * 0.12)}
          </Box>
        </Box>
        {bar(rest ?? 0, order * 0.12)}
        {line}
      </Box>
    )
    return (
      <Box key={key} flexDirection="column" width="33%" minWidth={0} flexShrink={1}>
        {pressable ? <Button key={`footer-ag-col-${key}`} plain label={label} onPress={press}>{column}</Button> : column}
      </Box>
    )
  }
  const limit = (kind: View, order: number, name: string, lim: Limit | null, pc: Pace | null) => {
    if (!lim) return block(kind, order, name, null, note('n', 'после первого ответа'))
    const until = longLeft(lim.resetsAt, now)
    const bad = lim.used < 100 && pc !== null && pc.alarm
    return block(kind, order, name, Math.max(0, 100 - Math.round(lim.used)),
      bad ? note('p', narrow ? `ещё ${spell(pc!.lastsMs)}` : paceText(pc, kind, lim.used), 'error') : note('r', until ? (narrow ? until : `сброс через ${until}`) : 'лимит полный'))
  }

  const plot = s.five && Svg ? chart(s.five, five, list, now) : null
  const shared = shares(everyone, s.five?.resetsAt ?? null)
  const tabs = [...(plot ? ['chart'] : []), ...(s.week && Svg ? ['days'] : []), 'chats'] as PageId[]
  const id = tabs.includes(cur.id) ? cur.id : tabs[0]!
  const tab = (to: PageId, name: string) => (
    <Button key={`footer-ag-tab-${to}`} plain label={name} onPress={async () => {
      const at = await $.clock.now()
      await update($, page, () => ({ id: to, at }))
    }}>
      <Text key="t" size="footnote" weight={id === to ? 'semibold' : undefined} color={id === to ? hex(HUES[head.tone][1]) : undefined} dimColor={id !== to}>{name}</Text>
    </Button>
  )
  const TABS: Record<PageId, string> = { chart: 'График', days: 'Дни', chats: 'Чаты' }
  const aside = id === 'chats' ? 'доля расхода за 5 часов' : id === 'days' ? 'расход недели по дням' : s.five ? forecast(s.five, five, now) : ''
  const NAMES: Record<Detail, string> = { five: 'Лимит на 5 часов', week: 'Неделя', chat: 'Этот чат' }
  const details = (kind: Detail) => {
    const all = facts(kind, { s, now, five, week, shared, days: calendar, pay: payDay, inside: filling })
    const sides = narrow ? 1 : columns < 120 ? 2 : 3
    const rows = Math.ceil(all.length / sides)
    const side = (key: string, list: [string, string][]) => (
      <Box key={key} flexDirection="column" width={`${Math.floor(100 / sides)}%`} minWidth={0} flexShrink={1} gap={Svg ? 0.2 : 0}>
        {list.map(([name, value]) => (
          <Box key={name} flexDirection="row" justifyContent="space-between" gap={2}>
            <Box key="n" flexShrink={0}>{note('n', name)}</Box>
            <Text key="v" size="footnote" weight="semibold" wrap="truncate" tabular>{value}</Text>
          </Box>
        ))}
      </Box>
    )
    return (
      <Box key="details" flexDirection="row" gap={4}>
        {Array.from({ length: sides }, (_, i) => side(String(i), all.slice(i * rows, (i + 1) * rows)))}
      </Box>
    )
  }
  const due = payDay ? nextPay(payDay, now) : null
  const soon = due !== null && due.days <= 3
  const body = () => {
    if (id === 'chart' && plot && s.five) {
      return (
        <Box key="chart" flexDirection="row" alignItems="flex-end" gap={1}>
          <Box key="a" flexShrink={0}>{note('a', resetText(new Date(Date.parse(s.five.resetsAt!) - SPAN.five).toISOString(), false))}</Box>
          <Box key="p" height={2.3} flexGrow={1} flexShrink={1} overflow="hidden" alignItems="flex-end">
            <Svg key="svg" alt={`Остаток лимита за 5 часов, ${forecast(s.five, five, now)}`} source={chartSvg(plot.points, plot.to, levelColor(left(s.five.used)), now - cur.at < 1500, Math.max(240, columns * 9 - 110))} />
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
    return shared.length
      ? shared.map((c, i) => (
          <Box key={String(i)} flexDirection="row" justifyContent="space-between" gap={2}>
            <Text key="n" size="footnote" wrap="truncate">{c.isOwn ? `${c.name} (этот чат)` : c.name}</Text>
            <Box key="p" flexShrink={0}><Text size="footnote" weight="semibold" tabular>{c.percent >= 1 ? `${c.percent}%` : '<1%'}</Text></Box>
          </Box>
        ))
      : note('none', 'Появится после следующего ответа.')
  }

  return (
    <Box key="footer-ag-card" flexDirection="column" gap={Svg ? 0.6 : 0} width="100%">
      <Box key="head" flexDirection="row" justifyContent="space-between" alignItems="center" gap={2} paddingX={1}>
        <Box key="t" flexShrink={1}>{words('t', head.text, head.tone, 17, Math.ceil(head.text.length * 9.6) + 12, 0)}</Box>
        <Box key="buttons" flexDirection="row" alignItems="center" flexShrink={0} gap={1}>
          {due && !narrow ? <Text key="pay" size="footnote" dimColor={!soon} color={soon ? hex(HUES.warning[0]) : undefined}>{`оплата ${soon ? inDays(due.days) : due.date}`}</Text> : null}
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
            {opened ? <Button key="footer-ag-back" plain label="Назад к графику" onPress={() => setDetail($, null)}><Text key="t" size="footnote" weight="semibold" color={hex(HUES[head.tone][1])}>‹ Назад</Text></Button> : tabs.map(to => tab(to, TABS[to]))}
          </Box>
          {opened ? note('f', `${NAMES[opened]}, подробно`) : aside && !narrow ? note('f', aside, id === 'chart' && five?.alarm ? 'error' : undefined) : null}
        </Box>
        <Box key="page" flexDirection="column" height={Svg && !opened ? 2.6 : undefined} overflow="hidden">{opened ? details(opened) : body()}</Box>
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
export function restore(saved: Limit | null | undefined, nowMs: number): Limit | null {
  if (!saved) return null
  return saved.resetsAt && Date.parse(saved.resetsAt) <= nowMs ? { used: 0, resetsAt: null } : saved
}
