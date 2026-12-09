"""Clean one airport's combined arrivals CSV (any number of days) and write the dashboard data.

Usage: python3 clean.py AIRPORT_CODE [combined_csv]
AIRPORT_CODE is a folder under airports/. Default input is <data dir>/<code>/combined.csv. If it is missing, the airport's
seed (airports/<code>/seed.csv) is copied there first. Writes <data dir>/<code>/arrivals_clean.csv (all days) and
site/public/data/<code>.json ({"license", "airport", "data"}, fetched by the page) with only a rolling window: the last window_days days plus the
days listed in airports/<code>/keep_days.txt. The same file carries the airport's settings for the page. Flights are stored
compactly (lookup tables, flight templates and minute deltas; see "COMPACT flights" below). the site expands them.
Environment: ASHA_DATA_DIR (default <project>/data), ASHA_SITE_JSON (default <project>/site/public/data/<code>.json) and
ASHA_STANDING (default <project>/data/standing-data, shared by all airports). With standing-data present, the data file
also gets airport coordinates for the route map and airline code pairs for the flight-number search; without it, those
are left out and the site hides them.
Python 3 standard library only.
"""
import csv, json, sys, os, shutil, collections, datetime, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import airports as apcfg
if len(sys.argv) < 2: sys.exit(__doc__)
A = apcfg.load(sys.argv[1])
CODE = A['code']
DATA_ROOT = os.environ.get('ASHA_DATA_DIR') or os.path.join(ROOT, 'data')
DATA_DIR = os.path.join(DATA_ROOT, CODE)
SEED = os.path.join(A['dir'], A['seed'])
RAW = sys.argv[2] if len(sys.argv) > 2 else os.path.join(DATA_DIR, 'combined.csv')
OUT_CSV = os.path.join(DATA_DIR, 'arrivals_clean.csv')
OUT_JS = os.environ.get('ASHA_SITE_JSON') or os.path.join(ROOT, 'site/public/data/%s.json' % CODE)
KEEP_FILE = os.path.join(A['dir'], 'keep_days.txt')
STANDING = os.environ.get('ASHA_STANDING') or os.path.join(ROOT, 'data/standing-data')
HOME_AIRPORT = A['iata']
HOME_ICAO = A['icao']
HOME_COUNTRY = A['country']
WINDOW_DAYS = A['build']['window_days']  # the last N calendar days up to the newest day in the CSV go into the data file
GAP_MIN = A['build']['gap_min']          # minutes without an arrival that count as a gap
DAY_FROM, DAY_TO = A['build']['day_from_min'], A['build']['day_to_min']  # local daytime as minutes of the day (06:00 to 24:00)

if not os.path.exists(RAW):
    if len(sys.argv) > 2 or not os.path.exists(SEED): sys.exit('no input CSV: %s' % RAW)
    os.makedirs(DATA_DIR, exist_ok=True)
    shutil.copyfile(SEED, RAW)
    print('seeded', RAW, 'from', SEED)

# ---- seat tables (same values as step 4, plus AT72 and SPQ A21N) ----
SEATS = {'A21N': 200, 'A321': 200, 'A320': 180, 'A20N': 180, 'A319': 140, 'A333': 300, 'A339': 270, 'A359': 305,
         'A35K': 320, 'B789': 275, 'B78X': 300, 'B788': 250, 'B77W': 350, 'B772': 300, 'B738': 170, 'B739': 180,
         'B38M': 170, 'B39M': 180, 'AT72': 70, 'AT75': 70, 'AT76': 70, 'B350': 9, 'E190': 100, 'A332': 260,
         'B763': 200, 'A388': 480, 'B744': 400, 'A306': 250, 'B752': 200, 'A310': 200, 'B737': 150, 'B734': 150,
         'A318': 110, 'CRJ9': 90, 'E195': 120, 'B77L': 0, 'B748': 0}
# Airline-specific seat counts of this airport's carriers (airports/<code>/airport.json, "seats")
AIRL = {(pre, typ): n for pre, m in A['seats']['airline_type'].items() for typ, n in m.items()}
DEF = A['seats']['airline_default']
WIDE_PREFIX = ('A33', 'A35', 'A38', 'B76', 'B77', 'B78', 'B74')

