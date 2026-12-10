import { describe, expect, it } from 'vitest'
import {
  buildCsv,
  confReason,
  csvCell,
  csvFileName,
  dayText,
  findFlight,
  flightIndex,
  flightNo,
  holidayFor,
  localTime,
  matchingFlights,
  normFlight,
  parseDate,
  parseTypedTime,
  pctText,
  quantile,
  suggestedBuf,
  verdictFrom,
  weekdayOf,
  wilson,
  WAIT_RECOVERY_MIN,
} from '@/lib/model'
import { asGolden, readGolden } from './helpers/golden'
import { loadAirport } from './helpers/airport-data'

const g = readGolden('helpers.json')
const model = readGolden('model.json')
const { airport, data } = loadAirport()
const cfg = airport.model
const idx = flightIndex(data)
const known: string[] = model.meta.inputs.knownFlights
const times: number[] = model.meta.inputs.times

describe('helpers (golden)', () => {
  it('parseTypedTime', () => {
    for (const c of g.parseTypedTime) expect(parseTypedTime(c.s), c.s).toBe(c.v)
  })
  it('holidayFor', () => {
    for (const c of g.holidayFor) expect(asGolden(holidayFor(cfg, c.date)), c.date).toEqual(c.v)
  })
  it('parseDate', () => {
    for (const c of g.parseDate) expect(parseDate(c.date), c.date).toBe(c.v)
  })
  it('weekdayOf', () => {
    for (const c of g.weekdayOf) expect(weekdayOf(c.date), c.date).toBe(c.v)
  })
  it('normFlight', () => {
    for (const c of g.normFlight) expect(normFlight(c.s), c.s).toBe(c.v)
  })
  it('flightNo', () => {
    for (const c of g.flightNo) expect(flightNo(c.cs, data.airlines), c.cs).toBe(c.v)
  })
  it('findFlight', () => {
    for (const c of g.findFlight) expect(findFlight(idx, c.s)?.cs ?? null, c.s).toBe(c.cs)
  })
  it('suggestedBuf', () => {
    for (const c of g.suggestedBuf) expect(suggestedBuf(idx[c.cs], c.t), `${c.cs} ${c.t}`).toBe(c.v)
    expect(g.suggestedBuf).toHaveLength(known.length * times.length)
  })
  it('verdictFrom', () => {
    for (const c of g.verdictFrom)
      // The golden inputs are [pBook, p, pSlow] from before D13; the verdict now reads p alone.
      expect(verdictFrom(c.in[1], cfg), String(c.in)).toBe(
        c.in[1] >= cfg.verdict.bookShare
          ? 'book'
          : c.in[1] >= cfg.verdict.considerShare
            ? 'consider'
            : 'skip',
      )
  })
  it('wilson', () => {
    for (const c of g.wilson) expect(asGolden(wilson(c.x, c.n)), `${c.x}/${c.n}`).toEqual(c.v)
  })
  it('quantile', () => {
    for (const c of g.quantile) expect(quantile(c.list, c.p), String(c.list)).toBe(c.v)
  })
  it('pctText and dayText', () => {
    for (const c of g.pctText) expect(pctText(c.p), String(c.p)).toBe(c.v)
    for (const c of g.dayText) expect(dayText(c.n), String(c.n)).toBe(c.v)
  })
  it('csvCell', () => {
    for (const c of g.csvCell) expect(csvCell(c.v), String(c.v)).toBe(c.out)
  })
  it('confReason', () => {
    for (const c of g.confReason) expect(confReason(c.note), c.note).toEqual(c.v)
  })
  it('localTime', () => {
    for (const c of g.localTime) expect(localTime({ min: c.min }), String(c.min)).toBe(c.v)
  })
})

describe('behavior the goldens do not cover', () => {
  it('keeps the recovery time named in the wait-stats spec', () => {
    expect(WAIT_RECOVERY_MIN).toBe(60)
  })

  it('buildCsv writes a BOM, a header and CRLF rows', () => {
    const rows = matchingFlights(data.flights, 'international', '0').slice(0, 2)
    const text = buildCsv(rows)
    expect(
      text.startsWith(
        '\ufeffdate,weekday,local_time,flight,from,country,aircraft,seats,class,confidence,note\r\n',
      ),
    ).toBe(true)
    expect(text.endsWith('\r\n')).toBe(true)
    expect(text.split('\r\n')).toHaveLength(4)
    expect(text.split('\r\n')[1].startsWith(`${rows[0].day},Monday,`)).toBe(true)
  })

  it('filters by class and weekday and names the file', () => {
    const all = matchingFlights(data.flights, 'all', 'all')
    expect(all).toHaveLength(data.flights.length)
    const mon = matchingFlights(data.flights, 'cargo', '0')
    expect(mon.every((f) => f.cls === 'cargo' && weekdayOf(f.day) === 0)).toBe(true)
    expect(csvFileName('sgn', 'cargo', '0')).toBe('sgn-flights-cargo-mon.csv')
    expect(csvFileName('sgn', 'all', 'all')).toBe('sgn-flights-all.csv')
  })
})
