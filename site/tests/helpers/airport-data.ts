import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expandData } from '@/lib/model'
import type { AshaAirport, AshaData, AshaDataFile } from '@/types'
/**
 * Reads `public/data/<code>.json` (the file the page fetches). The goldens in tests/golden were made
 * from the old page's copy of the same two objects; only the `generated` timestamps differ.
 */
export function loadAirport(code = 'sgn'): {
  airport: AshaAirport
  file: AshaDataFile
  data: AshaData
} {
  const path = join(__dirname, '..', '..', 'public', 'data', `${code}.json`)
  const json = JSON.parse(readFileSync(path, 'utf8')) as {
    airport?: AshaAirport
    data?: AshaDataFile
  }
  if (!json.airport || !json.data) throw new Error(`${path} has no airport and data`)
  return { airport: json.airport, file: json.data, data: expandData(json.data) }
}
