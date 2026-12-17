# site/

The asha page: a Next.js 15 (App Router, React 19, TypeScript, Tailwind 4) static export, ported from the plain HTML/JS/CSS page that sits in `legacy/` until it moves out of the repo. It behaves and looks as the old page did (checked 2026-12-09, see "Parity check"); restyling comes next.

## Commands

Run from `site/`, with Node 22 or newer and yarn.

| Command | What it does |
|---|---|
| `yarn dev` | Dev server. |
| `yarn build` | Static export to `out/`. `NEXT_PUBLIC_BASE_PATH=/asha` serves it under a path; `NEXT_DIST_DIR=.next-check` keeps a check build out of the dev server's `.next`. |
| `yarn test` | Vitest, `tests/**/*.test.ts`. |
| `yarn lint`, `yarn lint:check`, `yarn format` | ESLint and Prettier (`src/` and `tests/`). |
| `yarn typecheck` | `tsc --noEmit`. |

## Decisions

- `output: 'export'`, `trailingSlash`, `basePath` from `NEXT_PUBLIC_BASE_PATH`, images unoptimized (`next.config.mjs`, modeled on disha-trails).
- One page per airport at `/<code>/`. `/` shows the default airport. `?a=<code>` redirects to `/<code>/`.
- Airport data is JSON in `public/data/<code>.json`, fetched in the browser.
- Analytics: Google Analytics through GTM, on by default with an opt-out in the footer's "manage cookies", only when `NEXT_PUBLIC_GTM_ID` is set at build time. See `../docs/analytics.md`.
- Match the legacy look first. Placeholder tokens in `src/app/globals.css` copy the values in `legacy/styles.css`.

## Files

- `legacy/`: the old page, moved with `mv`, untouched. It still opens from `file://` (`legacy/index.html`). Nothing in the build or tests reads it.
- `src/app/`: routes. `/` and `[airport]/` render `AirportPage`; `privacy/`, `robots.ts`, `sitemap.ts`.
- `src/components/asha/`: the dashboard (`AshaApp` loads the data, `useAsha` holds the state and the URL hash).
- `src/lib/model/`: the model, ported from `legacy/app.js`.
- `src/components/`: shared components, copied (see "Shared components").
- `src/lib/site.ts`: site name and `publicPath()` for files in `public/`.
- `tests/golden/`: golden outputs of the legacy model, fixed. `tests/helpers/airport-data.ts` reads `public/data/sgn.json`, the input the tests run the port on.

## Shared components

Copied, not imported. The origin is the file in the sibling repo at the time of the copy (2026-12-09).

| File here | Origin | Changes |
|---|---|---|
| `src/components/ThemeProvider.tsx` | `~/Projects/disha-trails/site/src/components/ThemeProvider.tsx` | `storageKey="asha-theme"` (the legacy key) |
| `src/components/ThemeToggle.tsx` | `~/Projects/disha-trails/site/src/components/ThemeToggle.tsx` | class is the legacy `.theme-toggle` instead of utilities |
| `src/components/Container.tsx` | `~/Projects/disha-trails/site/src/components/Container.tsx` | Prettier line wrap only |
| `src/components/Button.tsx` | `~/Projects/disha-trails/site/src/components/Button.tsx` | variants map to the legacy `.btn` and `.link-btn`; Disha's mono-caps utilities dropped |
| `src/components/Logo.tsx` | `~/Projects/disha-trails/site/src/components/Logo.tsx` plus `AppIcon.tsx` | Asha icon inlined (copy of `src/app/icon.svg`), legacy `.logo-link`, `.logo`, `.logo-name` classes, wordmark in mono as before |
| `src/components/layout/SiteHeader.tsx`, `SiteFooter.tsx` | `~/Projects/disha-trails/site/src/components/layout/` (structure only) | markup from `legacy/index.html` and `privacy.html`; footer text switches on the path |
| `src/lib/seo.ts` | `getSiteUrl`, `ALLOW_INDEXING`, `absoluteUrl` from `~/Projects/disha-trails/site/src/lib/site.ts` | split from `lib/site.ts` to leave that file alone |
| `src/app/robots.ts`, `sitemap.ts` | `~/Projects/disha-trails/site/src/app/robots.ts`, `sitemap.ts` | sitemap lists `/`, the other airports and `/privacy/` |
`src/styles/hikaya-tokens.css` is an excerpt of `~/Projects/design-system-tokens/tokens/tokens.css` (f0c058a): only the four colors whose values equal the legacy page's. `src/app/globals.css` is `legacy/styles.css` with the `@font-face` blocks removed and `data-theme` replaced by next-themes' `.dark`/`.light`. Fonts are copies of `legacy/fonts` in `src/app/fonts/` (next/font/local). `public/data/airports.json` is the airport list (default first) the header and sitemap read at build time; the pipeline does not write it yet.
Tooling files copied from `~/Projects/disha-trails/site`: `postcss.config.mjs`, `prettier.config.mjs`, `vitest.config.mjs`, `eslint.config.mjs` (all unchanged). `next.config.mjs`, `package.json`, `tsconfig.json` and `.gitignore` are adapted from the same repo with the MDX, map and trail parts removed. Dependency versions match disha-trails.

