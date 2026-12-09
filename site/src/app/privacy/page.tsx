import type { Metadata } from 'next'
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
        This site is published by Hikaya. It sets no cookies, runs no analytics, loads no ads and
        has no accounts or forms. Your landing time and other inputs stay in your browser: they are
        kept in the page address after the # sign, which browsers do not send to the server. Your
        browser also remembers your theme and time format on this device.
      </p>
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
        The arrivals table built from adsb.lol data is shared under the same license. It is the CSV
        download under Methodology on the check page.
      </p>
      <h2 className="h-medium">Everything else</h2>
      <p>
        Hikaya&apos;s full privacy policy, including who is responsible for your data, your rights
        and how to contact us, is at <a href="https://hikaya.io/privacy/">hikaya.io/privacy</a>.
      </p>
    </main>
  )
}
