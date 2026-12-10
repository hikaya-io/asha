'use client'
import { useState } from 'react'
import { DAY, hourTick, wrap } from '@/lib/model'
import type { TimeFormat } from '@/lib/model'
import { Rich } from './Rich'
import { useBox } from './useBox'

/** Margins and height of every chart, in SVG pixels. */
export const M = { l: 48, r: 12, t: 14, b: 44 }
export const H = 280

/** The next round number at or above v, for the top of an axis. */
export function niceMax(v: number): number {
  const steps = [
    10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000,
    3000, 5000,
  ]
  for (let i = 0; i < steps.length; i++) if (v <= steps[i]) return steps[i]
  return Math.ceil(v / 1000) * 1000
}

/** A scale from minute of day to x pixels and from value to y pixels. */
export function makeScales(w: number, ymax: number) {
  const iw = w - M.l - M.r
  const ih = H - M.t - M.b
  return {
    iw,
    ih,
    x: (m: number) => M.l + (m / DAY) * iw,
    y: (v: number) => M.t + ih - (v / ymax) * ih,
    toMin: (px: number) => Math.max(0, Math.min(DAY - 1, Math.floor(((px - M.l) / iw) * DAY))),
  }
}
export type Scales = ReturnType<typeof makeScales>

/** Gridlines, value ticks, hour ticks and both axis titles of a 24-hour chart. */
export function Axes({
  sc,
  ymax,
  yTitle,
  w,
  format,
}: {
  sc: Scales
  ymax: number
  yTitle: string
  w: number
  format: TimeFormat
}) {
  const tickEvery = w < 520 ? 6 : 3
  const ticks = 4
  const yTicks = []
  for (let i = 0; i <= ticks; i++) {
    const v = (ymax / ticks) * i
    const y = sc.y(v)
    yTicks.push(
      <g key={i}>
        <line className="grid" x1={M.l} x2={w - M.r} y1={y} y2={y} />
        <text className="tick" x={M.l - 6} y={y + 4} textAnchor="end">
          {Math.round(v)}
        </text>
      </g>,
    )
  }
  const xTicks = []
  for (let h = 0; h <= 24; h += tickEvery) {
    const x = sc.x(h * 60)
    xTicks.push(
      <g key={h}>
        <line className="tickmark" x1={x} x2={x} y1={H - M.b} y2={H - M.b + 4} />
        <text
          className="tick"
          x={x}
          y={H - M.b + 18}
          textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}
        >
          {hourTick(h, format)}
        </text>
      </g>,
    )
  }
  return (
    <>
      {yTicks}
      {xTicks}
      <text className="axis-title" x={M.l + sc.iw / 2} y={H - 6} textAnchor="middle">
        Time passengers reach the immigration hall (local)
      </text>
      <text
        className="axis-title"
        transform={`translate(12 ${M.t + sc.ih / 2}) rotate(-90)`}
        textAnchor="middle"
      >
        {yTitle}
      </text>
    </>
  )
}

/** Shaded early/late window around the hall minute. Splits in two if it wraps midnight. */
export function WindowBand({ sc, hall, buf }: { sc: Scales; hall: number; buf: number }) {
  if (buf <= 0) return null
  const lo = hall - buf
  const hi = hall + buf
  const rect = (a: number, b: number, key: string) => (
    <rect
      key={key}
      className="win"
      x={sc.x(a)}
      y={M.t}
      width={Math.max(1.5, sc.x(b) - sc.x(a))}
      height={sc.ih}
    />
  )
  if (lo < 0) return <>{[rect(0, hi, 'a'), rect(DAY + lo, DAY, 'b')]}</>
  if (hi > DAY) return <>{[rect(lo, DAY, 'a'), rect(0, hi - DAY, 'b')]}</>
  return rect(lo, hi, 'a')
}

/** The vertical line and label for the user's time. */
export function Marker({ sc, hall, label }: { sc: Scales; hall: number; label: string }) {
  const x = sc.x(hall + 0.5)
  const end = hall > DAY * 0.8
  return (
    <>
      <line className="you" x1={x} x2={x} y1={M.t} y2={H - M.b} />
      <text
        className="you-label"
        x={end ? x - 5 : x + 5}
        y={M.t + 11}
        textAnchor={end ? 'end' : 'start'}
      >
        {label}
      </text>
    </>
  )
}

export interface ChartCursor {
  /** Top of the value axis; the pointer's scale needs it. */
  ymax: number
  /** Minutes one arrow key press, and the bar under the pointer, cover. */
  slot: number
  /** The minute the readout shows when the pointer is away (the user's own time). */
  defaultMin: number
  /** The readout sentence for a minute; `isDefault` is true for the user's own time. */
  readout: (minute: number, isDefault: boolean) => string
  readoutId: string
}

