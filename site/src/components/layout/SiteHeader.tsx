import { Container } from '@/components/Container'
import { Logo } from '@/components/Logo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { AirportSwitch } from '@/components/layout/AirportSwitch'
import { HeaderNav } from '@/components/layout/HeaderNav'
import type { AirportListItem } from '@/types'

/**
 * Fixed glass bar (.site-header and .glass-bar in globals.css): logo, page links, the airport
 * switch (two or more airports only) and the theme word. Below 640 px the links drop to their own row.
 */
export function SiteHeader({ airports }: { airports: AirportListItem[] }) {
  return (
    <header className="site-header glass-bar">
      <Container className="header-row">
        <Logo />
        <HeaderNav />
        <AirportSwitch airports={airports} />
        <ThemeToggle />
      </Container>
    </header>
  )
}
