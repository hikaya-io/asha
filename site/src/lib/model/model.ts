import type { AirportModelConfig, AshaData, Flight } from '@/types'
import { gapMask, isInternational, valuesAt } from './days'
import { rawArrivals, queueWait } from './queue'
import { WAIT_RECOVERY_MIN } from './constants'
import { DAY } from './constants'
import { inWindow } from './time'
import type { MixResult, Model } from './types'
import { distAt, mean } from './waits'

/** Everything that depends on the day type (ordinary or holiday), not on the landing time. */
export function buildModel(data: AshaData, cfg: AirportModelConfig, holiday: boolean): Model {
  const byDay: Flight[][] = data.days.map((d) => data.flights.filter((f) => f.day === d.date))
  const raws = byDay.map((fl) => rawArrivals(fl, cfg, holiday))
  const masks = data.days.map((d) => gapMask(d, 0))
  const waitMasks = data.days.map((d) => gapMask(d, WAIT_RECOVERY_MIN))
  const uplift = holiday ? cfg.holidayTrafficUplift : 1
  const arrivals = raws.map((a) => a.map((v) => v * uplift))
  const meanArr: number[] = []
  for (let m0 = 0; m0 < DAY; m0++) meanArr.push(mean(valuesAt(arrivals, masks, m0)))
  // In peaks the airport staffs more booths, so holiday mode raises the most booths it can open.
  const k = holiday ? cfg.holidayCapacityUplift || 1 : 1
  const B = cfg.booths
  const booths = { min: B.min, max: Math.round(B.max * k), clearLineMin: B.clearLineMin || 30 }
  const sec = B.secondsPerPassenger
  const run = (s: number) => arrivals.map((a) => queueWait(a, meanArr, s, booths, cfg.baseMin))
  const runs = { low: run(sec.slow), mid: run(sec.mid), high: run(sec.fast) }
  const waits = {
    low: runs.low.map((x) => x.wait),
    mid: runs.mid.map((x) => x.wait),
    high: runs.high.map((x) => x.wait),
  }
  const meanOpen: number[] = []
  for (let m1 = 0; m1 < DAY; m1++) {
    meanOpen.push(
      mean(
        valuesAt(
          runs.mid.map((x) => x.open),
          waitMasks,
          m1,
        ),
      ),
    )
  }
  const cap = {
    booths,
    sec,
    perBooth: { fast: 3600 / sec.fast, mid: 3600 / sec.mid, slow: 3600 / sec.slow },
  }
  const model: Model = {
    holiday,
    days: data.days,
    arrivals,
    masks,
    waitMasks,
    byDay,
    waits,
    cap,
    meanOpen,
    meanArr,
    p10Mid: [],
    p50Mid: [],
    p90Mid: [],
    nMid: [],
    data,
  }
  // The wait at each minute across days (median and 10th to 90th percentile at mid settings), for the chart.
  for (let m = 0; m < DAY; m++) {
    const d = distAt(model, m, 'mid')
    model.p10Mid.push(d.p10)
    model.p50Mid.push(d.median)
    model.p90Mid.push(d.p90)
    model.nMid.push(d.n)
  }
  return model
}

/**
 * Share of passengers on wide bodies among international flights landing within `buf` minutes of t, across all days.
 * With none in the window it falls back to the whole day. Returns { share, flights, wideFlights }.
 */
export function wideMix(model: Pick<Model, 'byDay'>, t: number, buf: number): MixResult {
  function tally(all: boolean): MixResult {
    let pax = 0
    let widePax = 0
    let n = 0
    let nw = 0
    model.byDay.forEach((fl) => {
      fl.forEach((f) => {
        if (!isInternational(f) || (!all && !inWindow(f.min, t, buf))) return
        pax += f.seats
        n++
        if (f.wide) {
          widePax += f.seats
          nw++
        }
      })
    })
    return { share: pax ? widePax / pax : 0, flights: n, wideFlights: nw }
  }
  const w = tally(false)
  return w.flights ? w : tally(true)
}
