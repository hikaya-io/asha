import { beforeAll, describe, expect, it } from 'vitest'
import { buildModel, evaluate, flightIndex, sortedFlights } from '@/lib/model'
import type { EvalState, Model } from '@/lib/model'
import { asGolden, readGolden, sha } from './helpers/golden'
import { loadAirport } from './helpers/airport-data'

const golden = readGolden('model.json')
const flightsGolden = readGolden('flights.json')
const { airport, data } = loadAirport()
const cfg = airport.model
const models: Record<string, Model> = {}
interface GridCase {
  kind: string
  st: EvalState
  ev: unknown
}

beforeAll(() => {
  models.ordinary = buildModel(data, cfg, false)
  models.holiday = buildModel(data, cfg, true)
})

describe('input data', () => {
  it('is the data the goldens were made from', () => {
    const { file } = loadAirport()
    const hash = sha({
      days: data.days,
      flights: data.flights,
      templates: file.templates,
      tables: file.tables,
    })
    expect(hash).toBe(golden.meta.dataSha256)
    expect(data.days.length).toBe(golden.meta.days.count)
  })
})

describe.each(['ordinary', 'holiday'])('buildModel (%s)', (kind) => {
  const g = golden.models[kind]
  const every30 = (series: number[][]) => series.map((day) => day.filter((_, i) => i % 30 === 0))

  it('matches the summary curves', () => {
    const m = models[kind]
    expect(
      asGolden({
        holiday: m.holiday,
        days: m.days.length,
        cap: m.cap,
        p10Mid: m.p10Mid,
        p50Mid: m.p50Mid,
        p90Mid: m.p90Mid,
        nMid: m.nMid,
        meanArr: m.meanArr,
        meanOpen: m.meanOpen,
      }),
    ).toEqual(
      asGolden({
        holiday: g.holiday,
        days: g.days,
        cap: g.cap,
        p10Mid: g.p10Mid,
        p50Mid: g.p50Mid,
        p90Mid: g.p90Mid,
        nMid: g.nMid,
        meanArr: g.meanArr,
        meanOpen: g.meanOpen,
      }),
    )
  })

  it('matches the per-day series every 30 minutes', () => {
    const m = models[kind]
    expect(
      asGolden({
        arrivals: every30(m.arrivals),
        waitsMid: every30(m.waits.mid),
        waitsSlow: every30(m.waits.low),
        waitsFast: every30(m.waits.high),
      }),
    ).toEqual(g.sample)
  })

  it('matches the exact series bit for bit', () => {
    const m = models[kind]
    expect({
      arrivals: sha(m.arrivals),
      masks: sha(m.masks),
      waitMasks: sha(m.waitMasks),
      waits: sha(m.waits),
      meanArr: sha(m.meanArr),
      meanOpen: sha(m.meanOpen),
    }).toEqual(g.sha256)
  })
})

// The goldens predate D13 (specs/wait-stats/design.md): they hold the old verdict, with the slow scenario able to
// raise skip to consider (byScenario) and book tested at the max wait plus a margin (countBook, margin). The
// expected verdict is now recomputed from the golden share over the max wait; every other figure is unchanged.
function expectedEv(ev: unknown): unknown {
  const rest = { ...(ev as object) } as Record<string, unknown> & {
    verdict: string
    count: { mid: { p: number }; slow: { p: number } }
  }
  for (const k of ['byScenario', 'countBook', 'margin']) delete rest[k]
  const v = cfg.verdict
  const p = rest.count.mid.p
  const verdict = p >= v.bookShare ? 'book' : p >= v.considerShare ? 'consider' : 'skip'
  return {
    ...rest,
    verdict,
    capacityWarning: verdict !== 'book' && rest.count.slow.p >= v.bookShare,
  }
}
describe('evaluate grid', () => {
  it('has every golden case', () => {
    expect(golden.evaluateGrid).toHaveLength(168)
  })
  for (const [i, c] of (golden.evaluateGrid as GridCase[]).entries()) {
    it(`case ${i}: ${c.kind} at ${c.st.t}, tolerance ${c.st.tol}, buffer ${c.st.buf}`, () => {
      expect(asGolden(evaluate(models[c.kind], cfg, c.st))).toEqual(expectedEv(c.ev))
    })
  }
})

describe('flight evaluations', () => {
  it('has every golden case', () => {
    expect(flightsGolden.flightEvals).toHaveLength(48)
  })
  for (const [i, c] of (flightsGolden.flightEvals as GridCase[]).entries()) {
    it(`case ${i}: ${c.kind}, ${c.st.fl}, tolerance ${c.st.tol}, buffer ${c.st.buf}`, () => {
      expect(asGolden(evaluate(models[c.kind], cfg, c.st))).toEqual(expectedEv(c.ev))
    })
  }
})

describe('flights', () => {
  const g = flightsGolden.flights
  const sorted = sortedFlights(data.flights)
  const idx = flightIndex(data)

  it('expands the compact flights', () => {
    const byClass: Record<string, number> = {}
    sorted.forEach((f) => {
      byClass[f.cls] = (byClass[f.cls] || 0) + 1
    })
    expect(sorted).toHaveLength(g.total)
    expect(byClass).toEqual(g.byClass)
    expect(asGolden(sorted.slice(0, 5))).toEqual(g.firstRows)
    expect(asGolden(sorted.slice(-5))).toEqual(g.lastRows)
    expect(sha(sorted)).toBe(g.sha256)
  })

  it('builds the flight index', () => {
    expect(Object.keys(idx)).toHaveLength(g.index.flights)
    expect(sha(idx)).toBe(g.index.sha256)
    for (const [cs, want] of Object.entries(g.index.chosen) as [string, { landings: number }][]) {
      const e = idx[cs]
      expect(
        asGolden({
          no: e.no,
          origin: e.origin,
          type: e.type,
          wide: e.wide,
          landings: e.landings.length,
          usual: e.usual,
          spread: e.spread,
        }),
      ).toEqual(want)
    }
  })

  it('caches the index per data set', () => {
    expect(flightIndex(data)).toBe(idx)
  })
})
