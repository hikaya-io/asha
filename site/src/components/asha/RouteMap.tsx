'use client'
import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { useBox } from './useBox'

/*
 * Route map: inbound routes drawn on land outlines, as SVG. A port of legacy/map.js with the same
 * inputs.
 *
 * The projection is azimuthal equidistant, centered on the home airport. Every great circle through
 * the center is a straight line, so each inbound route is a straight line from its origin, and
 * distances from home are true. It works the same for any airport.
 *
 * In MapLibre terms: land is the base map, routes is a GeoJSON source, and near, selected and hover
 * are feature-state or filter changes on one line layer, so a MapLibre version can replace this file.
 */
const RAD = Math.PI / 180
// Near the point opposite home the projection tears, so land outlines that come within 10 degrees
// of it are left out. For an airport in Asia that is part of South America, far outside any view.
const FAR_C = 170 * RAD
// The view fits the origins within this distance of home (a hemisphere). Farther routes still
// draw and run off the edge, so one long route does not shrink the rest of the map.
const FIT_C = 100 * RAD

type Pt = [number, number]
type Ring = number[][]
export interface LandCollection {
  features: { geometry: { type: string; coordinates: unknown } | null }[]
}
export interface RouteFeature {
  properties: { id: string; label: string; title: string }
  /** [[lon, lat] of the origin, [lon, lat] of home] */
  geometry: { coordinates: number[][] }
}
export interface RouteCollection {
  features: RouteFeature[]
}
export interface MapHome {
  lon: number
  lat: number
  label: string
}
export interface RouteMapProps {
  /** GeoJSON FeatureCollection of (Multi)Polygons. Null until it has loaded: the box shows, empty. */
  land: LandCollection | null
  /** GeoJSON FeatureCollection of LineStrings, one per origin airport. */
  routes: RouteCollection
  home: MapHome
  /** Ids of routes to highlight (flights landing near your time). */
  near?: string[]
  /** Id of the route of the chosen flight, or null. */
  selected?: string | null
  /** Pixel height to fill. 0 or missing: from the width. 'fill': the height of the box the CSS gives it. */
  height?: number | 'fill'
  /** Id of the route to show as pointed at (the legacy `AshaMap.hover`). */
  hovered?: string | null
}

function projector(home: MapHome) {
  const p0 = home.lat * RAD
  const l0 = home.lon * RAD
  const sp0 = Math.sin(p0)
  const cp0 = Math.cos(p0)
  return (lon: number, lat: number): Pt | null => {
    const p = lat * RAD
    const dl = lon * RAD - l0
    const sp = Math.sin(p)
    const cp = Math.cos(p)
    const cdl = Math.cos(dl)
    const cc = Math.max(-1, Math.min(1, sp0 * sp + cp0 * cp * cdl))
    const c = Math.acos(cc)
    if (c < 1e-9) return [0, 0]
    if (c > FAR_C) return null
    const x = cp * Math.sin(dl)
    const y = cp0 * sp - sp0 * cp * cdl
    const len = Math.sqrt(x * x + y * y) || 1
    return [(c * x) / len, (-c * y) / len] // y down, as SVG draws
  }
}

function polygons(fc: LandCollection): Ring[][] {
  const out: Ring[][] = []
  fc.features.forEach((f) => {
    const g = f.geometry
    if (!g) return
    if (g.type === 'Polygon') out.push(g.coordinates as Ring[])
    else if (g.type === 'MultiPolygon') (g.coordinates as Ring[][]).forEach((p) => out.push(p))
  })
  return out
}

/** The land outlines in projected units. Only the fit to the box changes with the width. */
function projectLand(land: LandCollection, home: MapHome): Pt[][][] {
  const proj = projector(home)
  const out: Pt[][][] = []
  polygons(land).forEach((poly) => {
    const rings = poly.map((ring) => ring.map((c) => proj(c[0], c[1])))
    if (rings.every((r) => r.every(Boolean))) out.push(rings as Pt[][])
  })
  return out
}

