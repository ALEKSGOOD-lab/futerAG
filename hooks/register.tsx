import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Extras, Limit, Sample, Snap, View } from '../types'

const snap = atom({ plugin: 'footer-ag', key: 'snap' } as const, { tokens: 0, window: 0, percent: 0, five: null, week: null } as Snap)
const view = atom({ plugin: 'footer-ag', key: 'view' } as const, 'five' as View)
const tick = atom({ plugin: 'footer-ag', key: 'tick' } as const, 0)
const minute = atom({ plugin: 'footer-ag', key: 'minute' } as const, 0)
// the details card above the prompt: opened and closed by ⓘ in the footer
const open = atom({ plugin: 'footer-ag', key: 'open' } as const, false)
// how far the card has unfolded, 0 (gone) to 1 (fully open): animated on open and close
const reveal = atom({ plugin: 'footer-ag', key: 'reveal' } as const, 0)

// what the card's third column and the tips need beyond the snap: read when the card opens
const extras = atom({ plugin: 'footer-ag', key: 'extras' } as const, { plugins: 0, helpers: 0, reread: 0 } as Extras)
// limit readings of the last hour, from every chat: how fast the limit is going right now
const samples = atom({ plugin: 'footer-ag', key: 'samples' } as const, [] as Sample[])

const FRAME_MS = 30
const OPEN_STEP = 0.07 // ~15 frames, under half a second
const CLOSE_STEP = 0.14 // ~7 frames: folding away is quicker
// $.clock.every hands back a timer: cancel() ends it
let anim: { cancel: () => void } | undefined
async function setOpen($: any, to: boolean) {
  if (to) await loadExtras($)
  await update($, open, () => to)
  anim?.cancel()
  const timer: { cancel: () => void } = $.clock.every(FRAME_MS, () => {
    void update($, reveal, p => {
      const n = to ? Math.min(1, p + OPEN_STEP) : Math.max(0, p - CLOSE_STEP)
      if (n === (to ? 1 : 0)) {
        timer.cancel()
        if (anim === timer) anim = undefined
      }
      return n
    })
  })
  anim = timer
}

// the terminal footer's colours; everything else uses theme keys, so it follows the light and dark themes
const COLOUR = {
  muted: '#8b8b8b', // the dash while there is no reading
  face: '#5eead4', // the short time next to the footer bar
  unknown: '#3a3a40', // the bar's track while there is no reading yet
}
// below this share of the limit left, the bar and percent start to pulse
const URGENT = 0.15

const CELL = '▃'
// remaining fraction -> color: red (low) -> orange -> green (plenty)
const STOPS: [number, [number, number, number]][] = [
  [0, [239, 68, 68]],
  [0.15, [239, 68, 68]],
  [0.4, [245, 158, 11]],
  [0.65, [34, 197, 94]],
  [1, [34, 197, 94]],
]

export function mix(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => v + (b[i]! - v) * t)
}

export function baseColor(left: number): number[] {
  for (let i = 1; i < STOPS.length; i++) {
    const [x1, c1] = STOPS[i]!
    const [x0, c0] = STOPS[i - 1]!
    if (left <= x1) return x1 === x0 ? c1 : mix(c0, c1, (left - x0) / (x1 - x0))
  }
  return STOPS[STOPS.length - 1]![1]
}

