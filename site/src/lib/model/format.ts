/** Whole number with thousands separators, "12,933". */
export function nf(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

export function round10(n: number): number {
  return Math.round(n / 10) * 10
}

export function median(list: number[]): number {
  const a = list.slice().sort((x, y) => x - y)
  const n = a.length
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2
}

export function mins(n: number): string {
  return Math.round(n) + ' min'
}

/** A share as "about N%" in whole percent; a share above 0 and under half a percent reads "under 1%". */
export function pctText(p: number): string {
  return p > 0 && p < 0.005 ? 'under 1%' : 'about ' + Math.round(p * 100) + '%'
}

export function dayText(n: number): string {
  return n + ' day' + (n === 1 ? '' : 's')
}

/** The pipeline's notes are written for the data, so the table gives a plain reason for any flight that is not high confidence. */
export function confReason(note: unknown): string[] {
  const n = String(note || '')
  const out: string[] = []
  if (/no type or route/.test(n)) out.push('charter operator, aircraft and route unknown')
  else if (/type unknown/.test(n)) out.push('aircraft unknown, seats guessed')
  if (/flight_no_heuristic|foreign_carrier/.test(n)) out.push('route not confirmed')
  if (/coverage gap/.test(n)) out.push('near a gap in the tracker data')
  return out
}
