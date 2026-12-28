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
import {
  achievementShareText,
  facebookShareUrl,
  whatsappCommunityUrl,
  xShareUrl,
  YOUTUBE_SUBSCRIBE_URL,
} from './share'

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

function formatGain(amount: number, startCash: number): string {
  const pct = startCash === 0 ? 0 : (amount / startCash) * 100
  return `${formatSignedUsd(amount)} (${formatSignedPct(pct)})`
}

function SocialIcon({ network }: { network: 'x' | 'instagram' | 'facebook' }) {
  if (network === 'x') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L2.25 2.25h6.969l4.256 5.672L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"
        />
      </svg>
    )
  }
  if (network === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9A4.5 4.5 0 0 1 16.5 21h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zm0 1.8A2.7 2.7 0 0 0 4.8 7.5v9a2.7 2.7 0 0 0 2.7 2.7h9a2.7 2.7 0 0 0 2.7-2.7v-9a2.7 2.7 0 0 0-2.7-2.7h-9zm9.15 1.35a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1zM12 8.1A3.9 3.9 0 1 1 8.1 12 3.9 3.9 0 0 1 12 8.1zm0 1.8A2.1 2.1 0 1 0 14.1 12 2.1 2.1 0 0 0 12 9.9z"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M14.5 8.5V6.9c0-.7.5-1.1 1.2-1.1H17V3h-2.2C12.4 3 11 4.6 11 7v1.5H9v2.8h2V21h3.5v-9.7h2.3l.4-2.8h-2.7z"
      />
    </svg>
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
  const [instagramNote, setInstagramNote] = useState<string | null>(null)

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
      setInstagramNote(null)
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
  const vsBenchmark = (profit ?? 0) - (benchmark?.profit ?? 0)
  const shareText =
    game && finished
      ? achievementShareText(formatGain(vsBenchmark, game.startCash))
      : ''

  async function shareOnInstagram() {
    if (!shareText) return
    try {
      await navigator.clipboard.writeText(shareText)
      setInstagramNote(labels.instagramCopied)
    } catch {
      setInstagramNote(shareText)
    }
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer')
  }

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
            <div className="modal-cta">
              <a
                className="community-link"
                href={whatsappCommunityUrl()}
                target="_blank"
                rel="noopener noreferrer"
              >
                {labels.joinCommunity}
              </a>
              <a
                className="yt-subscribe"
                href={YOUTUBE_SUBSCRIBE_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {labels.youtubeChannel}
              </a>
              <nav className="social-share" aria-label={labels.shareAchievement}>
                <a
                  className="social-share-btn social-x"
                  href={xShareUrl(shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={labels.shareOnX}
                  title={labels.shareOnX}
                >
                  <SocialIcon network="x" />
                </a>
                <button
                  type="button"
                  className="social-share-btn social-instagram"
                  aria-label={labels.shareOnInstagram}
                  title={labels.shareOnInstagram}
                  onClick={() => {
                    void shareOnInstagram()
                  }}
                >
                  <SocialIcon network="instagram" />
                </button>
                <a
                  className="social-share-btn social-facebook"
                  href={facebookShareUrl(shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={labels.shareOnFacebook}
                  title={labels.shareOnFacebook}
                >
                  <SocialIcon network="facebook" />
                </a>
              </nav>
              {instagramNote ? <p className="share-note">{instagramNote}</p> : null}
            </div>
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
