import type { CatalogFile, RawBar, StockFile, StockMeta } from '../game/types'

function dataUrl(path: string): string {
  return `${import.meta.env.BASE_URL}data/${path}`
}

export async function loadCatalog(): Promise<CatalogFile> {
  const response = await fetch(dataUrl('catalog.json'))
  if (!response.ok) {
    throw new Error(`No se pudo cargar el catálogo (${response.status})`)
  }
  return (await response.json()) as CatalogFile
}

export async function loadStock(meta: StockMeta): Promise<{ meta: StockMeta; bars: RawBar[] }> {
  const response = await fetch(dataUrl(meta.file))
  if (!response.ok) {
    throw new Error(`No se pudo cargar ${meta.symbol} (${response.status})`)
  }
  const file = (await response.json()) as StockFile
  const bars: RawBar[] = file.dates.map((date, index) => ({
    date,
    open: file.opens[index]!,
    high: file.highs[index]!,
    low: file.lows[index]!,
    close: file.closes[index]!,
  }))
  return { meta, bars }
}

export function pickStock(stocks: StockMeta[], random: () => number = Math.random): StockMeta {
  if (stocks.length === 0) {
    throw new Error('Catálogo vacío')
  }
  return stocks[Math.floor(random() * stocks.length)]!
}
