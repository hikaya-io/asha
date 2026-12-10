import { REPO_URL } from '@/lib/site'

/** The issue forms in `.github/ISSUE_TEMPLATE/`, by file name. */
export type ReportKind = 'wait-report' | 'feedback'

/** What the reader has entered on the page, to fill the wait report. Only fields they set are present. */
export interface PageInputs {
  /** YYYY-MM-DD. */
  landingDate?: string
  /** HH:MM, 24 hour. */
  landingTime?: string
  /** Flight number, such as VJ821. */
  flight?: string
}
export interface ReportContext extends PageInputs {
  /** Airport code, such as "SGN". */
  airport: string
  /** The page address with the hash that holds the inputs. */
  page: string
  userAgent: string
}
// The airport page writes its inputs here as they change; the help menu, which sits outside the page, reads them when
// it opens. One module-level value is enough for a single page with one menu.
let pageInputs: PageInputs = {}
export function setPageInputs(v: PageInputs) {
  pageInputs = v
}
export function getPageInputs(): PageInputs {
  return pageInputs
}
/**
 * A link that opens GitHub's issue form with some fields filled in. GitHub fills a form field from the
 * query parameter named after the field's `id`. The labels come from the template, so the page sets none.
 */
export function reportUrl(kind: ReportKind, c: ReportContext): string {
  const q = new URLSearchParams({ template: `${kind}.yml`, page: c.page })
  if (kind === 'wait-report') {
    q.set('airport', c.airport)
    if (c.landingDate) q.set('landing_date', c.landingDate)
    if (c.landingTime) q.set('landing_time', c.landingTime)
    if (c.flight) q.set('flight', c.flight)
  } else q.set('device', c.userAgent)
  return `${REPO_URL}/issues/new?${q.toString()}`
}
