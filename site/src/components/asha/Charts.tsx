'use client'
import { useMemo } from 'react'
import { DAY, nf, quantile, mean, round10, wrap } from '@/lib/model'
import type { FlightEntry, Model } from '@/lib/model'
import { Axes, Chart, H, M, Marker, WindowBand, makeScales, niceMax } from './Chart'
import { B } from './Rich'
import { Tip } from './Tip'
import { walkText } from './text'
import type { Asha } from './useAsha'

/** Quiet and busy day at a slot: the 10th and 90th percentile of the days with data, so one odd day does not pin a dot to the floor or ceiling. */
function slotSpread(vals: number[][], imp: boolean[][], s: number) {
  const known: number[] = []
  vals.forEach((v, d) => {
    if (!imp[s][d]) known.push(v[s])
  })
  return known.length ? { lo: quantile(known, 0.1), hi: quantile(known, 0.9) } : null
}

const SLOTS = 96
const PER = 15

/** Passengers per 15 minutes over the days of the model: the bars, the day marks and the scale. */
function arrivalStats(model: Model) {
  const dayVals = model.arrivals.map((a) => {
    const v: number[] = []
    for (let s = 0; s < SLOTS; s++) {
      let t = 0
      for (let i = 0; i < PER; i++) t += a[s * PER + i]
      v.push(t)
    }
    return v
  })
  // A day with a gap anywhere in a 15-minute slot is left out of that slot's bar and dots (dayImp[slot][day]).
  const meanVals: number[] = []
  const dayImp: boolean[][] = []
  const slotDays: number[] = []
  for (let s = 0; s < SLOTS; s++) {
    const flags = model.masks.map((mk) => {
      for (let i = 0; i < PER; i++) if (mk[s * PER + i]) return true
      return false
    })
    dayImp.push(flags)
    const known = dayVals.filter((_v, di) => !flags[di]).map((v) => v[s])
    slotDays.push(known.length)
    meanVals.push(mean(known.length ? known : dayVals.map((v) => v[s])))
  }
  const spreads = meanVals.map((_v, s) => slotSpread(dayVals, dayImp, s))
  // Scale to the bars and to the busy-day dots, so no dot is drawn clipped at the top edge.
  let dotCap = 0
  spreads.forEach((sp) => {
    if (sp && sp.hi > dotCap) dotCap = sp.hi
  })
  const ymax = niceMax(Math.max(Math.max(...meanVals) * 1.1, dotCap) * 1.05)
  let peak = 0
  meanVals.forEach((v, i) => {
    if (v > meanVals[peak]) peak = i
  })
  return {
    meanVals,
    slotDays,
    spreads,
    ymax,
    peak,
    anyLeftOut: slotDays.some((n) => n < model.days.length),
  }
}

