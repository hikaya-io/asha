# asha

Helping you navigate flight arrivals.

asha estimates how crowded immigration is at an airport from the ADS-B arrivals of each day. You enter a landing time, and the page shows the likely queue, a route map of the inbound flights and a flight-number search. It is a model with stated assumptions, not official data. Tan Son Nhat in Ho Chi Minh City (SGN) is the only airport so far.

## How it works

1. Every UTC day, adsb.lol publishes an archive of all aircraft tracks it saw. The pipeline streams it (about 3.6 GB, nothing is stored) and keeps the flights that land at each airport in `airports/`.
2. It looks up each callsign's route and aircraft type in vradarserver standing-data and classifies each arrival as international, domestic, cargo or other.
3. It estimates seats from the aircraft type and appends the rows to that airport's `combined.csv`, which holds every day.
4. `clean.py` fixes known problems (freighters, duplicates, seat counts), finds gaps in coverage and writes the airport's `data.js` with the last 35 days.
5. The site in `site/` shows one airport at a time. It reads that airport's `data.js`, turns international seats into passengers per minute and runs a simple queue model on them.
6. With standing-data present, `clean.py` also writes the origin airports' coordinates and the airlines' ICAO-to-IATA codes into `data.js`. The site uses them for the flight-number search (callsign VJC821 is flight VJ821) and the route map.

## Add an airport

An airport is a folder. No code changes.

1. Create `airports/<code>/airport.json`. The folder name is the code: lowercase letters and digits, such as `sgn`.
2. Put the seed CSV next to it (see below), and optionally `keep_days.txt` and `research.md`.
3. Run the check:

```sh
python3 pipeline/airports.py check
```

It loads every airport, prints `ok <code>` for each valid one and stops with a message for the first problem. It also fails if more than one airport sets `"default": true`.

4. Run `bash pipeline/update.sh` (see "Run it locally"). The airport appears in the site's switcher once it has a data file in `site/data/`.

Shared landing thresholds and build settings are in `airports/defaults.json`: the distance and height rules that count a landing, the 35-day window and the 90-minute gap rule. An airport overrides only the keys that differ, under the same names.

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
| `site` | Page text for this airport: `title`, `description`, `lede`, `tracker_note`, `home_passport`, `holiday_names`, `ordinary_days_note` and `example_flight_prefix`. |
| `model` | The queue model's assumptions: load factors, walk time, capacity per hour at three staffing levels, holiday uplifts, fast-track price and booking notes, the tolerance options and the list of data sources. |

The settings in `site` and `model` are copied into the airport's `data.js`, so the page needs nothing else.

### The seed

The seed is a CSV with the same columns as `combined.csv`, holding the days you already have. The first run copies it to `data/<code>/combined.csv`, and from then on the pipeline adds the days after the newest one. A new airport with no history needs only an `opens` date, and it starts on that day.

If you add an airport that already has history, you have to backfill it, and that costs a new stream of the archive (about 320 GB for 90 days). See "Backfill".

## How the data updates

A GitHub Actions workflow (`.github/workflows/update-data.yml`) runs every day at 05:15 UTC and can be started by hand. For each airport it finds the days missing from `combined.csv` and processes up to 3 days per run. A day takes about 3 to 5 minutes. If a day's archive is not published yet, the run ends cleanly and the next one picks it up.

The archive is streamed once per day, however many airports there are. Step 1 reads every `airports/*/airport.json` and writes one legs file per airport from the same stream. Only the later steps (routes and types, `clean.py`) loop over airports. A second airport adds about 27 seconds of CPU a day and no extra download.

The results go to a branch named `data`. It holds only generated files, in one folder per airport (see "The data branch"). The workflow replaces that branch with a single new commit each time, so the repo stays small. Do not edit or merge `data`. The deploy workflow then lays each `<code>/data.js` from that branch over `site/data/<code>.js` and publishes the site. The files in `site/data/` in `main` are only snapshots for opening the site locally.

To pull specific days by hand, go to Actions, "Update data", "Run workflow", and type dates like `2026-12-09 2026-12-10`. The optional "airports" input limits the run to the codes you list, such as `sgn`. Empty means all airports.

To keep a reference day (a holiday, say) in an airport's `data.js` after it leaves the 35-day window, add its date to `airports/<code>/keep_days.txt`. The day must already be in that airport's CSV.

### Backfill

To pull a long range, such as the last 90 days, use "Backfill data" (`.github/workflows/backfill.yml`): Actions, "Backfill data", "Run workflow", then a first day and optionally a last day. The "airports" input works as in the daily run.

The archive cannot be queried in place (each day is one 3.5 GB tar with no index), so every day is streamed once on GitHub's runners, for all airports that need it. That is why you add an airport before a big backfill: a later backfill for the new airport alone costs the same stream again. The workflow splits the days into jobs of 10 that run side by side. Each job writes one `rows.csv` per airport. A final job merges them into each airport's `combined.csv` with `pipeline/merge_rows.py`, rebuilds each `data.js` and deploys the site. 90 days is about 320 GB streamed and 5 to 8 runner hours. Tick "replace" to redo days already in a CSV after a pipeline change. `data.js` still holds only the last 35 days, and `combined.csv` holds them all.

### The data branch

