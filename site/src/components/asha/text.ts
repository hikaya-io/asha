import { dayText, pctText, shortMs } from '@/lib/model'
import type { Count, Evaluation, Holiday } from '@/lib/model'
import type { AirportModelConfig } from '@/types'
import { plain } from './Rich'
/*
 * Sentences the page builds from the model's numbers. Bold is marked with ** for <Rich>. Nothing here
 * computes a figure the model has not already worked out.
 */
export type TimeText = (minute: number) => string
/** A multiplier as a percent change, 1.15 -> 15. */
export function pct(x: number): number {
  return Math.round((x - 1) * 100)
}
/** What a holiday peak does to the figures, in words. */
export function holidayEffect(cfg: AirportModelConfig): string {
  return (
    'passengers +' +
    pct(cfg.holidayTrafficUplift) +
    ' percent, ' +
    Math.round(cfg.loadFactor.holiday * 100) +
    ' percent of seats filled instead of ' +
    Math.round(cfg.loadFactor.ordinary * 100) +
    ', and counters +' +
    pct(cfg.holidayCapacityUplift || 1) +
    ' percent'
  )
}
export function holidayWindowText(h: Holiday): string {
  return (
    shortMs(h.start) +
    ' to ' +
    shortMs(h.end) +
    (h.anchor != null ? ', with the lunar new year on ' + shortMs(h.anchor) : '')
  )
}
/** Names as a list joined with "or": "A", "A, or B", "A, B, or C". */
function orList(names: string[]): string {
  return names.length < 2
    ? names.join('')
    : names.slice(0, -1).join(', ') + ', or ' + names[names.length - 1]
}
/** The line under the date: the holiday peak it falls in, or the peaks to pick from. */
export function dayNote(cfg: AirportModelConfig, h: Holiday | null): string {
  if (h) {
    const counters = pct(cfg.holidayCapacityUplift || 1)
    return (
      'This date is in the ' +
      h.name +
      ' peak (' +
      holidayWindowText(h) +
      '). The page assumes ' +
      pct(cfg.holidayTrafficUplift) +
      ' percent more passengers, with ' +
      Math.round(cfg.loadFactor.holiday * 100) +
      ' percent of seats filled instead of ' +
      Math.round(cfg.loadFactor.ordinary * 100) +
      (counters ? ', and ' + counters + ' percent more counters open.' : '.')
    )
  }
  const names = (cfg.holidays || []).map((r) => r.name)
  return (
    'This date is not in a holiday peak.' +
    (names.length
      ? ' To see how a holiday peak changes the wait, pick a date during ' + orList(names) + '.'
      : '')
  )
}
/**
 * The number the verdict uses (R4.4). An unknown flight with an early/late window gets a share of the time over the
 * last N days; a known flight, or a window of 0, gets a count of days. `c` is one entry of ev.count.
 */
export function countSentence(
  c: Count,
  ev: Evaluation,
  tol: number,
  flightLabel: string,
  tm: TimeText,
): string {
  const over = tol + ' min'
  const win =
    ev.buf > 0 ? 'between ' + tm(ev.t - ev.buf) + ' and ' + tm(ev.t + ev.buf) : 'at ' + tm(ev.t)
  if (!ev.own && ev.buf > 0) {
    return (
      'Landing ' +
      win +
      ', the wait ran over ' +
      over +
      ' **' +
      pctText(c.p) +
      '** of the time over the last ' +
      dayText(c.n) +
      '.'
    )
  }
  return (
    'On **' +
    c.x +
    ' of the last ' +
    dayText(c.n) +
    '**, ' +
    (ev.own ? 'passengers on ' + flightLabel : 'people landing ' + win) +
    ' waited over ' +
    over +
    '.'
  )
}
/**
 * How far over the max wait it ran, typically, on the days (or minutes) that ran over. Empty when none did, or when
 * the share over is under 1 percent, where one stray day would set the figure.
 */
export function overrunLine(c: Count): string {
  if (c.over === null || c.over === undefined || c.p < 0.01) return ''
  const n = Math.round(c.over)
  return (
    'When it ran over, it was typically **' +
    (n < 1 ? 'under 1 min' : n + ' min') +
    '** over your max wait.'
  )
}
/** The same as a clause for the line under the verdict word ("your wait would go over your max wait ..."). */
export function countClause(c: Count, ev: Evaluation): string {
  return !ev.own && ev.buf > 0
    ? 'your wait would go over your max wait ' + pctText(c.p) + ' of the time'
    : 'your wait would have gone over your max wait on ' + c.x + ' of the last ' + dayText(c.n)
}
/** The range in one plain sentence (R7.9). n is the number of days the range is taken over. */
export function rangeSentence(n: number): string {
  return (
    "The range is a prediction interval: the span in which a traveler's own day is likely to fall (the middle 80 percent of the " +
    dayText(n) +
    ', under the assumed capacity), and not an uncertainty about the average.'
  )
}
export const SCEN_LABEL = {
  slow: 'If immigration handles fewer passengers an hour than assumed, or flights are fuller (an assumption, not data)',
  fast: 'If immigration handles more passengers an hour than assumed, or flights are emptier (an assumption, not data)',
}
/** A scenario's sentence as a line of the card: the label, then the count with its first letter lowercased. */
export function scenarioLine(label: string, sentence: string): string {
  return label + ': ' + plain(sentence).replace(/^./, (c) => c.toLowerCase())
}
/** How the hall minute is reached, for the chart summaries: the walk, plus the middle of the deplaning spread. */
export function walkText(ev: Evaluation, cfg: AirportModelConfig, tm: TimeText): string {
  return (
    'landing at ' +
    tm(ev.t) +
    ', a ' +
    ev.walk +
    ' min walk, and about ' +
    Math.round(cfg.deplaneSpreadMin / 2) +
    ' min to leave the plane (up to ' +
    cfg.deplaneSpreadMin +
    ' min from the back)'
  )
}
