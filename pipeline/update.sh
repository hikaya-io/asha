#!/bin/bash
# One entry point for the daily update.
#   pipeline/update.sh [--dry-run] [YYYY-MM-DD ...]
# No dates: finds the UTC days missing from each airport's <data dir>/<code>/combined.csv, from the day after its newest
# one (or the day it opens) up to yesterday UTC, and does at most MAX_DAYS (3) of them per run, oldest first.
# With dates: does exactly those dates. A date already in an airport's CSV is skipped for it, so reruns are safe.
# For each day it runs step 1 (backfill.sh, one download for all airports that need the day), then step 4 per airport
# for all new days (appends to its combined.csv), then clean.py once per airport that got new rows.
# --dry-run only checks which releases exist (HEAD requests, no download) and prints what it would do.
# A release that is not published yet is not an error. A recent day (yesterday or the day before) that is missing stops
# the run, so days are never added out of order. An older missing day is skipped with a warning (adsb.lol may never
# publish it). Exit code: 0 ok, 1 a download or step failed, 2 bad arguments.
# Environment: ASHA_AIRPORTS (codes, default every folder in airports/), ASHA_DATA_DIR (default data/), ASHA_SITE_DIR
# (where clean.py writes <code>.json, default site/public/data), ASHA_STANDING (default data/standing-data), MAX_DAYS,
# LEGS_KEEP_DAYS (7).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
export ASHA_DATA_DIR="${ASHA_DATA_DIR:-$ROOT/data}"
DATA="$ASHA_DATA_DIR"
SITE_DIR="${ASHA_SITE_DIR:-$ROOT/site/public/data}"
export ASHA_STANDING="${ASHA_STANDING:-$ROOT/data/standing-data}"
STANDING="$ASHA_STANDING"
AIRPORTS="${ASHA_AIRPORTS:-$(python3 -I "$HERE/airports.py" list)}" || exit 1
export ASHA_AIRPORTS="$AIRPORTS"
[ -n "$AIRPORTS" ] || { echo "no airports in airports/"; exit 1; }
MAX_DAYS="${MAX_DAYS:-3}"
KEEP_LEGS="${LEGS_KEEP_DAYS:-7}"
DRY=0; dates=()
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) dates+=("$a") ;;
    *) echo "usage: update.sh [--dry-run] [YYYY-MM-DD ...]"; exit 2 ;;
  esac
