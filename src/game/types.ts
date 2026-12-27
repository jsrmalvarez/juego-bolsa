export interface RawBar {
  date: string
  open: number
  high: number
  low: number
  close: number
}

export interface Bar {
  date: string
  open: number
  high: number
  low: number
  close: number
}

export interface StockMeta {
  symbol: string
  name: string
  from: string
  to: string
  sessions: number
  file: string
}

export interface CatalogFile {
  generatedAt: string
  source: string
  lookbackSessions: number
  playSessions: number
  minSessions: number
  stocks: StockMeta[]
}

export interface StockFile {
  symbol: string
  name: string
  source: string
  from: string
  to: string
  sessions: number
  dates: string[]
  opens: number[]
  highs: number[]
  lows: number[]
  closes: number[]
}

export type GameStatus = 'playing' | 'finished'

export interface GameState {
  symbol: string
  name: string
  bars: Bar[]
  factor: number
  lookback: number
  playSessions: number
  visibleCount: number
  sessionsLeft: number
  cash: number
  shares: number
  status: GameStatus
  lastMessage: string | null
  startCash: number
  endCash: number | null
}

export const LOOKBACK_SESSIONS = 250
export const PLAY_SESSIONS = 250
export const START_CASH = 10_000
export const START_SHARES = 0
export const NORM_CLOSE = 100
export const WINDOW_SESSIONS = LOOKBACK_SESSIONS + PLAY_SESSIONS
