'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ManageCookiesButton } from '@/components/ManageCookiesButton'
import { Container } from '@/components/Container'
import { GTM_ID } from '@/lib/analytics'
import { publicPath } from '@/lib/site'

/** One row: "Made by Hikaya", then the data credit and links, or on the privacy page a link back. */
export function SiteFooter() {
  const privacy = /^\/privacy\/?$/.test(usePathname())
  return (
    <footer className="site-footer">
      <Container className="footer-row">
        <p>
          <span className="made-by">
            Made by{' '}
            <a href="https://hikaya.io" aria-label="Hikaya">
              {/* A fixed-size SVG from public/; the export has no image optimizer to use. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={publicPath('/hikaya-logo.svg')} alt="Hikaya" width={60} height={20} />
            </a>
          </span>
        </p>
        {privacy ? (
          <p>
            <Link href="/">Back to the check</Link>
            {GTM_ID && (
              <>
                {' · '}
                <ManageCookiesButton>manage cookies</ManageCookiesButton>
              </>
            )}
          </p>
        ) : (
          <p>
            <Link href="/privacy/#credits">data credits</Link> ·{' '}
            <Link href="/privacy/">privacy</Link>
            {GTM_ID && (
              <>
                {' · '}
                <ManageCookiesButton>manage cookies</ManageCookiesButton>
              </>
            )}
          </p>
        )}
      </Container>
    </footer>
  )
}
