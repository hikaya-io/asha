import { REPO_URL } from '@/lib/site'

/** The issue forms in `.github/ISSUE_TEMPLATE/`, by file name. */
export type ReportKind = 'wait-report' | 'data-problem' | 'bug' | 'suggestion'

export interface ReportContext {
  /** Airport code, such as "SGN". */
  airport: string
  /** The page address with the hash that holds the inputs. */
  page: string
  userAgent: string
  /** The inputs from the URL hash, used to fill the wait report. */
  landingDate?: string
  landingTime?: string
  flight?: string
}

/**
 * A link that opens GitHub's issue form with some fields filled in. GitHub fills a form field from the
 * query parameter named after the field's `id`. The labels come from the template, so the page sets none.
 */
export function reportUrl(kind: ReportKind, c: ReportContext): string {
  const q = new URLSearchParams({ template: `${kind}.yml`, page: c.page })
  if (kind !== 'suggestion') q.set('airport', c.airport)
  if (kind === 'wait-report') {
    if (c.landingDate) q.set('landing_date', c.landingDate)
    if (c.landingTime) q.set('landing_time', c.landingTime)
    if (c.flight) q.set('flight', c.flight)
  }
  if (kind === 'bug') q.set('device', c.userAgent)
  return `${REPO_URL}/issues/new?${q.toString()}`
}

/** Reads the inputs the URL hash holds (`d`, `t`, `fl`); see `readHash` in useAsha. */
export function contextFromLocation(
  loc: Pick<Location, 'href' | 'hash'>,
  airport: string,
  userAgent: string,
): ReportContext {
  const p = new URLSearchParams(loc.hash.replace(/^#/, ''))
  return {
    airport: airport.toUpperCase(),
    page: loc.href,
    userAgent,
    landingDate: p.get('d') ?? undefined,
    landingTime: p.get('t') ?? undefined,
    flight: p.get('fl') ?? undefined,
  }
}
