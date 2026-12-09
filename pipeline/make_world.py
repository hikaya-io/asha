"""Write site/src/components/asha/world.json, the land outlines for the route map, from Natural Earth 1:110m land (public domain).

Usage: python3 make_world.py NE_110M_LAND_GEOJSON
Get the input from https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson .
Run once; the output changes only if Natural Earth does. Coordinates are rounded to 0.1 degree (about 11 km),
plenty for a map of a whole region. The output is a GeoJSON FeatureCollection, the same shape MapLibre takes
as a source, so a later move to Disha's MapLibre map can use it unchanged.
Python 3 standard library only.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'site/src/components/asha/world.json')
if len(sys.argv) != 2: sys.exit(__doc__)

src = json.load(open(sys.argv[1], encoding='utf-8'))


def ring(r):
    out = []
    for x, y in r:
        p = [round(x, 1), round(y, 1)]
        if not out or out[-1] != p: out.append(p)
    return out if len(out) >= 4 else None


polys = []
for f in src['features']:
    g = f['geometry']
    for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
        rings = [r for r in (ring(r) for r in poly) if r]
        if rings: polys.append(rings)

fc = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiPolygon', 'coordinates': polys}}]}
# Plain JSON, which RouteMap.tsx imports; JSON has no comments, so the source is named in this docstring.
text = json.dumps(fc, separators=(',', ':'))
open(OUT, 'w', encoding='utf-8').write(text)
print('wrote %s: %d polygons, %.0f KB' % (OUT, len(polys), len(text) / 1024))
