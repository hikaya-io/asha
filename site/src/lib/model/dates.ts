import { MONTHS } from './constants'

/** "YYYY-MM-DD" of a UTC millisecond value. */
export function ymd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** UTC milliseconds of a "YYYY-MM-DD" date, or null when it is not a real date. */
export function parseDate(s: unknown): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''))
  if (!m) return null
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3])
  return ymd(ms) === s ? ms : null
}

/** Weekday index of a "YYYY-MM-DD" date, 0 = Monday. Calendar arithmetic only, so no time zone applies. */
export function weekdayOf(date: string): number {
  const p = String(date).split('-')
  return (new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay() + 6) % 7
}

/** Today's date at the airport as "YYYY-MM-DD"; falls back to the UTC date. */
export function todayLocal(timezone?: string, now: Date = new Date()): string {
  try {
    const s = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    if (parseDate(s) != null) return s
  } catch {
    // fall through
  }
  return ymd(now.getTime())
}

/** "Dec 9" from UTC milliseconds. */
export function shortMs(ms: number): string {
  const d = new Date(ms)
  return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate()
}

/** "Dec 9, 2026" from UTC milliseconds. */
export function fullMs(ms: number): string {
  return shortMs(ms) + ', ' + new Date(ms).getUTCFullYear()
}

/** "Wed Dec 9" for a data day. */
export function dayLabel(d: { date: string; weekday?: string }): string {
  const p = d.date.split('-')
  return String(d.weekday || '').slice(0, 3) + ' ' + MONTHS[+p[1] - 1] + ' ' + +p[2]
}

/** "Dec 9" for a data day. */
export function shortDate(d: { date: string }): string {
  const p = d.date.split('-')
  return MONTHS[+p[1] - 1] + ' ' + +p[2]
}
