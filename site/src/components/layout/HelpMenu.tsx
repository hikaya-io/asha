'use client'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { getPageInputs, reportUrl } from '@/lib/report'
import type { ReportKind } from '@/lib/report'

const ITEMS: { kind: ReportKind; label: string }[] = [
  { kind: 'wait-report', label: 'Share a real wait' },
  { kind: 'feedback', label: 'Report a problem or idea' },
]

/**
 * The round help button fixed to the bottom-right corner (as in minou). It opens a short menu above it; each choice
 * opens GitHub's new-issue form for that kind with the page address filled in. The wait report also gets the landing
 * time, date and flight the reader entered on the page. The site has no server, so the reader needs a GitHub account
 * to send it. Escape or a click outside closes the menu.
 */
export function HelpMenu({ defaultAirport }: { defaultAirport: string }) {
  const pathname = usePathname()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  // The links are built on open, so they carry the inputs as they are then.
  const [links, setLinks] = useState<Record<ReportKind, string> | null>(null)

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  function toggle() {
    if (!open) {
      const m = /^\/([a-z]{3,4})\/?$/i.exec(pathname)
      const ctx = {
        ...getPageInputs(),
        airport: (m ? m[1] : defaultAirport).toUpperCase(),
        page: window.location.href,
        userAgent: navigator.userAgent,
      }
      setLinks(
        Object.fromEntries(ITEMS.map((i) => [i.kind, reportUrl(i.kind, ctx)])) as Record<
          ReportKind,
          string
        >,
      )
    }
    setOpen(!open)
  }

  return (
    <div ref={ref} className="help-menu">
      <button
        type="button"
        className="help-button"
        aria-label="Help and feedback"
        aria-expanded={open}
        aria-controls="help-list"
        onClick={toggle}
      >
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9.25" />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.2"
          />
          <circle cx="12" cy="16.75" r=".6" fill="currentColor" stroke="none" />
        </svg>
      </button>
      {open && links && (
        <ul id="help-list" className="help-list">
          {ITEMS.map((i) => (
            <li key={i.kind}>
              <a
                href={links[i.kind]}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
              >
                {i.label}
              </a>
            </li>
          ))}
          <li className="help-note">
            Opens GitHub. You need to be logged into to report an issue.
          </li>
        </ul>
      )}
    </div>
  )
}
