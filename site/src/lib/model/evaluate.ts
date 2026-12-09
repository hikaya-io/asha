import type { AirportModelConfig } from '@/types'
import { DAY } from './constants'
import { isInternational } from './days'
import { flightIndex } from './flights'
import { wideMix } from './model'
import { inWindow, wrap } from './time'
import type { Count, EvalState, Evaluation, Model, Speed } from './types'
import {
  countKnown,
  countUnknown,
  distAt,
  hallMin,
  hourBefore,
  knownWaits,
  mean,
  SPEED_KEY,
  summarize,
  verdictFrom,
} from './waits'

const SPEEDS = Object.keys(SPEED_KEY) as Speed[]

/**
 * Everything the page shows for one landing time or one flight. A flight with at least cfg.minFlightDays usable
 * landings uses only its own days (own); otherwise, and for no flight, the figures are for the landing time.
 */
export function evaluate(model: Model, cfg: AirportModelConfig, st: EvalState): Evaluation {
  const known = st.fl ? flightIndex(model.data)[st.fl] : undefined
  const kw = known ? knownWaits(model, known, cfg) : null
  const own = !!(known && kw && kw.n >= cfg.minFlightDays)
  // The aircraft is never asked for. A chosen flight has its own type; otherwise the walk is the average
  // of narrow and wide, weighted by the passengers of the flights that land around this time.
  const t = known ? known.usual : st.t
  const buf = own ? 0 : st.buf
  const mix = wideMix(model, t, Math.max(st.buf, 15))
  const wideShare = known ? (known.wide ? 1 : 0) : mix.share
  const walk = Math.round(
    cfg.taxiWalkMin.narrow + (cfg.taxiWalkMin.wide - cfg.taxiWalkMin.narrow) * wideShare,
  )
  const hall = hallMin(t, walk, cfg)
  const margin = cfg.verdict.marginMin
  const count = {} as Record<Speed, Count>
  let dist
  let countBook: Count
  if (own && kw) {
    dist = summarize(kw.values.mid)
    SPEEDS.forEach((k) => {
      count[k] = countKnown(kw, k, st.tol)
    })
    countBook = countKnown(kw, 'mid', st.tol + margin)
  } else {
    dist = distAt(model, hall, 'mid')
    SPEEDS.forEach((k) => {
      count[k] = countUnknown(model, k, t, walk, buf, st.tol, cfg)
    })
    countBook = countUnknown(model, 'mid', t, walk, buf, st.tol + margin, cfg)
  }
  const est = dist.median
  let higher = 0
  for (let m = 0; m < DAY; m++) if (model.p50Mid[m] > est + 0.5) higher++
  // Mean number of international flights landing in the window, skipping days with a gap in it.
  const counts: number[] = []
  model.days.forEach((_d, i) => {
    const mask = model.masks[i]
    let n = 0
    let gap = false
    for (let x = t - buf; x <= t + buf; x++) if (mask[wrap(x)]) gap = true
    if (gap) return
    model.byDay[i].forEach((f) => {
      if (isInternational(f) && inWindow(f.min, t, buf)) n++
    })
    counts.push(n)
  })
  const vd = verdictFrom(countBook.p, count.mid.p, count.slow.p, cfg)
  return {
    t,
    buf,
    own,
    flightKnown: !!known,
    landings: known ? known.landings.length : 0,
    usableLandings: kw ? kw.n : 0,
    walk,
    wideShare,
    mix,
    hall,
    dist,
    est,
    range: { lo: dist.p10, hi: dist.p90 },
    count,
    countBook,
    margin,
    verdict: vd.verdict,
    byScenario: vd.byScenario,
    before: hourBefore(model, hall, 60),
    share: higher / DAY,
    flightsInWindow: counts.length ? mean(counts) : null,
    daysCounted: counts.length,
  }
}
