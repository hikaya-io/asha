'use client'
import { useEffect } from 'react'
import { publicPath } from '@/lib/site'
/**
 * The old links, /?a=<code>, now go to /<code>/ and keep the hash that holds the inputs. An unknown
 * or missing code stays on the default airport. Only the home page uses it. A plain location change,
 * not the router: the page's own hash updates would otherwise cancel a router navigation in flight.
 */
export function AirportRedirect({ codes }: { codes: string[] }) {
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get('a')
    if (want && codes.includes(want)) {
      window.location.replace(publicPath(`/${encodeURIComponent(want)}/`) + window.location.hash)
    }
  }, [codes])
  return null
}
