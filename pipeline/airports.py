"""Airport settings for the pipeline and the site. Python 3 standard library only.

Everything that is specific to one airport lives in airports/<code>/airport.json. Shared rules (landing thresholds,
build settings) live in airports/defaults.json; an airport may override single values under the same keys.
Adding an airport means adding a folder; no code changes.

Command line:
  python3 airports.py list                 codes of all airports, one per line (the workflows use this)
  python3 airports.py list --active DATE   only airports open on that UTC day (opens is empty or <= DATE)
  python3 airports.py opens CODE           the day the airport opens (YYYY-MM-DD), or nothing if it is open already
  python3 airports.py check                load and validate every airport; at most one may set "default": true
  python3 airports.py index OUT_JS [DIR]   write the airport list the site reads (site/airports.js); with DIR, only
                                           airports that have DIR/<code>.js (a new airport appears once it has data).
                                           The airport with "default": true comes first (the page opens it), the rest by code.
"""
import glob, json, math, os, re, sys, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
AIRPORTS_DIR = os.path.join(ROOT, 'airports')

REQUIRED = ('code', 'iata', 'icao', 'name', 'city', 'country', 'location', 'prefilter_box', 'timezone', 'seed',
            'classification', 'seats', 'site', 'model')


def codes():
    return sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(AIRPORTS_DIR, '*', 'airport.json')))


def _merge(base, over):
    out = dict(base)
    for k, v in over.items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def load(code):
    """Return the airport's settings merged over the defaults, with 'dir' set, after checking them."""
    d = os.path.join(AIRPORTS_DIR, code)
    p = os.path.join(d, 'airport.json')
    if not os.path.isfile(p): sys.exit('no airport %r: %s is missing' % (code, p))
    with open(p, encoding='utf-8') as f: own = json.load(f)
    with open(os.path.join(AIRPORTS_DIR, 'defaults.json'), encoding='utf-8') as f: base = json.load(f)
    a = _merge(base, own)
    a['dir'] = d
    problems = check(a, code)
    if problems: sys.exit('airports/%s/airport.json: %s' % (code, '; '.join(problems)))
    return a


def check(a, code):
    bad = []
    for k in REQUIRED:
        if k not in a: bad.append('missing "%s"' % k)
    if bad: return bad
    if a['code'] != code: bad.append('code %r does not match the folder name' % a['code'])
    if not re.fullmatch(r'[a-z0-9]+', a['code']): bad.append('code must be lowercase letters and digits')
    if not os.path.isfile(os.path.join(a['dir'], a['seed'])) and a.get('opens') is None:
        bad.append('seed file %s is missing' % a['seed'])
    if a.get('opens') is not None:
        try: datetime.date.fromisoformat(a['opens'])
        except ValueError: bad.append('opens must be YYYY-MM-DD or null')
    if 'default' in a and not isinstance(a['default'], bool): bad.append('default must be true or false')
    try: tz(a)
    except Exception: bad.append('unknown timezone %r' % a['timezone'])
    # Wait statistics (specs/wait-stats): how many landings a flight needs for its own figures, and the verdict cutoffs.
    m = a['model']
    n = m.get('minFlightDays')
    if not isinstance(n, int) or isinstance(n, bool) or n < 1: bad.append('model.minFlightDays must be a whole number, 1 or more')
    v = m.get('verdict')
    if not isinstance(v, dict): bad.append('model.verdict must hold bookShare, considerShare and marginMin')
    else:
        bs, cs, mg = v.get('bookShare'), v.get('considerShare'), v.get('marginMin')
        isnum = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)
        if not isnum(bs): bad.append('model.verdict.bookShare must be a number')
        if not isnum(cs): bad.append('model.verdict.considerShare must be a number')
        if isnum(bs) and isnum(cs) and not (0 < cs < bs <= 1): bad.append('model.verdict needs 0 < considerShare < bookShare <= 1')
        if not isnum(mg) or mg <= 0: bad.append('model.verdict.marginMin must be a number above 0')
    box = a['prefilter_box']
    lat0, lon0 = a['location']['lat'], a['location']['lon']
    for axis, (lo, hi) in (('lat', box['lat']), ('lon', box['lon'])):
        if not (lo < hi): bad.append('prefilter_box.%s must be [low, high]' % axis)
        if lo * hi <= 0: bad.append('prefilter_box.%s crosses 0; keep one airport to one side of the equator and Greenwich' % axis)
        for v in (lo, hi):
            if abs(v * 10 - round(v * 10)) > 1e-6: bad.append('prefilter_box.%s values must be multiples of 0.1' % axis)
    if not bad:
        # The box must hold everything the landing rule looks at: a circle of near_km around the airport.
        r = a['landing']['near_km']
        dlat = r / 111.0
        dlon = r / (111.0 * math.cos(math.radians(lat0)))
        if not (box['lat'][0] <= lat0 - dlat and lat0 + dlat <= box['lat'][1] and box['lon'][0] <= lon0 - dlon and lon0 + dlon <= box['lon'][1]):
            bad.append('prefilter_box does not contain the %g km circle around the airport' % r)
    return bad