export function RouteMap({
  land,
  routes: fc,
  home,
  near,
  selected,
  height,
  hovered,
}: RouteMapProps) {
  const [hostRef, box] = useBox<HTMLDivElement>()
  const projLand = useMemo(() => (land ? projectLand(land, home) : []), [land, home])
  const proj = useMemo(() => projector(home), [home])
  const routes = useMemo(
    () =>
      fc.features
        .map((f) => {
          const c = f.geometry.coordinates[0]
          return {
            id: f.properties.id,
            label: f.properties.label,
            title: f.properties.title,
            xy: proj(c[0], c[1]),
          }
        })
        .filter((r): r is { id: string; label: string; title: string; xy: Pt } => !!r.xy),
    [fc, proj],
  )

  const w = Math.max(280, box.w || 600)
  const wanted = height === 'fill' ? box.h : height || 0
  const h = wanted >= 200 ? Math.round(wanted) : Math.round(Math.max(240, Math.min(440, w * 0.55)))
  const sel = selected || null
  const nearSet = useMemo(() => new Set(near || []), [near])

  const drawing = useMemo(() => {
    // Fit the box around home and every origin, with room for labels.
    let minX = 0
    let maxX = 0
    let minY = 0
    let maxY = 0
    routes.forEach((r) => {
      if (Math.sqrt(r.xy[0] * r.xy[0] + r.xy[1] * r.xy[1]) > FIT_C) return
      minX = Math.min(minX, r.xy[0])
      maxX = Math.max(maxX, r.xy[0])
      minY = Math.min(minY, r.xy[1])
      maxY = Math.max(maxY, r.xy[1])
    })
    const pad = 28
    const bw = Math.max(maxX - minX, 0.2)
    const bh = Math.max(maxY - minY, 0.2)
    const s = Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh)
    const ox = w / 2 - (s * (minX + maxX)) / 2
    const oy = h / 2 - (s * (minY + maxY)) / 2
    const X = (p: Pt) => (ox + s * p[0]).toFixed(1)
    const Y = (p: Pt) => (oy + s * p[1]).toFixed(1)
    let d = ''
    projLand.forEach((poly) => {
      poly.forEach((ring) => {
        d += 'M' + ring.map((p) => X(p) + ' ' + Y(p)).join('L') + 'Z'
      })
    })
    return { X, Y, d, hx: X([0, 0]), hy: Y([0, 0]) }
  }, [routes, projLand, w, h])

  const { X, Y, d, hx, hy } = drawing
  // Labels: yours first, then the ones near your time; a label that would overlap one already
  // placed is left out (the line and dot still show, and hovering its row shows the label).
  const showLabel = useMemo(() => {
    const placed: number[][] = [[+hx - 16, +hy + 6, +hx + 16, +hy + 20]]
    function fits(x: number, y: number, text: string) {
      const bw = text.length * 7 + 4
      const b = [x - bw / 2, y - 11, x + bw / 2, y + 2]
      for (let i = 0; i < placed.length; i++) {
        const q = placed[i]
        if (b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) return false
      }
      placed.push(b)
      return true
    }
    const out: Record<string, boolean> = {}
    routes
      .filter((r) => r.id === sel)
      .concat(routes.filter((r) => nearSet.has(r.id) && r.id !== sel))
      .forEach((r) => {
        out[r.id] = fits(+X(r.xy), +Y(r.xy) - 7, r.label)
      })
    return out
  }, [routes, sel, nearSet, X, Y, hx, hy])

  // Faint routes first, then the ones near your time, then yours, then the one pointed at, so the
  // important lines sit on top.
  const rank = (id: string) => (id === hovered ? 3 : id === sel ? 2 : nearSet.has(id) ? 1 : 0)
  const ordered = routes.slice().sort((x, y) => rank(x.id) - rank(y.id))
  const nearList = routes.filter((r) => nearSet.has(r.id)).map((r) => r.label)

  // The same text the legacy map gave screen readers.
  const desc =
    routes.length +
    ' origin airports in the data.' +
    (nearList.length ? ' Landing near your time: ' + nearList.join(', ') + '.' : '') +
    (sel ? ' Your flight comes from ' + sel + '.' : '')

  return (
    <div id="route-map" className="map" ref={hostRef}>
      {land && (
        <svg
          viewBox={`0 0 ${w} ${h}`}
          width={w}
          height={h}
          role="img"
          aria-labelledby="map-title map-desc"
          className={clsx('route-map', hovered && 'hovering')}
        >
          <title id="map-title">Routes into {home.label}</title>
          <desc id="map-desc">{desc}</desc>
          <path d={d} className="land" />
          <g className="routes">
            {ordered.map((r) => (
              <g
                key={r.id}
                className={clsx(
                  r.id === sel ? 'route sel' : nearSet.has(r.id) ? 'route near' : 'route',
                  showLabel[r.id] && 'labeled',
                  r.id === hovered && 'hover',
                )}
                data-id={r.id}
              >
                <line x1={X(r.xy)} y1={Y(r.xy)} x2={hx} y2={hy} />
                <circle cx={X(r.xy)} cy={Y(r.xy)} r={3} />
                <text x={X(r.xy)} y={(+Y(r.xy) - 7).toFixed(1)} textAnchor="middle">
                  {r.label}
                </text>
                <title>{r.title}</title>
              </g>
            ))}
          </g>
          <circle cx={hx} cy={hy} r={5} className="home" />
          <text x={hx} y={(+hy + 18).toFixed(1)} textAnchor="middle" className="home-label">
            {home.label}
          </text>
        </svg>
      )}
    </div>
  )
}

/** The land outlines, loaded on first use so the 67 KB of coordinates stay out of the page's own script. */
export function useWorld(): { land: LandCollection | null; failed: boolean } {
  const [state, setState] = useState<{ land: LandCollection | null; failed: boolean }>({
    land: null,
    failed: false,
  })
  useEffect(() => {
    let live = true
    import('./world.json')
      .then(
        (m) => live && setState({ land: m.default as unknown as LandCollection, failed: false }),
      )
      .catch(() => live && setState({ land: null, failed: true }))
    return () => {
      live = false
    }
  }, [])
  return state
}