# Freighter types: the ICAO code itself says it is a cargo aircraft (B77L = 777 Freighter, B748 = 747-8F).
# Seat count 0 in the table was lost by "or" fallthrough in step 4; here 0 is kept.
FREIGHTER_TYPES = {'B77L', 'B748', 'IL76'}
# Cargo flight numbers of passenger airlines: (callsign prefix, first digit of the number, digits in the number).
# CAL5xxx = China Airlines Cargo, QTR8xxx = Qatar Airways Cargo, CPA8xxx = Cathay Cargo, KAL8xxx = Korean Air Cargo,
# THY6xxx = Turkish Cargo, UAE9xxx = Emirates SkyCargo. These airlines use 4-digit numbers in these blocks only for freight;
# their passenger flights to the airport have 3-digit numbers. ETD939 is caught by its B77L type instead.
CARGO_NUMBERS = {'CAL': '5', 'QTR': '8', 'CPA': '8', 'KAL': '8', 'THY': '6', 'UAE': '9'}
# General aviation types (private jets and small props): not scheduled passenger traffic.
GA_TYPES = {'B350', 'BE20', 'BE9L', 'C208', 'C25A', 'C25B', 'C25C', 'C510', 'C525', 'C550', 'C56X', 'C680', 'C700',
            'CL30', 'CL35', 'CL60', 'E55P', 'E50P', 'F2TH', 'F900', 'FA7X', 'FA8X', 'GLF4', 'GLF5', 'GLF6', 'GL5T',
            'GL7T', 'H25B', 'LJ35', 'LJ45', 'PC12', 'PC24', 'SF50', 'TBM9'}
# Callsigns of known private operators, found in the data: T7CAL is a San Marino registration used as a callsign.
GA_CALLSIGN = ('T7',)
# BSF = Bluesky Airways in standing-data, a charter operator (CharterFlightPattern ".*"). Rows have no registration,
# type or route, so we cannot tell if it is a passenger flight or its size. Kept international, low confidence.
UNKNOWN_OPERATORS = A['classification']['unknown_operators']


def seats_for(pre, typ):
    """Return (seats, source). Uses 'is not None' so a real 0 never falls through to a default."""
    v = AIRL.get((pre, typ))
    if v is not None: return v, 'airline_type'
    if not typ:
        v = DEF.get(pre)
        return (v, 'airline_default') if v is not None else (180, 'global_default')
    v = SEATS.get(typ)
    if v is not None: return v, 'type'
    v = DEF.get(pre)
    if v is not None: return v, 'airline_default'
    return 180, 'global_default'


def hm(local):  # 'YYYY-MM-DD HH:MM' -> local minute of day
    return int(local[11:13]) * 60 + int(local[14:16])


_start = {}
def archive_off(m, day):  # minutes since the archive day starts (07:00 local in Vietnam), so it runs 0..1439 in order
    if day not in _start: _start[day] = apcfg.utc_midnight_local_min(A, day)
    return (m - _start[day]) % 1440


