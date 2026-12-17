import { describe, expect, it } from 'vitest'
import { CONSENT_KEY, CONSENT_VERSION, readConsent, saveConsent } from '@/lib/consent'
import { REQUIRE_CONSENT, analyticsAllowed, describeClick, pageType } from '@/lib/analytics'

function memoryStore(initial?: string) {
  const data = new Map<string, string>(initial ? [[CONSENT_KEY, initial]] : [])
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}
const now = Date.UTC(2027, 0, 10)
const stored = (o: object) => JSON.stringify({ version: CONSENT_VERSION, savedAt: now, ...o })

describe('readConsent', () => {
  it('reads a saved choice', () => {
    expect(readConsent(memoryStore(stored({ analytics: true })), now)?.analytics).toBe(true)
    expect(readConsent(memoryStore(stored({ analytics: false })), now)?.analytics).toBe(false)
  })
  it('treats missing or malformed values as no choice', () => {
    expect(readConsent(memoryStore(), now)).toBeNull()
    expect(readConsent(memoryStore('nope'), now)).toBeNull()
    expect(readConsent(memoryStore(stored({ analytics: 'yes' })), now)).toBeNull()
    expect(readConsent(null, now)).toBeNull()
  })
  it('asks again after 12 months or when the version changes', () => {
    const later = Date.UTC(2028, 0, 10)
    expect(readConsent(memoryStore(stored({ analytics: true })), later - 1)).not.toBeNull()
    expect(readConsent(memoryStore(stored({ analytics: true })), later)).toBeNull()
    expect(readConsent(memoryStore(stored({ analytics: true, version: 99 })), now)).toBeNull()
  })
  it('round-trips through saveConsent', () => {
    const store = memoryStore()
    saveConsent(true, store, now)
    expect(readConsent(store, now)?.analytics).toBe(true)
  })
})

describe('analyticsAllowed', () => {
  it('is on by default and off once turned off, while consent is not required', () => {
    expect(REQUIRE_CONSENT).toBe(false)
    expect(analyticsAllowed(undefined)).toBe(true)
    expect(analyticsAllowed(true)).toBe(true)
    expect(analyticsAllowed(false)).toBe(false)
  })
})

describe('pageType', () => {
  it('groups the site pages', () => {
    expect(pageType('/')).toBe('home')
    expect(pageType('/sgn/')).toBe('airport')
    expect(pageType('/privacy/')).toBe('privacy')
    expect(pageType('/other/x')).toBe('other')
  })
})

describe('describeClick', () => {
  it('ignores non-elements', () => {
    expect(describeClick(null)).toBeNull()
  })
})
