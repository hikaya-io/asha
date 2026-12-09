# Live layer: near-real-time arrivals with archive backfill

**Status:** Placeholder, not yet scoped. Implementation must not begin until requirements, design and tasks exist, and not before the initial app is running on the 90-day backfill.
**Product:** Asha (`hikaya-io/asha`)
**Priority legend:** P0 foundation, P1 MVP, P2 later.

## Introduction

Asha estimates the immigration queue at an airport from landings found in the adsb.lol globe_history archive. The archive is published about a day late, so the page shows yesterday at best. This feature adds a provisional layer for today: aircraft inbound to the airport and landings detected so far. The daily archive pass stays the source of truth and replaces the provisional rows the next day.

Reuses: `airports/<code>/airport.json` and `airports/defaults.json` (landing thresholds), `pipeline/clean.py` (merge and clean), `backfill.yml` and `update-data.yml` (archive passes), `site/data/<code>.js` (what the page reads).

## Outcomes

1. The page shows aircraft expected at the airport in the next 2 hours, refreshed at least every 2 minutes.
2. The page shows landings detected so far today, marked provisional.
3. After the archive for a day arrives, that day contains no live-sourced rows and no duplicates.
4. If the live source fails, the page keeps working from the last good snapshot and says how old it is.
5. The live layer runs inside Cloudflare's free tier.

## Scope boundaries

In scope: a poller, provisional storage, a merge rule, page changes for provisional data, a measurement of live recall against the archive.

Out of scope: any change to the daily archive pass, the backfill logic or the landing rule thresholds; paid plans; push notifications; airports other than those with an `airport.json`.

Not yet specified: the exact inbound ETA method, the provisional styling, whether the queue estimate itself uses live landings or only the inbound forecast (decided by D1).

## Glossary

- **Live snapshot:** one response from `api.adsb.lol/v2/lat/<lat>/lon/<lon>/dist/250` for an airport.
- **Live landing:** a landing detected by applying the landing rule to consecutive live snapshots.
- **Provisional:** any row with `source=live`.

## Requirements

### R1 — Poll live aircraft (P1)

As a visitor, I want to see what is arriving now, so I stop waiting for tomorrow's data.

1. WHILE an airport has an `airport.json`, the poller shall fetch one live snapshot per airport every 2 minutes (assumption A1).
2. The poller shall make one upstream call per airport per run, regardless of how many visitors are on the page.
3. IF the upstream answers 429, THEN the poller shall make no upstream call until the time given in the response header, bounded to 30 seconds minimum and 30 minutes maximum.
4. IF the upstream fails or times out after 10 seconds, THEN the poller shall keep the last good snapshot and mark it stale.
5. The poller shall credit adsb.lol (ODbL) wherever live data is shown.

### R2 — Detect live landings (P1)

1. The poller shall apply the thresholds in `airports/defaults.json`, overridden by `airport.json`, so a live landing and an archive landing follow one rule.
2. A live landing shall carry hex, flight number if known, landing time and `source=live`.
3. The poller shall record a landing once per hex per landing event.

### R3 — Reconcile with the archive (P1)

1. WHEN the archive for a date is processed, the merge shall remove every `source=live` row for that date before adding archive rows.
2. The merge shall be idempotent: running a date twice gives the same rows.
3. IF a date has live rows and no archive rows after 3 days, THEN the merge shall keep the live rows marked provisional and `check` shall report the date.
4. `clean.py` shall treat `archive` as winning over `live` for any row matched by hex and landing time within 10 minutes (assumption A2).

### R4 — Show provisional data (P1)

1. The page shall label today's figures "Provisional" and show the snapshot age.
2. IF the snapshot is older than 10 minutes, THEN the page shall show a stale notice and the age.
3. The page shall work at 390 px and 1440 px wide.
4. The page shall keep working with live data absent, as it does today.

### R5 — Stay in the free tier (P1)

1. The Worker shall use at most 2,000 requests a day for polling (limit 100,000 a day on the free plan, checked 2026-12-09).
2. The poller shall write to KV at most 800 times a day (limit 1,000 a day on the free plan, checked 2026-12-09). A 1-minute interval writes 1,440 times a day and is not allowed.
3. Each run shall stay under 10 ms CPU, the free-plan limit (checked 2026-12-09).
4. IF a limit is reached, THEN the page shall fall back to the last snapshot and the stale notice.

### R6 — Measure before relying on it (P0)

1. Before R2 ships, a measurement shall compare live landings with archive landings for at least 3 full days and report recall and false-positive counts.
2. IF recall is below 90% (assumption A3), THEN the page shall show only the inbound forecast and not live landings.

## Decision gates

- **D1:** whether the queue estimate uses live landings. Decided by the R6 measurement. R2 and R4 must not use live landings in the estimate until D1 is decided.
- **D2:** KV or D1 for storage. Default KV at a 2-minute interval; D1's free write limit was not checked. Decide at design time.

## Assumptions

- A1 (confirm): 2-minute poll interval.
- A2 (confirm): 10-minute match window for archive versus live rows.
- A3 (confirm): 90% recall threshold.
- A4: adsb.lol allows this request rate and, if the browser called it directly, browser (CORS) requests. Not checked; check before design.

## Technical notes (preliminary)

- Poller: a Cloudflare Worker with a cron trigger, one KV key per airport for the latest snapshot and the day's live landings. The page fetches `/live?a=<code>`.
- Mirrors the credit governor in God's Eye View (`vite.config.js` in `bilawalsidhu/gods-eye-view`): short cache, 429 cooldown, serve last good response on failure.
- Rejected: a GitHub Actions cron (5-minute minimum, delayed runs, commits every few minutes).
- Hosting is not decided: the repo is private and Pages needs it public. Prototype locally first with a script that writes `site/data/<code>-live.js`.
- This adds a hosted dependency beyond Pages and the `data` branch; run the architect skill before the design.
