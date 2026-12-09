import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { AirportSiteText } from '@/types'
/**
 * The page text of one airport (`site` in its settings), read at build time from public/data/<code>.json.
 * The model data in the same file is loaded in the browser, not here.
 */
export function readAirportSite(code: string): {
  name: string
  iata: string
  site: AirportSiteText
} {
  const file = path.join(process.cwd(), 'public', 'data', `${code}.json`)
  const parsed: { airport?: { name?: string; iata?: string; site?: AirportSiteText } } = JSON.parse(
    readFileSync(file, 'utf8'),
  )
  const a = parsed.airport
  if (!a) throw new Error(`${file} has no "airport" settings.`)
  return { name: a.name ?? code, iata: a.iata ?? code.toUpperCase(), site: a.site ?? {} }
}
