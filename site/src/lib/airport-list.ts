import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { AirportListItem } from '@/types'

/**
 * The airports the site offers, default first, read at build time from public/data/airports.json
 * (the same list the legacy airports.js held). Server code only: the header, the sitemap and the
 * airport pages take it from here instead of fetching it in the browser.
 */
export function getAirportList(): AirportListItem[] {
  const file = path.join(process.cwd(), 'public', 'data', 'airports.json')
  const list: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`${file} must be a non-empty list of airports.`)
  }
  return list as AirportListItem[]
}
