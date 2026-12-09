/**
 * The airport's settings, as pipeline/clean.py writes them into the data file (`ASHA_AIRPORT` in the legacy
 * `data/<code>.js`): `airports/<code>/airport.json` without the pipeline-only keys. See README.md, "Fields in airport.json".
 */

/** A holiday peak: fixed (`from` and `to` as MM-DD, `to` may be earlier in the year than `from`) or lunar (around Tet). */
export interface HolidayRule {
  name: string
  from?: string
  to?: string
  lunar?: boolean
  daysBefore?: number
  daysAfter?: number
}

export interface AirportModelConfig {
  loadFactor: { ordinary: number; holiday: number }
  holidayTrafficUplift: number
  holidays?: HolidayRule[]
  /** Minutes from landing to the hall, narrow and wide bodies. */
  taxiWalkMin: { narrow: number; wide: number }
  deplaneSpreadMin: number
  booths: {
    min: number
    max: number
    clearLineMin?: number
    secondsPerPassenger: { fast: number; mid: number; slow: number }
  }
  holidayCapacityUplift?: number
  baseMin: number
  defaultToleranceMin: number
  toleranceOptionsMin: number[]
  defaultBufferMin: number
  minFlightDays: number
  verdict: { bookShare: number; considerShare: number; marginMin: number }
  fastTrack: { priceNote: string; howToBook: string }
  sources: { label: string; url: string }[]
}

export interface AirportSiteText {
  title?: string
  description?: string
  lede?: string
  tracker_note?: string
  home_passport?: string
  ordinary_days_note?: string
  example_flight_prefix?: string
}

export interface AshaAirport {
  code: string
  iata: string
  icao: string
  name: string
  city: string
  country: string
  country_name?: string
  default?: boolean
  location: { lat: number; lon: number }
  /** IANA time zone name. */
  timezone: string
  site: AirportSiteText
  model: AirportModelConfig
}

/** One entry of airports.js, the list behind the airport switch. */
export interface AirportListItem {
  code: string
  iata: string
  name: string
  city: string
}