export function hex(c: number[]): string {
  return '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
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

// One bar + text. The glyph is drawn two columns wide but measured as one: reserve both so nothing overlaps.
// The fill is a gradient (deeper at the start, brighter at the edge), its last cell lit only as far as the
// remainder reaches (a soft edge, not a jump), the empty track is tinted with the bar's own colour, and a
// soft highlight sweeps along the lit part. When little is left, the bar and the percent breathe instead.
// With no reading yet (`known` false) the bar is a plain grey track and the percent a dash, so an unknown
// limit never looks like a full, healthy one.
function item(Box: any, Text: any, t: number, key: string, remaining: number, pct: string, label: string, width: number, pad: number, known = true) {
  if (!known) {
    const cells = Array.from({ length: width }, (_, i) => <Text key={i} color={COLOUR.unknown}>{CELL}</Text>)
    return (
      <Box key={key} flexDirection="row" gap={1}>
        <Box width={width * 2} flexShrink={0}><Text>{cells}</Text></Box>
        <Box width={pad} flexShrink={0}><Text color={COLOUR.muted} bold>{pct}</Text></Box>
        {label ? <Text dimColor>{label}</Text> : null}
      </Box>
    )
  }
  const base = baseColor(remaining)
  const urgent = remaining < URGENT
  // a small glimmer while anything is left, so 99% used still differs from 90%; nothing lit at 100%
  const fill = remaining > 0 ? Math.max(0.15, remaining * width) : 0
  const track = mix([38, 38, 44], base, 0.16)
  const breath = 0.5 + 0.5 * Math.sin(t / 2.6)
  // the highlight runs across the lit cells and past them, then starts over
  const span = Math.max(1, fill) + 3
  const head = ((t * 0.22) % span) - 1.5
  const cells = []
  for (let i = 0; i < width; i++) {
    const f = Math.max(0, Math.min(1, fill - i))
    if (f <= 0) {
      cells.push(<Text key={i} color={hex(track)}>{CELL}</Text>)
      continue
    }
    const along = width > 1 ? i / (width - 1) : 1
    const grad = mix(mix(base, [0, 0, 0], 0.28), mix(base, [255, 255, 255], 0.12), along)
    const glow = urgent ? breath * 0.45 : 0.55 * Math.exp(-((i - head) ** 2) / 1.1)
    const lit = mix(grad, [255, 255, 255], glow)
    cells.push(<Text key={i} color={hex(mix(track, lit, f))}>{CELL}</Text>)
  }
  const pctColor = urgent ? mix(base, [255, 255, 255], breath * 0.3) : mix(base, [255, 255, 255], 0.08)
  return (
    <Box key={key} flexDirection="row" gap={1}>
      <Box width={width * 2} flexShrink={0}><Text>{cells}</Text></Box>
      <Box width={pad} flexShrink={0}><Text color={hex(pctColor)} bold>{pct}</Text></Box>
      {label ? <Text dimColor>{label}</Text> : null}
    </Box>
  )
}

// h 0-360, s/l 0-1 -> rgb 0-255
export function hsl(h: number, sat: number, l: number): number[] {
  const k = (n: number) => (n + h / 30) % 12
  const a = sat * Math.min(l, 1 - l)
  return [0, 8, 4].map(n => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
}

let ticking = false
function startTicks($: any) {
  if (ticking) return
  ticking = true
  $.clock.every(140, () => update($, tick, n => n + 1))
}

export const BAR_W = 56
export const BAR_H = 6
// The desktop footer's bar: a rounded track, the fill, and a highlight that runs along it now and then
// (a slow pulse instead when little is left). Grey and still while there is no reading.
export function barSvg(remaining: number, known: boolean): string {
  const w = known && remaining > 0 ? Math.max(BAR_H, remaining * BAR_W) : 0
  const urgent = remaining < URGENT
  const c = hex(baseColor(remaining))
  const move = urgent
    ? '.f{animation:p 1.8s ease-in-out infinite}@keyframes p{50%{opacity:.45}}'
    : '.g{animation:m 4s linear infinite}@keyframes m{0%{transform:translateX(-18px)}45%,100%{transform:translateX(58px)}}'
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="${BAR_H}" viewBox="0 0 ${BAR_W} ${BAR_H}">` +
    `<style>${move}@media (prefers-reduced-motion:reduce){.f,.g{animation:none}}</style>` +
    `<defs><linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="c"><rect width="${w.toFixed(1)}" height="${BAR_H}" rx="3"/></clipPath></defs>` +
    `<rect width="${BAR_W}" height="${BAR_H}" rx="3" fill="#808080" fill-opacity=".3"/>` +
    (w > 0
      ? `<g clip-path="url(#c)"><rect class="f" width="${BAR_W}" height="${BAR_H}" fill="${c}"/>${urgent ? '' : `<rect class="g" x="0" width="18" height="${BAR_H}" fill="url(#s)" transform="translate(-18 0)"/>`}</g>`
      : '') +
    `</svg>`
  )
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const u = await $.session.usage()
    const fresh = pick(u.context, u.rateLimits)
    // a new chat has no limit reading until its first reply: show the last one seen in any chat
    if (!fresh.five) fresh.five = restore((await $.store.get('five')) as Limit | undefined, await $.clock.now())
    if (!fresh.week) fresh.week = restore((await $.store.get('week')) as Limit | undefined, await $.clock.now())
    await update($, snap, () => fresh)
    // ~7 fps: enough for a smooth shimmer, cheap to redraw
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

  // Footer slot is ~20 columns and one row: the 5-hour limit only, compact.
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const modes = await next(e)
    const s = await read($, snap)
    const v = await read($, view)
    // no reading yet (fresh chat, nothing stored): still show the bar, grey, so it is always there
    const lim = v === 'week' ? s.week : s.five
    const known = lim != null
    const l = lim ?? { used: 0, resetsAt: null }
    const { Box, Text, Button, Svg } = $.ui.resolve(e) as any
    const isOpen = await read($, open)
    const r = left(l.used)
    // the footer slot fits about four characters: "4:21" for hours left, "2д" for days left
    const now = await $.clock.now()
    const face = known ? shortLeft(l.resetsAt, now) : ''
    // the bar shows what is left, so the number does too: a full bar reads "100%", not "0%"
    const pct = known ? `${Math.round(r * 100)}%` : '—'
    // the desktop animates the bar inside the picture itself, with no redraws; only the terminal needs ticks
    if (!Svg) startTicks($)
    const values = Svg
      ? [
          <Svg key="bar" source={barSvg(r, known)} alt={known ? `Осталось ${pct} лимита` : 'Лимит пока неизвестен'} width={BAR_W} height={BAR_H} />,
          <Text key="pct" weight="semibold" tabular color={known && r < URGENT ? 'error' : 'text'}>{pct}</Text>,
          face ? <Text key="face" tabular dimColor>{face}</Text> : null,
        ]
      : [
          item(Box, Text, await read($, tick), v, r, pct, '', 5, 4, known),
          face ? <Text key="face" bold color={r < URGENT ? hex(baseColor(r)) : COLOUR.face}>{face}</Text> : null,
        ]
    return (
      <Box flexDirection="row" flexGrow={1} justifyContent="space-between" gap={2}>
        <Box flexDirection="row" gap={1} flexShrink={0}>
          {/* only the live values: nothing more fits, and the details live in the card above the prompt */}
          <Box key="footer-ag-values" flexDirection="row" alignItems="center" gap={1}>{values}</Box>
          {/* a click works in the footer; hover cannot open anything from here on the desktop */}
          <Button key="footer-ag-info" plain label={isOpen ? ' ✕ ' : ' ⓘ '} onPress={() => setOpen($, !isOpen)} />
        </Box>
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

// "темп 12% в час, можно до 20%", or when it runs out first: "кончится через 1 ч 13 мин"
export function paceText(p: Pace | null, kind: View, used: number): string {
  if (used >= 100) return 'лимит исчерпан'
  if (!p) return 'темп пока не ясен'
  const k = kind === 'five' ? 1 : 24
  const unit = kind === 'five' ? 'в час' : 'в день'
  const rate = Math.round(p.rate * k)
  if (!p.ok) return `темп ${rate}% ${unit}, кончится через ${spell(p.lastsMs)}`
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
  else if (x.reread >= 100_000) out.push(`Был долгий перерыв: следующий ответ заново прочитает ${ruNum(x.reread)} токенов и обойдётся дороже.`)
  else if (s.tokens >= 150_000) out.push(`Чат длинный: Claude перечитывает ${ruNum(s.tokens)} токенов на каждом шаге. Новую задачу начни в новом чате.`)
  if (x.helpers >= 0.4) out.push(`Помощники съели ${Math.round(x.helpers * 100)}% расхода этого чата. Зови их только на большие задачи.`)
  if (x.plugins >= 25_000) out.push(`Плагины и навыки занимают ${ruNum(x.plugins)} токенов в каждом чате. Отключи ненужные.`)
  if (!out.length && (five || week)) out.push('Расход в норме.')
  return out.slice(0, 2)
}

// The details card above the prompt: three columns (limit, week, this chat) and up to two tips under them.
// Opening: the rows come in one after another and the bars grow to their length; closing runs it backwards.
const easeOut = (x: number) => 1 - (1 - x) ** 3
async function drawCard($: any, e: any) {
  const p = await read($, reveal)
  if (p <= 0) return null
  const s = await read($, snap)
  const x = await read($, extras)
  const list = await read($, samples)
  await read($, minute)
  const now = await $.clock.now()
  const { Box, Text, Button } = $.ui.resolve(e)
  const terminal = e.surface === 'terminal'
  const q = easeOut(p)
  const at = (i: number) => Math.max(0, Math.min(1, (q - i * 0.14) / 0.44))
  const row = (i: number, body: any) => (at(i) > 0 ? body : null)

  // `mark`: where the bar would end if the limit went evenly until its reset
  const bar = (rest: number, color: string, mark: number | null) => (
    <Box key="bar" position="relative" width="100%" height={terminal ? 1 : 0.6} flexDirection="column" justifyContent="center">
      <Box width="100%" height={terminal ? 1 : 0.3} backgroundColor={terminal ? 'userMessageBackground' : 'promptBorder'}>
        <Box width={`${Math.round(rest * easeOut(at(1)))}%`} height="100%" backgroundColor={color} />
      </Box>
      {mark !== null && at(1) === 1 ? (
        <Box key="mark" position="absolute" top={0} left={0} width={`${mark}%`} height="100%" flexDirection="row" justifyContent="flex-end">
          <Box width={terminal ? 1 : 0.25} height="100%" backgroundColor="text" />
        </Box>
      ) : null}
    </Box>
  )
  const block = (key: string, name: string, value: string, middle: any, lines: any[]) => (
    <Box key={key} flexDirection="column" width={narrow ? '100%' : '33%'} gap={terminal ? 0 : 0.35}>
      {row(0, (
        <Box key="h" flexDirection="row" justifyContent="space-between" gap={1}>
          <Text weight="semibold">{name}</Text>
          <Text weight="semibold" tabular>{value}</Text>
        </Box>
      ))}
      {row(1, middle)}
      {lines.map((l, i) => row(2 + i, l))}
    </Box>
  )
  const note = (key: string, text: string, color?: string) =>
    color ? <Text key={key} size="footnote" color={color}>{text}</Text> : <Text key={key} size="footnote" dimColor>{text}</Text>

  const limit = (kind: View, name: string, lim: Limit | null, pc: Pace | null) => {
    if (!lim) return block(kind, name, '—', bar(0, 'text', null), [note('n', 'данные появятся после первого ответа')])
    const rest = Math.max(0, 100 - Math.round(lim.used))
    const end = Date.parse(lim.resetsAt ?? '')
    const mark = isNaN(end) ? null : Math.round(Math.max(0, Math.min(1, (end - now) / SPAN[kind])) * 100)
    const when = resetText(lim.resetsAt, kind === 'week')
    const until = longLeft(lim.resetsAt, now)
    const bad = lim.used >= 100 || (pc !== null && !pc.ok)
    return block(kind, name, `осталось ${rest}%`, bar(rest, hex(baseColor(left(lim.used))), mark), [
      note('p', paceText(pc, kind, lim.used), bad ? 'error' : undefined),
      until ? note('r', `сброс через ${until}, ${when}`) : null,
    ])
  }

  const five = pace(s.five, 'five', now, list)
  const week = pace(s.week, 'week', now)
  const narrow = (e.props?.bodyColumns ?? 100) < 100
  const free = Math.max(0, 100 - Math.round(s.percent))
  return (
    <Box key="footer-ag-card" flexDirection="column" gap={1} paddingX={1}>
      <Box key="columns" flexDirection={narrow ? 'column' : 'row'} gap={narrow ? 1 : 3}>
        {limit('five', '5 часов', s.five, five)}
        {limit('week', 'Неделя', s.week, week)}
        {s.window > 0
          ? block('chat', 'Этот чат', `свободно ${free}%`, bar(free, hex(baseColor(free / 100)), null), [
              note('t', `занято ${ruNum(s.tokens)} из ${ruNum(s.window)} токенов`),
              x.plugins > 0 ? note('p', `из них плагины и навыки ${ruNum(x.plugins)}`) : null,
            ])
          : null}
      </Box>
      {row(4, (
        <Box key="foot" flexDirection="row" justifyContent="space-between" alignItems="flex-end" gap={2}>
          <Box key="tips" flexDirection="column" flexShrink={1}>
            {tips(s, x, five, week).map((t, i) => <Text key={String(i)}>{t}</Text>)}
          </Box>
          <Button key="footer-ag-close" label="Скрыть" onPress={() => setOpen($, false)} />
        </Box>
      ))}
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
