import { useCallback, useEffect, useMemo, useState } from 'react'
import { CandleChart } from './chart/CandleChart'
import { loadCatalog, loadStock, pickStock } from './data/load'
import {
  buy,
  buyAndHoldBenchmark,
  exhaustSessions,
  hold,
  markToMarket,
  MAX_ORDER,
  playRange,
  playerProfit,
  sell,
  startGame,
  visibleBars,
} from './game/engine'
import type { CatalogFile, GameState } from './game/types'
import { WINDOW_SESSIONS } from './game/types'
import { labels } from './labels/es_ES'

function formatUsd(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value)
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-')
  if (!year || !month || !day) return iso
  return `${day}/${month}/${year}`
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

function signedPrefix(value: number): string {
  return value < 0 ? '-' : '+'
}

function formatSignedUsd(value: number): string {
  return `${signedPrefix(value)}${formatUsd(Math.abs(value))}`
}

function formatSignedPct(value: number): string {
  const formatted = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value))
  return `${signedPrefix(value)}${formatted} %`
}

function pnlClass(value: number): string {
  if (value > 0) return 'pnl pnl-pos'
  if (value < 0) return 'pnl pnl-neg'
  return 'pnl'
}

function ProfitValue({ amount, startCash }: { amount: number; startCash: number }) {
  const pct = startCash === 0 ? 0 : (amount / startCash) * 100
  return (
    <span className={pnlClass(amount)}>
      {formatSignedUsd(amount)} ({formatSignedPct(pct)})
    </span>
  )
}

function QtyButtons({
  prefix,
  onPick,
}: {
  prefix: string
  onPick: (qty: number) => void
}) {
  return (
    <div className="action-qty">
      {[1, 10, 100].map((qty) => (
        <button key={`${prefix}-${qty}`} type="button" onClick={() => onPick(qty)}>
          {qty}
        </button>
      ))}
      <button type="button" onClick={() => onPick(MAX_ORDER)}>
        {labels.max}
      </button>
    </div>
  )
}

