// Writes the golden outputs of the legacy page's model, so the TypeScript port can be checked against them.
//
// Run from site/:  node scripts/golden.mjs
// Writes site/tests/golden/{model,flights,helpers}.json. Re-running on unchanged inputs gives identical files.
//
// The legacy app.js is a classic script wrapped in one closure, and it runs init() against the DOM when it loads.
// This script never edits that file. It reads it as text, cuts everything from the "Exposed for checks" comment on
// (that part holds init() and window.ASHA_MODEL), appends an export of the pure functions, and evaluates the result in
// a vm sandbox with a stub window. Nothing in the model code runs against a DOM; the stubs only satisfy the few
// top-level lines (readHash reads location.hash, storedFormat reads localStorage).
//
// The Python cross-check in specs/wait-stats uses the same data, so these goldens are for the port, not for the model.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
// The legacy files sit in site/legacy/ once the Next scaffold is in place, and in site/ before.
const legacy = existsSync(join(site, 'legacy', 'app.js')) ? join(site, 'legacy') : site
const outDir = join(site, 'tests', 'golden')

const MARK = '  // Exposed for checks from the console.'
const EXPORTS = [
  'buildModel', 'evaluate', 'queueWait', 'rawArrivals', 'parseTypedTime', 'holidayFor', 'flightIndex', 'findFlight',
  'flightNo', 'normFlight', 'weekdayOf', 'parseDate', 'suggestedBuf', 'confReason', 'pctText', 'dayText', 'csvCell',
  'localTime', 'sortedFlights', 'verdictFrom', 'wilson', 'quantile', 'wideMix', 'knownWaits',
]

function load() {
  const source = readFileSync(join(legacy, 'app.js'), 'utf8')
  const cut = source.indexOf(MARK)
  if (cut < 0) throw new Error(`Marker not found in app.js: ${MARK}`)
  const body =
    source.slice(0, cut) + `  window.__GOLDEN = { CFG: CFG, DATA: DATA, ${EXPORTS.map((n) => `${n}: ${n}`).join(', ')} };\n})();\n`
  const window = {}
  const sandbox = {
    window,
    location: { hash: '', search: '' },
    localStorage: { getItem: () => null, setItem: () => {} },
    Intl,
    Date,
    Math,
  }
  vm.createContext(sandbox)
  vm.runInContext(readFileSync(join(legacy, 'data', 'sgn.js'), 'utf8'), sandbox, { filename: 'data/sgn.js' })
  vm.runInContext(body, sandbox, { filename: 'app.js' })
  return window.__GOLDEN
}

const G = load()
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const r6 = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : n)
// Goldens keep numbers at 6 decimals so a reader can diff them; exact floats are covered by the sha256 fields.
const round = (v) =>
  Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : r6(v)

const cfg = G.CFG
const days = G.DATA.days

// Inputs ------------------------------------------------------------------------------------------------------
const times = [5, 6 * 60 + 30, 8 * 60, 12 * 60, 16 * 60 + 5, 19 * 60, 23 * 60 + 55]
const tols = cfg.toleranceOptionsMin
const bufs = [0, 15, 30, 45]

// Three known flights spread by how many usable landings they have, plus one that is not in the data.
const idx = G.flightIndex()
const byCount = Object.values(idx).sort((a, b) => b.landings.length - a.landings.length || (a.cs < b.cs ? -1 : 1))
const minDays = cfg.minFlightDays
const frequent = byCount[0]
const middling = byCount.find((e) => e.landings.length >= minDays && e.landings.length <= minDays + 5 && e.wide !== frequent.wide) ||
  byCount.find((e) => e.landings.length >= minDays)
const sparse = byCount.filter((e) => e.landings.length < minDays && e.landings.length >= 2).sort((a, b) => b.landings.length - a.landings.length || (a.cs < b.cs ? -1 : 1))[0]
const knownCs = [frequent.cs, middling.cs, sparse.cs]
const unknownCs = 'ZZ999'
if (idx[unknownCs]) throw new Error('The unknown flight exists in the data; pick another code.')

