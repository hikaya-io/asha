import type { AshaAirport, AshaDataFile } from '@/types'
/** `public/data/<code>.json`: the airport's settings and its data, as pipeline/clean.py writes them. */
export interface AirportFile {
  license: string
  airport: AshaAirport
  data: AshaDataFile
}
