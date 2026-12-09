import type { AirportModelConfig, Flight } from '@/types'
import { DAY } from './constants'
import { isInternational, walkMin } from './days'
import { wrap } from './time'
import type { Booths, QueueResult } from './types'

/** Passengers reaching the hall in each minute of one day, before gap fill and holiday uplift. */
export function rawArrivals(
  flights: Flight[],
  cfg: Pick<AirportModelConfig, 'loadFactor' | 'deplaneSpreadMin' | 'taxiWalkMin'>,
  holiday: boolean,
): number[] {
  const a: number[] = new Array(DAY).fill(0)
  const lf = holiday ? cfg.loadFactor.holiday : cfg.loadFactor.ordinary
  const spread = cfg.deplaneSpreadMin
  flights.forEach((f) => {
    if (!isInternational(f)) return
    const start = f.min + walkMin(cfg, f.wide)
    const perMin = (f.seats * lf) / spread
    for (let i = 0; i < spread; i++) a[wrap(start + i)] += perMin
  })
  return a
}

/**
 * Fluid queue with booths that follow the line. Every 15 minutes the hall opens enough booths to clear the people
 * already waiting within booths.clearLineMin minutes and keep up with the next hour's expected arrivals (`expected`,
 * the average day), between booths.min and booths.max. Each booth clears 3600 / sec passengers an hour. Runs two full
 * cycles so the line at midnight carries over. Returns { wait, open }: minutes of wait and booths open, per minute of day.
 */
export function queueWait(
  a: number[],
  expected: number[],
  sec: number,
  booths: Booths,
  base?: number,
): QueueResult {
  base = base || 0
  const perBooth = 3600 / sec
  let line = 0
  let n = booths.min
  const wait: number[] = new Array(DAY).fill(0)
  const open: number[] = new Array(DAY).fill(0)
  for (let m = 0; m < DAY * 2; m++) {
    const t = m % DAY
    if (t % 15 === 0) {
      let next = 0
      for (let j = 0; j < 60; j++) next += expected[(t + j) % DAY]
      n = Math.max(
        booths.min,
        Math.min(booths.max, Math.ceil((next + (line * 60) / booths.clearLineMin) / perBooth)),
      )
    }
    const c = (n * perBooth) / 60
    line = Math.max(0, line + a[t] - c)
    if (m >= DAY) {
      wait[t] = base + line / c
      open[t] = n
    }
  }
  return { wait, open }
}