/** How many passengers reach immigration, by time of day. */
function ArrivalsChart({ a }: { a: Asha }) {
  const { model, ev, st, tm } = a
  const nDays = model.days.length
  const stats = useMemo(() => arrivalStats(model), [model])
  const { meanVals, slotDays, spreads, ymax, peak, anyLeftOut } = stats
  const yourSlot = Math.floor(ev.hall / PER)
  const desc =
    'Bar chart over 24 hours starting at ' +
    tm(0) +
    '. Busiest 15 minutes are ' +
    tm(peak * PER) +
    ' to ' +
    tm((peak + 1) * PER) +
    ' with about ' +
    nf(round10(meanVals[peak])) +
    ' passengers. At your time, ' +
    tm(yourSlot * PER) +
    ', the average is about ' +
    nf(round10(meanVals[yourSlot])) +
    '.'
  // The visible summary gives the key values in bold; the chart's own description (desc) keeps the full detail for screen readers.
  const yours = meanVals[yourSlot]
  const share = meanVals[peak] ? Math.round((yours / meanVals[peak]) * 100) : 0
  let summary =
    'In the 15 minutes from ' +
    B(tm(yourSlot * PER)) +
    ', about ' +
    B(nf(round10(yours)) + ' passengers') +
    ' arrive, ' +
    (yourSlot === peak
      ? 'the busiest time of day.'
      : B(share + ' percent') + ' of the busiest time.') +
    ' The busiest 15 minutes are ' +
    B(tm(peak * PER) + ' to ' + tm((peak + 1) * PER)) +
    ', with about ' +
    B(nf(round10(meanVals[peak])) + ' passengers') +
    '.'
  if (ev.buf > 0) summary += ' The shaded band is your ' + ev.buf + ' minute early/late window.'
  if (anyLeftOut)
    summary +=
      ' Where the tracker missed part of a day, that day is left out of the average at those times.'

  function readout(m: number, isDefault: boolean) {
    const s = Math.floor(m / PER)
    const sp = spreads[s]
    return (
      B((isDefault ? 'Your time, ' : '') + tm(s * PER) + ' to ' + tm((s + 1) * PER)) +
      ': about ' +
      nf(round10(meanVals[s])) +
      ' passengers on average over ' +
      (slotDays[s] && slotDays[s] < nDays ? slotDays[s] + ' of the last ' : 'the last ') +
      nDays +
      ' day' +
      (nDays === 1 ? '' : 's') +
      (sp && nDays > 1
        ? ', from ' +
          nf(round10(sp.lo)) +
          ' on a quiet day to ' +
          nf(round10(sp.hi)) +
          ' on a busy one.'
        : '.')
    )
  }

  return (
    <Chart
      id="chart1"
      titleId="c1t"
      title="Passengers arriving at immigration by time of day"
      descId="c1d"
      desc={desc}
      heading={
        <>
          <span id="c1-title">How many passengers reach immigration, by time of day</span>{' '}
          <Tip id="c1" about="this chart">
            Each bar is the number of passengers reaching immigration in 15 minutes, averaged over
            the last {nDays} days. The two dots above and below each bar are a quiet and a busy day
            at that time (the 10th and 90th percentile of the days). When the tracker missed flights
            on a day, that day is left out of the bar for those hours.
          </Tip>
        </>
      }
      keys={[
        { cls: 'sw-bar', label: 'average of the last ' + nDays + ' days' },
        { cls: 'sw-dot', label: 'quiet and busy day (10th and 90th percentile)' },
        { cls: 'sw-you', label: 'your landing' },
      ]}
      summaryId="summary1"
      summary={summary}
      cursor={{ ymax, slot: PER, defaultMin: ev.hall, readout, readoutId: 'readout1' }}
      plot={(w) => {
        const sc = makeScales(w, ymax)
        const bw = Math.max(1, sc.iw / SLOTS - 1)
        return (
          <>
            <Axes sc={sc} ymax={ymax} yTitle="Passengers per 15 min" w={w} format={st.f} />
            <WindowBand sc={sc} hall={ev.hall} buf={ev.buf} />
            {meanVals.map((v, k) => {
              const y = sc.y(v)
              return (
                <rect
                  key={k}
                  className="bar"
                  x={sc.x(k * PER) + 0.5}
                  y={y}
                  width={bw}
                  height={Math.max(0, H - M.b - y)}
                />
              )
            })}
            {/* Day marks: a quiet and a busy day (10th and 90th percentile) at each time, skipping days with missing data there. */}
            {nDays > 1 &&
              spreads.map((sp, k) => {
                if (!sp) return null
                const cx = sc.x(k * PER) + bw / 2 + 0.5
                return (
                  <g key={k}>
                    <circle className="dot" cx={cx} cy={sc.y(sp.lo)} r={2} />
                    {sp.hi !== sp.lo && <circle className="dot" cx={cx} cy={sc.y(sp.hi)} r={2} />}
                  </g>
                )
              })}
            <Marker sc={sc} hall={ev.hall} label={'You: lands ' + tm(ev.t)} />
          </>
        )
      }}
    />
  )
}

