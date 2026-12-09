# SGN arrivals

A dashboard that estimates immigration queues at Ho Chi Minh City airport (SGN) from the ADS-B arrivals of each day. It is a model with stated assumptions, not official data.

## How it works

1. Every UTC day, adsb.lol publishes an archive of all aircraft tracks it saw. The pipeline streams it (about 3.6 GB, nothing is stored) and keeps the flights that land at SGN.
2. It looks up each callsign's route and aircraft type in vradarserver standing-data, and classifies each arrival as international, domestic, cargo or other.
3. It estimates seats from the aircraft type and appends the rows to one CSV that holds every day.
4. `clean.py` fixes known problems (freighters, duplicates, seat counts), finds gaps in coverage and writes `data.js` with the last 35 days.
5. The site in `site/` reads `data.js`, turns international seats into passengers per minute and runs a simple queue model on them.
6. With standing-data present, `clean.py` also writes the origin airports' coordinates and the airlines' ICAO-to-IATA codes into `data.js`. The site uses them for the flight-number search (callsign VJC821 is flight VJ821) and the route map.

## Route map

`site/map.js` draws the inbound routes as SVG on land outlines from `site/world.js` (Natural Earth 1:110m, public domain, made once by `pipeline/make_world.py`). The projection is centered on the home airport, so every route is a straight line and the map works for any airport. The map takes plain GeoJSON in (`land`, `routes`) and two highlight lists (`near`, `selected`), with `hover` for table rows. To move to Disha's MapLibre map later, replace `map.js` with a MapLibre version that keeps `SGNMap.render` and `SGNMap.hover`: `routes` becomes a GeoJSON source, the highlights become filters on one line layer, and `app.js` does not change.

## How the data updates

A GitHub Actions workflow (`.github/workflows/update-data.yml`) runs every day at 05:15 UTC and can be started by hand. It finds days that are not in the CSV yet, up to 3 per run, and processes them. A day takes about 3 to 5 minutes. If a day's archive is not published yet, the run ends cleanly and the next one picks it up.

The results go to a branch named `data`, which holds only generated files: `combined.csv` (every day), `arrivals_clean.csv`, `data.js` and the legs files of the last 7 days. The workflow replaces that branch with a single new commit each time, so the repo stays small. Do not edit or merge `data`. Then the deploy workflow lays `data.js` from that branch over `site/` and publishes the site. The `data.js` in `main` is only a snapshot for opening the site locally.

To pull specific days by hand: Actions, "Update data", "Run workflow", and type dates like `2026-12-09 2026-12-10`.

To pull a long range, such as the last 90 days, use "Backfill data" (`.github/workflows/backfill.yml`): Actions, "Backfill data", "Run workflow", then a first day and optionally a last day. The archive cannot be queried in place (each day is one 3.5 GB tar with no index), so every day is streamed once on GitHub's runners. The workflow splits the days into jobs of 10 that run side by side, then `pipeline/merge_rows.py` merges their rows into `combined.csv` on the `data` branch and the site is rebuilt and deployed. 90 days is about 320 GB streamed and 5 to 8 runner hours. Tick "replace" to redo days already in the CSV after a pipeline change. `data.js` still holds only the last 35 days; `combined.csv` holds them all.

To keep a reference day (a holiday, say) in `data.js` after it leaves the 35-day window, add its date to `pipeline/keep_days.txt`. The day must already be in the CSV.

## Run it locally

Open the site: open `site/index.html` in a browser. It works from a file, with no server.

Run the pipeline (Python 3 and bash, no installs; needs access to github.com):

```sh
bash pipeline/update.sh --dry-run          # shows what it would do, downloads nothing
bash pipeline/update.sh                    # adds the missing days, up to 3
bash pipeline/update.sh 2026-12-09         # or specific days
python3 pipeline/clean.py                  # rebuild data.js from the CSV only
```

The first run copies the seed `data/raw/sgn_adsb_arrivals_combined_2026-12-07_08.csv` to `data/combined.csv` and downloads standing-data (about 6 MB). Running a day again is safe: it skips days already in the CSV. Re-running a day that failed costs the full 3.6 GB again. Running `update.sh` rewrites `site/data.js`; do not commit that file unless you mean to refresh the snapshot. Details of each step are in `pipeline/SGN_PIPELINE_README.txt`.

## Deploy

1. In the repo, open Settings, then Pages, and set Source to "GitHub Actions".
2. Push to `main`. The deploy workflow publishes `site/`. The update workflow starts on its own schedule; to get data right away, start it by hand once.
3. GitHub turns off scheduled workflows in public repos after a long stretch with no repo activity. If the daily run stops, re-enable it in the Actions tab.

Everything runs on standard GitHub-hosted runners, which are free in public repos.

## Limits and caveats

- ADS-B covers only the aircraft that feeders near SGN receive. Some hours have almost no detections (a receiver outage). The pipeline flags any daytime stretch of 90 minutes or more without an arrival as a gap, and the site fills it with the average of other days. Known case: 2026-12-08, about 15:20 to 19:30 local.
- Receivers often lose aircraft on final approach around 1,000 to 1,500 ft. Step 1 counts a landing when a descending track ends low within 14 km of SGN (or at 1,200 ft or lower within 20 km). Before 2026-12-09 it missed about 8 percent of landings; the seed days were rebuilt with the new rule.
- Touchdown time is the last tracked point plus 3 minutes. Seats are estimates by aircraft type and airline, not real passenger counts. Some freighters and charter flights can be misclassified.
- An archive day runs from 07:00 to 07:00 local time, because it is a UTC day.
- The queue model uses assumptions you can change in `site/config.js`. It does not know about staffing, e-gates or visa rules on the day.
- The archive is published about 03:30 UTC for the day before. adsb.lol sometimes skips a day. A skipped day older than 2 days is passed over for good.
- If the `data` branch is lost, rebuild it by running the dates by hand, starting from the seed.

## Data and credits

Flight data: adsb.lol globe_history, under the Open Database License. Routes and aircraft types: vradarserver standing-data, under CC0. The generated data files are offered under the ODbL. The site lists these credits on `site/privacy.html`, linked from every footer. See `ATTRIBUTION.md` for what each license requires and how this project meets it.

Made by [Hikaya](https://hikaya.io).
