/**
 * Canonical origin, no trailing slash, with any base path. Copied from disha-trails (src/lib/site.ts):
 * a production build without NEXT_PUBLIC_SITE_URL fails on purpose, since a wrong canonical or
 * sitemap host costs more to undo than a failed build. Local builds read it from .env.local.
 */
export function getSiteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '')
  if (url) return url
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set NEXT_PUBLIC_SITE_URL (see .env.example) before building for production.')
  }
  return 'http://localhost:3000'
}

/**
 * Whether search engines may index the site. Off unless the build sets
 * NEXT_PUBLIC_ALLOW_INDEXING=true: every page is then noindex and robots.txt names no sitemap.
 */
export const ALLOW_INDEXING = process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true'

/** Absolute URL for a site path such as "/privacy/". */
export function absoluteUrl(path: string): string {
  return `${getSiteUrl()}${path}`
}
