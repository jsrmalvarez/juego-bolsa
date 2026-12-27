import { useCallback, useEffect, useMemo, useState } from 'react'
import { CandleChart } from './chart/CandleChart'
import { loadCatalog, loadStock, pickStock } from './data/load'
import {
  buy,
  hold,
  lookbackRange,
  markToMarket,
  playRange,
  sell,
  startGame,
  surrender,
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

  function onSurrender() {
    if (!game || game.status !== 'playing') return
    if (!window.confirm(labels.confirmSurrender)) return
    setGame(surrender(game, labels.surrendered))
  }

  return (
    <div className="shell">
      <header className="hero">
        <h1 className="brand" aria-label={labels.appTitle}>
          <span className="brand-financial">{labels.brandFinancial}</span>
          <span className="brand-transurfing">{labels.brandTransurfing}</span>
        </h1>
      </header>

      <section className="panel" aria-label={labels.gameTitle}>
        <div className="intro">
          <h2>{labels.gameTitle}</h2>
          <p>{labels.gameLead}</p>
        </div>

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
              <dd>{formatUsd(finished ? (game.endCash ?? game.cash) : markToMarket(game))}</dd>
            </div>
            <div className="stat">
              <dt>{labels.lastClose}</dt>
              <dd>{formatPrice(last.close)}</dd>
            </div>
            <div className="stat">
              <dt>{labels.sessionsLeft}</dt>
              <dd>{game.sessionsLeft.toLocaleString('es-ES')}</dd>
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

        {game?.lastMessage ? <p className="action-note">{game.lastMessage}</p> : null}

        {game && !finished ? (
          <div className="actions">
            <div className="action-group">
              <span>{labels.buy}</span>
              {[1, 10, 100].map((qty) => (
                <button key={`buy-${qty}`} type="button" onClick={() => onBuy(qty)}>
                  {qty}
                </button>
              ))}
            </div>
            <div className="action-group">
              <span>{labels.sell}</span>
              {[1, 10, 100].map((qty) => (
                <button key={`sell-${qty}`} type="button" onClick={() => onSell(qty)}>
                  {qty}
                </button>
              ))}
            </div>
            <button type="button" className="hold" onClick={onHold}>
              {labels.hold}
            </button>
            <button type="button" className="surrender" onClick={onSurrender}>
              {labels.surrender}
            </button>
          </div>
        ) : null}

        {game && finished ? (
          <div className="reveal">
            <h2>{labels.revealTitle}</h2>
            <dl className="stats">
              <div className="stat">
                <dt>{labels.revealStock}</dt>
                <dd>
                  {game.name} ({game.symbol})
                </dd>
              </div>
              <div className="stat">
                <dt>{labels.revealLookback}</dt>
                <dd>
                  {formatDate(lookbackRange(game).from)} – {formatDate(lookbackRange(game).to)}
                </dd>
              </div>
              <div className="stat">
                <dt>{labels.revealPlay}</dt>
                <dd>
                  {(() => {
                    const range = playRange(game)
                    return range
                      ? `${formatDate(range.from)} – ${formatDate(range.to)}`
                      : '—'
                  })()}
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
        ) : null}
      </section>

      <p className="footer">
        {labels.footerNote}
        {playable.length > 0 ? ` Universo: ${playable.length} acciones.` : ''}
      </p>
    </div>
  )
}
