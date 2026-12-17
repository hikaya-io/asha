# Analytics and cookies

How measurement works on the asha site, and what to set up in Google Tag Manager (GTM) and Google Analytics 4 (GA4). Follows disha-trails (`~/Projects/disha-trails/docs/analytics.md`) and the analytics-consent skill. Not legal advice.

**Current state:** `REQUIRE_CONSENT` in `site/src/lib/analytics.ts` is `false`, as on disha-trails. GTM loads on every page and events are sent by default, with no banner. The footer's "manage cookies" turns analytics off (cookies deleted, page reloads). The privacy page says so. Set `REQUIRE_CONSENT` to `true` to show the banner and load GTM only after "Accept all", and rewrite the privacy page's cookie section to match.

## What runs, and when

| Part | Runs | Stores | Controlled by |
|---|---|---|---|
| Strictly necessary | Always | The cookie choice, theme and time format (`localStorage`) | Not optional |
| Google Analytics via GTM | By default, until turned off | Google cookies (`_ga`, `_ga_<id>`) | The visitor, in "manage cookies" |

- Off unless `NEXT_PUBLIC_GTM_ID` is set at build time (repo variable, passed in `.github/workflows/deploy.yml`). Without it there is no analytics, no "manage cookies" link, and the privacy page says the site runs none. Local builds and `yarn dev` send nothing unless you set it.
- Choice: `asha-consent` in `localStorage`, kept for 12 months. After that analytics is on again by default. Raise `CONSENT_VERSION` in `site/src/lib/consent.ts` to reset everyone's choice, and do so before adding any ad or marketing tag.
- Turning analytics off deletes the Google cookies and reloads the page.
- No cookieless counter (no server to count on). Visits by people who turn analytics off, or who block Google, are not counted.
- Code: `site/src/lib/consent.ts`, `site/src/lib/analytics.ts`, `site/src/components/Analytics.tsx`, `CookieDialog.tsx`, `ManageCookiesButton.tsx`. `CookieBanner.tsx` renders only when `REQUIRE_CONSENT` is true.

## Events sent to GTM

All go through `track()`, and only while analytics is allowed.

| Event | When | Parameters |
|---|---|---|
| `page_meta` | Each page and route change | `page_type`: `home`, `airport`, `privacy`, `other` |
| `cta_click` | Any link click, or a button with `data-cta` | `cta_name`, `link_text`, `link_destination`, `cta_area` |
| `scroll_depth` | 25, 50, 75, 100 percent, once each per page | `percent` |
| `engaged_time` | 15, 30, 60, 120, 180 seconds of visible time | `seconds` |

`page_meta` gets no tag of its own. Its `page_type` stays in the dataLayer and goes out with the events after it. It is not on the automatic `page_view`, because `page_meta` arrives after it.

## Setup

Container: `GTM-PL4XRC7S`. GA4 property and web stream: not recorded yet.

1. GA4: create the property and a web stream for the site's address. Copy its measurement ID (`G-…`).
2. Run `python3 gtm/generate-events.py G-… > gtm/asha-events.json` from the repo root. It writes a merge-only file: a Google tag on All Pages, a `DLV - …` variable per parameter, and a trigger and GA4 event tag per event. If the container already has a Google tag for that ID (a container made from GA4 does), set `INCLUDE_GOOGLE_TAG = False` first, or page views are counted twice.
3. GTM, Admin, Import Container: the file, workspace **New**, **Merge**, **Rename conflicting**. The preview must show only added items. Open one tag to check the ID, preview against the site, then Submit and Publish.
4. GitHub, repo Settings, Secrets and variables, Actions, Variables: add `NEXT_PUBLIC_GTM_ID` = `GTM-PL4XRC7S`. The next deploy turns analytics on.
5. GA4 data stream, Enhanced measurement: **Page changes based on browser history events** on, **Scrolls** off.
6. GA4 custom definitions, event-scoped: `page_type`, `cta_name`, `link_destination`, `cta_area`, `percent`, `seconds`. Type the names by hand.
7. Data retention 14 months (the privacy page says 14). Google signals off. Add an internal traffic exclusion.

## Verify

- `curl -s "https://www.googletagmanager.com/gtm.js?id=GTM-PL4XRC7S"` contains the `G-…` ID and each event name.
- Clean Incognito window, no ad blocker: no banner. `gtm.js` loads, and `g/collect` requests with `tid=<G-…>` return 204. GA4 Realtime shows the visit. Turn analytics off in "manage cookies": the page reloads, the `_ga` cookies are gone and no more `collect` requests go out.
