import { useEffect, useRef } from 'react'
import {
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type Time,
  createChart,
} from 'lightweight-charts'
import type { Bar } from '../game/types'

interface CandleChartProps {
  bars: Bar[]
  ariaLabel: string
}

const COLORS = {
  background: 'transparent',
  text: '#5c6670',
  grid: 'rgba(28, 36, 44, 0.06)',
  up: '#0f6e56',
  down: '#9b2c2c',
  crosshair: '#1c242c',
}

/** Fechas ficticias para ocultar el calendario real durante la partida. */
function sessionTime(index: number): Time {
  const date = new Date(Date.UTC(2000, 0, 3 + index))
  return date.toISOString().slice(0, 10) as Time
}

function sessionIndex(time: Time): number | null {
  let iso: string | null = null
  if (typeof time === 'string') {
    iso = time
  } else if (typeof time === 'object' && time !== null && 'year' in time) {
    const day = time as { year: number; month: number; day: number }
    iso = `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`
  }
  if (!iso) return null
  const start = Date.UTC(2000, 0, 3)
  const current = Date.parse(`${iso}T00:00:00Z`)
  if (!Number.isFinite(current)) return null
  return Math.round((current - start) / 86400000) + 1
}

export function CandleChart({ bars, ariaLabel }: CandleChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: COLORS.background },
        textColor: COLORS.text,
        fontFamily: 'Lato, system-ui, sans-serif',
      },
      grid: {
        vertLines: { color: COLORS.grid },
        horzLines: { color: COLORS.grid },
      },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: {
          color: COLORS.crosshair,
          labelBackgroundColor: COLORS.crosshair,
        },
        horzLine: {
          color: COLORS.crosshair,
          labelBackgroundColor: COLORS.crosshair,
        },
      },
      rightPriceScale: {
        borderVisible: false,
      },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: (time: Time) => {
          const index = sessionIndex(time)
          return index === null ? '' : `S${index}`
        },
      },
      localization: {
        locale: 'es-ES',
        priceFormatter: (price: number) =>
          new Intl.NumberFormat('es-ES', {
            maximumFractionDigits: 2,
            minimumFractionDigits: 2,
          }).format(price),
        timeFormatter: (time: Time) => {
          const index = sessionIndex(time)
          return index === null ? '' : `Sesión ${index}`
        },
      },
    })

    const series = chart.addCandlestickSeries({
      upColor: COLORS.up,
      downColor: COLORS.down,
      borderVisible: false,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
    })

    chartRef.current = chart
    seriesRef.current = series

    return () => {
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
    }
  }, [])

  useEffect(() => {
    const series = seriesRef.current
    const chart = chartRef.current
    if (!series || !chart) return

    series.setData(
      bars.map((bar, index) => ({
        time: sessionTime(index),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
      })),
    )
    chart.timeScale().fitContent()
  }, [bars])

  return <div className="chart-host" ref={hostRef} role="img" aria-label={ariaLabel} />
}