/** How long the wait is, by the time you reach immigration. */
function WaitChart({ a }: { a: Asha }) {
  const { model, ev, st, cfg, tm } = a
  const med = model.p50Mid
  const lo = model.p10Mid
  const hi = model.p90Mid
  const nDays = model.days.length
  const maxMed = Math.max(...med)
  const maxHi = Math.max(...hi)
  const ymax = niceMax(Math.max(maxMed * 1.2, st.tol * 2, Math.min(maxHi, st.tol * 4)) * 1.05)
  const clip = (v: number) => Math.min(v, ymax)
  const clipped = maxHi > ymax
  let peak = 0
  med.forEach((v, i) => {
    if (v > med[peak]) peak = i
  })
  let over = 0
  med.forEach((v) => {
    if (v >= st.tol) over++
  })
  const desc =
    'Line chart of the median wait over 24 hours starting at ' +
    tm(0) +
    ', across the last ' +
    nDays +
    ' days. The median peaks at about ' +
    Math.round(med[peak]) +
    ' minutes around ' +
    tm(peak) +
    ', with 8 days in 10 between ' +
    Math.round(lo[peak]) +
    ' and ' +
    Math.round(hi[peak]) +
    '. The median is at or above your ' +
    st.tol +
    ' minute max wait for people reaching immigration during ' +
    Math.round(over / 6) / 10 +
    ' hours of the day. At your time the median is ' +
    Math.round(ev.est) +
    ' minutes.'

  // Stretches of the day (by time reaching immigration) when the median wait is at or over the max wait, rounded to 5 minutes.
  const runs: [number, number][] = []
  let first = -1
  for (let k = 0; k < DAY; k++) {
    const hot = med[k] >= st.tol
    if (hot && first < 0) first = k
    if (!hot && first >= 0) {
      runs.push([first, k])
      first = -1
    }
  }
  if (first >= 0) runs.push([first, DAY])
  if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === DAY) {
    runs[0][0] = (runs.pop() as [number, number])[0] - DAY
  }
  // Stretches less than 15 minutes apart read as one.
  for (let q = runs.length - 1; q > 0; q--) {
    if (runs[q][0] - runs[q - 1][1] < 15) {
      runs[q - 1][1] = runs[q][1]
      runs.splice(q, 1)
    }
  }
  const r5 = (m: number) => Math.round(m / 5) * 5
  let longText: string
  if (!runs.length) longText = 'It stays under your max wait all day.'
  else if (over >= DAY) longText = 'It is at or over your max wait all day.'
  else if (runs.length <= 3)
    longText =
      'It is at or over your max wait ' +
      runs.map((r) => B('from ' + tm(r5(r[0])) + ' to ' + tm(r5(r[1])))).join(' and ') +
      '.'
  else
    longText =
      'It is at or over your max wait in ' +
      runs.length +
      ' stretches, ' +
      B(Math.round(over / 6) / 10 + ' hours') +
      ' in total.'
  const summary =
    'You reach immigration at about ' +
    B(tm(ev.hall)) +
    ' (' +
    walkText(ev, cfg, tm) +
    '). The median wait is ' +
    B(Math.round(ev.est) + ' minutes') +
    ', ' +
    (ev.est >= st.tol ? 'at or over' : 'under') +
    ' your ' +
    st.tol +
    ' minute max wait. ' +
    longText +
    ' The longest is about ' +
    B(Math.round(med[peak]) + ' minutes') +
    ', for people reaching immigration at ' +
    B(tm(peak)) +
    '. The shaded band is the middle 80 percent of days, ' +
    B(Math.round(lo[ev.hall]) + ' to ' + Math.round(hi[ev.hall]) + ' min') +
    ' at your time. Based on ' +
    nDays +
    ' day' +
    (nDays === 1 ? '' : 's') +
    '.' +
    (clipped ? ' The band is cut off at ' + ymax + ' minutes.' : '')
  function readout(m: number, isDefault: boolean) {
    return (
      B((isDefault ? 'Your time, reaching the hall at ' : '') + tm(m)) +
      ': median wait ' +
      Math.round(med[m]) +
      ' min, and the middle 80 percent of days waited ' +
      Math.round(lo[m]) +
      ' to ' +
      Math.round(hi[m]) +
      ' min (about ' +
      Math.round(model.meanOpen[m]) +
      ' booths open).'
    )
  }

  return (
    <Chart
      id="chart2"
      titleId="c2t"
      title="Immigration wait by landing time"
      descId="c2d"
      desc={desc}
      heading={
        <>
          <span id="c2-title">How long the wait is, by the time you reach immigration</span>{' '}
          <Tip id="c2" about="this chart">
            The line is the median wait if you land at that time, across the recent days of data.
            The shaded band is the middle 80 percent of those days. It does not include the chance
            that immigration clears more or fewer passengers an hour than assumed. The dashed line
            is your max wait.
          </Tip>
        </>
      }
      keys={[
        { cls: 'sw-mid', label: 'median wait' },
        { cls: 'sw-band', label: 'middle 80 percent of days' },
        { cls: 'sw-tol', label: 'your max wait' },
        { cls: 'sw-you', label: 'your landing' },
      ]}
      summaryId="summary2"
      summary={summary}
      cursor={{ ymax, slot: 1, defaultMin: ev.hall, readout, readoutId: 'readout2' }}
      plot={(w) => {
        const sc = makeScales(w, ymax)
        const top: string[] = []
        const bottom: string[] = []
        const line: string[] = []
        for (let m = 0; m < DAY; m += 5) {
          top.push(sc.x(m) + ',' + sc.y(clip(hi[m])))
          bottom.unshift(sc.x(m) + ',' + sc.y(clip(lo[m])))
          line.push(sc.x(m) + ',' + sc.y(med[m]))
        }
        const ty = sc.y(st.tol)
        return (
          <>
            <Axes sc={sc} ymax={ymax} yTitle="Wait (minutes)" w={w} format={st.f} />
            <WindowBand sc={sc} hall={ev.hall} buf={ev.buf} />
            <polygon className="band" points={top.join(' ') + ' ' + bottom.join(' ')} />
            <line className="tol" x1={M.l} x2={w - M.r} y1={ty} y2={ty} />
            <text className="tol-label" x={w - M.r - 4} y={ty - 5} textAnchor="end">
              Your max wait: {st.tol} min
            </text>
            <polyline className="mid" points={line.join(' ')} />
            <Marker sc={sc} hall={ev.hall} label={'You: lands ' + tm(ev.t)} />
            <circle className="you-dot" cx={sc.x(ev.hall + 0.5)} cy={sc.y(clip(ev.est))} r={4.5} />
          </>
        )
      }}
    />
  )
}

