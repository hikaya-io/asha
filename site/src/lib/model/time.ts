import { DAY, WD } from './constants'
import type { TimeFormat } from './types'

/** Minute of the day for any integer minute, wrapping around midnight (negative values too). */
export function wrap(m: number): number {
  return ((m % DAY) + DAY) % DAY
}

export function pad(n: number): string {
  return (n < 10 ? '0' : '') + n
}

/** True when `min` is within `buf` minutes of `center`, around midnight too. */
export function inWindow(min: number, center: number, buf: number): boolean {
  const d = Math.abs(wrap(min - center + DAY / 2) - DAY / 2)
  return d <= buf
}

/** A minute of the day as "4:05 PM" (format "12") or "16:05" (format "24"). */
export function hhmm(m: number, format: TimeFormat): string {
  m = wrap(Math.round(m))
  const h = Math.floor(m / 60)
  const mi = m % 60
  if (format === '24') return pad(h) + ':' + pad(mi)
  return (h % 12 === 0 ? 12 : h % 12) + ':' + pad(mi) + ' ' + (h < 12 ? 'AM' : 'PM')
}

/** Short form for axis ticks, on whole hours. */
export function hourTick(h: number, format: TimeFormat): string {
  h = h % 24
  return format === '24'
    ? pad(h) + ':00'
    : (h % 12 === 0 ? 12 : h % 12) + ' ' + (h < 12 ? 'AM' : 'PM')
}

/** The minute of the day from "1605" or "16:05" (as the URL hash writes it), or null. */
export function parseTime(s: unknown): number | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(String(s || ''))
  if (!m) return null
  const h = +m[1]
  const mi = +m[2]
  return h < 24 && mi < 60 ? h * 60 + mi : null
}

/** Typed input: "16:05", "4:05 pm", "4pm", "0405", "12am". "24:00" counts as 00:00. Returns minutes or null. */
export function parseTypedTime(s: unknown): number | null {
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?(m)?\.?$/.exec(
    String(s || '')
      .trim()
      .toLowerCase(),
  )
  if (!m || (m[4] && !m[3])) return null
  let h = +m[1]
  const mi = m[2] == null ? 0 : +m[2]
  if (mi > 59) return null
  if (m[3]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[3] === 'p' ? 12 : 0)
  } else if (h === 24 && mi === 0) {
    h = 0
  } else if (h > 23) return null
  return h * 60 + mi
}

/** The URL hash form of a minute, "1605". */
export function hashTime(t: number): string {
  return pad(Math.floor(t / 60)) + pad(t % 60)
}

/** The URL hash for a page state: `#t=1605&d=2026-12-09&tol=45&buf=30&f=24&w=wed&fl=VN123`. */
export function hashFor(st: {
  t: number
  date: string
  tol: number
  buf: number
  f: TimeFormat
  wd: number
  fl: string
}): string {
  return (
    '#t=' +
    hashTime(st.t) +
    '&d=' +
    st.date +
    '&tol=' +
    st.tol +
    '&buf=' +
    st.buf +
    '&f=' +
    st.f +
    '&w=' +
    WD[st.wd] +
    (st.fl ? '&fl=' + st.fl : '')
  )
}

/** Local clock time of a flight, always 24 hour as "16:05"; empty when it has no minute. */
export function localTime(f: { min?: number }): string {
  return typeof f.min === 'number' ? pad(Math.floor(f.min / 60)) + ':' + pad(f.min % 60) : ''
}
