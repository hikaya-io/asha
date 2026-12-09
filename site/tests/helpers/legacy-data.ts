import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { expandData } from '@/lib/model'
import type { AshaAirport, AshaData, AshaDataFile } from '@/types'

/**
 * Reads the legacy `data/<code>.js` (a classic script that sets window.ASHA_AIRPORT and window.ASHA_DATA), which is the
 * input of the goldens. The future `public/data/<code>.json` is built from the same two objects.
 */
export function loadLegacy(code = 'sgn'): {
  airport: AshaAirport
  file: AshaDataFile
  data: AshaData
} {
  const path = join(__dirname, '..', '..', 'legacy', 'data', `${code}.js`)
  const window: { ASHA_AIRPORT?: AshaAirport; ASHA_DATA?: AshaDataFile } = {}
  vm.runInNewContext(readFileSync(path, 'utf8'), { window }, { filename: path })
  if (!window.ASHA_AIRPORT || !window.ASHA_DATA)
    throw new Error(`${path} did not set ASHA_AIRPORT and ASHA_DATA`)
  const file = window.ASHA_DATA
  return { airport: window.ASHA_AIRPORT, file, data: expandData(file) }
}
