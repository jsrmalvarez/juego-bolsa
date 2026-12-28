import {
  LOOKBACK_SESSIONS,
  NORM_CLOSE,
  PLAY_SESSIONS,
  START_CASH,
  START_SHARES,
  WINDOW_SESSIONS,
  type Bar,
  type GameState,
  type RawBar,
} from './types'

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function roundPrice(value: number): number {
  return Math.round(value * 10000) / 10000
}

export function lastVisible(state: GameState): Bar {
  const bar = state.bars[state.visibleCount - 1]
  if (!bar) throw new Error('No hay velas visibles')
  return bar
}

export function markToMarket(state: GameState): number {
  return roundMoney(state.cash + state.shares * lastVisible(state).close)
}

export function normalizeBars(raw: RawBar[], referenceClose: number): { bars: Bar[]; factor: number } {
  if (!(referenceClose > 0)) {
    throw new Error('El cierre de referencia debe ser positivo')
  }
  const factor = NORM_CLOSE / referenceClose
  const bars = raw.map((bar) => ({
    date: bar.date,
    open: roundPrice(bar.open * factor),
    high: roundPrice(bar.high * factor),
    low: roundPrice(bar.low * factor),
    close: roundPrice(bar.close * factor),
  }))
  return { bars, factor }
}

export function pickWindow(
  series: RawBar[],
  random: () => number = Math.random,
): { window: RawBar[]; startIndex: number } {
  if (series.length < WINDOW_SESSIONS) {
    throw new Error(`Hacen falta al menos ${WINDOW_SESSIONS} sesiones`)
  }
  const maxStart = series.length - WINDOW_SESSIONS
  const startIndex = Math.floor(random() * (maxStart + 1))
  return {
    startIndex,
    window: series.slice(startIndex, startIndex + WINDOW_SESSIONS),
  }
}

export function startGame(options: {
  symbol: string
  name: string
  series: RawBar[]
  random?: () => number
}): GameState {
  const { window } = pickWindow(options.series, options.random)
  const referenceClose = window[LOOKBACK_SESSIONS - 1]!.close
  const { bars, factor } = normalizeBars(window, referenceClose)

  return {
    symbol: options.symbol,
    name: options.name,
    bars,
    factor,
    lookback: LOOKBACK_SESSIONS,
    playSessions: PLAY_SESSIONS,
    visibleCount: LOOKBACK_SESSIONS,
    sessionsLeft: PLAY_SESSIONS,
    cash: START_CASH,
    shares: START_SHARES,
    status: 'playing',
    lastMessage: null,
    startCash: START_CASH,
    endCash: null,
  }
}

function nextBar(state: GameState): Bar {
  const bar = state.bars[state.visibleCount]
  if (!bar) throw new Error('No quedan sesiones')
  return bar
}

function afterTurn(state: GameState, patch: Partial<GameState>, message: string): GameState {
  const next: GameState = {
    ...state,
    ...patch,
    visibleCount: state.visibleCount + 1,
    sessionsLeft: state.sessionsLeft - 1,
    lastMessage: message,
  }
  if (next.sessionsLeft <= 0) {
    return finishGame(next, message)
  }
  return next
}

export function finishGame(state: GameState, message?: string): GameState {
  const close = lastVisible(state).close
  const cash = roundMoney(state.cash + state.shares * close)
  return {
    ...state,
    cash,
    shares: 0,
    status: 'finished',
    endCash: cash,
    lastMessage: message ?? state.lastMessage,
  }
}

export function hold(state: GameState, message: string): GameState {
  if (state.status !== 'playing') return state
  nextBar(state)
  return afterTurn(state, {}, message)
}

export function buy(state: GameState, requested: number, messages: {
  bought: (qty: number, price: number) => string
  none: string
}): GameState {
  if (state.status !== 'playing') return state
  const bar = nextBar(state)
  const price = bar.open
  const maxAffordable = price > 0 ? Math.floor(state.cash / price + 1e-9) : 0
  const qty = Math.max(0, Math.min(requested, maxAffordable))
  if (qty <= 0) {
    return { ...state, lastMessage: messages.none }
  }
  return afterTurn(
    state,
    {
      cash: roundMoney(state.cash - qty * price),
      shares: state.shares + qty,
    },
    messages.bought(qty, price),
  )
}

export function sell(state: GameState, requested: number, messages: {
  sold: (qty: number, price: number) => string
  none: string
}): GameState {
  if (state.status !== 'playing') return state
  const bar = nextBar(state)
  const qty = Math.max(0, Math.min(requested, state.shares))
  if (qty <= 0) {
    return { ...state, lastMessage: messages.none }
  }
  const price = bar.close
  return afterTurn(
    state,
    {
      cash: roundMoney(state.cash + qty * price),
      shares: state.shares - qty,
    },
    messages.sold(qty, price),
  )
}

/** Avanza con HOLD hasta agotar las sesiones y liquida al último cierre. */
export function exhaustSessions(state: GameState, message: string): GameState {
  if (state.status !== 'playing') return state
  let next = state
  while (next.status === 'playing') {
    next = hold(next, message)
  }
  return {
    ...next,
    lastMessage: message,
  }
}

export function visibleBars(state: GameState): Bar[] {
  return state.bars.slice(0, state.visibleCount)
}

export function lookbackRange(state: GameState): { from: string; to: string } {
  return {
    from: state.bars[0]!.date,
    to: state.bars[state.lookback - 1]!.date,
  }
}

export function playRange(state: GameState): { from: string; to: string } | null {
  if (state.visibleCount <= state.lookback) return null
  return {
    from: state.bars[state.lookback]!.date,
    to: state.bars[state.visibleCount - 1]!.date,
  }
}

export const MAX_ORDER = Number.MAX_SAFE_INTEGER

export interface BuyAndHoldResult {
  shares: number
  buyPrice: number | null
  endPrice: number | null
  endCash: number
  profit: number
}

/** Compra el máximo en la primera sesión jugable y mantiene hasta el último cierre visible. */
export function buyAndHoldBenchmark(state: GameState): BuyAndHoldResult {
  const startCash = state.startCash
  if (state.visibleCount <= state.lookback) {
    return {
      shares: 0,
      buyPrice: null,
      endPrice: null,
      endCash: startCash,
      profit: 0,
    }
  }

  const buyPrice = state.bars[state.lookback]!.open
  const endPrice = lastVisible(state).close
  const shares = buyPrice > 0 ? Math.floor(startCash / buyPrice + 1e-9) : 0
  const leftover = roundMoney(startCash - shares * buyPrice)
  const endCash = roundMoney(leftover + shares * endPrice)
  return {
    shares,
    buyPrice,
    endPrice,
    endCash,
    profit: roundMoney(endCash - startCash),
  }
}

export function playerProfit(state: GameState): number {
  const endCash = state.endCash ?? markToMarket(state)
  return roundMoney(endCash - state.startCash)
}