```
data/                    (the branch, not a folder in main)
  DATA-LICENSE.txt       the ODbL notice
  <code>/
    combined.csv         every day, one row per landing
    arrivals_clean.csv   the same after clean.py's fixes
    data.js              what the site loads: the last 35 days plus the airport's settings
    legs/                the legs files of the last 7 days
```

For SGN that is `sgn/combined.csv` and `sgn/data.js`. If the branch is lost, rebuild it by running the dates by hand. Each airport starts again from its seed.

## Run it locally

Open the site: open `site/index.html` in a browser. It works from a file, with no server. The page shows the airport named by `?a=<code>`, for example `site/index.html?a=sgn`. Without `?a=`, or with an unknown code, it shows the default airport. A switcher in the header appears only when there are two or more airports.

Run the pipeline (Python 3 and bash, no installs; needs access to github.com):

```sh
bash pipeline/update.sh --dry-run          # shows what it would do, downloads nothing
bash pipeline/update.sh                    # adds the missing days, up to 3
bash pipeline/update.sh 2026-12-09         # or specific days
ASHA_AIRPORTS="sgn" bash pipeline/update.sh   # only some airports
python3 pipeline/clean.py sgn              # rebuild one airport's data file from its CSV only
```

The first run copies each airport's seed to `data/<code>/combined.csv` and downloads standing-data (about 6 MB). Running a day again is safe: it skips days already in an airport's CSV. Re-running a day that failed costs the full 3.6 GB again. Running `update.sh` rewrites `site/data/<code>.js` and `site/airports.js`. Do not commit those files unless you mean to refresh the snapshot.

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `ASHA_AIRPORTS` | every folder in `airports/` | Space-separated codes to process. |
| `ASHA_DATA_DIR` | `data/` | Where `<code>/combined.csv`, `arrivals_clean.csv` and `legs/` are written. The workflows point it at the unpacked `data` branch. |
| `ASHA_SITE_DIR` | `site/data` | Where `update.sh` writes `<code>.js`. |
| `ASHA_SITE_JS` | `site/data/<code>.js` | Output file for a single `clean.py` run. |
| `ASHA_STANDING` | `data/standing-data` | The standing-data folder. |
| `MAX_DAYS` | 3 | Days per run. |
| `LEGS_KEEP_DAYS` | 7 | Legs files older than this are deleted. |

Details of each step are in `pipeline/PIPELINE_README.txt`.

## Route map

`site/map.js` draws the inbound routes as SVG on land outlines from `site/world.js` (Natural Earth 1:110m, public domain, made once by `pipeline/make_world.py`). The projection is centered on the home airport, so every route is a straight line and the map works for any airport. The map takes plain GeoJSON in (`land`, `routes`) and two highlight lists (`near`, `selected`), with `hover` for table rows. To move to Disha's MapLibre map later, replace `map.js` with a MapLibre version that keeps `AshaMap.render` and `AshaMap.hover`: `routes` becomes a GeoJSON source, the highlights become filters on one line layer, and `app.js` does not change.

## Deploy

1. In the repo, open Settings, then Pages, and set Source to "GitHub Actions".
2. Push to `main`. The deploy workflow publishes `site/`. The update workflow starts on its own schedule. To get data right away, start it by hand once.
3. GitHub turns off scheduled workflows in public repos after a long stretch with no repo activity. If the daily run stops, re-enable it in the Actions tab.

Everything runs on standard GitHub-hosted runners, which are free in public repos. Pages on the free plan needs a public repo.

## Limits and caveats

- ADS-B covers only the aircraft that feeders near the airport receive. Some hours have almost no detections (a receiver outage). The pipeline flags any daytime stretch of 90 minutes or more without an arrival as a gap, and the site fills it with the average of other days. Known case at SGN: 2026-12-08, about 15:20 to 19:30 local.
- Receivers often lose aircraft on final approach around 1,000 to 1,500 ft. Step 1 counts a landing when a descending track ends low within 14 km of the airport (or at 1,200 ft or lower within 20 km). Before 2026-12-09 it missed about 8 percent of landings; the SGN seed days were rebuilt with the new rule.
- Touchdown time is the last tracked point plus 3 minutes. Seats are estimates by aircraft type and airline, not real passenger counts. Some freighters and charter flights can be misclassified.
- An archive day runs from 00:00 to 24:00 UTC, so in local time it starts and ends at an offset. At SGN that is 07:00 to 07:00.
- The queue model uses the assumptions in each airport's `model` settings. It does not know about staffing, e-gates or visa rules on the day.
- The archive is published about 03:30 UTC for the day before. adsb.lol sometimes skips a day. A skipped day older than 2 days is passed over for good.
- SGN's numbers will drop when Long Thanh opens, expected in January 2027, and international flights move there. The dates and Long Thanh's codes are not confirmed. The pipeline has no dated events yet, so gap-filling averages across that change.

## Data and credits

Flight data: adsb.lol globe_history, under the Open Database License. Routes and aircraft types: vradarserver standing-data, under CC0. The generated data files are offered under the ODbL. The site lists these credits on `site/privacy.html`, linked from every footer. See `ATTRIBUTION.md` for what each license requires and how this project meets it.

Made by [Hikaya](https://hikaya.io).
