import type { MetadataRoute } from 'next'
import { getAirportList } from '@/lib/airport-list'
import { absoluteUrl } from '@/lib/seo'

// Required for the static export.
export const dynamic = 'force-static'

/** The home page (the default airport), one page per other airport, and the privacy page. */
export default function sitemap(): MetadataRoute.Sitemap {
  const [, ...others] = getAirportList()
  return [
    { url: absoluteUrl('/') },
    ...others.map((a) => ({ url: absoluteUrl(`/${a.code}/`) })),
    { url: absoluteUrl('/privacy/') },
  ]
}
