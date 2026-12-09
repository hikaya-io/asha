import type { AirportModelConfig, AshaData, AshaDataFile, DataDay, Flight } from '@/types'
import { DAY } from './constants'
import type { DaySummary } from './types'
import { wrap } from './time'

/**
 * Unpacks the compact flights of a data file into one object per flight. `days[i].arrivals` is how many flights
 * belong to day i, in order; "m" is the minutes since the previous flight of that day, so a running sum mod 1440 gives
 * the minute of the day.
 */
export function expandFlights(file: AshaDataFile): Flight[] {
  const T = file.tables
  const F = file.flights
  const tp = file.templates
  const out: Flight[] = new Array(F.t.length)
  let i = 0
  file.days.forEach((d) => {
    let prev = 0
    for (let k = 0; k < d.arrivals; k++, i++) {
      prev = (prev + F.m[i]) % 1440
      const t = tp[F.t[i]]
      const o = T.origin[t[1]]
      const ty = T.type[t[2]]
      out[i] = {
        day: d.date,
        min: prev,
        cs: t[0],
        origin: o[0],
        country: o[1],
        type: ty[0],
        wide: ty[1] === 1,
        seats: t[3],
        cls: T.cls[t[4]],
        conf: T.conf[t[5]],
        note: T.note[t[6]],
      }
    }
  })
  return out
}

/** The data file with its flights expanded. */
export function expandData(file: AshaDataFile): AshaData {
  return { ...file, flights: expandFlights(file) }
}

/** An international flight with seats, the only kind that queues at immigration. */
export function isInternational(f: Pick<Flight, 'cls' | 'seats'>): boolean {
  return f.cls === 'international' && f.seats > 0
}

/** Minutes from landing to the hall: wide bodies park further out. */
export function walkMin(cfg: Pick<AirportModelConfig, 'taxiWalkMin'>, wide: boolean): number {
  return wide ? cfg.taxiWalkMin.wide : cfg.taxiWalkMin.narrow
}

/**
 * True for each minute of the day that falls inside one of the day's data gaps, and for `after` more minutes past
 * each gap's end.
 */
export function gapMask(day: Pick<DataDay, 'gaps'>, after?: number): boolean[] {
  const mask: boolean[] = new Array(DAY).fill(false)
  ;(day.gaps || []).forEach((g) => {
    for (let m = g[0]; m < g[1] + (after || 0); m++) mask[wrap(m)] = true
  })
  return mask
}

/**
 * Values at minute m from the days whose mask is clear there. Missing data is left out, never filled in. Only when no
 * day has data at m (a very short window) are all days used, so the curves stay continuous.
 */
export function valuesAt(series: number[][], masks: boolean[][], m: number): number[] {
  const v: number[] = []
  series.forEach((s, i) => {
    if (!masks[i][m]) v.push(s[m])
  })
  return v.length ? v : series.map((s) => s[m])
}

/** The flights ordered by day, then minute. Returns a new array. */
export function sortedFlights(flights: Flight[]): Flight[] {
  return (flights || []).slice().sort((a, b) => {
    const da = String(a.day || '')
    const db = String(b.day || '')
    return da < db ? -1 : da > db ? 1 : (a.min || 0) - (b.min || 0)
  })
}

/** International flights and seats per day. */
export function buildDaySummary(flights: Flight[]): Record<string, DaySummary> {
  const by: Record<string, DaySummary> = {}
  ;(flights || []).forEach((f) => {
    const o = by[f.day] || (by[f.day] = { flights: 0, seats: 0 })
    if (f.cls === 'international') {
      o.flights++
      o.seats += +f.seats || 0
    }
  })
  return by
}