/**
 * One chart block: heading, the SVG, a key, the readout under it and a plain-language summary. The three
 * charts of the page differ only in `plot` (what is drawn inside the SVG), the cursor and the text.
 * With a `cursor`, pointing at the chart or using the arrow keys (Shift for an hour) shows the numbers
 * for that time in the readout. Escape or leaving the chart goes back to the user's own time.
 * `plot` is null when there is nothing to draw (the summary still shows).
 */
export function Chart({
  id,
  blockId,
  titleId,
  title,
  descId,
  desc,
  heading,
  keys,
  summaryId,
  summary,
  plot,
  cursor,
}: {
  /** Id of the chart's host element, such as "chart1". */
  id: string
  blockId?: string
  titleId: string
  title: string
  descId: string
  desc: string
  heading: React.ReactNode
  keys: { cls: string; label: string }[]
  summaryId: string
  /** One paragraph, or one bullet per sentence. */
  summary: string | string[]
  plot: ((w: number) => React.ReactNode) | null
  cursor?: ChartCursor
}) {
  const [hostRef, box] = useBox<HTMLDivElement>()
  const [cur, setCur] = useState<number | null>(null)
  const w = Math.max(280, box.w)
  const sc = cursor ? makeScales(w, cursor.ymax) : null

  function show(m: number | null) {
    setCur(m)
  }
  function fromEvent(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return sc ? sc.toMin(e.clientX - r.left) : 0
  }
  let cursorRect: React.ReactNode = null
  if (cursor && sc) {
    const s = cur == null ? 0 : Math.floor(cur / cursor.slot) * cursor.slot
    const x1 = sc.x(s)
    const x2 = sc.x(s + cursor.slot)
    cursorRect = (
      <rect
        className="cursor"
        y={M.t}
        height={sc.ih}
        x={x1}
        width={Math.max(2, x2 - x1)}
        visibility={cur == null ? 'hidden' : 'visible'}
      />
    )
  }
  const interaction = cursor
    ? {
        onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => show(fromEvent(e)),
        onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
          if (e.pointerType === 'mouse' || e.buttons) show(fromEvent(e))
        },
        onPointerLeave: (e: React.PointerEvent<SVGSVGElement>) => {
          if (e.pointerType === 'mouse') show(null)
        },
        onKeyDown: (e: React.KeyboardEvent<SVGSVGElement>) => {
          const step = e.shiftKey ? 60 : cursor.slot
          const base = cur == null ? cursor.defaultMin : cur
          if (e.key === 'ArrowRight') {
            show(wrap(base + step))
            e.preventDefault()
          } else if (e.key === 'ArrowLeft') {
            show(wrap(base - step))
            e.preventDefault()
          } else if (e.key === 'Escape') show(null)
        },
        onBlur: () => show(null),
      }
    : {}

  return (
    <div className="chart-block" id={blockId}>
      <h3 className="h-small">{heading}</h3>
      <div className="chart" id={id} ref={hostRef}>
        {plot && box.w > 0 && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={w}
            height={H}
            viewBox={`0 0 ${w} ${H}`}
            role="img"
            tabIndex={0}
            aria-labelledby={`${titleId} ${descId}`}
            focusable="true"
            // A click focuses the chart without a focus ring; the arrow keys still get one (see globals.css).
            onPointerDownCapture={(e) => e.currentTarget.setAttribute('data-pointer', '')}
            onKeyDownCapture={(e) => e.currentTarget.removeAttribute('data-pointer')}
            {...interaction}
          >
            <title id={titleId}>{title}</title>
            <desc id={descId}>{desc}</desc>
            {plot(w)}
            {cursorRect}
          </svg>
        )}
      </div>
      <ul className="map-key plain chart-key" aria-label="Chart key">
        {keys.map((k) => (
          <li key={k.cls}>
            <span className={'sw ' + k.cls} />
            {k.label}
          </li>
        ))}
      </ul>
      {cursor && (
        <p className="readout" id={cursor.readoutId} aria-live="polite">
          <Rich
            text={
              cur == null ? cursor.readout(cursor.defaultMin, true) : cursor.readout(cur, false)
            }
          />
        </p>
      )}
      {Array.isArray(summary) ? (
        <ul className="chart-summary why plain" id={summaryId}>
          {summary.map((l, i) => (
            <li key={i}>
              <Rich text={l} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="chart-summary" id={summaryId}>
          <Rich text={summary} />
        </p>
      )}
    </div>
  )
}