// Dates: ordinary weekdays and a weekend, both ends of the Christmas peak, the day after it, and Tet 2027 (Feb 6).
const dates = [
  '2026-10-27', '2026-11-14', '2026-12-09', '2026-12-19', '2026-12-20', '2026-12-25', '2026-12-31', '2027-01-03',
  '2027-01-04', '2027-01-26', '2027-01-27', '2027-02-06', '2027-02-11', '2027-02-12', '2027-06-15', '2028-01-26', 'not-a-date', '2027-02-30',
]
const holidayDate = '2026-12-25'

// Models ------------------------------------------------------------------------------------------------------
const models = { ordinary: G.buildModel(G.DATA, cfg, false), holiday: G.buildModel(G.DATA, cfg, true) }
const modelOut = {}
for (const [name, m] of Object.entries(models)) {
  const every30 = (series) => series.map((day) => day.filter((_, i) => i % 30 === 0))
  modelOut[name] = {
    holiday: m.holiday,
    days: m.days.length,
    cap: m.cap,
    p10Mid: m.p10Mid, p50Mid: m.p50Mid, p90Mid: m.p90Mid, nMid: m.nMid,
    meanArr: m.meanArr, meanOpen: m.meanOpen,
    // Per day series are large; keep a sample every 30 minutes and a hash of the full exact values.
    sample: { arrivals: every30(m.arrivals), waitsMid: every30(m.waits.mid), waitsSlow: every30(m.waits.low), waitsFast: every30(m.waits.high) },
    sha256: { arrivals: sha(m.arrivals), masks: sha(m.masks), waitMasks: sha(m.waitMasks), waits: sha(m.waits), meanArr: sha(m.meanArr), meanOpen: sha(m.meanOpen) },
  }
}

// Evaluate: the grid of landing time x tolerance x buffer, for ordinary and holiday models.
const evalCases = []
for (const kind of ['ordinary', 'holiday']) {
  for (const t of times) for (const tol of tols) for (const buf of bufs) {
    evalCases.push({ kind, st: { t, tol, buf, fl: '' } })
  }
}
const evaluateGrid = evalCases.map(({ kind, st }) => ({ kind, st, ev: G.evaluate(models[kind], cfg, st) }))

// Flights: each known flight and the unknown one, at every tolerance, buffer 15, in both models.
const flightCases = []
for (const kind of ['ordinary', 'holiday']) {
  for (const cs of [...knownCs, unknownCs]) for (const tol of tols) for (const buf of [0, 15]) {
    flightCases.push({ kind, st: { t: 16 * 60 + 5, tol, buf, fl: cs } })
  }
}
const flightEvals = flightCases.map(({ kind, st }) => ({ kind, st, ev: G.evaluate(models[kind], cfg, st) }))