def fmt(m): return '%02d:%02d' % (m // 60 % 24, m % 60)


rows = list(csv.DictReader(open(RAW, encoding='utf-8-sig')))
orig = [dict(r) for r in rows]  # untouched copy for the before table
# A transponder with no callsign set reports filler such as "@@@@@@@@". Treat a callsign with no letter or digit as missing.
for r in rows:
    if not re.search(r'[A-Z0-9]', r['callsign'] or ''): r['callsign'] = ''
n_raw = len(rows)
fixes = collections.Counter()
detail = collections.defaultdict(list)
dup_log = []

# ---- duplicates (fix d): same callsign, same day, within 90 minutes -> keep the later row ----
by_cs = collections.defaultdict(list)
for i, r in enumerate(rows):
    r['_i'] = i
    r['_t'] = archive_off(hm(r['est_touchdown_local']), r['day_utc_archive'])
    if r['callsign']: by_cs[(r['day_utc_archive'], r['callsign'])].append(r)
drop = set()
for k, lst in by_cs.items():
    lst.sort(key=lambda r: r['_t'])
    for a, b in zip(lst, lst[1:]):
        if b['_t'] - a['_t'] <= 90:
            drop.add(a['_i'])
            dup_log.append((k[0], k[1], a['est_touchdown_local'][11:], b['est_touchdown_local'][11:], a['aircraft_type'], b['aircraft_type']))
fixes['d duplicates dropped'] = len(drop)

# ---- origins step 4 missed (fix e) ----
# Until 2026-12-09, step 4 read only XXX-all.csv, so airlines whose routes are split into XXX-0.csv to XXX-9.csv
# (THY and others) got no origin. Fill those from standing-data, when it is present, so older days are fixed too.
route_dir = os.path.join(STANDING, 'routes/schema-01')
if os.path.isdir(route_dir):
    import glob
    icao_ap = {}
    for fn in glob.glob(os.path.join(STANDING, 'airports/schema-01/*/*.csv')):
        for a in csv.DictReader(open(fn, encoding='utf-8-sig')): icao_ap[a['ICAO'] or a['Code']] = (a['CountryISO2'], a['IATA'])
    route_cache = {}
    for r in rows:
        cs = r['callsign']
        if r['origin_icao'] or len(cs) < 4 or r['kind'] == 'cargo': continue
        p = cs[:3]
        if p not in route_cache:
            route_cache[p] = {}
            for fn in glob.glob(os.path.join(route_dir, p[0], p + '-*.csv')):
                for x in csv.DictReader(open(fn, encoding='utf-8-sig')): route_cache[p][x['Callsign']] = x['AirportCodes']
        codes = (route_cache[p].get(cs) or '').split('-')
        if HOME_ICAO not in codes[1:]: continue
        o = codes[codes.index(HOME_ICAO, 1) - 1]
        country, iata = icao_ap.get(o, ('', ''))
        if not country: continue
        r.update(origin_icao=o, origin_iata=iata, origin_country=country, classification_source='route_db',
                 classification='domestic' if country == HOME_COUNTRY else 'international')
        fixes['e origin filled from route database'] += 1
        detail['e'].append('%s %s %s' % (r['day_utc_archive'], cs, iata))

# ---- per-row fixes ----
out = []
for r in rows:
    if r['_i'] in drop: continue
    cs, typ = r['callsign'], r['aircraft_type']
    pre = cs[:3]
    num = cs[3:]
    cls = r['classification']
    seats = int(r['est_seats'])
    notes = []
    # a. freighters and cargo flight numbers
    why = None
    if typ in FREIGHTER_TYPES: why = 'freighter type %s' % typ
    elif CARGO_NUMBERS.get(pre) and num.isdigit() and len(num) == 4 and num[0] == CARGO_NUMBERS[pre]:
        why = 'cargo flight number %s' % cs
    if why and cls != 'cargo':
        fixes['a cargo (was pax), %s' % ('freighter type' if typ in FREIGHTER_TYPES else 'flight number')] += 1
        detail['a'].append('%s %s %s (%s seats before)' % (r['day_utc_archive'], cs, typ, seats))
        cls = 'cargo'; notes.append('cargo: ' + why)
    elif r['kind'] == 'cargo':
        cls = 'cargo'
    # c. general aviation / private
    ga = typ in GA_TYPES or (cs.startswith(GA_CALLSIGN) and not typ) or (cs.startswith(GA_CALLSIGN) and typ in GA_TYPES)
    if cls != 'cargo' and ga:
        cls = 'other'; notes.append('general aviation or private flight')
        fixes['c general aviation -> other'] += 1
        detail['c'].append('%s %s %s' % (r['day_utc_archive'], cs, typ))
    # seats (a, b)
    new, src = seats_for(pre, typ)
    if cls == 'cargo': new, src = 0, 'cargo'
    if new != seats:
        if src == 'type' and typ == 'AT72': fixes['b AT72 seats 180 -> 70'] += 1
        elif cls == 'cargo': fixes['a cargo seats set to 0'] += 1
        else: fixes['b other seat changes'] += 1; detail['b'].append('%s %s %s %s -> %s (%s)' % (r['day_utc_archive'], cs, typ, seats, new, src))
    if src in ('airline_default', 'global_default'): detail['default'].append((cs, typ, new, src))
    seats = new
    # unknown operators
    if cls == 'international' and pre in UNKNOWN_OPERATORS and not typ:
        notes.append(UNKNOWN_OPERATORS[pre]); fixes['c unknown operator kept international, low'] += 1
    if not cs: notes.append('no callsign')
    if r['classification_source'] != 'route_db' and cls in ('international', 'domestic'):
        notes.append('class from %s' % r['classification_source'])
    if not typ: notes.append('type unknown, seats from %s' % src)
    # confidence
    route = r['classification_source'] == 'route_db'
    if not cs or (not typ and not route): conf = 'low'
    elif route and typ: conf = 'high'
    else: conf = 'medium'
    if cls in ('cargo', 'other') and typ and not route and conf == 'high': conf = 'medium'
    if pre in UNKNOWN_OPERATORS: conf = 'low'
    r.update(cls=cls, est_seats=str(seats), conf=conf, note='; '.join(notes),
             min_of_day=str(hm(r['est_touchdown_local'])), wide='1' if typ.startswith(WIDE_PREFIX) else '0')
    out.append(r)

# ---- coverage gaps: any local daytime stretch (06:00 to 24:00) with no arrival for GAP_MIN minutes or more ----
# Minutes are local minutes of the day. The archive day runs 07:00 to 07:00, so its minutes 06:00 to 07:00 are the
# morning after; that is the same convention the dashboard uses.
days = sorted({r['day_utc_archive'] for r in out})
gaps = {}
gap_log = []
for d in days:
    ts = sorted(m for m in (int(r['min_of_day']) for r in out if r['day_utc_archive'] == d) if DAY_FROM <= m < DAY_TO)
    edges = [DAY_FROM] + ts + [DAY_TO]
    gaps[d] = []
    for a, b in zip(edges, edges[1:]):
        if b - a < GAP_MIN: continue
        # start rounded up to 5 min after the last arrival; end rounded down to the half hour before the next one
        # (arrivals just after the silence are still partial, which the hour counts show)
        gs = (a + 4) // 5 * 5 if a > DAY_FROM else a
        ge = b // 30 * 30 if b < DAY_TO else b
        gaps[d].append([gs, ge])
        gap_log.append((d, 'gap %s: silence %s to %s local (%d min), using %s to %s' % (d, fmt(a), fmt(b), b - a, fmt(gs), fmt(ge))))
for r in out:
    r['gap'] = False
    m = int(r['min_of_day'])
    for gs, ge in gaps[r['day_utc_archive']]:
        if m // 60 >= gs // 60 and m // 60 <= (ge - 1) // 60:  # in an hour the gap touches
            r['gap'] = True
            r['coverage_flag'] = 'DATA GAP (receiver outage suspected)'
            r['note'] = (r['note'] + '; ' if r['note'] else '') + 'in or next to coverage gap'
            break

# ---- the rolling window for the data file ----
newest = datetime.date.fromisoformat(days[-1])
keep = set()
if os.path.exists(KEEP_FILE):
    for line in open(KEEP_FILE):
        line = line.split('#')[0].strip()
        if not line: continue
        try: datetime.date.fromisoformat(line)
        except ValueError: print('keep_days.txt: ignored %r, not a date' % line); continue
        if line in days: keep.add(line)
        else: print('keep_days.txt: %s is not in the CSV, skipped' % line)
cut = (newest - datetime.timedelta(days=WINDOW_DAYS - 1)).isoformat()
win = [d for d in days if d >= cut or d in keep]
print('\nWindow: %d of %d days in the CSV (%s to %s), %d of them kept by keep_days.txt' % (len(win), len(days), win[0], win[-1], len([d for d in win if d < cut])))
print('Coverage gaps in the window (%d min or more between arrivals, 06:00 to 24:00 local):' % GAP_MIN)
shown = [t for d, t in gap_log if d in win]
for t in shown: print('  ' + t)
if not shown: print('  none')

# ---- before / after table ----
def per_hour(rs, field, cond):
    t = collections.defaultdict(int)
    for r in rs:
        if cond(r): t[(r['day_utc_archive'], int(r['est_touchdown_local'][11:13]))] += int(r[field])
    return t
before = per_hour(orig, 'est_seats', lambda r: r['classification'] == 'international')
after = per_hour(out, 'est_seats', lambda r: r['cls'] == 'international')
tdays = days[-3:]
print('\nInternational seats per local hour, last %d days (before -> after)' % len(tdays))
print('hour   ' + '  '.join('%s before after' % d for d in tdays))
for h in list(range(7, 24)) + list(range(0, 7)):
    print('%02d:00  ' % h + '      '.join('%5d %5d' % (before[(d, h)], after[(d, h)]) for d in tdays))
print('total  ' + '      '.join('%5d %5d' % (sum(v for (dd, _), v in before.items() if dd == d), sum(v for (dd, _), v in after.items() if dd == d)) for d in tdays))

print('\nRows in: %d, rows out: %d' % (n_raw, len(out)))
print('Fixes:')
for k in sorted(fixes): print('  %-48s %d' % (k, fixes[k]))
for k in 'acbe':
    for x in detail[k]: print('   ', k, x)
print('Duplicates dropped (day, callsign, earlier, later kept, types):')
for x in dup_log: print('   ', x)
print('Seats that fell to a default (callsign, type, seats, source):')
cnt = collections.Counter((t, s, src) for _, t, s, src in detail['default'])
for k, v in sorted(cnt.items()): print('   type=%r seats=%d from %s: %d rows' % (k[0], k[1], k[2], v))
print('cls:', dict(collections.Counter(r['cls'] for r in out)), 'conf:', dict(collections.Counter(r['conf'] for r in out)))

# ---- write outputs ----
cols = list(csv.DictReader(open(RAW, encoding='utf-8-sig')).fieldnames) + ['cls', 'conf', 'note', 'min_of_day', 'wide']
os.makedirs(DATA_DIR, exist_ok=True)
with open(OUT_CSV, 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(out)

wset = set(win)
flights = [dict(day=r['day_utc_archive'], min=int(r['min_of_day']), local=r['est_touchdown_local'], cs=r['callsign'],
                origin=r['origin_iata'], country=r['origin_country'], type=r['aircraft_type'], wide=r['wide'] == '1',
                seats=int(r['est_seats']), cls=r['cls'], conf=r['conf'], note=r['note'], gap=r['gap']) for r in out if r['day_utc_archive'] in wset]
flights.sort(key=lambda x: (x['day'], archive_off(x['min'], x['day'])))
dl = [dict(date=d, weekday=datetime.date.fromisoformat(d).strftime('%A'), gaps=gaps[d],
           arrivals=sum(1 for f in flights if f['day'] == d)) for d in win]
now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
# Optional field for the site footer: the ODbL notice for adsb.lol data (see ATTRIBUTION.md)
SOURCES = [
    dict(name='adsb.lol globe_history', url='https://github.com/adsblol/globe_history', license='ODbL 1.0',
         license_url='http://opendatacommons.org/licenses/odbl/1.0/',
         notice='Contains information from adsb.lol globe_history, which is made available under the Open Database License (ODbL).'),
    dict(name='vradarserver standing-data', url='https://github.com/vradarserver/standing-data', license='CC0 1.0',
         license_url='https://creativecommons.org/publicdomain/zero/1.0/'),
]
# ---- airports and airlines for the route map and flight search (from standing-data, optional) ----
# airports: IATA -> [lat, lon, name, city], only the origins in the window plus the home airport.
# airlines: ICAO prefix -> IATA code, only the prefixes in the window, so "VJ 821" can find callsign VJC821.
airports, airlines, home = {}, {}, None
ap_csv = sorted(__import__('glob').glob(os.path.join(STANDING, 'airports/schema-01/*/*.csv')))
al_csv = os.path.join(STANDING, 'airlines/schema-01/airlines.csv')
if ap_csv and os.path.exists(al_csv):
    want = {f['origin'] for f in flights if f['origin']} | {HOME_AIRPORT}
    for fn in ap_csv:
        for r in csv.DictReader(open(fn, encoding='utf-8-sig')):
            if r['IATA'] in want and r['Latitude'] and r['IATA'] not in airports:
                airports[r['IATA']] = [round(float(r['Latitude']), 2), round(float(r['Longitude']), 2), r['Name'], r['Location']]
    prefixes = {f['cs'][:3] for f in flights if len(f['cs']) > 3 and f['cs'][:3].isalpha()}
    for r in csv.DictReader(open(al_csv, encoding='utf-8-sig')):
        if r['ICAO'] in prefixes and r['IATA']: airlines[r['ICAO']] = r['IATA']
    home = HOME_AIRPORT if HOME_AIRPORT in airports else None
    print('airports: %d of %d origins found, airlines: %d of %d prefixes' % (len(airports) - (1 if home else 0), len(want) - 1, len(airlines), len(prefixes)))
else:
    print('standing-data not found at %s: the data file has no airports or airlines, so the site hides the route map' % STANDING)

# ---- COMPACT flights: the dashboard's contract (the site's expandFlights) ----
# "tables": origin [[iata, country]], type [[type, wide 0/1]], cls, conf, note: each distinct value once, flights point at them.
# "templates": one row per distinct flight record, [callsign, origin, type, seats, cls, conf, note], the last five
#   being indexes into the tables except seats. A callsign that flies every day with the same type and seats is stored once.
# "flights": {"t": template index per flight, "m": minutes since the previous flight of the same day, mod 1440}.
#   The flights are in the order of days[], each day days[i].arrivals long, sorted by archive order; the first delta of a
#   day counts from 0, so it is the minute of the day itself. The minute of the day is the running sum mod 1440.
# Nothing else is stored per flight: the local time is the minute of the day, and the day is days[i].date.
tabs = dict((k, ([], {})) for k in ('origin', 'type', 'cls', 'conf', 'note'))
def ref(name, key):
    t, ix = tabs[name]
    if key not in ix:
        ix[key] = len(t)
        t.append(list(key) if isinstance(key, tuple) else key)
    return ix[key]
templates, tix, tids, deltas = [], {}, [], []
cur_day, prev_min = None, 0
for f in flights:
    k = (f['cs'], ref('origin', (f['origin'], f['country'])), ref('type', (f['type'], 1 if f['wide'] else 0)), f['seats'],
         ref('cls', f['cls']), ref('conf', f['conf']), ref('note', f['note']))
    if k not in tix:
        tix[k] = len(templates)
        templates.append(list(k))
    tids.append(tix[k])
    if f['day'] != cur_day: cur_day, prev_min = f['day'], 0
    deltas.append((f['min'] - prev_min) % 1440)
    prev_min = f['min']
assert sum(d['arrivals'] for d in dl) == len(flights)

data = dict(generated=now, updated=now, window_days=WINDOW_DAYS, keep_days=sorted(keep), sources=SOURCES,
            home=home, airports=airports, airlines=airlines,
            source='adsb.lol globe_history daily archives (ADS-B arrivals at %s), routes from vradarserver standing-data; seats are estimates by aircraft type' % HOME_AIRPORT,
            days=dl, tables=dict((k, v[0]) for k, v in tabs.items()), templates=templates, flights=dict(t=tids, m=deltas))
# One line each for days, tables, templates and flights: keeps the data file small and diffs readable.
head = dict((k, v) for k, v in data.items() if k not in ('flights', 'days', 'tables', 'templates'))
jd = lambda o: json.dumps(o, separators=(',', ':'), ensure_ascii=False)
dayl = ',\n'.join('  ' + jd(d) for d in dl)
# JSON has no comments, so the ODbL notice (ATTRIBUTION.md, 4.2) is the first key.
LICENSE_NOTICE = ('Contains information from adsb.lol globe_history (https://github.com/adsblol/globe_history), made available under the '
                  'Open Database License (ODbL) 1.0, http://opendatacommons.org/licenses/odbl/1.0/ . See ATTRIBUTION.md.')
text = ('{\n"license": ' + jd(LICENSE_NOTICE) + ',\n"airport": ' + jd(apcfg.public(A)) + ',\n"data": {\n' +
        ',\n'.join(' %s: %s' % (jd(k), jd(v)) for k, v in head.items()) + ',\n' +
        ' "days": [\n' + dayl + '\n ],\n "tables": ' + jd(data['tables']) + ',\n "templates": ' + jd(templates) + ',\n "flights": ' + jd(data['flights']) + '\n}\n}\n')
os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
with open(OUT_JS, 'w', encoding='utf-8') as f: f.write(text)
print('wrote', OUT_CSV, OUT_JS)
print('data file: %d days, %d flights, %.0f KB (%d bytes)' % (len(dl), len(flights), len(text.encode()) / 1024, len(text.encode())))
