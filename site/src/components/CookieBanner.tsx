'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/Button'
import { CONSENT_EVENT, readConsent, saveConsent } from '@/lib/consent'

/** Shown until a choice is saved. Two equal buttons; scrolling or silence is not consent. */
export function CookieBanner() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const update = () => setVisible(readConsent() === null)
    update()
    window.addEventListener(CONSENT_EVENT, update)
    return () => window.removeEventListener(CONSENT_EVENT, update)
  }, [])
  if (!visible) return null
  return (
    <section className="cookie-banner" aria-label="Cookie consent">
      <div>
        <p className="cookie-title">We use cookies</p>
        <p>
          We use essential cookies to make this site work. With your consent, we also use analytics
          cookies to understand how it is used and to improve it. You can change your choice at any
          time. Read our <Link href="/privacy/">Privacy Policy</Link>.
        </p>
      </div>
      <div className="cookie-actions">
        <Button onClick={() => saveConsent(false)}>Essential only</Button>
        <Button onClick={() => saveConsent(true)}>Accept all</Button>
      </div>
    </section>
  )
}
