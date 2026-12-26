export type Limit = { used: number; resetsAt: string | null }
export type View = 'five' | 'week'
export type Snap = { tokens: number; window: number; percent: number; five: Limit | null; week: Limit | null }
// tokens taken by plugins and skills, the helpers' share of this chat's spend (0 to 1), tokens to read again after a break
export type Extras = { plugins: number; helpers: number; reread: number }
// one reading of the 5-hour limit
export type Sample = { t: number; used: number; resetsAt: string | null }
// a turn of this chat: running or not, the 5-hour reading at its start, when it began or ended
export type Turn = { busy: boolean; used: number | null; at: number }

declare module 'claude-code' {
  interface PluginState {
    'footer-ag': { snap: Snap; tick: number; turn: Turn; view: View; minute: number; open: boolean; extras: Extras; samples: Sample[] }
  }
}
