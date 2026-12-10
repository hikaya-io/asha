import { describe, expect, it } from 'vitest'
import { reportUrl } from '@/lib/report'

const ctx = {
  airport: 'SGN',
  page: 'https://x.test/sgn/#t=16:05&d=2027-01-10&fl=VJC821',
  userAgent: 'UA/1',
  landingDate: '2027-01-10',
  landingTime: '16:05',
  flight: 'VJ821',
}

describe('reportUrl', () => {
  it('opens the named template and fills the wait report from the page inputs', () => {
    const u = new URL(reportUrl('wait-report', ctx))
    expect(u.pathname).toBe('/hikaya-io/asha/issues/new')
    expect(u.searchParams.get('template')).toBe('wait-report.yml')
    expect(u.searchParams.get('airport')).toBe('SGN')
    expect(u.searchParams.get('landing_date')).toBe('2027-01-10')
    expect(u.searchParams.get('landing_time')).toBe('16:05')
    expect(u.searchParams.get('flight')).toBe('VJ821')
    expect(u.searchParams.get('page')).toBe(ctx.page)
  })
  it('fills the page and device on feedback, without the wait fields', () => {
    const u = new URL(reportUrl('feedback', ctx))
    expect(u.searchParams.get('template')).toBe('feedback.yml')
    expect(u.searchParams.get('page')).toBe(ctx.page)
    expect(u.searchParams.get('device')).toBe('UA/1')
    expect(u.searchParams.has('airport')).toBe(false)
    expect(u.searchParams.has('landing_date')).toBe(false)
  })
  it('leaves out the inputs the reader did not enter', () => {
    const u = new URL(reportUrl('wait-report', { airport: 'SGN', page: 'p', userAgent: 'UA/1' }))
    expect(u.searchParams.get('airport')).toBe('SGN')
    expect(u.searchParams.has('landing_time')).toBe(false)
    expect(u.searchParams.has('landing_date')).toBe(false)
    expect(u.searchParams.has('flight')).toBe(false)
  })
})
