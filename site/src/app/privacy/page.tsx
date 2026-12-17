import type { Metadata } from 'next'
import { ManageCookiesButton } from '@/components/ManageCookiesButton'
import { GTM_ID } from '@/lib/analytics'
import { absoluteUrl } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Privacy',
  description: 'Privacy and data credits for the airport immigration fast-track check.',
  alternates: { canonical: absoluteUrl('/privacy/') },
}

/** Ported from legacy/privacy.html; the text is unchanged. */
export default function PrivacyPage() {
  return (
    <main id="main" className="wrap prose">
      <h1>Privacy</h1>
      <p>
        This site is published by Hikaya. It loads no ads and has no accounts or forms. Your landing
        time and other inputs stay in your browser: they are kept in the page address after the #
        sign, which browsers do not send to the server.
      </p>
      {GTM_ID ? (
        <>
          <h2 className="h-medium">How we use cookies and similar technologies</h2>
          <p>
            The site stores a small amount of information in your browser and measures how the site
            is used. You can turn the measuring off at any time with manage cookies in the footer.
          </p>
          <ul>
            <li>
              <strong>Strictly necessary.</strong> Your browser keeps your cookie choice, your light
              or dark theme and your time format. These are always on.
            </li>
            <li>
              <strong>Analytics, on unless you turn it off.</strong> Google Analytics, loaded
              through Google Tag Manager, sets cookies and records how you use the site, such as the
              pages you view, the links you click and how far you scroll. If you turn analytics off,
              it stops running and we delete its cookies.
            </li>
          </ul>
          <p>
            Your choice is saved in your browser for 12 months. Manage it here:{' '}
            <ManageCookiesButton>manage cookies</ManageCookiesButton>.
          </p>
          <p>
            <strong>Google Analytics.</strong> Google processes this data under its{' '}
            <a href="https://google.com/analytics/terms/us.html">
              Google Analytics Terms of Service
            </a>{' '}
            and the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. You can
            read more about{' '}
            <a href="https://policies.google.com/technologies/partner-sites">
              how Google uses data from sites that use its services
            </a>
            . You can also install the{' '}
            <a href="https://tools.google.com/dlpage/gaoptout/">
              Google Analytics Opt-out Browser Add-on
            </a>
            . Google Analytics data is kept for up to 14 months.
          </p>
        </>
      ) : (
        <p>
          It sets no cookies and runs no analytics. Your browser remembers your theme and time
          format on this device.
        </p>
      )}
      <p>
        The site is hosted on GitHub Pages. GitHub receives your IP address and browser details to
        serve the pages, under its own privacy policy.
      </p>
      <h2 id="credits" className="h-medium">
        Data credits
      </h2>
      <p>The flight counts, routes and map on this site use these sources.</p>
      <ul className="credits">
        <li>
          <a href="https://github.com/adsblol/globe_history">adsb.lol globe_history</a>, licensed{' '}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>. Contains
          information from adsb.lol globe_history, which is made available under the Open Database
          License (ODbL).
        </li>
        <li>
          <a href="https://github.com/vradarserver/standing-data">vradarserver standing-data</a>,
          licensed <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>.
        </li>
        <li>
          <a href="https://www.naturalearthdata.com/">Natural Earth</a> land outlines, public
          domain.
        </li>
        <li>Fonts: DM Sans and Geist Mono, under the SIL Open Font License.</li>
      </ul>
      <p>
        The arrivals table built from adsb.lol data is shared under the same license, as CSV files
        on the <a href="https://github.com/hikaya-io/asha/tree/data">data branch</a> of the GitHub
        repo.
      </p>
      <h2 className="h-medium">Everything else</h2>
      <p>
        Hikaya&apos;s full privacy policy, including who is responsible for your data, your rights
        and how to contact us, is at <a href="https://hikaya.io/privacy/">hikaya.io/privacy</a>.
      </p>
    </main>
  )
}
