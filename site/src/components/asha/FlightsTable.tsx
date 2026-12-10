'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  WD_NAMES,
  confReason,
  flightNo,
  inWindow,
  isInternational,
  mean,
  median,
  nf,
  sortedFlights,
  weekdayOf,
  wrap,
} from '@/lib/model'
import type { Model } from '@/lib/model'
import { RouteMap, useWorld } from './RouteMap'
import type { RouteCollection } from './RouteMap'
import { useMediaQuery } from './useBox'
import type { AshaData, Flight } from '@/types'
import type { Asha } from './useAsha'

const CONF_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }

interface Row {
  cs: string
  list: Flight[]
  f: Flight
  min: number
  seats: number
}

/** The international flights that land within an hour of the chosen time on the chosen weekday, one row per flight number. */
function buildRows(model: Model, t: number, wd: number) {
  let gapDays = 0
  let nDays = 0
  const byFlight: Record<string, Flight[]> = {}
  model.days.forEach((d, i) => {
    if (weekdayOf(d.date) !== wd) return
    nDays++
    let hasGap = false
    for (let x = t - 60; x <= t + 60; x++) if (model.masks[i][wrap(x)]) hasGap = true
    if (hasGap) gapDays++
    model.byDay[i].forEach((f) => {
      if (!isInternational(f) || !inWindow(f.min, t, 60)) return
      ;(byFlight[f.cs] || (byFlight[f.cs] = [])).push(f)
    })
  })
  // One row per flight number: the same flight lands at about the same time on each of these weekdays.
  const rows: Row[] = Object.keys(byFlight).map((cs) => {
    const list = byFlight[cs]
    return {
      cs,
      list,
      f: list[list.length - 1],
      min: Math.round(median(list.map((f) => f.min))),
      seats: mean(list.map((f) => f.seats)),
    }
  })
  rows.sort((x, y) => x.min - y.min)
  return { rows, gapDays, nDays }
}

/** The routes of every international origin in the data, as one line each to home. */
function buildRoutes(data: AshaData): {
  routes: RouteCollection
  home: { lon: number; lat: number; label: string } | null
} {
  const ap = data.airports
  const h = ap && data.home ? ap[data.home] : undefined
  if (!h) return { routes: { features: [] }, home: null }
  const by: Record<string, number> = {}
  sortedFlights(data.flights).forEach((f) => {
    if (isInternational(f) && f.origin && ap[f.origin]) by[f.origin] = (by[f.origin] || 0) + 1
  })
  return {
    home: { lon: h[1], lat: h[0], label: data.home },
    routes: {
      features: Object.keys(by).map((o) => {
        const x = ap[o]
        return {
          properties: {
            id: o,
            label: o,
            title:
              o +
              ', ' +
              (x[3] || x[2]) +
              ': ' +
              by[o] +
              ' flight' +
              (by[o] === 1 ? '' : 's') +
              ' in the data',
          },
          geometry: {
            coordinates: [
              [x[1], x[0]],
              [h[1], h[0]],
            ],
          },
        }
      }),
    },
  }
}

