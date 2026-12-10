import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Sanity checks on the golden files, made from the old page by scripts/golden.mjs (removed after
// the port; see site/AGENTS.md). The port's own tests compare its output to these.
const dir = join(__dirname, 'golden')
const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'))

describe('golden files', () => {
  const model = read('model.json')
  const flights = read('flights.json')
  const helpers = read('helpers.json')

  it('hold the number of cases the script reports', () => {
    expect(model.evaluateGrid).toHaveLength(model.meta.counts.evaluateGrid)
    expect(flights.flightEvals).toHaveLength(model.meta.counts.flightEvals)
  })

  it('cover three known flights and one unknown flight', () => {
    expect(flights.meta.knownFlights).toHaveLength(3)
    const used = new Set(flights.flightEvals.map((c: { st: { fl: string } }) => c.st.fl))
    expect(used).toEqual(new Set([...flights.meta.knownFlights, flights.meta.unknownFlight]))
  })

  it('give every case a verdict', () => {
    for (const c of [...model.evaluateGrid, ...flights.flightEvals]) {
      expect(['book', 'consider', 'skip']).toContain(c.ev.verdict)
    }
  })

  it('include dates inside and outside the holiday peaks', () => {
    const named = helpers.holidayFor
      .filter((c: { v: unknown }) => c.v)
      .map((c: { date: string }) => c.date)
    expect(named).toContain(model.meta.inputs.holidayDate)
    expect(helpers.holidayFor.some((c: { v: unknown }) => c.v === null)).toBe(true)
  })

  it('keep a full-precision hash of each day series', () => {
    for (const kind of ['ordinary', 'holiday']) {
      expect(model.models[kind].sha256.waits).toMatch(/^[0-9a-f]{64}$/)
    }
  })
})
