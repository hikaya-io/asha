# asha

Helping you navigate flight arrivals.

asha estimates how crowded immigration is at an airport from the ADS-B arrivals of each day. You enter a landing time, and the page shows the likely queue, a route map of the inbound flights and a flight-number search. It is a model with stated assumptions, not official data. Tan Son Nhat in Ho Chi Minh City (SGN) is the only airport so far.

## How it works

1. Every UTC day, adsb.lol publishes an archive of all aircraft tracks it saw. The pipeline streams it (about 3.6 GB, nothing is stored) and keeps the flights that land at each airport in `airports/`.
2. It looks up each callsign's route and aircraft type in vradarserver standing-data and classifies each arrival as international, domestic, cargo or other.
3. It estimates seats from the aircraft type and appends the rows to that airport's `combined.csv`, which holds every day.
4. `clean.py` fixes known problems (freighters, duplicates, seat counts), finds gaps in coverage and writes the airport's `data.json` with the last 90 days.
5. The site in `site/` shows one airport at a time. It loads that airport's `data.json`, turns international seats into passengers per minute and runs a simple queue model on them.
6. With standing-data present, `clean.py` also writes the origin airports' coordinates and the airlines' ICAO-to-IATA codes into `data.json`. The site uses them for the flight-number search (callsign VJC821 is flight VJ821) and the route map.

## Add an airport

An airport is a folder. No code changes.

1. Create `airports/<code>/airport.json`. The folder name is the code: lowercase letters and digits, such as `sgn`.
2. Put the seed CSV next to it (see below), and optionally `keep_days.txt` and `research.md`.
3. Run the check:

```sh
python3 pipeline/airports.py check
```

It loads every airport, prints `ok <code>` for each valid one and stops with a message for the first problem. It also fails if more than one airport sets `"default": true`.

4. Run `bash pipeline/update.sh` (see "Run it locally"). The airport appears in the site's switcher once it has a data file in `site/public/data/`.

Shared landing thresholds and build settings are in `airports/defaults.json`: the distance and height rules that count a landing, the 90-day window and the 90-minute gap rule. An airport overrides only the keys that differ, under the same names.

### Fields in airport.json

`airports/sgn/airport.json` is the complete example. These are required unless noted:

