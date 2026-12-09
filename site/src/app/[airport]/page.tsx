import type { Metadata } from 'next'
import { getAirportList } from '@/lib/airport-list'
import { AirportPage, airportMetadata } from './AirportPage'
// Only the airports in public/data/airports.json have a page; anything else is a 404.
export const dynamicParams = false
export function generateStaticParams() {
  return getAirportList().map((a) => ({ airport: a.code }))
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ airport: string }>
}): Promise<Metadata> {
  const { airport } = await params
  return airportMetadata(airport)
}
export default async function Page({ params }: { params: Promise<{ airport: string }> }) {
  const { airport } = await params
  return <AirportPage code={airport} />
}
