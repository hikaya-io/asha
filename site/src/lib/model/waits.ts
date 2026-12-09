import type { AirportModelConfig } from '@/types'
import { walkMin } from './days'
import { wrap } from './time'
import type {
  Count,
  Dist,
  KnownWaits,
  Model,
  FlightEntry,
  Speed,
  SpeedKey,
  Summary,
  VerdictResult,
} from './types'

/*
 * Wait statistics (specs/wait-stats). The model keeps one wait curve per day. These functions read the variation
 * between days at one minute instead of averaging first. waits.mid is the assumed capacity; waits.low (slow) and
 * waits.high (fast) are the scenarios.
 */
export const SPEED_KEY: Record<Speed, SpeedKey> = { mid: 'mid', slow: 'low', fast: 'high' }
const SPEEDS = Object.keys(SPEED_KEY) as Speed[]

export function mean(list: number[]): number {
  return list.length ? list.reduce((s, v) => s + v, 0) / list.length : 0
}

/** p-th percentile (0 to 1) of a list, interpolating between neighbours (position (n - 1) * p). NaN for an empty list. */
export function quantile(list: number[], p: number): number {
  const a = list.slice().sort((x, y) => x - y)
  if (!a.length) return NaN
  const i = (a.length - 1) * p
  const f = Math.floor(i)
  const c = Math.ceil(i)
  return a[f] + (a[c] - a[f]) * (i - f)
}

/** Minute a passenger reaches immigration: landing + walk + the middle of the deplaning spread. */
export function hallMin(
  t: number,
  walk: number,
  cfg: Pick<AirportModelConfig, 'deplaneSpreadMin'>,
): number {
  return wrap(t + walk + Math.round(cfg.deplaneSpreadMin / 2))
}

/** Median and 10th and 90th percentile of a list of waits, with how many there are. */
export function summarize(v: number[]): Summary {
  return { n: v.length, median: quantile(v, 0.5), p10: quantile(v, 0.1), p90: quantile(v, 0.9) }
}

/**
 * The wait at hall minute m across the days with data there. When no day has data, all days are used and noData is
 * true (and n is 0).
 */
export function distAt(model: Pick<Model, 'waits' | 'waitMasks'>, m: number, speed: Speed): Dist {
  const series = model.waits[SPEED_KEY[speed]]
  const v: number[] = []
  series.forEach((s, i) => {
    if (!model.waitMasks[i][m]) v.push(s[m])
  })
  const d = summarize(v.length ? v : series.map((s) => s[m])) as Dist
  d.noData = !v.length
  if (d.noData) d.n = 0
  return d
}

/**
 * Share of the time, over days, that the wait at an unknown flight's landing time ran over tol. Each day scores the
 * share of the landing minutes in t +- buf whose hall-minute wait is over tol; minutes inside a gap are left out of
 * that day, and a day with none left is not counted. p is the mean of the scores. x (days with a score of 1) is set
 * only for a window of 0, where p = x / n. over is the median overrun (wait minus tol) among the (day, minute) pairs
 * that ran over, or null when none did. With no usable day anywhere, all days are used (noData).
 */
export function countUnknown(
  model: Pick<Model, 'waits' | 'waitMasks'>,
  speed: Speed,
  t: number,
  walk: number,
  buf: number,
  tol: number,
  cfg: Pick<AirportModelConfig, 'deplaneSpreadMin'>,
): Count {
  const series = model.waits[SPEED_KEY[speed]]
  function run(honorGaps: boolean): Count {
    let days = 0
    let sum = 0
    let x = 0
    const ov: number[] = []
    series.forEach((w, i) => {
      let n = 0
      let over = 0
      for (let L = t - buf; L <= t + buf; L++) {
        const h = hallMin(L, walk, cfg)
        if (honorGaps && model.waitMasks[i][h]) continue
        n++
        if (w[h] > tol) {
          over++
          ov.push(w[h] - tol)
        }
      }
      if (!n) return
      days++
      sum += over / n
      if (over === n) x++
    })
    return {
      n: days,
      p: days ? sum / days : 0,
      x: buf === 0 ? x : null,
      over: ov.length ? quantile(ov, 0.5) : null,
    }
  }
  let r = run(true)
  if (r.n) {
    r.noData = false
    return r
  }
  r = run(false)
  r.noData = true
  return r
}

/**
 * One flight's usable landings: for each day it landed with data at its hall minute, that day's wait at the flight's
 * real minute. Returns { landings, n, values: { mid, slow, fast } } with the waits in landing order.
 */
export function knownWaits(
  model: Pick<Model, 'days' | 'waits' | 'waitMasks'>,
  entry: FlightEntry,
  cfg: Pick<AirportModelConfig, 'taxiWalkMin' | 'deplaneSpreadMin'>,
): KnownWaits {
  const dayIx: Record<string, number> = {}
  const out: KnownWaits = {
    landings: entry.landings.length,
    n: 0,
    values: { mid: [], slow: [], fast: [] },
  }
  model.days.forEach((d, i) => {
    dayIx[d.date] = i
  })
  entry.landings.forEach((l) => {
    const i = dayIx[l.day]
    if (i === undefined) return
    const h = hallMin(l.min, walkMin(cfg, l.wide), cfg)
    if (model.waitMasks[i][h]) return
    out.n++
    SPEEDS.forEach((k) => {
      out.values[k].push(model.waits[SPEED_KEY[k]][i][h])
    })
  })
  return out
}

/** Days over tol among a flight's usable days: { n, x, p, over }, over being the median overrun on those days or null. */
export function countKnown(kw: KnownWaits, speed: Speed, tol: number): Count {
  const v = kw.values[speed]
  let x = 0
  const ov: number[] = []
  v.forEach((w) => {
    if (w > tol) {
      x++
      ov.push(w - tol)
    }
  })
  return {
    n: v.length,
    x,
    p: v.length ? x / v.length : 0,
    over: ov.length ? quantile(ov, 0.5) : null,
  }
}

/**
 * Book, consider or skip (specs/wait-stats, D12). pBook is the share of time (or days) over the max wait plus
 * verdict.marginMin, p the share over the max wait, pSlow the share over the max wait with the slow scenario. The slow
 * scenario can raise skip to consider (byScenario) and never makes book.
 */
export function verdictFrom(
  pBook: number,
  p: number,
  pSlow: number,
  cfg: Pick<AirportModelConfig, 'verdict'>,
): VerdictResult {
  const v = cfg.verdict
  if (pBook >= v.bookShare) return { verdict: 'book', byScenario: false }
  if (p >= v.considerShare) return { verdict: 'consider', byScenario: false }
  if (pSlow >= v.bookShare) return { verdict: 'consider', byScenario: true }
  return { verdict: 'skip', byScenario: false }
}

/** 95 percent Wilson score interval for x of n. */
export function wilson(x: number, n: number): { lo: number; hi: number } {
  if (!n) return { lo: 0, hi: 1 }
  const z = 1.96
  const p = x / n
  const d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) }
}

/** Sum of mean arrivals over the `len` minutes before minute m. */
export function hourBefore(model: Pick<Model, 'meanArr'>, m: number, len: number): number {
  let s = 0
  for (let i = 1; i <= len; i++) s += model.meanArr[wrap(m - i)]
  return s
}
