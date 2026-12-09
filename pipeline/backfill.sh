#!/bin/bash
# Pull arrivals for one or more UTC days: pipeline/backfill.sh 2026-12-09 2025-12-20 ...
# For each date: HEAD-check the release tag, then stream tar.aa and tar.ab (about 3.5 GB per day, nothing stored) into
# step1_extract.py ONCE for every airport that needs the day. An airport needs it when it is open on that day (opens in
# airports/<code>/airport.json) and <data dir>/<code>/legs/arrivals_legs_<date>.jsonl does not exist yet. A day nothing
# needs is skipped without a download. Takes about 3 to 5 minutes a day, however many airports are listed.
# DRY_RUN=1 only does the checks. Then run step4_routes_types.py on the new legs files (update.sh does all of this).
# Environment: ASHA_DATA_DIR (default data/ next to pipeline/), ASHA_AIRPORTS (space-separated codes; default every
# folder in airports/).
# Exit code: 0 all dates done or skipped, 3 some release is not published (and nothing failed), 1 a check or download failed.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
DATA="${ASHA_DATA_DIR:-$HERE/../data}"
ALL="${ASHA_AIRPORTS:-$(python3 -I "$HERE/airports.py" list)}" || exit 1
# HTTP status of a HEAD request; retried when the answer is neither 200 nor 404 (network blips, rate limits)
head_code() {
  local c i
  for i in 1 2 3; do
    c=$(curl -sIL -o /dev/null -w '%{http_code}' "$1")
    [ "$c" = 200 ] || [ "$c" = 404 ] && break
    sleep $((i * 5))
  done
  echo "$c"
}
missing=0; failed=0
for d in "$@"; do
  [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "$d: not a date (YYYY-MM-DD)"; failed=1; continue; }
  # airports open on this day whose legs file is not there yet
  open=" $(python3 -I "$HERE/airports.py" list --active "$d" | tr '\n' ' ') "
  need=(); 
  for code in $ALL; do
    [[ "$open" == *" $code "* ]] || continue
    [ -s "$DATA/$code/legs/arrivals_legs_$d.jsonl" ] && { echo "$d: $code: skip, legs file exists"; continue; }
    need+=("$code")
  done
  [ ${#need[@]} -eq 0 ] && { echo "$d: nothing to do"; continue; }
  tag="v${d//-/.}-planes-readsb-prod-0"
  # The 2026 repo also holds late December 2025 and January 2026, so try the repo for the year first, then the other.
  repos=(globe_history_${d:0:4}); [ "${d:0:4}" = 2026 ] && repos+=(globe_history_2025) || repos+=(globe_history_2026)
  base=""; unsure=0
  for r in "${repos[@]}"; do
    u="https://github.com/adsblol/$r/releases/download/$tag/$tag"
    c=$(head_code "$u.tar.aa")
    [ "$c" = 200 ] && { base="$u"; break; }
    [ "$c" = 404 ] || unsure=1
  done
  if [ -z "$base" ]; then
    if [ $unsure = 1 ]; then echo "$d: could not check release $tag (network or GitHub error)"; failed=1
    else echo "$d: no release $tag, skipped"; missing=1; fi
    continue
  fi
  [ "${DRY_RUN:-}" = 1 ] && { echo "$d: found $base.tar.aa for ${need[*]} (dry run)"; continue; }
  echo "$d: streaming $base for ${need[*]}"
  parts=("$base.tar.aa")
  [ "$(head_code "$base.tar.ab")" = 200 ] && parts+=("$base.tar.ab")
  # write to temp files so a failed download never leaves a legs file that looks finished
  args=(); for code in "${need[@]}"; do mkdir -p "$DATA/$code/legs"; args+=("$code=$DATA/$code/legs/arrivals_legs_$d.jsonl.part"); done
  if (for p in "${parts[@]}"; do curl -sfL "$p" || exit 1; done) | python3 -I "$HERE/step1_extract.py" "${args[@]}"; then
    for code in "${need[@]}"; do
      out="$DATA/$code/legs/arrivals_legs_$d.jsonl"
      mv "$out.part" "$out" && echo "$d: wrote $out"
    done
  else
    echo "$d: failed or cut off, rerun to retry"; for code in "${need[@]}"; do rm -f "$DATA/$code/legs/arrivals_legs_$d.jsonl.part"; done; failed=1
  fi
done
[ $failed = 1 ] && exit 1
[ $missing = 1 ] && exit 3
exit 0
