export type Limit = { used: number; resetsAt: string | null }
export type View = 'five' | 'week'
export type Snap = { tokens: number; window: number; percent: number; five: Limit | null; week: Limit | null }
// tokens taken by plugins and skills, the helpers' share of this chat's spend (0 to 1), tokens to read again after a break
export type Extras = { plugins: number; helpers: number; reread: number }
// one reading of the 5-hour limit
export type Sample = { t: number; used: number; resetsAt: string | null }
// a turn of this chat: running or not, the 5-hour reading at its start, when it began or ended, the chat's spend at its
// start and what was asked (absent in what an earlier version stored)
export type Turn = { busy: boolean; used: number | null; at: number; usd?: number; name?: string }
// one answer and the limit's percent that went while it was written
export type Cost = { name: string; percent: number; usd: number; at?: number }
export type Cache = { expiresAt: number; tokens: number }
// one chat's spend in the 5-hour window that ends at `resetsAt`, and on the day `date`
export type ChatSpend = { name: string; at: number; resetsAt: string | null; usd: number; date: string; today: number; isOwn?: boolean }
// percent of the weekly limit by day ("2026-12-27"), and the reading they are counted up to
export type Days = { last: Limit | null; days: Record<string, number> }
// the page the card's lower part shows, since when, and whether it turns by itself
export type Page = { id: 'chart' | 'days' | 'eaters' | 'chats' | 'tips'; at: number; turns: boolean }

declare module 'claude-code' {
  interface PluginState {
    'footer-ag': { snap: Snap; tick: number; turn: Turn; view: View; minute: number; open: boolean; extras: Extras; samples: Sample[]; page: Page; costs: Cost[]; squeezing: boolean; recent: number[]; cache: Cache | null; title: string; counted: number | null; chats: ChatSpend[]; days: Days }
  }
}
