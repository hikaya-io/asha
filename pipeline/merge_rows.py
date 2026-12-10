"""Merge rows from backfill chunks into combined.csv.

Usage: python3 merge_rows.py COMBINED_CSV [--replace] ROWS_CSV [ROWS_CSV ...]
Each ROWS_CSV is a combined-format CSV written by step 4 for some days. A day already in COMBINED_CSV is kept as it
is, unless --replace is given: then its old rows are dropped and the new ones used (for rerunning days after a change
to step 1 or step 4). The result is sorted by day and touchdown time. Python 3 standard library only.
"""
import csv, sys, os

if len(sys.argv) < 3: sys.exit(__doc__)
out = sys.argv[1]
replace = '--replace' in sys.argv[2:]
srcs = [a for a in sys.argv[2:] if a != '--replace']

cols, old = None, []
if os.path.exists(out) and os.path.getsize(out):
    r = csv.DictReader(open(out, encoding='utf-8-sig'))
    cols, old = r.fieldnames, list(r)
new = []
for f in srcs:
    r = csv.DictReader(open(f, encoding='utf-8-sig'))
    cols = cols or r.fieldnames
    new += list(r)
if not cols: sys.exit('nothing to merge')

have = {x['day_utc_archive'] for x in old}
got = {x['day_utc_archive'] for x in new}
if replace:
    old = [x for x in old if x['day_utc_archive'] not in got]
    added = sorted(got)
else:
    new = [x for x in new if x['day_utc_archive'] not in have]
    added = sorted(got - have)
rows = sorted(old + new, key=lambda x: (x['day_utc_archive'], x['est_touchdown_local']))
with open(out, 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)
print('%s: %d days added%s, %d rows in all' % (out, len(added), ' or replaced' if replace else '', len(rows)))
print('days:', ' '.join(added) or 'none')
