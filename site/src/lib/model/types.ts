import type { AshaData, DataDay, Flight } from '@/types'

/** Speed scenario names as the page uses them. */
export type Speed = 'mid' | 'slow' | 'fast'
/** Keys of `Model.waits`: the slow scenario is `low`, the fast one `high`. */
export type SpeedKey = 'low' | 'mid' | 'high'
export type TimeFormat = '12' | '24'

export interface Booths {
  min: number
  max: number
  clearLineMin: number
}

export interface QueueResult {
  wait: number[]
  open: number[]
}

export interface Capacity {
  booths: Booths
  sec: { fast: number; mid: number; slow: number }
  perBooth: { fast: number; mid: number; slow: number }
}

/** Everything that depends on the day type (ordinary or holiday), not on the landing time. */
export interface Model {
  holiday: boolean
  days: DataDay[]
  /** Passengers reaching the hall per minute, per day. */
  arrivals: number[][]
  /** Per day, true for minutes inside a data gap. */
  masks: boolean[][]
  /** Per day, true for minutes inside a gap or in the recovery time after it. */
  waitMasks: boolean[][]
  byDay: Flight[][]
  waits: Record<SpeedKey, number[][]>
  cap: Capacity
  meanOpen: number[]
  meanArr: number[]
  p10Mid: number[]
  p50Mid: number[]
  p90Mid: number[]
  nMid: number[]
  /** The data the model was built from. */
  data: AshaData
}

export interface Landing {
  day: string
  min: number
  wide: boolean
}

/** An international flight by callsign. */
export interface FlightEntry {
  cs: string
  no: string
  origin: string
  type: string
  wide: boolean
  landings: Landing[]
  /** Usual landing minute: the median landing, unwrapped around midnight. */
  usual: number
  /** Largest distance in minutes from the usual time. */
  spread: number
}

export type FlightIndex = Record<string, FlightEntry>

export interface Summary {
  n: number
  median: number
  p10: number
  p90: number
}

export interface Dist extends Summary {
  noData: boolean
}

export interface Count {
  n: number
  p: number
  over: number | null
  /** Days over for a window of 0 (and every known flight); null otherwise. */
  x: number | null
  noData?: boolean
}

export interface KnownWaits {
  landings: number
  n: number
  values: Record<Speed, number[]>
}

export type Verdict = 'book' | 'consider' | 'skip'

export interface MixResult {
  share: number
  flights: number
  wideFlights: number
}

/** The inputs of `evaluate`. `t` is the landing minute, `tol` the max wait, `buf` the early/late window, `fl` a callsign or "". */
export interface EvalState {
  t: number
  tol: number
  buf: number
  fl: string
}

export interface Evaluation {
  t: number
  buf: number
  own: boolean
  flightKnown: boolean
  landings: number
  usableLandings: number
  walk: number
  wideShare: number
  mix: MixResult
  hall: number
  dist: Summary | Dist
  est: number
  range: { lo: number; hi: number }
  count: Record<Speed, Count>
  verdict: Verdict
  /** The slow scenario reaches the book share while the verdict is not book: the answer hinges on capacity. */
  capacityWarning: boolean
  before: number
  share: number
  flightsInWindow: number | null
  daysCounted: number
}

export interface Holiday {
  name: string
  start: number
  end: number
  anchor: number | null
}

export interface DaySummary {
  flights: number
  seats: number
}
