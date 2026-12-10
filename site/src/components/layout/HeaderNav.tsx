'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

const SECTIONS = [
  { id: 'check', label: 'check' },
  { id: 'charts', label: 'charts' },
  { id: 'flights', label: 'flights' },
  { id: 'method', label: 'methodology' },
]

// The sections appear when the airport's data has loaded, so they are looked up on every use.
function section(i: number) {
  return document.getElementById(SECTIONS[i].id)
}

/**
 * The header's links. On the privacy page: the check and privacy. On an airport page: the page's
 * sections, with the one being read marked. The URL hash holds the inputs, so these links scroll
 * with JavaScript and leave the hash alone.
 */
export function HeaderNav() {
  const pathname = usePathname()
  if (/^\/privacy\/?$/.test(pathname)) {
    return (
      <nav aria-label="Site" className="nav">
        <ul>
          <li>
            <Link href="/">check</Link>
          </li>
          <li>
            <Link href="/privacy/" aria-current="true">
              privacy
            </Link>
          </li>
        </ul>
      </nav>
    )
  }
  return <SectionNav />
}

function SectionNav() {
  const [active, setActive] = useState(-1)

  useEffect(() => {
    let ticking = false
    /* The current section is the last one whose top has passed a line a third of the way down the
       screen. At the very bottom of the page the last section wins, since it may be too short to
       reach that line. */
    function spy() {
      ticking = false
      if (!section(0)) return setActive(-1)
      const line = window.innerHeight / 3
      let found = 0
      SECTIONS.forEach((_, i) => {
        const el = section(i)
        if (el && el.getBoundingClientRect().top <= line) found = i
      })
      if (
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 &&
        section(SECTIONS.length - 1)
      ) {
        found = SECTIONS.length - 1
      }
      setActive(found)
    }
    function onScroll() {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(spy)
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', spy)
    // The page grows when the data arrives, which moves the sections without a scroll.
    const resize = new ResizeObserver(spy)
    resize.observe(document.documentElement)
    spy()
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', spy)
      resize.disconnect()
    }
  }, [])

  function go(e: React.MouseEvent, i: number) {
    e.preventDefault()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section(i)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    setActive(i)
  }
  return (
    <nav aria-label="Sections" className="nav">
      <ul>
        {SECTIONS.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              data-nav={s.id}
              aria-current={i === active ? 'true' : undefined}
              onClick={(e) => go(e, i)}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
