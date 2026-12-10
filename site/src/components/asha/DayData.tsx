'use client'
import { useMemo, useState } from 'react'
import {
  MAX_ROWS,
  WD_NAMES,
  buildCsv,
  buildDaySummary,
  csvFileName,
  localTime,
  matchingFlights,
  nf,
  weekdayOf,
} from '@/lib/model'
import type { Asha } from './useAsha'

/** Every flight the tracker saw: an average day for each weekday, then a filterable table and a CSV download of it. */
export function DayData({ a }: { a: Asha }) {
  const { airport, data } = a
  const [cls, setCls] = useState('international')
  const [wd, setWd] = useState('all')
  const summary = useMemo(() => buildDaySummary(data.flights), [data.flights])
  const list = useMemo(() => matchingFlights(data.flights, cls, wd), [data.flights, cls, wd])
  const shown = list.slice(0, MAX_ROWS)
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

  function downloadCsv() {
    const blob = new Blob([buildCsv(list)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = csvFileName(airport.code, cls, wd)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <h3 id="all-title" className="h-small sub">
        The data
      </h3>
      <p className="chart-sub" id="tracker-note">
        {airport.site.tracker_note ||
          'Every arrival the tracker saw. Times are local. Seats are estimates by aircraft type.'}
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
        Averages per day across the {complete} of {data.days.length} days with no tracker gaps, so a
        day with missing hours does not pull a weekday down. Other means domestic, cargo and
        anything else that does not go through immigration. Seats are estimates by aircraft type.
      </p>
      <div className="filters">
        <div className="filter">
          <label htmlFor="f-cls">class</label>
          <select id="f-cls" value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="international">International</option>
            <option value="all">All</option>
          </select>
        </div>
        <div className="filter">
          <label htmlFor="f-day">weekday</label>
          <select id="f-day" value={wd} onChange={(e) => setWd(e.target.value)}>
            <option value="all">All days</option>
            {WD_NAMES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <button type="button" id="dl-csv" className="btn" onClick={downloadCsv}>
          Download CSV ({nf(list.length)} rows)
        </button>
      </div>
      <p className="chart-summary" id="all-count" aria-live="polite">
        {list.length > MAX_ROWS
          ? 'Showing the first ' +
            nf(MAX_ROWS) +
            ' of ' +
            nf(list.length) +
            ' matching flights. Download the CSV to get all ' +
            nf(list.length) +
            '.'
          : 'Showing all ' + nf(list.length) + ' matching flights.'}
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
              shown.map((f, i) => (
                <tr key={i}>
                  <td>{WD_NAMES[weekdayOf(f.day)].slice(0, 3)}</td>
                  <td>{localTime(f)}</td>
                  <td>{f.cs || 'No callsign'}</td>
                  <td>{f.origin || 'Unknown'}</td>
                  <td>{f.country}</td>
                  <td>{(f.type || 'Unknown') + (f.wide ? ' (wide)' : '')}</td>
                  <td className="num">{f.seats != null ? nf(f.seats) : ''}</td>
                  <td>{f.cls}</td>
                  <td>{f.conf}</td>
                  <td>{f.note}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={10}>No flights match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