`~/Projects/website-2.0/src/components` has the marketing-family `Button`, `Container` and `Logo`; disha-trails' versions are the match for this look (zinc roles, mono caps buttons).

## Golden outputs

`tests/golden/model.json`, `flights.json` and `helpers.json` were written once from the legacy page by `scripts/golden.mjs`, which was removed on 2026-12-09 once the port matched (`git show 6659c28:site/scripts/golden.mjs` restores it). They are now a fixed reference; don't regenerate them. If the model changes on purpose, change the expected values in the tests and say why in the commit. How the script worked: The legacy `app.js` is one closure that calls `init()` against the DOM, so the script does not load it as is. It reads `legacy/app.js` as text, cuts it at the line `// Exposed for checks from the console.` (init and `window.ASHA_MODEL` follow it), appends an export of 24 internal functions, and runs the result in a `vm` sandbox next to `legacy/data/sgn.js`. The stubs are only `window`, `location` and `localStorage`, for the two lines that run at load. The file on disk is not modified. The script prints an error if the marker is missing.

What it runs:

- Models: `buildModel` for an ordinary day and a holiday, with the means, percentile curves and booth counts in full, a sample every 30 minutes of the per-day series, and a SHA-256 of the full exact series.
- 168 `evaluate` cases: 7 landing times (00:05, 06:30, 08:00, 12:00, 16:05, 19:00, 23:55) by the 3 tolerances (30, 45, 60) by the 4 early/late buffers (0, 15, 30, 45), in both models.
- 48 flight cases at 16:05: three known flights (AAR735 with 43 landings, HVN38 with 15, CDG8073 with 9, which is under `minFlightDays` 10 and falls back to the landing time) and one unknown (ZZ999), at each tolerance, buffer 0 and 15, in both models.
- Helpers: typed times, `holidayFor` and `weekdayOf` on 18 dates (both ends of the Christmas peak, Tet 2027 and 2028, invalid dates), flight search, `suggestedBuf`, `verdictFrom`, Wilson interval, quantile, text helpers and CSV cell quoting.
- Flights: the expanded flight list (count, first and last rows, SHA-256) and the by-callsign index.

Numbers are rounded to 6 decimals in the JSON. The SHA-256 fields use the exact values, so a port that matches them matches bit for bit. Two runs gave identical files. The input was `legacy/data/sgn.js`; `public/data/sgn.json` holds the same days and flights (only `generated` and `updated` differ), and `model.test.ts` checks its hash.

Not covered: anything that draws (charts, map, card text, table, tiles), the URL hash and input handling, `readHash`, `todayLocal`.

## Port map

`legacy/app.js`, 1,698 lines (not 1,671), one IIFE. Line numbers are in that file. The target was the plan; the port is done, so this table is history. The code now sits in `src/lib/model/` and `src/components/asha/`, not always in the file named here.

