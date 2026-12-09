import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** SHA-256 of a value's JSON, as scripts/golden.mjs computes it (exact numbers, key order as built). */
export function sha(v: unknown): string {
  return createHash('sha256').update(JSON.stringify(v)).digest('hex')
}

const r6 = (n: unknown) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : n

/**
 * Brings a port's output to the form stored in the golden files: through JSON (NaN becomes null, undefined keys drop)
 * and rounded to 6 decimals as scripts/golden.mjs does. There is no tolerance beyond that rounding.
 */
export function asGolden<T = unknown>(v: unknown): T {
  const round = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(round)
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, round(y)]))
        : r6(x)
  return round(JSON.parse(JSON.stringify(v ?? null))) as T
}

// The golden files are plain JSON read by tests that index into them; typing them would repeat the script's output shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readGolden(name: string): any {
  return JSON.parse(readFileSync(join(__dirname, '..', 'golden', name), 'utf8'))
}
