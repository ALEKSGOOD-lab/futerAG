export type Limit = { used: number; resetsAt: string | null }
export type View = 'five' | 'week'
export type Snap = { tokens: number; window: number; percent: number; five: Limit | null; week: Limit | null }
// one reading of the 5-hour limit
export type Sample = { t: number; used: number; resetsAt: string | null }
// a turn of this chat: running or not, the 5-hour reading at its start, when it began or ended
export type Turn = { busy: boolean; used: number | null; at: number }
// one chat's spend in the 5-hour window that ends at `resetsAt`, and on the day `date`
export type ChatSpend = { name: string; at: number; resetsAt: string | null; usd: number; date: string; today: number; isOwn?: boolean }
// percent of the weekly limit by day ("2026-12-27"), and the reading they are counted up to, with its time
export type Days = { last: (Limit & { at?: number }) | null; days: Record<string, number> }
// the tab the card's lower part shows, and since when
export type Page = { id: 'chart' | 'days' | 'chats'; at: number }
// the column opened for its details in place of the tabs
export type Detail = View | 'chat'
// what fills this chat, in tokens
export type Inside = { categories: { id?: string; tokens: number; kind: string }[]; autoCompactThreshold?: number; modelLabel?: string }

declare module 'claude-code' {
  interface PluginState {
    'footer-ag': { snap: Snap; tick: number; turn: Turn; view: View; minute: number; open: boolean; samples: Sample[]; page: Page; squeezing: boolean; title: string; counted: number | null; chats: ChatSpend[]; days: Days; detail: Detail | null; inside: Inside | null; pay: number | null }
  }
}