def active_on(a, day):
    return a.get('opens') is None or a['opens'] <= day


def tz(a):
    from zoneinfo import ZoneInfo
    return ZoneInfo(a['timezone'])


def utc_midnight_local_min(a, day):
    """Local minute of the day at which the UTC day `day` (YYYY-MM-DD) starts: 420 for 07:00 in Vietnam."""
    t = datetime.datetime.fromisoformat(day + 'T00:00:00+00:00').astimezone(tz(a))
    return t.hour * 60 + t.minute


def _alts(lo, hi):
    """Regex alternatives for a decimal number between lo and hi (multiples of 0.1, same sign). The last tenth is
    taken whole, so the pre-filter may let a few extra traces through but never drops one inside the box."""
    sign = '-' if lo < 0 else ''
    lo, hi = sorted((abs(lo), abs(hi)))
    ks = range(int(round(lo * 10)), int(round(hi * 10)) + 1)
    by_int = {}
    for k in ks: by_int.setdefault(k // 10, []).append(k % 10)
    out = []
    for ip, ts in by_int.items():
        out.append('%s%d\\.[%d-%d]\\d*' % (sign, ip, min(ts), max(ts)))
    return '|'.join(out)


def prefilter(a):
    """Compiled regex on the raw trace text: a point whose lat and lon fall inside the airport's box. Most traces
    in a daily archive never go near an airport, so this skips parsing them."""
    b = a['prefilter_box']
    return re.compile((',\\s*(?:%s),\\s*(?:%s)' % (_alts(*b['lat']), _alts(*b['lon']))).encode())


def public(a):
    """The part of the settings the site needs, written into the airport's data file."""
    return {k: a[k] for k in ('code', 'iata', 'icao', 'name', 'city', 'country', 'location', 'timezone', 'site', 'model')}


def write_index(out, data_dir=None):
    items = []
    for c in codes():
        if data_dir and not os.path.isfile(os.path.join(data_dir, c + '.js')): continue
        a = load(c)
        items.append({'code': c, 'iata': a['iata'], 'name': a['name'], 'city': a['city']})
        if a.get('default') is True: items.insert(0, items.pop())
    text = '// Generated by pipeline/airports.py index. Do not edit.\nwindow.ASHA_AIRPORTS = [\n%s\n];\n' % ',\n'.join(
        '  ' + json.dumps(i, ensure_ascii=False, separators=(',', ':')) for i in items)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f: f.write(text)
    print('wrote', out, '(%d airports)' % len(items))


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'list':
        day = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == '--active' else None
        for c in codes():
            if day is None or active_on(load(c), day): print(c)
    elif cmd == 'opens' and len(sys.argv) == 3:
        o = load(sys.argv[2]).get('opens')
        if o: print(o)
    elif cmd == 'check':
        defaults = []
        for c in codes():
            if load(c).get('default') is True: defaults.append(c)
            print('ok', c)
        if len(defaults) > 1: sys.exit('more than one airport sets "default": true: %s' % ', '.join(defaults))
    elif cmd == 'index' and len(sys.argv) in (3, 4):
        write_index(sys.argv[2], sys.argv[3] if len(sys.argv) == 4 else None)
    else:
        sys.exit(__doc__)
