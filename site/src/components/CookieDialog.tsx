'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/Button'
import { analyticsAllowed } from '@/lib/analytics'
import { saveConsent } from '@/lib/consent'

/** Small centered dialog with the current choice. A native <dialog>, so no extra dependency. */
export function CookieDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [analytics, setAnalytics] = useState(() => analyticsAllowed())
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="cookie-dialog"
      aria-labelledby="cookie-dialog-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <h2 id="cookie-dialog-title">Cookie preferences</h2>
      <p>
        Choose what you are comfortable with. You can change this at any time. See our{' '}
        <Link href="/privacy/" onClick={() => ref.current?.close()}>
          privacy policy
        </Link>
        .
      </p>
      <div className="cookie-row">
        <input id="cookies-necessary" type="checkbox" checked disabled />
        <label htmlFor="cookies-necessary">
          <strong>Strictly necessary</strong>
          Remembers your cookie choice, your light or dark theme and your time format. Always on.
        </label>
      </div>
      <div className="cookie-row">
        <input
          id="cookies-analytics"
          type="checkbox"
          checked={analytics}
          onChange={(e) => setAnalytics(e.target.checked)}
        />
        <label htmlFor="cookies-analytics">
          <strong>Analytics</strong>
          Google Analytics shows us how visitors use the site, such as pages viewed and clicks, so
          we can improve it. It sets cookies in your browser.
        </label>
      </div>
      <Button
        onClick={() => {
          saveConsent(analytics)
          ref.current?.close()
        }}
      >
        Done
      </Button>
    </dialog>
  )
}
