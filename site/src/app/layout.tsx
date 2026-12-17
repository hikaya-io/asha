import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { Analytics } from '@/components/Analytics'
import { CookieBanner } from '@/components/CookieBanner'
import { ThemeProvider } from '@/components/ThemeProvider'
import { HelpMenu } from '@/components/layout/HelpMenu'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { SiteHeader } from '@/components/layout/SiteHeader'
import { getAirportList } from '@/lib/airport-list'
import { GTM_ID, REQUIRE_CONSENT } from '@/lib/analytics'
import { ALLOW_INDEXING, getSiteUrl } from '@/lib/seo'
import './globals.css'

// The same files the legacy page loaded (legacy/fonts). The variables feed --font-body and
// --font-mono in globals.css.
const dmSans = localFont({
  src: [
    { path: './fonts/DMSans-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/DMSans-Medium.ttf', weight: '500', style: 'normal' },
    { path: './fonts/DMSans-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-dm-sans',
  display: 'swap',
})
const geistMono = localFont({
  src: './fonts/GeistMono-latin.woff2',
  weight: '100 900',
  style: 'normal',
  variable: '--font-geist-mono',
  display: 'swap',
})

// These titles are the legacy page's. A page sets `title: 'Privacy'` and gets "Privacy | Airport
// immigration", as the old privacy.html had. The airport pages replace the title with the airport's.
export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: 'Airport immigration: should you book fast track?',
    template: '%s | Airport immigration',
  },
  description:
    'Enter your landing time and see how crowded immigration is likely to be, and whether fast track is worth booking.',
  // Until indexing is switched on, every page is noindex. Links are still followed, so crawlers
  // see the tag on each page.
  ...(ALLOW_INDEXING ? {} : { robots: { index: false, follow: true } }),
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The legacy <meta name="color-scheme" content="light dark">.
  colorScheme: 'light dark',
}

/**
 * The shell: skip link, fixed header, the page, footer. Each page supplies its own <main id="main">.
 * The ThemeProvider's inline script sets the theme class on <html> before first paint.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  const airports = getAirportList()
  return (
    // suppressHydrationWarning: next-themes sets the class on <html> before React hydrates.
    <html lang="en" className={`${dmSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <ThemeProvider>
          <SiteHeader airports={airports} />
          {children}
          <SiteFooter />
          <HelpMenu defaultAirport={airports[0]?.code ?? ''} />
          {/* No container ID, no analytics, so nothing to choose. The banner shows only with the gate on. */}
          {GTM_ID && (
            <>
              {REQUIRE_CONSENT && <CookieBanner />}
              <Analytics />
            </>
          )}
        </ThemeProvider>
      </body>
    </html>
  )
}