/** Weekday chips, the flights that usually land near your time on that weekday, and the route map beside them. */
export function FlightsTable({ a }: { a: Asha }) {
  const { cfg, data, st, ev, model, tm, patch } = a
  const { rows, gapDays, nDays } = useMemo(
    () => buildRows(model, st.t, st.wd),
    [model, st.t, st.wd],
  )
  const wdName = WD_NAMES[st.wd]
  const lf = model.holiday ? cfg.loadFactor.holiday : cfg.loadFactor.ordinary
  const upl = model.holiday ? cfg.holidayTrafficUplift : 1

  let sub =
    'Flights that usually land on a ' +
    wdName +
    ' within 60 minutes of ' +
    tm(st.t) +
    '. Based on ' +
    nDays +
    ' ' +
    wdName +
    (nDays === 1 ? '' : 's') +
    ' of data. Est. passengers are seats times a load factor' +
    (model.holiday ? ' (the holiday one)' : '') +
    ' and are not counted passengers.'
  if (ev.mix && ev.mix.flights) {
    sub +=
      ' Around your landing time ' +
      ev.mix.wideFlights +
      ' of ' +
      ev.mix.flights +
      ' international flights (' +
      Math.round(ev.mix.share * 100) +
      '% of passengers) are wide bodies. ' +
      (ev.flightKnown
        ? "Your flight's own aircraft type sets your walk to immigration (" + ev.walk + ' min).'
        : 'That mix sets your walk to immigration at ' +
          ev.walk +
          ' min, between ' +
          cfg.taxiWalkMin.narrow +
          ' for narrow bodies and ' +
          cfg.taxiWalkMin.wide +
          ' for wide bodies.')
  }
  let note = rows.length ? 'Each flight is listed once, at its usual landing time. ' : ''
  if (gapDays)
    note +=
      'No flight data for part of this window on ' +
      (nDays === 1 ? 'the ' + wdName : gapDays + ' of the ' + nDays + ' ' + wdName + 's') +
      '. The table has fewer flights than really landed. The charts leave those days out at these times.'
  if (upl !== 1)
    note += (note ? ' ' : '') + 'The holiday multiplier (' + upl + ') applies to the charts only.'

  // ---- map ----
  const world = useWorld()
  const { routes, home } = useMemo(() => buildRoutes(data), [data])
  const near = useMemo(() => {
    const set: Record<string, boolean> = {}
    rows.forEach((r) => {
      if (r.f.origin) set[r.f.origin] = true
    })
    return Object.keys(set)
  }, [rows])
  const wide = useMediaQuery('(min-width: 1024px)')
  const mapReady = !!home && !world.failed

  // Rows drive the map: pointing at or focusing a row shows its route; a click, tap, Enter or Space pins it
  // so it stays shown (on touch screens there is no hover). Pinning the pinned row again unpins it.
  const [pinned, setPinned] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const tbodyRef = useRef<HTMLTableSectionElement>(null)
  // A new set of rows starts with nothing pinned.
  useEffect(() => {
    setPinned(null)
    setPointed(null)
  }, [rows])
  const pinnedOrigin = pinned ? (rows.find((r) => r.cs === pinned)?.f.origin ?? null) : null
  const rowId = (e: React.SyntheticEvent) => {
    const tr = (e.target as HTMLElement).closest?.('tr[data-o]') as HTMLElement | null
    return tr
  }
  function pin(tr: HTMLElement) {
    const cs = tr.getAttribute('data-cs')
    const next = cs && cs !== pinned ? cs : null
    setPinned(next)
    setPointed(next ? (rows.find((r) => r.cs === next)?.f.origin ?? null) : null)
  }

  return (
    <section id="flights" className="block" aria-labelledby="t-title">
      <h2 id="t-title" className="h-medium">
        Incoming flights to your destination
      </h2>
      <p className="chart-sub" id="table-sub">
        {sub}
      </p>
      <div className="chips wd-chips" id="wd-chips" role="radiogroup" aria-label="Day of the week">
        {WD_NAMES.map((n, i) => (
          <label className="chip" key={n}>
            <input
              type="radio"
              name="wd"
              value={i}
              checked={st.wd === i}
              onChange={() => patch({ wd: i })}
            />
            <span>{n.slice(0, 3)}</span>
          </label>
        ))}
      </div>
      <div className="flights-split">
        <div id="map-block" className="map-block" hidden={!mapReady}>
          {home && (
            <RouteMap
              land={world.land}
              routes={routes}
              home={home}
              near={near}
              selected={st.fl ? a.idx[st.fl]?.origin || null : null}
              height={wide ? 'fill' : 0}
              hovered={pointed ?? pinnedOrigin}
            />
          )}
          <div className="map-foot">
            <ul className="map-key plain" aria-hidden="true">
              <li>
                <span className="sw sw-sel" />
                your flight
              </li>
              <li>
                <span className="sw sw-near" />
                landing within 60 min of you
              </li>
              <li>
                <span className="sw sw-other" />
                other routes in the data
              </li>
            </ul>
            <p className="hint">
              Point at a row to see its route. Click or tap a row to keep it shown.
            </p>
          </div>
        </div>
        <div className="split-table">
          <div
            className="table-wrap table-tall"
            tabIndex={0}
            role="region"
            aria-labelledby="t-title"
          >
            <table id="flight-table">
              <thead>
                <tr>
                  <th scope="col">Usually lands</th>
                  <th scope="col">Flight</th>
                  <th scope="col">From</th>
                  <th scope="col">Aircraft</th>
                  <th scope="col" className="num">
                    Est. passengers
                  </th>
                  <th scope="col">Confidence</th>
                </tr>
              </thead>
              <tbody
                ref={tbodyRef}
                onMouseOver={(e) => {
                  const tr = rowId(e)
                  if (tr) setPointed(tr.getAttribute('data-o'))
                }}
                onMouseLeave={() => setPointed(pinnedOrigin)}
                onFocus={(e) => {
                  const tr = rowId(e)
                  if (tr) setPointed(tr.getAttribute('data-o'))
                }}
                onBlur={(e) => {
                  if (!tbodyRef.current?.contains(e.relatedTarget as Node | null))
                    setPointed(pinnedOrigin)
                }}
                onClick={(e) => {
                  const tr = rowId(e)
                  if (tr) pin(tr)
                }}
                onKeyDown={(e) => {
                  const tr = rowId(e)
                  if (!tr) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pin(tr)
                  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    const next = (
                      e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling
                    ) as HTMLElement | null
                    if (next && next.hasAttribute('data-o')) {
                      e.preventDefault()
                      next.focus()
                    }
                  }
                }}
              >
                {!rows.length ? (
                  <tr>
                    <td colSpan={6}>No international flights in this window on {wdName}s.</td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const f = r.f
                    let conf = 'high'
                    const reasons: string[] = []
                    r.list.forEach((x) => {
                      const c = String(x.conf || 'high').toLowerCase()
                      if ((CONF_RANK[c] || 0) > CONF_RANK[conf]) conf = c
                      confReason(x.note).forEach((t) => {
                        if (reasons.indexOf(t) < 0) reasons.push(t)
                      })
                    })
                    const classes = [r.cs === st.fl ? 'mine' : '', r.cs === pinned ? 'pinned' : '']
                      .filter(Boolean)
                      .join(' ')
                    return (
                      <tr
                        key={r.cs}
                        data-cs={r.cs}
                        data-o={f.origin || undefined}
                        tabIndex={f.origin ? 0 : undefined}
                        className={classes || undefined}
                      >
                        <td>{tm(r.min)}</td>
                        <td>{r.cs ? flightNo(r.cs, data.airlines) : 'No flight number'}</td>
                        <td>
                          {f.origin ? f.origin + (f.country ? ', ' + f.country : '') : 'Unknown'}
                        </td>
                        <td>{(f.type || 'Unknown') + (f.wide ? ' (wide)' : '')}</td>
                        <td className="num">{nf(r.seats * lf)}</td>
                        <td>
                          {conf === 'low' ? (
                            <span className="flag">Low</span>
                          ) : conf === 'medium' ? (
                            'Medium'
                          ) : (
                            'High'
                          )}
                          {conf !== 'high' && reasons.length ? ': ' + reasons.join('; ') : ''}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="chart-summary" id="table-note">
            {note.trim()}
          </p>
        </div>
      </div>
    </section>
  )
}
