'use client'
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
/**
 * The "i" button. Its text shows on hover and on focus (so a tap works too) and stays while the
 * pointer is on it. Escape hides it until the pointer or focus leaves (WCAG 1.4.13). `end` opens the
 * text leftward from the right edge.
 */
export function Tip({
  id,
  about,
  end,
  children,
}: {
  id: string
  about: string
  end?: boolean
  children: React.ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [off, setOff] = useState(false)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      const el = ref.current
      if (el && (el.matches(':hover') || el.contains(document.activeElement))) setOff(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <span
      ref={ref}
      className={clsx('tipwrap', end && 'tip-end', off && 'tip-off')}
      onMouseLeave={() => setOff(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOff(false)
      }}
    >
      <button
        type="button"
        className="info"
        aria-label={`About ${about}`}
        aria-describedby={`tip-${id}`}
      >
        i
      </button>
      <span role="tooltip" id={`tip-${id}`} className="tip">
        {children}
      </span>
    </span>
  )
}