| Field | Meaning |
|---|---|
| `code` | Lowercase code, the same as the folder name. Used in `?a=<code>` and in file names. |
| `iata`, `icao` | The airport's IATA and ICAO codes. Step 4 uses the ICAO code to find the airport in a route's list of stops. |
| `name`, `city` | Shown on the page. |
| `country` | Two-letter country code of the airport, as in standing-data. An arrival from a different country is international. |
| `country_name` | Optional. The country's name. |
| `location` | `lat` and `lon` of the airport. The route map is centered here. |
| `prefilter_box` | `lat` and `lon` ranges as `[low, high]`. Step 1 skips every trace with no point inside the box, which saves most of the parsing. Values are multiples of 0.1, the box must not cross 0, and it must hold the 25 km circle around the airport. `check` tests all three. |
| `timezone` | An IANA name such as `Asia/Ho_Chi_Minh`. All times on the page and in the CSV are local to it. |
| `opens` | A date (`YYYY-MM-DD`) or `null`. Before that day the pipeline does not look for arrivals. An airport with an `opens` date needs no seed. |
| `seed` | File name of the seed CSV in the airport's folder. |
| `default` | Optional. `true` on at most one airport. The page opens it when `?a=` is missing or unknown. |
| `classification` | How to tell international from domestic: `home_carriers` (ICAO codes of the home country's airlines), `international_flight_numbers` (per airline, ranges `[low, high)` of flight numbers that fly abroad, used when the route is unknown) and `unknown_operators` (operators with no type or route, with a note). |
| `seats` | Seat estimates. `airline_type` gives seats per airline and aircraft type, `airline_default` gives seats per airline when the type is unknown. Other airlines use a table of seats by type, and 180 when nothing matches. |
| `site` | Page text for this airport: `title`, `description`, `lede`, `tracker_note`, `home_passport`, `ordinary_days_note` and `example_flight_prefix`. |
| `model` | The queue model's assumptions: load factors, walk time, booths (fewest and most open, seconds per passenger for fast, middle and slow officers), holiday uplifts and `holidays` (the peak rules), fast-track price and booking notes, the tolerance options and the list of data sources. |
| `model.minFlightDays` | Required. Whole number, 1 or more (SGN: 10). A flight with fewer usable landings in the data than this gets the estimate for its landing time instead of its own days, and the card says so. |
| `model.verdict` | Required. `bookShare` and `considerShare`, numbers with 0 < `considerShare` < `bookShare` ≤ 1 (SGN: 0.5 and 0.3), and `marginMin`, a number above 0 (SGN: 10). The share of the time, or of days, that the wait ran over the max wait. At or above `considerShare` the page says consider it. It says book fast track when the share over the max wait plus `marginMin` is at or above `bookShare`, so book needs a usual wait at least `marginMin` over the max wait. Below that it says skip it. |

The settings in `site` and `model` are copied into the airport's `data.json`, so the page needs nothing else.

### The seed

The seed is a CSV with the same columns as `combined.csv`, holding the days you already have. The first run copies it to `data/<code>/combined.csv`, and from then on the pipeline adds the days after the newest one. A new airport with no history needs only an `opens` date, and it starts on that day.

If you add an airport that already has history, you have to backfill it, and that costs a new stream of the archive (about 320 GB for 90 days). See "Backfill".

## How the data updates

A GitHub Actions workflow (`.github/workflows/update-data.yml`) runs every day at 05:15 UTC and can be started by hand. For each airport it finds the days missing from `combined.csv` and processes up to 3 days per run. A day takes about 3 to 5 minutes. If a day's archive is not published yet, the run ends cleanly and the next one picks it up.

The archive is streamed once per day, however many airports there are. Step 1 reads every `airports/*/airport.json` and writes one legs file per airport from the same stream. Only the later steps (routes and types, `clean.py`) loop over airports. A second airport adds about 27 seconds of CPU a day and no extra download.

The results go to a branch named `data`. It holds only generated files, in one folder per airport (see "The data branch"). The workflow replaces that branch with a single new commit each time, so the repo stays small. Do not edit or merge `data`. The deploy workflow then lays each `<code>/data.json` from that branch over `site/public/data/<code>.json`, builds the site and publishes it. The files in `site/public/data/` in `main` are only snapshots for local development and for a deploy before the `data` branch exists.

To pull specific days by hand, go to Actions, "Update data", "Run workflow", and type dates like `2026-12-09 2026-12-10`. The optional "airports" input limits the run to the codes you list, such as `sgn`. Empty means all airports.

To keep a reference day (a holiday, say) in an airport's `data.json` after it leaves the 90-day window, add its date to `airports/<code>/keep_days.txt`. The day must already be in that airport's CSV.

### Backfill

To pull a long range, such as the last 90 days, use "Backfill data" (`.github/workflows/backfill.yml`): Actions, "Backfill data", "Run workflow", then a first day and optionally a last day. The "airports" input works as in the daily run.

The archive cannot be queried in place (each day is one 3.5 GB tar with no index), so every day is streamed once on GitHub's runners, for all airports that need it. That is why you add an airport before a big backfill: a later backfill for the new airport alone costs the same stream again. The workflow splits the days into jobs of 10 that run side by side. Each job writes one `rows.csv` per airport. A final job merges them into each airport's `combined.csv` with `pipeline/merge_rows.py`, rebuilds each `data.json` and deploys the site. 90 days is about 320 GB streamed and 5 to 8 runner hours. Tick "replace" to redo days already in a CSV after a pipeline change. `data.json` still holds only the last 90 days, and `combined.csv` holds them all.

### The data branch

```
data/                    (the branch, not a folder in main)
  DATA-LICENSE.txt       the ODbL notice
  <code>/
    combined.csv         every day, one row per landing
    arrivals_clean.csv   the same after clean.py's fixes
    data.json            what the site loads: the last 90 days plus the airport's settings
    legs/                the legs files of the last 7 days
```

For SGN that is `sgn/combined.csv` and `sgn/data.json`. If the branch is lost, rebuild it by running the dates by hand. Each airport starts again from its seed.

## Run it locally

Run the site (Node 22 or newer and yarn):
```sh
cd site
yarn install
yarn dev            # http://localhost:3000
```
It does not work from `file://`: the page loads its data file with `fetch`, which browsers block for local files. The page shows the airport in the path, for example `/sgn/`. `/` shows the default airport, and an old `/?a=sgn` link redirects to `/sgn/`. A switcher in the header appears only when there are two or more airports. `yarn build` writes the static export to `site/out/` (it needs `NEXT_PUBLIC_SITE_URL`, see `site/.env.example`). More commands are in `site/AGENTS.md`. The old plain HTML page is in `site/legacy/` until it moves out of the repo; nothing reads it.
Run the pipeline (Python 3 and bash, no installs; needs access to github.com):

```sh
bash pipeline/update.sh --dry-run          # shows what it would do, downloads nothing
bash pipeline/update.sh                    # adds the missing days, up to 3
bash pipeline/update.sh 2026-12-09         # or specific days
ASHA_AIRPORTS="sgn" bash pipeline/update.sh   # only some airports
python3 pipeline/clean.py sgn              # rebuild one airport's data file (`site/public/data/sgn.json`) from its CSV only
```

The first run copies each airport's seed to `data/<code>/combined.csv` and downloads standing-data (about 6 MB). Running a day again is safe: it skips days already in an airport's CSV. Re-running a day that failed costs the full 3.6 GB again. Running `update.sh` rewrites `site/public/data/<code>.json` and `site/public/data/airports.json`. Do not commit those files unless you mean to refresh the snapshot.

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `ASHA_AIRPORTS` | every folder in `airports/` | Space-separated codes to process. |
| `ASHA_DATA_DIR` | `data/` | Where `<code>/combined.csv`, `arrivals_clean.csv` and `legs/` are written. The workflows point it at the unpacked `data` branch. |
| `ASHA_SITE_DIR` | `site/public/data` | Where `update.sh` writes `<code>.json` and `airports.json`. |
| `ASHA_SITE_JSON` | `site/public/data/<code>.json` | Output file for a single `clean.py` run. |
| `ASHA_STANDING` | `data/standing-data` | The standing-data folder. |
| `MAX_DAYS` | 3 | Days per run. |
| `LEGS_KEEP_DAYS` | 7 | Legs files older than this are deleted. |

Details of each step are in `pipeline/PIPELINE_README.txt`.

## The queue model
The "Methodology" section of the page gives a plain-language version of this. The technical version is here. All values come from the airport's `model` settings in `airport.json`; SGN's are shown.
1. **Passengers.** Each international arrival's seats are multiplied by a load factor (`loadFactor`: 0.82 ordinary, 0.90 holiday). Seats come from the airline and aircraft type tables in `seats`.
2. **Arrival at the hall.** Touchdown is the last tracked point plus 3 minutes. Passengers reach immigration `taxiWalkMin` minutes later (15 narrow body, 20 wide body, by each flight's own type). The page never asks for the aircraft: a chosen flight uses its own type, otherwise the walk is the average weighted by the passengers of wide and narrow flights landing near the chosen time and spread evenly over `deplaneSpreadMin` (15) minutes. This gives passengers per minute.
3. **Queue.** Booths follow the line. Every 15 minutes the model opens enough booths to keep up with the next hour's expected arrivals (the average day) and clear the people already waiting within `booths.clearLineMin` (30) minutes, between `booths.min` (6) and `booths.max` (30). Each booth clears 3600 / `booths.secondsPerPassenger` passengers an hour (65, 75 or 85 seconds for fast, middle and slow officers; the line uses the middle value). Passengers not cleared stay in the line, which carries across midnight. Wait = `baseMin` (10) + line / clearing rate. Holiday mode multiplies `booths.max` by `holidayCapacityUplift`.
4. **Holiday mode.** The landing date picks it, from `holidays`: fixed rules (`from`, `to` as MM-DD) and lunar rules (`lunar: true` with `daysBefore` and `daysAfter` around the lunar new year, found with the browser's Chinese calendar, so Tet moves each year). Traffic is the ordinary days times `holidayTrafficUplift` (1.1), with the holiday load factor and capacity times `holidayCapacityUplift` (1.15). The uplift is an assumption until the data holds real holiday days. `keep_days.txt` keeps a reference day after it leaves the window.
5. **Waits across days.** The model runs the queue once for every day in the window and keeps each day's wait curve. The wait at a landing time is read across days at the minute passengers reach immigration, `taxiWalkMin` plus half of `deplaneSpreadMin` after landing. The likely wait is the median of the days with data at that minute, and the range is their 10th to 90th percentile (linear interpolation). Gaps in coverage (see `clean.py`) leave a day out at those minutes and for 60 minutes after; nothing is filled in. All days count the same, whatever the weekday. A chosen flight with at least `model.minFlightDays` usable landings uses only the days it landed, at its own minute each day.
6. **Recommendation.** The page counts how often the wait ran over the user's max wait. For a landing time with an early/late window, each day scores the share of the minutes in the window that ran over, and the result is the mean over days. For a flight, or a window of 0, it is the share of days. The verdict is book when the share over the max wait plus `model.verdict.marginMin` (10 minutes) is at `bookShare` or more. For a flight, or a window of 0, that is the same as the median wait being above the max wait plus the margin. It is consider when the share over the max wait is at `considerShare` or more, otherwise skip. The card shows the share that decided and the typical overrun, in minutes, on the days that ran over. The slow-officer scenario (`booths.secondsPerPassenger.slow`) can raise skip to consider when its own share reaches `bookShare`, and never makes book. Under the current capacity assumption the highest median wait on an ordinary day is 39.5 minutes, so the page does not say book at a 45 or 60 minute max wait on an ordinary day. Timing real waits in the peak hour is the first thing to revisit. The scenarios (slow and fast) are assumptions about capacity and are never part of the range. The design is in `specs/wait-stats/`.
The model treats all passport lanes as one queue and has no data on staffing, e-gates or visa rules for the day.
### How the window grows
The page reads whatever days the data file holds, so it adapts as data arrives:
- **Now:** a short run of days (SGN started with 2026-12-07 and 2026-12-08). The Methodology text says the page holds N days so far and that one unusual day moves the result. It names no dates.
- **After backfill:** the last 90 days (`window_days`), loaded with the "Backfill data" workflow (see "Backfill").
- **Steady state:** the daily workflow adds each new day and the oldest leaves the window. The newest day is usually yesterday, because the archive publishes about 03:30 UTC for the day before. `combined.csv` keeps every day.
The Methodology text is built in `site/src/components/asha/Methodology.tsx`. It always describes a rolling window, and drops the "N days so far" warning once the window is full. The "The data" list shows the 7 newest days; the table below it covers the whole window.
## Route map

`site/src/components/asha/RouteMap.tsx` draws the inbound routes as SVG on land outlines from `site/src/components/asha/world.json` (Natural Earth 1:110m, public domain, made once by `pipeline/make_world.py`). The projection is centered on the home airport, so every route is a straight line and the map works for any airport. The map takes plain GeoJSON in (`land`, `routes`) and two highlight lists (`near`, `selected`), with `hovered` for table rows. To move to Disha's MapLibre map later, replace `RouteMap.tsx` with a MapLibre component that takes the same props: `routes` becomes a GeoJSON source, the highlights become filters on one line layer, and the components that use it do not change.

## Deploy
The site is a static export (`site/out/`). Both hosts build it from `main` and take the data files from the `data` branch.
### GitHub Pages
1. In the repo, open Settings, then Pages, and set Source to "GitHub Actions".
2. Push to `main`. The deploy workflow (`.github/workflows/deploy.yml`) lays each `<code>/data.json` from the `data` branch over `site/public/data/`, lists the airports that have data in `airports.json`, runs `yarn install --frozen-lockfile` and `yarn build` in `site/`, and publishes `site/out`. The update workflow starts on its own schedule and calls the deploy after new data. To get data right away, start it by hand once.
3. The site's address comes from the repo variable `NEXT_PUBLIC_SITE_URL` (default `https://hikaya-io.github.io/asha`). Its path becomes `NEXT_PUBLIC_BASE_PATH` (`/asha`); on a custom domain it is empty. Set the variable `NEXT_PUBLIC_ALLOW_INDEXING` to `true` to allow search engines.
4. GitHub turns off scheduled workflows in public repos after a long stretch with no repo activity. If the daily run stops, re-enable it in the Actions tab.
Everything runs on standard GitHub-hosted runners, which are free in public repos. Pages on the free plan needs a public repo.
### Netlify
`netlify.toml` sets base `site`, publish `out` and a build command. The command downloads each airport's `data.json` from `https://raw.githubusercontent.com/hikaya-io/asha/data/<code>/data.json`, rebuilds `airports.json` and builds the site. The download works only while the repo is public. If an airport has no file on the branch, the build keeps the snapshot in `site/public/data/`. Set `NEXT_PUBLIC_SITE_URL` in the Netlify site settings. Netlify does not rebuild when the `data` branch changes: add a build hook and call it from the update workflow, or start a deploy by hand. `netlify.toml` also redirects `/?a=<code>` to `/<code>/`. It has not been tried on Netlify.
## Limits and caveats

- ADS-B covers only the aircraft that feeders near the airport receive. Some hours have almost no detections (a receiver outage). The pipeline flags any daytime stretch of 90 minutes or more without an arrival as a gap, and the site leaves that day out of every average at those times instead of filling it in. The wait model also leaves the day out for 60 minutes after the gap, while its modeled line builds back up. Known case at SGN: 2026-12-08, about 15:20 to 19:30 local.
- Receivers often lose aircraft on final approach around 1,000 to 1,500 ft. Step 1 counts a landing when a descending track ends low within 14 km of the airport (or at 1,200 ft or lower within 20 km). Before 2026-12-09 it missed about 8 percent of landings; the SGN seed days were rebuilt with the new rule.
- Touchdown time is the last tracked point plus 3 minutes. Seats are estimates by aircraft type and airline, not real passenger counts. Some freighters and charter flights can be misclassified.
- An archive day runs from 00:00 to 24:00 UTC, so in local time it starts and ends at an offset. At SGN that is 07:00 to 07:00.
- The queue model uses the assumptions in each airport's `model` settings. It does not know about staffing, e-gates or visa rules on the day.
- The archive is published about 03:30 UTC for the day before. adsb.lol sometimes skips a day. A skipped day older than 2 days is passed over for good.
- SGN's numbers will drop when Long Thanh opens, expected in January 2027, and international flights move there. The dates and Long Thanh's codes are not confirmed. The pipeline has no dated events yet, so the averages run across that change.

## Data and credits

Flight data: adsb.lol globe_history, under the Open Database License. Routes and aircraft types: vradarserver standing-data, under CC0. The generated data files are offered under the ODbL. The site lists these credits on the privacy page (`/privacy/`, `site/src/app/privacy/page.tsx`), linked from every footer. See `ATTRIBUTION.md` for what each license requires and how this project meets it.

Made by [Hikaya](https://hikaya.io).
