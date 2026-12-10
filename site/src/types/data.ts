/** The data file for one airport (`ASHA_DATA` in the legacy `data/<code>.js`, written by pipeline/clean.py). */

export type FlightClass = 'international' | 'domestic' | 'cargo' | 'other' | 'unresolved'
export type Confidence = 'high' | 'medium' | 'low'

/** A day of data. `gaps` are [start, end) minutes of the day with no recorded arrivals. `arrivals` is the number of flights of the day. */
export interface DataDay {
  date: string
  weekday?: string
  gaps?: [number, number][]
  arrivals: number
}

export interface DataSource {
  name: string
  url: string
  license: string
  license_url: string
  notice?: string
}

/** Airport coordinates and names: [lat, lon, name, city]. */
export type DataAirport = [number, number, string, string]

/**
 * The compact flight columns. Row i belongs to the day found by walking `days[].arrivals`; `m` is the minutes since the
 * previous flight of that day (a running sum mod 1440 gives the minute of the day) and `t` indexes `templates`.
 */
export interface CompactFlights {
  t: number[]
  m: number[]
}

/** [callsign, origin index, type index, seats, class index, confidence index, note index]. */
export type FlightTemplate = [string, number, number, number, number, number, number]

export interface DataTables {
  /** [airport code, country]. */
  origin: [string, string][]
  /** [aircraft type, 1 for wide body]. */
  type: [string, number][]
  cls: FlightClass[]
  conf: Confidence[]
  note: string[]
}

/** The file as stored: flights are compact. */
export interface AshaDataFile {
  generated: string
  updated: string
  window_days: number
  keep_days: string[]
  sources: DataSource[]
  /** Code of the airport the data is for, such as "SGN". */
  home: string
  airports: Record<string, DataAirport>
  /** ICAO airline prefix to IATA code. */
  airlines: Record<string, string>
  source: string
  days: DataDay[]
  tables: DataTables
  templates: FlightTemplate[]
  flights: CompactFlights
}

/** One landing, expanded from the compact columns. `min` is the minute of the local day. */
export interface Flight {
  day: string
  min: number
  cs: string
  origin: string
  country: string
  type: string
  wide: boolean
  seats: number
  cls: FlightClass
  conf: Confidence
  note: string
}

/** The same data with the flights expanded; what the model reads. */
export interface AshaData extends Omit<AshaDataFile, 'flights'> {
  flights: Flight[]
}
