import type { AirportModelConfig, HolidayRule } from '@/types'
import { parseDate } from './dates'
import type { Holiday } from './types'

/*
 * The airport's model.holidays lists peaks. A rule is either fixed ("from" and "to" as MM-DD) or lunar (the Lunar New
 * Year, with daysBefore and daysAfter around it). Lunar dates come from the runtime's Chinese calendar, so Tet moves
 * every year without anyone editing this file.
 */
const DAY_MS = 86400000
let lunarFmt: Intl.DateTimeFormat | null = null
const tetCache: Record<number, number | null> = {}

/** First day of the Chinese lunar year in calendar year y as UTC milliseconds, or null if there is no Chinese calendar. */
export function lunarNewYear(y: number): number | null {
  if (y in tetCache) return tetCache[y]
  let found: number | null = null
  try {
    lunarFmt =
      lunarFmt ||
      new Intl.DateTimeFormat('en-u-ca-chinese-nu-latn', {
        month: 'numeric',
        day: 'numeric',
        timeZone: 'UTC',
      })
    for (let d = Date.UTC(y, 0, 15, 12); d < Date.UTC(y, 2, 1) && found == null; d += DAY_MS) {
      const p: Record<string, string> = {}
      lunarFmt.formatToParts(new Date(d)).forEach((x) => {
        p[x.type] = x.value
      })
      if (p.month === '1' && p.day === '1') found = d - 12 * 3600000
    }
  } catch {
    found = null
  }
  tetCache[y] = found
  return found
}

/** The window of one rule that ends on or after ms and starts earliest, as { start, end, anchor } in UTC ms, or null. */
export function ruleWindow(
  rule: HolidayRule,
  ms: number,
): { start: number; end: number; anchor: number | null } | null {
  const y = new Date(ms).getUTCFullYear()
  let best: { start: number; end: number; anchor: number | null } | null = null
  for (let yy = y - 1; yy <= y + 1; yy++) {
    let w: { start: number; end: number; anchor: number | null } | null = null
    if (rule.lunar) {
      const t = lunarNewYear(yy)
      if (t != null)
        w = {
          start: t - (rule.daysBefore || 0) * DAY_MS,
          end: t + (rule.daysAfter || 0) * DAY_MS,
          anchor: t,
        }
    } else if (rule.from && rule.to) {
      const f = rule.from.split('-')
      const e = rule.to.split('-')
      const endY = rule.to < rule.from ? yy + 1 : yy
      w = {
        start: Date.UTC(yy, +f[0] - 1, +f[1]),
        end: Date.UTC(endY, +e[0] - 1, +e[1]),
        anchor: null,
      }
    }
    if (w && w.end >= ms && (!best || w.start < best.start)) best = w
  }
  return best
}

/** The holiday peak that the date falls in, as { name, start, end, anchor }, or null. */
export function holidayFor(
  cfg: Pick<AirportModelConfig, 'holidays'>,
  date: string,
): Holiday | null {
  const ms = parseDate(date)
  let hit: Holiday | null = null
  if (ms == null) return null
  ;(cfg.holidays || []).forEach((r) => {
    const w = ruleWindow(r, ms)
    if (!hit && w && w.start <= ms)
      hit = { name: r.name, start: w.start, end: w.end, anchor: w.anchor }
  })
  return hit
}
