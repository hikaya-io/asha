import type { Metadata } from 'next'
import { AshaApp } from '@/components/asha/AshaApp'
import { readAirportSite } from './airport-file'
// The legacy page's own text, used when an airport's settings leave `site` empty.
const TITLE = 'Airport immigration: should you book fast track?'
const LEDE = 'Enter your landing time to see the likely queue.'
const DESCRIPTION =
  'Enter your landing time and see how crowded immigration is likely to be, and whether fast track is worth booking.'
/** The title and description of an airport's page, from its `site` settings. */
export function airportMetadata(code: string): Metadata {
  const { site } = readAirportSite(code)
  return {
    // The layout's template would add " | Airport immigration"; the airport's title stands alone.
    title: { absolute: site.title || TITLE },
    description: site.description || DESCRIPTION,
  }
}
/** One airport's page: the title and lede render at build time, the dashboard loads its data in the browser. */
export function AirportPage({ code }: { code: string }) {
  const { site } = readAirportSite(code)
  const intro = (
    <>
      <div className="intro">
        <h1 id="page-title">{site.title || TITLE}</h1>
        <p className="lede" id="page-lede">
          {site.lede || LEDE}
        </p>
      </div>
      <noscript>
        <p className="callout">This page needs JavaScript to run the model.</p>
      </noscript>
    </>
  )
  return <AshaApp code={code} intro={intro} />
}
