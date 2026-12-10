Pipeline details. What the project is, how it updates, how to run and deploy it: see ../README.md. Licenses: ../ATTRIBUTION.md.
Each airport is a folder, airports/<code>/airport.json (fields in ../README.md). Shared thresholds are in airports/defaults.json.
Entry point: bash pipeline/update.sh [--dry-run] [YYYY-MM-DD ...]
  No dates: for each airport, the UTC days after the newest day in its combined.csv (or the day before its opens date), up to
  yesterday UTC, oldest first, at most 3 days per run (MAX_DAYS) across all airports.
  Dates given: exactly those; a date already in an airport's combined.csv is skipped for that airport. Safe to rerun.
  Per day: step 1 (backfill.sh) once for all airports that need the day. Then step 4 per airport for all new days, then clean.py
  once per airport. clean.py is skipped for an airport when nothing was added.
  A release that is not published yet is not an error. Yesterday or the day before missing stops the run (days are never
  added out of order). An older missing day is skipped with a warning. Exit 1 only when a download or a step failed.
  --dry-run does HEAD requests only and prints the plan.
  Environment: ASHA_AIRPORTS (codes, default every folder in airports/), ASHA_DATA_DIR (default data/), ASHA_SITE_DIR (where
  update.sh writes <code>.json, default site/public/data), ASHA_SITE_JSON (output of one clean.py run, default site/public/data/<code>.json),
  ASHA_STANDING (default data/standing-data), MAX_DAYS, LEGS_KEEP_DAYS (default 7; older legs files are deleted).
  The workflows set ASHA_DATA_DIR to the unpacked data branch, so the generated files land there and not in main.
  After the airports are done, update.sh writes site/public/data/airports.json, the list of airports that have a data file.
Files per airport, under <data dir>/<code>/: combined.csv, arrivals_clean.csv, data.json (on the data branch only) and legs/.
Steps, if you run them one by one:
1. Pull arrivals (one UTC day; at SGN that is 07:00 to 07:00 local time):
   bash pipeline/backfill.sh 2026-12-09
   HEAD-checks the release tag, skips airports that already have <data dir>/<code>/legs/arrivals_legs_<date>.jsonl or are not open
   yet, and streams tar.aa then tar.ab into step1_extract.py once for the rest (3.6 GB, 3 to 5 minutes, nothing stored).
   step1_extract.py takes CODE=OUT.jsonl pairs, one per airport. DRY_RUN=1 only checks that releases exist.
   Exit code 0 done, 3 a release is not published, 1 a check or download failed. The 2026 repo (adsblol/globe_history_2026) also
   holds Dec 20 2025 to Jan 2026; 2025-12-25 has no release.
2. Routes and aircraft database (about 6 MB; update.sh fetches it when data/standing-data is missing):
   mkdir -p data/standing-data && curl -sL https://codeload.github.com/vradarserver/standing-data/tar.gz/refs/heads/main | tar xz --strip-components=1 -C data/standing-data
3. Look up each callsign's route, fill missing aircraft types, append to the airport's combined CSV (skips days already in it):
   python3 pipeline/step4_routes_types.py data/standing-data <code> data/<code>/combined.csv data/<code>/legs/arrivals_legs_<date>.jsonl ...
   Classification: route database first (international if the origin country differs from the airport's country), then a foreign-carrier
   rule, then the airport's flight-number ranges for home-country carriers.
4. Clean and publish for the dashboard:
   python3 pipeline/clean.py <code>     reads data/<code>/combined.csv (copied from the airport's seed the first time)
   Writes data/<code>/arrivals_clean.csv (all days) and site/public/data/<code>.json (rolling window). It fixes freighters and cargo flight
   numbers (seats 0), ATR 72 seats, private flights and duplicates, finds coverage gaps and prints the fixes and the data file size.
   Gap rule: any stretch inside 06:00 to 24:00 local with no arrival for 90 minutes or more. The start is rounded up to 5 minutes
   after the last arrival and the end down to the half hour before the next one. Flights in an hour the gap touches are flagged.
   Window: the last 90 calendar days up to the newest day, plus the days listed in airports/<code>/keep_days.txt (one date per line,
   # for comments). The data file also carries the airport's site and model settings, updated, window_days, keep_days and sources
   (the ODbL notice for the site footer). Flights are stored compactly (lookup tables, one template per distinct flight record, minute deltas), about 0.3 MB for 90 days instead of 5 MB; the format is described above "COMPACT flights" in clean.py and expanded by expandFlights in the site.
Airport checks: python3 pipeline/airports.py check validates every airport folder. Other commands: list [--active DATE], opens CODE,
  index OUT_JSON [DIR] (see the top of airports.py).
Backfill of a range (90 days, say): the Backfill data workflow runs step 1 and step 4 per chunk of days in parallel jobs, then
  python3 pipeline/merge_rows.py <combined.csv> [--replace] rows.csv ...   merges the chunks for each airport (--replace redoes days already there).
Arrival rule (step 1): a flight segment ends within 14 km of the airport at 2,500 ft or lower (or within 20 km at 1,200 ft or lower) after
  descending at least 1,000 ft over the segment or 500 ft inside 25 km. These numbers are the defaults in airports/defaults.json.
  Changed 2026-12-09 from a 1,500 ft drop inside 25 km, which missed landings whose records end near 1,000 ft on final (25 of 325 at SGN
  on 2026-12-07).
Notes: seats are estimates by aircraft type (type comes from adsb.lol, then the aircraft database). Touchdown = last recorded position + 3 minutes.
Step 1 exits with code 2 if the stream was cut off; backfill.sh then deletes the partial file and update.sh reports a failure. The first 300 MB of a tar.aa are only heatmap files, so a partial download of that size finds no arrivals.
An airport open on a day but with no arrivals at all that day would never get rows in its CSV, so update.sh would try the day on every run. It has not happened at SGN.
Known gap: the archive of 2026-12-08 UTC has almost no SGN arrivals from about 15:20 to 19:30 local; clean.py flags those hours.
