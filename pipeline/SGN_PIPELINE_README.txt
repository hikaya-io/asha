SGN pipeline details. What the project is, how it updates, how to run and deploy it: see ../README.md. Licenses: ../ATTRIBUTION.md.

Entry point: bash pipeline/update.sh [--dry-run] [YYYY-MM-DD ...]
  No dates: the UTC days after the newest day in combined.csv, up to yesterday UTC, at most 3 per run (MAX_DAYS), oldest first.
  Dates given: exactly those; a date already in combined.csv is skipped. Safe to rerun.
  Per day: step 1 (backfill.sh). Then step 4 for all new days, then clean.py once. clean.py is skipped when nothing was added.
  A release that is not published yet is not an error. Yesterday or the day before missing stops the run (days are never
  added out of order). An older missing day is skipped with a warning. Exit 1 only when a download or a step failed.
  --dry-run does HEAD requests only and prints the plan. Environment: SGN_DATA_DIR (default data/), SGN_SITE_JS (default
  site/data.js), SGN_STANDING (default data/standing-data), MAX_DAYS, LEGS_KEEP_DAYS (default 7; older legs files are deleted).
  The workflow sets SGN_DATA_DIR to the unpacked data branch, so the generated files land there and not in main.

Steps, if you run them one by one:
1. Pull arrivals (one UTC day = 07:00 to 07:00 local SGN time):
   bash pipeline/backfill.sh 2026-12-09
   HEAD-checks the release tag, skips days that already have <data dir>/legs/arrivals_legs_<date>.jsonl, and streams tar.aa then
   tar.ab into sgn_step1_extract.py (3.6 GB, 3 to 5 minutes, nothing stored). DRY_RUN=1 only checks that releases exist.
   Exit code 0 done, 3 a release is not published, 1 a check or download failed. The 2026 repo (adsblol/globe_history_2026) also
   holds Dec 20 2025 to Jan 2026; 2025-12-25 has no release.
2. Routes and aircraft database (about 6 MB; update.sh fetches it when data/standing-data is missing):
   mkdir -p data/standing-data && curl -sL https://codeload.github.com/vradarserver/standing-data/tar.gz/refs/heads/main | tar xz --strip-components=1 -C data/standing-data
3. Look up each callsign's route, fill missing aircraft types, append to the combined CSV (skips days already in it):
   python3 pipeline/sgn_step4_routes_types.py data/standing-data data/combined.csv data/legs/arrivals_legs_<date>.jsonl ...
   Classification: route database first (international if origin country is not VN), then foreign-carrier rule, then a flight-number rule for Vietnamese carriers.
4. Clean and publish for the dashboard:
   python3 pipeline/clean.py            reads data/combined.csv (copied from data/raw/ the first time)
   Writes data/arrivals_clean.csv (all days) and site/data.js (rolling window). It fixes freighters and cargo flight numbers
   (seats 0), ATR 72 seats, private flights and duplicates, finds coverage gaps and prints the fixes and the data.js size.
   Gap rule: any stretch inside 06:00 to 24:00 local with no arrival for 90 minutes or more. The start is rounded up to 5 minutes
   after the last arrival and the end down to the half hour before the next one. Flights in an hour the gap touches are flagged.
   Window: the last 35 calendar days up to the newest day, plus the days listed in pipeline/keep_days.txt (one date per line,
   # for comments). data.js also carries updated, window_days, keep_days and sources (the ODbL notice for the site footer).

Backfill of a range (90 days, say): the Backfill data workflow runs step 1 and step 4 per chunk of days in parallel jobs, then
  python3 pipeline/merge_rows.py <combined.csv> [--replace] rows.csv ...   merges the chunks (--replace redoes days already there).
Arrival rule (step 1): a track segment ends within 14 km of SGN at 2,500 ft or lower (or within 20 km at 1,200 ft or lower) after
  descending at least 1,000 ft over the segment or 500 ft inside 25 km. Changed 2026-12-09 from a 1,500 ft drop inside 25 km, which
  missed landings whose tracking ends near 1,000 ft on final (25 of 325 on 2026-12-07).
Notes: seats are estimates by aircraft type (type comes from adsb.lol, then the aircraft database). Touchdown = last tracked point + 3 minutes.
Step 1 exits with code 2 if the stream was cut off; backfill.sh then deletes the partial file and update.sh reports a failure. The first 300 MB of a tar.aa are only heatmap files, so a partial download of that size finds no arrivals.
A day with no SGN arrivals at all would never get rows in the CSV, so update.sh would try it on every run. It has not happened at SGN.
Known gap: the archive of 2026-12-08 UTC has almost no SGN detections from about 15:20 to 19:30 local; clean.py flags those hours.
