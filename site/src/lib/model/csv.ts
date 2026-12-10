import type { Flight } from '@/types'
import { WD, WD_NAMES } from './constants'
import { weekdayOf } from './dates'
import { sortedFlights } from './days'
import { localTime } from './time'

/** Maximum rows the page shows; the CSV has all of them. */
export const MAX_ROWS = 500

export const CSV_HEADER = [
  'date',
  'weekday',
  'local_time',
  'flight',
  'from',
  'country',
  'aircraft',
  'seats',
  'class',
  'confidence',
  'note',
]

/** The flights of one class ("all" or a class name) and weekday ("all" or "0" to "6", Monday first), in date order. */
export function matchingFlights(flights: Flight[], cls: string, wd: string): Flight[] {
  return sortedFlights(flights).filter(
    (f) => (cls === 'all' || f.cls === cls) && (wd === 'all' || String(weekdayOf(f.day)) === wd),
  )
}

/** One CSV field: quoted when it holds a comma, quote or line break. */
export function csvCell(v: unknown): string {
  const t = String(v == null ? '' : v)
  return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
}

/** The CSV text: a byte order mark, a header and one CRLF-terminated row per flight. */
export function buildCsv(rows: Flight[]): string {
  const lines = [CSV_HEADER.join(',')]
  rows.forEach((f) => {
    lines.push(
      [
        f.day,
        WD_NAMES[weekdayOf(f.day)],
        localTime(f),
        f.cs,
        f.origin,
        f.country,
        f.type,
        f.seats,
        f.cls,
        f.conf,
        f.note,
      ]
        .map(csvCell)
        .join(','),
    )
  })
  return '\ufeff' + lines.join('\r\n') + '\r\n'
}

/** The download's file name, such as "sgn-flights-international-mon.csv". */
export function csvFileName(airportCode: string, cls: string, wd: string): string {
  return airportCode + '-flights-' + cls + (wd === 'all' ? '' : '-' + WD[+wd]) + '.csv'
}
