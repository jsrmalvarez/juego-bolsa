/**
 * Descarga OHLC diario y escribe public/data/catalog.json
 * más public/data/stocks/<symbol>.json
 *
 * Fuente principal: Yahoo Finance chart API.
 * Si Yahoo responde 429, se usa un espejo público de Yahoo (TigZig / yfinance).
 * Reanuda si el JSON de la acción ya existe con suficientes sesiones.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCandidateList, type Candidate } from './universe.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const STOCKS_DIR = path.join(DATA_DIR, 'stocks')
const CATALOG_PATH = path.join(DATA_DIR, 'catalog.json')

const TARGET_COUNT = 100
const MIN_SESSIONS = 500
const DELAY_MS = Number(process.env.DOWNLOAD_DELAY_MS ?? 2500)
const START_DATE = process.env.DATA_START_DATE ?? '1970-01-01'
const END_DATE = process.env.DATA_END_DATE ?? new Date().toISOString().slice(0, 10)
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

interface YahooChartResponse {
  chart: {
    result: Array<{
      timestamp?: number[]
      indicators: {
        quote: Array<{
          open?: Array<number | null>
          high?: Array<number | null>
          low?: Array<number | null>
          close?: Array<number | null>
        }>
      }
    }> | null
    error: { code: string; description: string } | null
  }
}

interface TigzigBar {
  Open?: number
  High?: number
  Low?: number
  Close?: number
}

type TigzigResponse = Record<string, Record<string, TigzigBar>>

interface StockFile {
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

interface CatalogEntry {
  symbol: string
  name: string
  from: string
  to: string
  sessions: number
  file: string
}

interface CatalogFile {
  generatedAt: string
  source: string
  lookbackSessions: number
  playSessions: number
  minSessions: number
  stocks: CatalogEntry[]
}

function toUnix(dateIso: string): number {
  return Math.floor(Date.parse(`${dateIso}T00:00:00Z`) / 1000)
}

function utcDateFromUnix(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10)
}

function chartUrl(symbol: string, period1: number, period2: number): string {
  const params = new URLSearchParams({
    period1: String(period1),
    period2: String(period2),
    interval: '1d',
    events: 'history',
    includeAdjustedClose: 'true',
  })
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${params}`
}

function tigzigUrl(symbol: string): string {
  const params = new URLSearchParams({
    tickers: symbol,
    start_date: START_DATE,
    end_date: END_DATE,
  })
  return `https://yfin-h.tigzig.com/v1/get-all-prices/?${params}`
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

function roundPrice(value: number): number {
  return Math.round(value * 10000) / 10000
}

function emptyStock(candidate: Candidate, source: string): StockFile {
  return {
    symbol: candidate.symbol,
    name: candidate.name,
    source,
    from: '',
    to: '',
    sessions: 0,
    dates: [],
    opens: [],
    highs: [],
    lows: [],
    closes: [],
  }
}

function pushBar(
  stock: StockFile,
  date: string,
  open: number,
  high: number,
  low: number,
  close: number,
): void {
  if (date < START_DATE || date > END_DATE) return
  if (![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) return
  stock.dates.push(date)
  stock.opens.push(roundPrice(open))
  stock.highs.push(roundPrice(Math.max(high, open, close)))
  stock.lows.push(roundPrice(Math.min(low, open, close)))
  stock.closes.push(roundPrice(close))
}

function finalizeStock(stock: StockFile): StockFile {
  if (stock.dates.length === 0) {
    throw new Error(`Serie vacía tras filtrar ${stock.symbol}`)
  }
  stock.from = stock.dates[0]!
  stock.to = stock.dates[stock.dates.length - 1]!
  stock.sessions = stock.dates.length
  return stock
}

async function fetchWithRetry(url: string, attempts = 4): Promise<Response> {
  let lastStatus = 0
  let lastError: unknown
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      })
      if (response.status === 429 || response.status >= 500) {
        lastStatus = response.status
        const wait = 4000 * (i + 1)
        console.warn(`  reintento ${i + 1}/${attempts} (HTTP ${response.status}, espera ${wait}ms)`)
        await sleep(wait)
        continue
      }
      return response
    } catch (error) {
      lastError = error
      await sleep(4000 * (i + 1))
    }
  }
  if (lastError instanceof Error) throw lastError
  throw new Error(`HTTP ${lastStatus || 'desconocido'} tras ${attempts} intentos`)
}

async function downloadFromYahoo(candidate: Candidate): Promise<StockFile> {
  const period1 = toUnix(START_DATE)
  const period2 = toUnix(END_DATE) + 24 * 3600
  const response = await fetchWithRetry(chartUrl(candidate.yahooSymbol, period1, period2), 2)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} para ${candidate.yahooSymbol}`)
  }

  const payload = (await response.json()) as YahooChartResponse
  if (payload.chart.error) {
    throw new Error(`${payload.chart.error.code}: ${payload.chart.error.description}`)
  }

  const result = payload.chart.result?.[0]
  if (!result?.timestamp?.length) {
    throw new Error(`Sin datos Yahoo para ${candidate.yahooSymbol}`)
  }

  const quote = result.indicators.quote[0]
  const stock = emptyStock(candidate, 'Yahoo Finance (OHLC diario, ajustado por splits)')

  for (let i = 0; i < result.timestamp.length; i += 1) {
    const close = quote.close?.[i]
    if (close == null || !Number.isFinite(close) || close <= 0) continue
    const date = utcDateFromUnix(result.timestamp[i]!)
    const open = quote.open?.[i] ?? close
    const high = quote.high?.[i] ?? Math.max(open, close)
    const low = quote.low?.[i] ?? Math.min(open, close)
    pushBar(stock, date, open, high, low, close)
  }

  return finalizeStock(stock)
}

async function downloadFromTigzig(candidate: Candidate): Promise<StockFile> {
  const response = await fetchWithRetry(tigzigUrl(candidate.yahooSymbol), 4)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} TigZig para ${candidate.yahooSymbol}`)
  }

  const payload = (await response.json()) as TigzigResponse | { note?: string }
  if (!payload || typeof payload !== 'object' || typeof (payload as { note?: string }).note === 'string') {
    throw new Error(`Sin datos TigZig para ${candidate.yahooSymbol}`)
  }

  const series = payload as TigzigResponse
  const stock = emptyStock(
    candidate,
    'Yahoo Finance vía TigZig/yfinance (OHLC diario ajustado)',
  )
  const dates = Object.keys(series).sort()
  for (const date of dates) {
    const row = series[date]?.[candidate.yahooSymbol] ?? series[date]?.[candidate.symbol]
    if (!row) continue
    const close = row.Close
    if (close == null) continue
    pushBar(stock, date, row.Open ?? close, row.High ?? close, row.Low ?? close, close)
  }

  return finalizeStock(stock)
}

let yahooBlocked = process.env.SKIP_YAHOO === '1'

async function downloadSymbol(candidate: Candidate): Promise<StockFile> {
  if (!yahooBlocked) {
    try {
      return await downloadFromYahoo(candidate)
    } catch (yahooError) {
      const message = yahooError instanceof Error ? yahooError.message : String(yahooError)
      if (message.includes('429')) yahooBlocked = true
      console.warn(`  Yahoo no disponible (${message}); usando respaldo…`)
    }
  }
  return downloadFromTigzig(candidate)
}

async function readExisting(symbol: string): Promise<StockFile | null> {
  try {
    const raw = await readFile(path.join(STOCKS_DIR, `${symbol}.json`), 'utf8')
    return JSON.parse(raw) as StockFile
  } catch {
    return null
  }
}

async function writeCatalog(stocks: CatalogEntry[]): Promise<void> {
  const catalog: CatalogFile = {
    generatedAt: new Date().toISOString(),
    source: 'Yahoo Finance (directo o espejo yfinance)',
    lookbackSessions: 250,
    playSessions: 250,
    minSessions: MIN_SESSIONS,
    stocks,
  }
  await writeFile(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8')
}

async function main(): Promise<void> {
  await mkdir(STOCKS_DIR, { recursive: true })
  const candidates = buildCandidateList()
  const accepted: CatalogEntry[] = []

  console.log(
    `Descargando universo (${candidates.length} candidatos) hasta ${TARGET_COUNT} acciones con ≥${MIN_SESSIONS} sesiones.`,
  )
  console.log(`Pausa entre descargas: ${DELAY_MS} ms. Corte: ${START_DATE} → ${END_DATE}`)

  for (const candidate of candidates) {
    if (accepted.length >= TARGET_COUNT) break

    process.stdout.write(`  ${candidate.symbol} (${candidate.yahooSymbol})… `)
    try {
      const existing = await readExisting(candidate.symbol)
      const reused = Boolean(existing && existing.sessions >= MIN_SESSIONS)
      const stock = reused && existing ? existing : await downloadSymbol(candidate)

      if (stock.sessions < MIN_SESSIONS) {
        console.log(`omitida (${stock.sessions} sesiones)`)
        if (!reused) await sleep(DELAY_MS)
        continue
      }

      if (!reused) {
        await writeFile(
          path.join(STOCKS_DIR, `${candidate.symbol}.json`),
          `${JSON.stringify(stock)}\n`,
          'utf8',
        )
        await sleep(DELAY_MS)
      }

      accepted.push({
        symbol: stock.symbol,
        name: stock.name,
        from: stock.from,
        to: stock.to,
        sessions: stock.sessions,
        file: `stocks/${stock.symbol}.json`,
      })
      await writeCatalog(accepted)
      console.log(
        `ok (${stock.sessions} sesiones, ${stock.from} → ${stock.to}) [${accepted.length}/${TARGET_COUNT}]`,
      )
    } catch (error) {
      console.log('ERROR')
      console.error(error)
      await sleep(DELAY_MS)
    }
  }

  await writeCatalog(accepted)
  console.log(`Catálogo listo: ${accepted.length} acciones en ${CATALOG_PATH}`)
  if (accepted.length < TARGET_COUNT) {
    process.exitCode = 1
  }
}

main()