// Pure helpers ------------------------------------------------------------------------------------------------
const typed = ['16:05', '4:05 pm', '4pm', '0405', '12am', '12pm', '24:00', '0:00', '23:59', '25:00', '4:60', '', 'noon', ' 7 PM ', '7.30', '1230']
const flightQueries = [...knownCs, unknownCs, 'vj821', 'VJ 821', 'vj0821', 'VN', 'x', '', 'BL 6']
const helpers = {
  parseTypedTime: typed.map((s) => ({ s, v: G.parseTypedTime(s) })),
  holidayFor: dates.map((date) => ({ date, v: G.holidayFor(cfg, date) })),
  parseDate: dates.map((date) => ({ date, v: G.parseDate(date) })),
  weekdayOf: dates.filter((d) => G.parseDate(d) != null).map((date) => ({ date, v: G.weekdayOf(date) })),
  normFlight: flightQueries.map((s) => ({ s, v: G.normFlight(s) })),
  flightNo: knownCs.map((cs) => ({ cs, v: G.flightNo(cs) })),
  findFlight: flightQueries.map((s) => {
    const e = G.findFlight(s)
    return { s, cs: e ? e.cs : null }
  }),
  suggestedBuf: knownCs.flatMap((cs) => times.map((t) => ({ cs, t, v: G.suggestedBuf(idx[cs], t) }))),
  verdictFrom: [[0.6, 0.5, 0.1], [0.4, 0.35, 0], [0.1, 0.1, 0.6], [0.1, 0.1, 0.2], [0.5, 0.5, 0.5], [0.3, 0.3, 0]].map(([a, b, c]) => ({
    in: [a, b, c], v: G.verdictFrom(a, b, c, cfg),
  })),
  wilson: [[0, 0], [0, 10], [3, 10], [10, 10], [7, 43]].map(([x, n]) => ({ x, n, v: G.wilson(x, n) })),
  quantile: [[[3, 1, 2], 0.5], [[1, 2, 3, 4], 0.1], [[1, 2, 3, 4], 0.9], [[5], 0.5]].map(([list, p]) => ({ list, p, v: G.quantile(list, p) })),
  pctText: [0, 0.001, 0.004, 0.005, 0.2, 0.499, 1].map((p) => ({ p, v: G.pctText(p) })),
  dayText: [0, 1, 2, 43].map((n) => ({ n, v: G.dayText(n) })),
  csvCell: ['plain', 'a,b', 'say "hi"', 'line\nbreak', null, 12].map((v) => ({ v, out: G.csvCell(v) })),
  confReason: ['', 'no type or route', 'type unknown', 'flight_no_heuristic', 'foreign_carrier, coverage gap', 'type unknown; coverage gap'].map((n) => ({ note: n, v: G.confReason(n) })),
  localTime: [0, 5, 65, 605, 1439].map((min) => ({ min, v: G.localTime({ min }) })),
}

// Flights table: the expanded flights, hashed in full, with the first rows and per-class counts for a readable diff.
const sorted = G.sortedFlights()
const counts = {}
sorted.forEach((f) => { counts[f.cls] = (counts[f.cls] || 0) + 1 })
const flightsOut = {
  total: sorted.length,
  byClass: counts,
  firstRows: sorted.slice(0, 5),
  lastRows: sorted.slice(-5),
  sha256: sha(sorted),
  index: {
    flights: Object.keys(idx).length,
    sha256: sha(idx),
    chosen: Object.fromEntries([...knownCs].map((cs) => [cs, { no: idx[cs].no, origin: idx[cs].origin, type: idx[cs].type, wide: idx[cs].wide, landings: idx[cs].landings.length, usual: idx[cs].usual, spread: idx[cs].spread }])),
    unknown: unknownCs,
  },
}

const meta = {
  generatedFrom: 'legacy app.js + data/sgn.js evaluated in a vm sandbox (scripts/golden.mjs)',
  dataGenerated: G.DATA.generated,
  days: { first: days[0].date, last: days[days.length - 1].date, count: days.length },
  dataSha256: sha({ days: G.DATA.days, flights: G.DATA.flights, templates: G.DATA.templates, tables: G.DATA.tables }),
  inputs: { times, tolerances: tols, buffers: bufs, dates, holidayDate, knownFlights: knownCs, unknownFlight: unknownCs },
  counts: { evaluateGrid: evaluateGrid.length, flightEvals: flightEvals.length },
}

mkdirSync(outDir, { recursive: true })
const write = (name, value) => writeFileSync(join(outDir, name), JSON.stringify(round(value), null, 1) + '\n')
write('model.json', { meta, models: modelOut, evaluateGrid })
write('flights.json', { meta: { knownFlights: knownCs, unknownFlight: unknownCs }, flights: flightsOut, flightEvals })
write('helpers.json', helpers)
console.log(`golden: ${evaluateGrid.length} grid cases, ${flightEvals.length} flight cases, known flights ${knownCs.join(', ')}`)
