import { describe, expect, it } from 'vitest'
import {
  buy,
  buyAndHoldBenchmark,
  exhaustSessions,
  finishGame,
  hold,
  MAX_ORDER,
  normalizeBars,
  pickWindow,
  playerProfit,
  sell,
  startGame,
} from '../src/game/engine'
import { LOOKBACK_SESSIONS, PLAY_SESSIONS, START_CASH, WINDOW_SESSIONS, type RawBar } from '../src/game/types'

function series(length: number, closeStart = 50): RawBar[] {
  return Array.from({ length }, (_, index) => {
    const close = closeStart + index * 0.1
    return {
      date: `2000-01-${String((index % 28) + 1).padStart(2, '0')}`,
      open: close - 0.2,
      high: close + 0.3,
      low: close - 0.4,
      close,
    }
  })
}

describe('normalización y ventana', () => {
  it('deja el cierre de referencia en 100 y escala el resto', () => {
    const raw = series(3, 50)
    const { bars, factor } = normalizeBars(raw, raw[2]!.close)
    expect(factor).toBeCloseTo(100 / raw[2]!.close)
    expect(bars[2]!.close).toBe(100)
    expect(bars[0]!.close).toBeCloseTo((raw[0]!.close / raw[2]!.close) * 100, 3)
  })

  it('elige una ventana de 500 sesiones', () => {
    const { window, startIndex } = pickWindow(series(800), () => 0)
    expect(startIndex).toBe(0)
    expect(window).toHaveLength(WINDOW_SESSIONS)
  })
})

describe('partida', () => {
  it('empieza con 250 velas, 10.000 USD y 0 acciones', () => {
    const game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS + 10),
      random: () => 0,
    })
    expect(game.visibleCount).toBe(LOOKBACK_SESSIONS)
    expect(game.sessionsLeft).toBe(PLAY_SESSIONS)
    expect(game.cash).toBe(START_CASH)
    expect(game.shares).toBe(0)
    expect(game.bars[LOOKBACK_SESSIONS - 1]!.close).toBe(100)
  })

  it('HOLD avanza una sesión y muestra una vela más', () => {
    const game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    const next = hold(game, 'hold')
    expect(next.visibleCount).toBe(LOOKBACK_SESSIONS + 1)
    expect(next.sessionsLeft).toBe(PLAY_SESSIONS - 1)
    expect(next.cash).toBe(START_CASH)
  })

  it('compra al precio de apertura de la sesión siguiente', () => {
    const game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    const open = game.bars[LOOKBACK_SESSIONS]!.open
    const next = buy(game, 10, {
      none: 'no',
      bought: (qty, price) => `${qty}@${price}`,
    })
    expect(next.shares).toBe(10)
    expect(next.cash).toBeCloseTo(START_CASH - 10 * open, 2)
    expect(next.visibleCount).toBe(LOOKBACK_SESSIONS + 1)
  })

  it('si no hay dinero, compra el máximo asequible', () => {
    const game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    const open = game.bars[LOOKBACK_SESSIONS]!.open
    const rich = { ...game, cash: open * 3.5 }
    const next = buy(rich, 100, {
      none: 'no',
      bought: (qty) => String(qty),
    })
    expect(next.shares).toBe(3)
  })

  it('vende al precio de cierre de la sesión siguiente', () => {
    const started = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    const bought = buy(started, 10, {
      none: 'no',
      bought: () => 'ok',
    })
    const close = bought.bars[bought.visibleCount]!.close
    const sold = sell(bought, 10, {
      none: 'no',
      sold: () => 'ok',
    })
    expect(sold.shares).toBe(0)
    expect(sold.cash).toBeCloseTo(bought.cash + 10 * close, 2)
  })

  it('al terminar las sesiones liquida al último cierre', () => {
    let game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    game = buy(game, 10, { none: 'no', bought: () => 'ok' })
    while (game.status === 'playing') {
      game = hold(game, 'hold')
    }
    expect(game.shares).toBe(0)
    expect(game.endCash).toBe(game.cash)
    expect(game.visibleCount).toBe(WINDOW_SESSIONS)
  })

  it('MAX compra el máximo asequible y MAX vende todas las acciones', () => {
    const game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    const open = game.bars[LOOKBACK_SESSIONS]!.open
    const bought = buy(game, MAX_ORDER, { none: 'no', bought: () => 'ok' })
    expect(bought.shares).toBe(Math.floor(START_CASH / open + 1e-9))
    const sold = sell(bought, MAX_ORDER, { none: 'no', sold: () => 'ok' })
    expect(sold.shares).toBe(0)
  })

  it('compara el resultado con comprar MAX y hacer HOLD', () => {
    let game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    game = buy(game, MAX_ORDER, { none: 'no', bought: () => 'ok' })
    game = hold(game, 'hold')
    const done = exhaustSessions(game, 'fin')
    const benchmark = buyAndHoldBenchmark(done)
    expect(playerProfit(done)).toBe(benchmark.profit)
    expect(done.endCash).toBe(benchmark.endCash)
  })

  it('Agotar Sesiones hace HOLD hasta el final y liquida', () => {
    let game = startGame({
      symbol: 'TEST',
      name: 'Test',
      series: series(WINDOW_SESSIONS),
      random: () => 0,
    })
    game = buy(game, 10, { none: 'no', bought: () => 'ok' })
    const done = exhaustSessions(game, 'agotadas')
    expect(done.status).toBe('finished')
    expect(done.shares).toBe(0)
    expect(done.visibleCount).toBe(WINDOW_SESSIONS)
    expect(done.sessionsLeft).toBe(0)
    expect(done.endCash).toBe(done.cash)
    expect(finishGame(game).visibleCount).toBe(game.visibleCount)
  })
})
