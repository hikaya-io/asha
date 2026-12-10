import type { AshaData, Flight } from '@/types'
import { BUFS, DAY } from './constants'
import { isInternational, sortedFlights } from './days'
import type { FlightEntry, FlightIndex } from './types'
import { wrap } from './time'

/** Callsigns use the airline's ICAO prefix (VJC821); people know the IATA flight number (VJ821). */
export function flightNo(cs: string, airlines: Record<string, string> = {}): string {
  const pre = String(cs).slice(0, 3)
  const num = String(cs).slice(3)
  const al = airlines[pre]
  return al && /^[0-9]+[A-Z]?$/.test(num) ? al + num.replace(/^0+(?=\d)/, '') : String(cs)
}

/** A typed flight number as the index spells it: upper case, no spaces or dashes, no leading zeros in the number. */
export function normFlight(s: unknown): string {
  const t = String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  const m = /^([A-Z0-9]{2}[A-Z]?)0*([0-9]+[A-Z]?)$/.exec(t)
  return m ? m[1] + m[2] : t
}

const indexCache = new WeakMap<Flight[], FlightIndex>()

/** International flights by callsign: when each landed, its usual time and how much that varies. Cached per data set. */
export function flightIndex(data: Pick<AshaData, 'flights' | 'airlines'>): FlightIndex {
  const cached = indexCache.get(data.flights)
  if (cached) return cached
  const idx: FlightIndex = {}
  sortedFlights(data.flights).forEach((f) => {
    if (!isInternational(f) || !f.cs) return
    const e =
      idx[f.cs] ||
      (idx[f.cs] = {
        cs: f.cs,
        no: flightNo(f.cs, data.airlines),
        origin: f.origin,
        type: f.type,
        wide: f.wide,
        landings: [],
        usual: 0,
        spread: 0,
      })
    e.landings.push({ day: f.day, min: f.min, wide: f.wide })
  })
  Object.keys(idx).forEach((k) => {
    const e = idx[k]
    const first = e.landings[0].min
    // Unwrap around the first landing so 23:55 and 00:05 count as 10 minutes apart.
    const ms = e.landings
      .map((l) => first + (wrap(l.min - first + DAY / 2) - DAY / 2))
      .sort((a, b) => a - b)
    const med = ms[Math.floor((ms.length - 1) / 2)]
    e.usual = wrap(med)
    e.spread = ms.reduce((m, x) => Math.max(m, Math.abs(x - med)), 0)
  })
  indexCache.set(data.flights, idx)
  return idx
}

/** The entry for a typed callsign or flight number (VJC821 or VJ 821), or null. */
export function findFlight(idx: FlightIndex, text: unknown): FlightEntry | null {
  const q = normFlight(text)
  if (!q) return null
  if (idx[q]) return idx[q]
  for (const k in idx) if (normFlight(idx[k].no) === q) return idx[k]
  return null
}

/** The airport's name for a code, or "" when unknown. `airports` is the data file's airports table. */
export function airportName(airports: AshaData['airports'] | undefined, code: string): string {
  const a = (airports || {})[code]
  return a ? a[3] || a[2] : ''
}

/** Minutes between each landing of a flight and time t, negative when it landed earlier. */
export function offsetsFrom(e: Pick<FlightEntry, 'landings'>, t: number): number[] {
  return e.landings.map((l) => wrap(l.min - t + DAY / 2) - DAY / 2)
}

/** How many offsets are within buf minutes. */
export function covered(offs: number[], buf: number): number {
  return offs.filter((d) => Math.abs(d) <= buf).length
}

/** The smallest early/late choice that covers at least 80 percent of the flight's landings, or the largest. */
export function suggestedBuf(e: Pick<FlightEntry, 'landings'>, t: number): number {
  const offs = offsetsFrom(e, t)
  for (let i = 0; i < BUFS.length; i++)
    if (covered(offs, BUFS[i]) >= 0.8 * offs.length) return BUFS[i]
  return BUFS[BUFS.length - 1]
}

/** Why a typed flight is not in the list: a domestic or cargo flight (no immigration), a partial number, or not in the data. */
export function flightMiss(
  raw: string,
  data: AshaData,
  idx: FlightIndex = flightIndex(data),
): string {
  const q = normFlight(raw)
  let other: Flight | null = null
  sortedFlights(data.flights).forEach((f) => {
    if (f.cs && (normFlight(f.cs) === q || normFlight(flightNo(f.cs, data.airlines)) === q))
      other = f
  })
  if (other) {
    const o: Flight = other
    const no = flightNo(o.cs, data.airlines)
    if (o.cls === 'domestic')
      return no + ' is a domestic flight, so its passengers do not go through immigration.'
    if (o.cls === 'cargo') return no + ' is a cargo flight, so it carries no passengers.'
    return no + ' is in the data, but its route could not be confirmed as international.'
  }
  const starts = Object.keys(idx).filter(
    (k) => normFlight(idx[k].no).indexOf(q) === 0 || k.indexOf(q) === 0,
  )
  if (q && starts.length) {
    return (
      starts.length +
      ' international flight' +
      (starts.length === 1 ? '' : 's') +
      ' start with \u201c' +
      raw +
      '\u201d. Pick one from the list.'
    )
  }
  return (
    '\u201c' +
    raw +
    '\u201d did not land at ' +
    data.home +
    ' in the last ' +
    data.days.length +
    ' days of data. Set the landing time below.'
  )
}