/**
 * How early or late the chosen flight has landed, one dot per day in the data, against its usual (median) landing time.
 * The data has no schedule, so "early" and "late" mean earlier or later than the flight usually lands.
 */
function SpreadChart({ a, entry }: { a: Asha; entry: FlightEntry }) {
  const { data, tm } = a
  const e = entry
  const n = data.days.length
  const heading = (
    <>
      <span id="c3-title">How early or late {e.no} lands</span>{' '}
      <Tip id="c3" about="this chart">
        Each bar counts the days the flight landed within a 10 minute stretch of its usual landing
        time, the middle of its landings in the data. Bars left of the line are earlier than usual,
        bars right of it are later. The data has no schedule, so early and late mean earlier or
        later than it usually lands.
      </Tip>
    </>
  )
  const keys = [
    { cls: 'sw-bar', label: 'days it landed in that 10 minute stretch' },
    { cls: 'sw-mid', label: 'usual landing time' },
  ]
  if (e.landings.length < 2) {
    return (
      <Chart
        id="chart3"
        blockId="chart3-block"
        titleId="c3t"
        title=""
        descId="c3d"
        desc=""
        heading={heading}
        keys={keys}
        summaryId="summary3"
        summary={
          e.no + ' landed once in the last ' + n + ' days, so there is nothing to compare it with.'
        }
        plot={null}
      />
    )
  }
  const devs = e.landings.map((l) => ({ day: l.day, d: wrap(l.min - e.usual + DAY / 2) - DAY / 2 }))
  const worst = devs.reduce((m, x) => Math.max(m, Math.abs(x.d)), 0)
  // Ten-minute bins, the middle one centered on the usual time (-5 to +5 minutes).
  const BIN = 10
  const kmax = Math.max(2, Math.ceil(worst / BIN))
  const half = kmax * BIN + BIN / 2
  const counts: number[] = Array(2 * kmax + 1).fill(0)
  devs.forEach((x) => {
    counts[Math.max(0, Math.min(2 * kmax, Math.round(x.d / BIN) + kmax))]++
  })
  const cmax = Math.max(2, ...counts)
  const binLabel = (k: number) =>
    k === 0
      ? 'within 5 min of usual'
      : Math.abs(k) * BIN -
        5 +
        ' to ' +
        (Math.abs(k) * BIN + 5) +
        ' min ' +
        (k < 0 ? 'early' : 'late')
  const early = devs.filter((x) => x.d < -5).length
  const late = devs.filter((x) => x.d > 5).length
  const onTime = devs.length - early - late
  const avgAbs = devs.reduce((t, x) => t + Math.abs(x.d), 0) / devs.length
  const desc =
    e.no +
    ' landed ' +
    devs.length +
    ' times in the last ' +
    n +
    ' days. ' +
    early +
    ' earlier than usual by more than 5 minutes, ' +
    onTime +
    ' within 5 minutes, ' +
    late +
    ' later by more than 5 minutes. The biggest gap from the usual time is ' +
    Math.round(worst) +
    ' minutes.'
  const summary =
    'Usually lands ' +
    B(tm(e.usual)) +
    '. Over ' +
    B(devs.length + ' landings') +
    ': ' +
    B(early + ' early') +
    ', ' +
    B(onTime + ' within 5 minutes') +
    ', ' +
    B(late + ' late') +
    '. On average it lands ' +
    B(Math.round(avgAbs) + ' minutes') +
    ' from its usual time, and at most ' +
    B(Math.round(worst) + ' minutes') +
    '.'
  return (
    <Chart
      id="chart3"
      blockId="chart3-block"
      titleId="c3t"
      title={e.no + ' landings by minutes early or late'}
      descId="c3d"
      desc={desc}
      heading={heading}
      keys={keys}
      summaryId="summary3"
      summary={summary}
      plot={(w) => {
        const iwid = w - M.l - M.r
        const ih = H - M.t - M.b
        const X = (v: number) => M.l + ((v + half) / (2 * half)) * iwid
        const Y = (c: number) => M.t + ih - (c / cmax) * ih
        const ticks = [0, Math.ceil(cmax / 2), cmax].filter((v, k, arr) => arr.indexOf(v) === k)
        return (
          <>
            {ticks.map((v) => (
              <g key={v}>
                <line className="grid" x1={M.l} x2={w - M.r} y1={Y(v)} y2={Y(v)} />
                <text className="tick" x={M.l - 6} y={Y(v) + 4} textAnchor="end">
                  {v}
                </text>
              </g>
            ))}
            {counts.map((c, k) => {
              if (!c) return null
              const lo = (k - kmax) * BIN - BIN / 2
              return (
                <rect
                  key={k}
                  className="bar"
                  x={X(lo) + 0.5}
                  y={Y(c)}
                  width={Math.max(1, X(lo + BIN) - X(lo) - 1)}
                  height={H - M.b - Y(c)}
                >
                  <title>{binLabel(k - kmax) + ': ' + c + (c === 1 ? ' day' : ' days')}</title>
                </rect>
              )
            })}
            <line className="mid" x1={X(0)} x2={X(0)} y1={M.t} y2={H - M.b} />
            {[-half, -half / 2, 0, half / 2, half].map((v) => (
              <text
                key={v}
                className="tick"
                x={X(v)}
                y={H - M.b + 18}
                textAnchor={v === -half ? 'start' : v === half ? 'end' : 'middle'}
              >
                {(v > 0 ? '+' : '') + Math.round(v)}
              </text>
            ))}
            <text className="axis-title" x={M.l + iwid / 2} y={H - 6} textAnchor="middle">
              Minutes early (-) or late (+) against its usual landing time
            </text>
            <text
              className="axis-title"
              transform={`translate(12 ${M.t + ih / 2}) rotate(-90)`}
              textAnchor="middle"
            >
              Days
            </text>
          </>
        )
      }}
    />
  )
}
/** The charts section: arrivals by time of day, wait by time, and the chosen flight's spread. */
export function Charts({ a }: { a: Asha }) {
  const entry = a.st.fl ? a.idx[a.st.fl] : undefined
  return (
    <section id="charts" className="block" aria-labelledby="charts-title">
      <h2 id="charts-title" className="h-medium">
        Charts
      </h2>
      <ArrivalsChart a={a} />
      <WaitChart a={a} />
      {entry && <SpreadChart a={a} entry={entry} />}
    </section>
  )
}