| Lines | Part | Notes | Target |
|---|---|---|---|
| 1-31 | Setup and data expansion | `AIRPORT`, `CFG`, `SITE`, `DATA`; `expandFlights` unpacks the compact `data.js` | `src/lib/data.ts` |
| 32-169 | Model build | `wrap`, `rawArrivals` (42), `gapMask` (58), `valuesAt` (72), `mean`, `buildModel` (104), `hourBefore`, `wideMix` (155) | `src/lib/model.ts` |
| 78-98, 170-321 | Wait model | `queueWait` (82); `quantile`, `hallMin`, `summarize`, `distAt`, `countUnknown` (207), `knownWaits` (234), `countKnown`, `verdictFrom` (257), `wilson`, `evaluate` (275) | `src/lib/model.ts`, `src/lib/wait.ts` |
| 322-380 | Window and holidays | `inWindow`; `parseDate`, `lunarNewYear` (uses `Intl` Chinese calendar), `ruleWindow`, `holidayFor` (372) | `src/lib/holidays.ts` |
| 381-522 | Page helpers, state and hash | formatters (`hhmm`, `nf`), 12/24 format storage, `parseTypedTime` (448), `todayLocal`, `readHash`/`writeHash` (472, 493), `state`, `modelFor`, day note | `src/lib/format.ts`, a state hook |
| 523-629 | Inputs | chips, `syncInputs`, `onInput`, time picker, 12/24 switch | `src/components/inputs/` |
| 630-786 | Flight search | `flightNo`, `normFlight`, `flightIndex` (645), `findFlight`, flight list, early/late hint (`suggestedBuf`, `renderBufHint`), miss messages | `src/lib/flights.ts`, a component |
| 787-852 | Map hookup | `buildRoutes`, `renderMap`, row hover and pin; draws with `legacy/map.js` (177 lines, `AshaMap`) and `legacy/world.js` | `src/components/RouteMap.tsx` |
| 853-961 | Card and tiles | verdict text, `countSentence`, `overrunLine`, `renderCard` (889), `infoTip`, `renderTiles` (947) | `src/components/` |
| 962-1280 | Charts | shared SVG helpers 962-1077 (scales, axes, marker, pointer readout); `chart1` wait by time (1078), `chart3` flight spread (1163), `chart2` arrivals and booths (1207) | `src/components/charts/` |
| 1281-1353 | Flight table | `confReason`, `renderTable` | `src/components/` |
| 1354-1454 | Methodology | `holidayList`, `capacityFacts`, `bookNote`, `renderHow` | `src/components/` |
| 1455-1495 | Section nav | scroll links, `drawCharts` | `src/components/` |
| 1496-1589 | Data table and CSV | `sortedFlights`, `matching`, `renderAll` (max 500 rows), `buildDaySummary`, `csvCell`, `downloadCsv` (1572) | `src/components/`, `src/lib/csv.ts` |
| 1590-1698 | Update loop and init | `update`, `wireTips`, `applyAirportText`, `wireAirportSwitch`, `init`, resize handling, `window.ASHA_MODEL` | React state and effects |

The other legacy files: `index.html` (297 lines, the markup the code fills in), `privacy.html` (64), `styles.css` (1,734), `select-airport.js` (picks `?a=` and `document.write`s the data script), `theme.js` (theme toggle, stores `asha-theme`), `airports.js` (airport list), `world.js` (land outlines), `fonts/`.

## Parity check (2026-12-09)
Old (`legacy/`, served on its own) and new (`out/`) compared in headless Chrome. The scripts were throwaway, outside the repo.
- 10 input sets (landing times, all 7 weekdays, holiday dates, flights AAR735, HVN38, CDG8073 and the unknown ZZ999): card, tiles, charts, readouts, both tables, map, methodology and the CSV (bytes and content, two filters) match. Remaining differences are markup only: wrapper `span` and `g` elements, the hour-step labels (now include the visible text), the privacy link (`/privacy/#credits`), and hidden blocks not rendered.
- Interactions match: slider keys and drag, `[` and `]`, typed times and errors, chart pointer readouts, row hover, pin and keyboard, weekday chips, filters, theme toggle, 12/24h, the hash. The airport switcher was tried with a temporary second airport.
- One known difference: the old map left the last hovered route on top for good; the new one draws hovered, then pinned, then near routes on top. Same routes, classes and labels.
- Screenshots at 1440 and 390 px, light and dark, of `/sgn/`, `/` and `/privacy/`: same size, no overflow, under 0.02 percent of pixels differ.
## Found while building the goldens

- `holidayFor` puts the start of Tet 2027 at 2027-01-28, not 2027-01-27 (10 days before the anchor). Node's ICU gives 2027-02-07 as the first day of the lunar year, one day after the date I expected (2027-02-06). Not checked against an authority. The goldens record what the legacy code does, so the port must match it. If it is wrong, fix it after the port, not during.
