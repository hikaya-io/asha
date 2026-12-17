'use client'
import { useMemo, useState } from 'react'
import {
  PAGE_SIZE,
  WD_NAMES,
  buildDaySummary,
  localTime,
  matchingFlights,
  nf,
  searchFlights,
  weekdayOf,
} from '@/lib/model'
import type { Asha } from './useAsha'

/** Every flight in the data: an average day for each weekday, then a table to filter, search and page through. */
export function DayData({ a }: { a: Asha }) {
  const { airport, data, st, idx } = a
  const [cls, setCls] = useState('international')
  const [wd, setWd] = useState('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const summary = useMemo(() => buildDaySummary(data.flights), [data.flights])
  const list = useMemo(
    () => searchFlights(matchingFlights(data.flights, cls, wd), query, data.airlines),
    [data.flights, data.airlines, cls, wd, query],
  )
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const at = Math.min(page, pages - 1)
  const shown = list.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE)
  const first = list.length ? at * PAGE_SIZE + 1 : 0
  // A row of a flight in the index is a link to the inputs: picking it sets the flight there, as typing it would.
  function pick(cs: string) {
    if (!idx[cs]) return
    a.chooseFlight(cs)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .getElementById('inputs')
      ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }
  // Average day for each weekday, using only days with no gaps (a gap would undercount arrivals).
  const { byWeekday, complete } = useMemo(() => {
    const days = data.days || []
    const clean = days.filter((d) => !(d.gaps || []).length && d.arrivals != null)
    const use = clean.length ? clean : days
    const rows = WD_NAMES.map((name) => ({ name, days: 0, arrivals: 0, flights: 0, seats: 0 }))
    use.forEach((d) => {
      const r = rows[weekdayOf(d.date)]
      const o = summary[d.date] || { flights: 0, seats: 0 }
      r.days++
      r.arrivals += d.arrivals ?? 0
      r.flights += o.flights
      r.seats += o.seats
    })
    rows.forEach((r) => {
      if (r.days) {
        r.arrivals /= r.days
        r.flights /= r.days
        r.seats /= r.days
      }
    })
    return { byWeekday: rows, complete: use.length }
  }, [data.days, summary])

  return (
    <>
      <h3 id="all-title" className="h-small sub">
        The data
      </h3>
      <p className="chart-sub" id="data-note">
        {airport.site.data_note ||
          'Every arrival in the data. Times are local. Seats are estimates by aircraft type.'}
      </p>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Average day by weekday">
        <table id="weekday-table" style={{ minWidth: '34rem' }}>
          <thead>
            <tr>
              <th scope="col">Weekday</th>
              <th scope="col" className="num">
                Days
              </th>
              <th scope="col" className="num">
                All arrivals
              </th>
              <th scope="col" className="num">
                International
              </th>
              <th scope="col" className="num">
                Other
              </th>
              <th scope="col" className="num">
                International share
              </th>
              <th scope="col" className="num">
                International seats
              </th>
            </tr>
          </thead>
          <tbody>
            {byWeekday.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td className="num">{r.days}</td>
                <td className="num">{r.days ? nf(Math.round(r.arrivals)) : 'n/a'}</td>
                <td className="num">{r.days ? nf(Math.round(r.flights)) : 'n/a'}</td>
                <td className="num">{r.days ? nf(Math.round(r.arrivals - r.flights)) : 'n/a'}</td>
                <td className="num">
                  {r.days && r.arrivals ? Math.round((r.flights / r.arrivals) * 100) + '%' : 'n/a'}
                </td>
                <td className="num">{r.days ? nf(Math.round(r.seats)) : 'n/a'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="chart-sub">
        Averages per day across the {complete} of {data.days.length} days with no data gaps, so a
        day with missing hours does not pull a weekday down. Other means domestic, cargo and
        anything else that does not go through immigration. Seats are estimates by aircraft type.
      </p>
      <div className="filters">
        <div className="filter">
          <label htmlFor="f-cls">class</label>
          <select
            id="f-cls"
            value={cls}
            onChange={(e) => {
              setCls(e.target.value)
              setPage(0)
            }}
          >
            <option value="international">International</option>
            <option value="all">All</option>
          </select>
        </div>
        <div className="filter">
          <label htmlFor="f-day">weekday</label>
          <select
            id="f-day"
            value={wd}
            onChange={(e) => {
              setWd(e.target.value)
              setPage(0)
            }}
          >
            <option value="all">All days</option>
            {WD_NAMES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="filter filter-search">
          <label htmlFor="f-search">search</label>
          <input
            id="f-search"
            type="search"
            value={query}
            placeholder="e.g. VJ821, DOH, A321"
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
          />
        </div>
      </div>
      <p className="chart-summary" id="all-count" aria-live="polite">
        {list.length
          ? 'Flights ' +
            nf(first) +
            ' to ' +
            nf(first + shown.length - 1) +
            ' of ' +
            nf(list.length) +
            '. Pick a row to check that flight.'
          : 'No flights match.'}
      </p>
      <div className="table-wrap table-tall" tabIndex={0} role="region" aria-labelledby="all-title">
        <table id="all-table">
          <thead>
            <tr>
              <th scope="col">Weekday</th>
              <th scope="col">Local time</th>
              <th scope="col">Flight</th>
              <th scope="col">From</th>
              <th scope="col">Country</th>
              <th scope="col">Aircraft</th>
              <th scope="col" className="num">
                Seats
              </th>
              <th scope="col">Class</th>
              <th scope="col">Confidence</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {shown.length ? (
              shown.map((f, i) => {
                const known = !!(f.cs && idx[f.cs])
                return (
                  <tr
                    key={i}
                    data-cs={known ? f.cs : undefined}
                    tabIndex={known ? 0 : undefined}
                    className={known && f.cs === st.fl ? 'mine' : undefined}
                    onClick={known ? () => pick(f.cs) : undefined}
                    onKeyDown={
                      known
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              pick(f.cs)
                            }
                          }
                        : undefined
                    }
                  >
                    <td>{WD_NAMES[weekdayOf(f.day)].slice(0, 3)}</td>
                    <td>{localTime(f)}</td>
                    <td>{f.cs || 'No flight number'}</td>
                    <td>{f.origin || 'Unknown'}</td>
                    <td>{f.country}</td>
                    <td>{(f.type || 'Unknown') + (f.wide ? ' (wide)' : '')}</td>
                    <td className="num">{f.seats != null ? nf(f.seats) : ''}</td>
                    <td>{f.cls}</td>
                    <td>{f.conf}</td>
                    <td>{f.note}</td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={10}>No flights match these filters and search.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pager" aria-label="Flights table pages">
          <button type="button" className="btn" disabled={at === 0} onClick={() => setPage(at - 1)}>
            Previous
          </button>
          <span>
            Page {at + 1} of {nf(pages)}
          </span>
          <button
            type="button"
            className="btn"
            disabled={at >= pages - 1}
            onClick={() => setPage(at + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </>
  )
}
