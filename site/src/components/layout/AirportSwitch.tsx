'use client'

import { usePathname, useRouter } from 'next/navigation'
import type { AirportListItem } from '@/types'

/**
 * The airport switch in the header. Shown only with two or more airports and only on an airport
 * page (/ is the default airport, /<code>/ the others), not on the privacy page. A change goes to
 * that airport's page.
 */
export function AirportSwitch({ airports }: { airports: AirportListItem[] }) {
  const pathname = usePathname()
  const router = useRouter()
  const segment = pathname.replace(/^\/+|\/+$/g, '')
  const current = segment === '' ? airports[0] : airports.find((a) => a.code === segment)
  if (airports.length < 2 || !current) return null
  return (
    <select
      id="airport-select"
      className="airport-select"
      aria-label="Airport"
      value={current.code}
      onChange={(e) => router.push(`/${e.target.value}/`)}
    >
      {airports.map((a) => (
        <option key={a.code} value={a.code}>
          {a.iata} {a.name}
        </option>
      ))}
    </select>
  )
}
