import type { Flight } from '@/types'
import { WD_NAMES } from './constants'
import { weekdayOf } from './dates'
import { sortedFlights } from './days'
import { flightNo } from './flights'
import { localTime } from './time'
/** Rows per page of the flights table. */
export const PAGE_SIZE = 50
/** The flights of one class ("all" or a class name) and weekday ("all" or "0" to "6", Monday first), in date order. */
export function matchingFlights(flights: Flight[], cls: string, wd: string): Flight[] {
  return sortedFlights(flights).filter(
    (f) => (cls === 'all' || f.cls === cls) && (wd === 'all' || String(weekdayOf(f.day)) === wd),
  )
}
/**
 * The flights whose row holds every word of the query, ignoring case. The row is the date, weekday, local time,
 * callsign and flight number (VJC821 and VJ821), origin, country, aircraft, class, confidence and note. An empty
 * query keeps every flight.
 */
export function searchFlights(
  flights: Flight[],
  query: string,
  airlines: Record<string, string> = {},
): Flight[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return flights
  return flights.filter((f) => {
    const text = [
      f.day,
      WD_NAMES[weekdayOf(f.day)],
      localTime(f),
      f.cs,
      f.cs ? flightNo(f.cs, airlines) : '',
      f.origin,
      f.country,
      f.type,
      f.cls,
      f.conf,
      f.note,
    ]
      .join(' ')
      .toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
