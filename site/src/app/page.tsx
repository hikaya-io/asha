import type { Metadata } from 'next'
import { AirportRedirect } from '@/components/asha/AirportRedirect'
import { getAirportList } from '@/lib/airport-list'
import { AirportPage, airportMetadata } from './[airport]/AirportPage'
/** The default airport is the first in the list (the pipeline writes it first). */
const airports = getAirportList()
export function generateMetadata(): Metadata {
  return airportMetadata(airports[0].code)
}
/** `/` shows the default airport. `/?a=<code>`, the old link form, goes to `/<code>/`. */
export default function Home() {
  return (
    <>
      <AirportRedirect codes={airports.map((a) => a.code)} />
      <AirportPage code={airports[0].code} />
    </>
  )
}
