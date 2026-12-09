"""Step 1: find arrivals at one or more airports in an adsb.lol globe_history daily archive.

Usage: (curl -sL <tar.aa url>; curl -sL <tar.ab url>) | python3 step1_extract.py CODE=OUT.jsonl [CODE=OUT.jsonl ...]
CODE is an airport folder under airports/ (sgn). The archive is read once, in stream mode (nothing is stored on disk),
and every airport named gets its own file: one JSON line per arrival with keys icao, reg, type, flight, t_utc (epoch
seconds of the last tracked point) and leg (subsampled track [t, lat, lon, alt_ft]). Prints counts to stderr. A cut-off
stream does not crash: it stops at the cut, reports, keeps what was read and exits with code 2.
Where an airport is, its pre-filter box and the landing thresholds come from airports/<code>/airport.json and
airports/defaults.json (see airports.py). Python 3 standard library only.
"""
import sys, os, tarfile, gzip, json, math, zlib, collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import airports


def km(lat, lon, home):
    p = math.pi / 180
    a = math.sin((lat - home[0]) * p / 2) ** 2 + math.cos(home[0] * p) * math.cos(lat * p) * math.sin((lon - home[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def alt_of(v):
    if v == 'ground': return 0
    return v if isinstance(v, (int, float)) else None


def arrivals(doc, A):
    """Yield one arrival dict per qualifying track segment of a readsb trace_full document, for airport settings A."""
    L = A['landing']
    NEAR_KM, END_KM, END_ALT, GAP_S = L['near_km'], L['end_km'], L['end_alt_ft'], L['gap_s']
    DROP_FT, NEAR_DROP_FT = L['drop_ft'], L['near_drop_ft']  # descent over the whole segment, or inside NEAR_KM
    LOW_KM, LOW_ALT = L['low_km'], L['low_alt_ft']  # a trace lost this low within LOW_KM also counts (frozen-position glitches)
    home = (A['location']['lat'], A['location']['lon'])
    t0 = doc.get('timestamp', 0)
    pts = []  # [t, lat, lon, alt, flight]
    for p in doc.get('trace') or []:
        if len(p) < 4 or p[1] is None or p[2] is None: continue
        d = p[8] if len(p) > 8 and isinstance(p[8], dict) else {}
        pts.append((t0 + p[0], p[1], p[2], alt_of(p[3]), (d.get('flight') or '').strip()))
    segs, cur = [], []
    for p in pts:
        if cur and p[0] - cur[-1][0] > GAP_S: segs.append(cur); cur = []
        cur.append(p)
    if cur: segs.append(cur)
    for seg in segs:
        near = [p for p in seg if km(p[1], p[2], home) <= NEAR_KM]
        if len(near) < 3: continue
        last = seg[-1]
        if last[3] is None: continue
        # Descent into the last point: at least DROP_FT over the whole segment, or NEAR_DROP_FT inside NEAR_KM when
        # tracking resumed on final after a long gap. Measured over the whole segment, not only inside NEAR_KM: on a
        # 3 degree glide path an aircraft 25 km out is only at about 2,200 ft and receivers often lose it near
        # 1,000 ft, so the old rule (a 1,500 ft drop inside NEAR_KM) missed 25 of 325 landings on 2026-12-07.
        top = max(p[3] for p in seg if p[3] is not None)
        near_first = next((p[3] for p in near if p[3] is not None), last[3])
        if top - last[3] < DROP_FT and near_first - last[3] < NEAR_DROP_FT: continue
        d = km(last[1], last[2], home)
        if not ((last[3] <= END_ALT and d <= END_KM) or (last[3] <= LOW_ALT and d <= LOW_KM)): continue
        names = collections.Counter(p[4] for p in seg if p[4])
        leg = [[int(p[0]), round(p[1], 4), round(p[2], 4), p[3]] for i, p in enumerate(near) if i % 4 == 0 or p is near[-1]]
        yield dict(icao=doc.get('icao') or '', reg=doc.get('r') or '', type=doc.get('t') or '',
                   flight=names.most_common(1)[0][0] if names else '', t_utc=int(last[0]), leg=leg)


def main():
    targets = []  # (airport settings, pre-filter, output path)
    for arg in sys.argv[1:]:
        code, sep, out = arg.partition('=')
        if not sep or not out: sys.exit(__doc__)
        a = airports.load(code)
        targets.append((a, airports.prefilter(a), out))
    if not targets: sys.exit(__doc__)
    read = bad = 0
    pre = collections.Counter(); found = collections.Counter()
    status = 'complete'; truncated = False
    files = [open(out, 'w') for _, _, out in targets]
    try:
        try:
            tar = tarfile.open(fileobj=sys.stdin.buffer, mode='r|')
            for m in tar:
                if not (m.isfile() and 'trace_full_' in m.name and m.name.endswith('.json')): continue
                read += 1
                try:
                    raw = tar.extractfile(m).read()
                    if raw[:2] == b'\x1f\x8b': raw = gzip.decompress(raw)
                    hits = [i for i, (_, rx, _) in enumerate(targets) if rx.search(raw)]
                    if not hits: continue
                    doc = json.loads(raw)
                    for i in hits:
                        pre[i] += 1
                        for a in arrivals(doc, targets[i][0]):
                            files[i].write(json.dumps(a, separators=(',', ':')) + '\n'); found[i] += 1
                except (ValueError, OSError, EOFError, zlib.error) as e:
                    if isinstance(e, (EOFError, zlib.error)) or 'unexpected end' in str(e): raise
                    bad += 1
        except (tarfile.TarError, EOFError, OSError, zlib.error) as e:
            status = 'stream cut off or damaged (%s: %s), kept what was read' % (type(e).__name__, e)
            truncated = True
    finally:
        for f in files: f.close()
    print('traces read: %d, unreadable: %d, status: %s' % (read, bad, status), file=sys.stderr)
    for i, (a, _, out) in enumerate(targets):
        print('%s: passed pre-filter: %d, arrivals found: %d -> %s' % (a['iata'], pre[i], found[i], out), file=sys.stderr)
    sys.exit(2 if truncated else 0)  # 2 = stream was cut off; the files hold what was read


if __name__ == '__main__':
    main()