export default function App() {
  const [catalog, setCatalog] = useState<CatalogFile | null>(null)
  const [game, setGame] = useState<GameState | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)

  const playable = useMemo(
    () => (catalog?.stocks ?? []).filter((stock) => stock.sessions >= WINDOW_SESSIONS),
    [catalog],
  )

  const beginGame = useCallback(async (stocks: CatalogFile['stocks']) => {
    const playableStocks = stocks.filter((stock) => stock.sessions >= WINDOW_SESSIONS)
    if (playableStocks.length === 0) {
      setStatus('error')
      setError(labels.errorEmpty)
      return
    }

    setStatus('loading')
    setError(null)
    try {
      const meta = pickStock(playableStocks)
      const { bars } = await loadStock(meta)
      setGame(startGame({ symbol: meta.symbol, name: meta.name, series: bars }))
      setStatus('ready')
    } catch {
      setStatus('error')
      setError(labels.errorLoad)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const nextCatalog = await loadCatalog()
        if (cancelled) return
        setCatalog(nextCatalog)
        await beginGame(nextCatalog.stocks)
      } catch {
        if (cancelled) return
        setStatus('error')
        setError(labels.errorLoad)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [beginGame])

  const bars = game ? visibleBars(game) : []
  const last = bars.at(-1)
  const finished = game?.status === 'finished'
  const benchmark = game && finished ? buyAndHoldBenchmark(game) : null
  const profit = game && finished ? playerProfit(game) : null
  const playPeriod = game ? playRange(game) : null
  const portfolioValue = game
    ? finished
      ? (game.endCash ?? game.cash)
      : markToMarket(game)
    : 0
  const portfolioPct =
    game && game.startCash !== 0
      ? ((portfolioValue - game.startCash) / game.startCash) * 100
      : 0

  function onBuy(qty: number) {
    if (!game) return
    setGame(
      buy(game, qty, {
        none: labels.noBuy,
        bought: (boughtQty, price) =>
          fill(labels.bought, { qty: boughtQty, price: formatPrice(price) }),
      }),
    )
  }

  function onSell(qty: number) {
    if (!game) return
    setGame(
      sell(game, qty, {
        none: labels.noSell,
        sold: (soldQty, price) =>
          fill(labels.sold, { qty: soldQty, price: formatPrice(price) }),
      }),
    )
  }

  function onHold() {
    if (!game) return
    setGame(hold(game, labels.held))
  }

  function onExhaustSessions() {
    if (!game || game.status !== 'playing') return
    setGame(exhaustSessions(game, labels.exhausted))
  }

  return (
    <div className="shell">
      <section className="panel" aria-label={labels.gameTitle}>
        <header className="masthead">
          <h1 className="brand" aria-label={labels.appTitle}>
            <span className="brand-financial">{labels.brandFinancial}</span>
            <span className="brand-transurfing">{labels.brandTransurfing}</span>
          </h1>
          <div className="intro">
            <h2>{labels.gameTitle}</h2>
            <p>{labels.gameLead}</p>
          </div>
        </header>

        {game && last ? (
          <dl className="stats">
            <div className="stat">
              <dt>{labels.cash}</dt>
              <dd>{formatUsd(game.cash)}</dd>
            </div>
            <div className="stat">
              <dt>{labels.shares}</dt>
              <dd>{game.shares.toLocaleString('es-ES')}</dd>
            </div>
            <div className="stat">
              <dt>{labels.portfolio}</dt>
              <dd className="stat-portfolio">
                <span>{formatUsd(portfolioValue)}</span>
                <span className={pnlClass(portfolioValue - game.startCash)}>
                  {formatSignedPct(portfolioPct)}
                </span>
              </dd>
            </div>
            <div className="stat">
              <dt>{labels.lastClose}</dt>
              <dd>{formatPrice(last.close)}</dd>
            </div>
            <div className="stat stat-sessions">
              <dt>{labels.sessionsLeft}</dt>
              <dd>
                <span>{game.sessionsLeft.toLocaleString('es-ES')}</span>
                {!finished ? (
                  <button type="button" className="exhaust" onClick={onExhaustSessions}>
                    {labels.exhaustSessions}
                  </button>
                ) : null}
              </dd>
            </div>
          </dl>
        ) : null}

        <div className="chart-wrap">
          {game ? <CandleChart bars={bars} ariaLabel={labels.chartAria} /> : null}
          {status !== 'ready' ? (
            <div className={`status${status === 'error' ? ' error' : ''}`}>
              {status === 'error' ? error : labels.loading}
            </div>
          ) : null}
        </div>

        {game && !finished ? (
          <>
            <div className="actions">
              <div className="action-group">
                <span>{labels.buy}</span>
                <QtyButtons prefix="buy" onPick={onBuy} />
              </div>
              <div className="action-group">
                <span>{labels.sell}</span>
                <QtyButtons prefix="sell" onPick={onSell} />
              </div>
              <button type="button" className="hold" onClick={onHold}>
                {labels.hold}
              </button>
            </div>
            <p className="action-note">
              <strong>{labels.lastOperation}</strong>{' '}
              {game.lastMessage ?? labels.lastOperationEmpty}
            </p>
          </>
        ) : null}
      </section>

      <p className="footer">
        {labels.footerNote}
        {playable.length > 0 ? ` Universo: ${playable.length} acciones.` : ''}
      </p>

      {game && finished && status === 'ready' ? (
        <div className="modal-layer" role="presentation">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reveal-title"
            aria-label={labels.modalAria}
          >
            <h2 id="reveal-title">{labels.revealTitle}</h2>
            <dl className="stats">
              <div className="stat">
                <dt>{labels.revealStock}</dt>
                <dd>
                  {game.name} ({game.symbol})
                </dd>
              </div>
              <div className="stat">
                <dt>{labels.revealPlay}</dt>
                <dd>
                  {playPeriod
                    ? `${formatDate(playPeriod.from)} – ${formatDate(playPeriod.to)}`
                    : '—'}
                </dd>
              </div>
              <div className="stat">
                <dt>{labels.revealStart}</dt>
                <dd>{formatUsd(game.startCash)}</dd>
              </div>
              <div className="stat">
                <dt>{labels.revealEnd}</dt>
                <dd>{formatUsd(game.endCash ?? game.cash)}</dd>
              </div>
              <div className="stat">
                <dt>{labels.revealProfit}</dt>
                <dd>
                  <ProfitValue amount={profit ?? 0} startCash={game.startCash} />
                </dd>
              </div>
              <div className="stat">
                <dt className="stat-label-help">
                  <span>{labels.revealBenchmark}</span>
                  <button
                    type="button"
                    className="help-tip"
                    aria-label={labels.revealBenchmarkHelpAria}
                    aria-describedby="benchmark-tooltip"
                  >
                    ?
                  </button>
                  <p className="help-tooltip" id="benchmark-tooltip" role="tooltip">
                    {labels.revealBenchmarkHint}
                  </p>
                </dt>
                <dd>
                  <ProfitValue amount={benchmark?.profit ?? 0} startCash={game.startCash} />
                </dd>
              </div>
            </dl>
            <button
              type="button"
              className="hold"
              onClick={() => {
                if (catalog) void beginGame(catalog.stocks)
              }}
            >
              {labels.playAgain}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
