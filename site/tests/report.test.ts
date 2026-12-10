import { describe, expect, it } from 'vitest'
import { contextFromLocation, reportUrl } from '@/lib/report'

const ctx = contextFromLocation(
  {
    href: 'https://x.test/sgn/#t=16:05&d=2027-01-10&fl=VJ821',
    hash: '#t=16:05&d=2027-01-10&fl=VJ821',
  },
  'sgn',
  'UA/1',
)

describe('reportUrl', () => {
  it('opens the named template and fills the wait report from the hash', () => {
    const u = new URL(reportUrl('wait-report', ctx))
    expect(u.pathname).toBe('/hikaya-io/asha/issues/new')
    expect(u.searchParams.get('template')).toBe('wait-report.yml')
    expect(u.searchParams.get('airport')).toBe('SGN')
    expect(u.searchParams.get('landing_date')).toBe('2027-01-10')
    expect(u.searchParams.get('landing_time')).toBe('16:05')
    expect(u.searchParams.get('flight')).toBe('VJ821')
    expect(u.searchParams.get('page')).toBe(ctx.page)
  })
  it('adds the device to a bug and leaves the airport off a suggestion', () => {
    expect(new URL(reportUrl('bug', ctx)).searchParams.get('device')).toBe('UA/1')
    expect(new URL(reportUrl('suggestion', ctx)).searchParams.has('airport')).toBe(false)
  })
})