done
# date math in Python so it works with both GNU and BSD date
pyd() { python3 -I -c "
import datetime, sys
t = datetime.datetime.now(datetime.timezone.utc).date()
d = lambda s: datetime.date.fromisoformat(s)
a = sys.argv[1:]
if a[0] == 'yesterday': print(t - datetime.timedelta(1))
elif a[0] == 'age': print((t - d(a[1])).days)
elif a[0] == 'range':
    x = d(a[1]) + datetime.timedelta(1)
    while x <= d(a[2]): print(x); x += datetime.timedelta(1)
elif a[0] == 'minus': print(d(a[1]) - datetime.timedelta(int(a[2])))
" "$@"; }

# the days an airport's CSV holds
days_of() { [ -s "$1" ] && tail -n +2 "$1" | cut -d, -f1 | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' | sort -u; }

# Each airport's CSV to read: the real one, else its seed (a real run copies the seed over, like clean.py). An airport
# that opens later has neither: it starts on its opening day.
yday=$(pyd yesterday)
newest_all=""
for code in $AIRPORTS; do
  COMBINED="$DATA/$code/combined.csv"
  SEED="$ROOT/airports/$code/$(python3 -I -c "import json,sys;print(json.load(open(sys.argv[1]))['seed'])" "$ROOT/airports/$code/airport.json")"
  if [ ! -s "$COMBINED" ] && [ -s "$SEED" ]; then
    if [ $DRY = 1 ]; then SRC="$SEED"; else mkdir -p "$DATA/$code"; cp "$SEED" "$COMBINED"; echo "$code: seeded $COMBINED from the seed file"; SRC="$COMBINED"; fi
  else SRC="$COMBINED"; fi
  have=$(days_of "$SRC")
  newest=$(echo "$have" | tail -n 1)
  if [ -z "$newest" ]; then
    opens=$(python3 -I "$HERE/airports.py" opens "$code")
    [ -n "$opens" ] && newest=$(pyd minus "$opens" 1)
    echo "$code: no data yet${opens:+, opens $opens}"
  else
    echo "$code: combined.csv has $(echo "$have" | wc -l | tr -d ' ') days, newest $newest"
  fi
  eval "NEWEST_$code=\$newest"
  eval "SRC_$code=\$SRC"
done

auto=0
if [ ${#dates[@]} -eq 0 ]; then
  auto=1
  # union over airports of the days after each one's newest day up to yesterday UTC
  all=""
  for code in $AIRPORTS; do
    eval "nw=\$NEWEST_$code"
    [ -n "$nw" ] && all="$all"$'\n'"$(pyd range "$nw" "$yday")"
  done
  while IFS= read -r x; do [ -n "$x" ] && dates+=("$x"); done < <(echo "$all" | sort -u)
  [ ${#dates[@]} -eq 0 ] && echo "up to date: every airport has yesterday UTC ($yday) or later"
fi

todo=(); failed=0; n=0
for d in ${dates[@]+"${dates[@]}"}; do
  [ $n -ge "$MAX_DAYS" ] && { echo "limit of $MAX_DAYS days per run reached, the rest waits for the next run"; break; }
  # airports that are open on this day and do not have it yet
  open=" $(python3 -I "$HERE/airports.py" list --active "$d" | tr '\n' ' ') "
  need=""
  for code in $AIRPORTS; do
    [[ "$open" == *" $code "* ]] || continue
    eval "src=\$SRC_$code"
    days_of "$src" | grep -qx "$d" && continue
    need="$need $code"
  done
  need=${need# }
  [ -z "$need" ] && { echo "$d: already in every airport's combined.csv"; continue; }
  ASHA_AIRPORTS="$need" DRY_RUN=$([ $DRY = 1 ] && echo 1 || echo "") bash "$HERE/backfill.sh" "$d"; rc=$?
  case $rc in
    0) todo+=("$d"); n=$((n + 1)) ;;
    3) if [ $auto = 1 ] && [ "$(pyd age "$d")" -le 2 ]; then echo "$d: not published yet, stopping here (not an error)"; break
       elif [ $auto = 1 ]; then echo "$d: warning, old day with no release, skipping it for good"
       else echo "$d: not published, nothing done"; fi ;;
    *) failed=1; [ $auto = 1 ] && break ;;
  esac
done

if [ $DRY = 1 ]; then
  if [ ${#todo[@]} -gt 0 ]; then
    echo "dry run: would run step 1 where a legs file is missing, then step 4 and clean.py for: ${todo[*]}"
  else echo "dry run: nothing to add"; fi
  exit $failed
fi

if [ ${#todo[@]} -gt 0 ] && [ ! -d "$STANDING/routes" ]; then
  echo "fetching standing-data into $STANDING"
  mkdir -p "$STANDING" && curl -sfL https://codeload.github.com/vradarserver/standing-data/tar.gz/refs/heads/main | tar xz --strip-components=1 -C "$STANDING" || { echo "standing-data download failed"; exit 1; }
fi

for code in $AIRPORTS; do
  COMBINED="$DATA/$code/combined.csv"
  legs=(); for d in ${todo[@]+"${todo[@]}"}; do [ -s "$DATA/$code/legs/arrivals_legs_$d.jsonl" ] && legs+=("$DATA/$code/legs/arrivals_legs_$d.jsonl"); done
  if [ ${#legs[@]} -gt 0 ]; then
    mkdir -p "$DATA/$code"
    python3 "$HERE/step4_routes_types.py" "$STANDING" "$code" "$COMBINED" "${legs[@]}" || { echo "$code: step 4 failed"; exit 1; }
  fi
  # the ODbL notice travels with the published data files (see ATTRIBUTION.md)
  [ "$DATA" = "$ROOT/data" ] || { mkdir -p "$DATA" && cp "$HERE/DATA-LICENSE.txt" "$DATA/DATA-LICENSE.txt"; }
  # clean.py only when something was added (or the data file was never built), so a quiet day changes no files
  [ -s "$COMBINED" ] || { echo "$code: no rows yet, nothing to build"; continue; }
  BUILT="$SITE_DIR/$code.json"; [ "$DATA" = "$ROOT/data" ] || BUILT="$DATA/$code/data.json"
  if [ ${#legs[@]} -gt 0 ] || [ ! -s "$BUILT" ]; then
    ASHA_SITE_JSON="$SITE_DIR/$code.json" python3 "$HERE/clean.py" "$code" "$COMBINED" || { echo "$code: clean.py failed"; exit 1; }
    [ "$DATA" = "$ROOT/data" ] || cp "$SITE_DIR/$code.json" "$DATA/$code/data.json"
  else echo "$code: nothing new, clean.py not run"; fi

  # legs older than KEEP_LEGS days are not needed once their rows are in the CSV
  if [ -d "$DATA/$code/legs" ]; then
    top=$(days_of "$COMBINED" | tail -n 1)
    cutoff=$(pyd minus "$top" "$KEEP_LEGS")
    for f in "$DATA/$code"/legs/arrivals_legs_*.jsonl; do
      [ -e "$f" ] || continue
      day=${f##*arrivals_legs_}; day=${day%.jsonl}
      [[ "$day" < "$cutoff" ]] && { rm -f "$f"; echo "$code: removed old legs file for $day"; }
    done
  fi
done

# the airport list the site reads
python3 -I "$HERE/airports.py" index "$SITE_DIR/airports.json" "$SITE_DIR" > /dev/null
