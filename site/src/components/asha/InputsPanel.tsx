'use client'
import { useEffect, useRef, useState } from 'react'
import {
  BUFS,
  airportName,
  covered,
  findFlight,
  flightMiss,
  flightNo,
  offsetsFrom,
  parseDate,
  parseTypedTime,
  suggestedBuf,
} from '@/lib/model'
import type { FlightEntry } from '@/lib/model'
import { Tip } from './Tip'
import { useBox } from './useBox'
import { dayNote } from './text'
import type { Asha } from './useAsha'

/** True for fields where typing "[" or "]" must reach the field. */
function inTextField(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName.toLowerCase()
  if (tag === 'textarea' || tag === 'select' || el.isContentEditable) return true
  return (
    tag === 'input' &&
    ['range', 'radio', 'checkbox', 'button'].indexOf(
      ((el as HTMLInputElement).type || '').toLowerCase(),
    ) < 0
  )
}

function Chips({
  name,
  values,
  current,
  onPick,
}: {
  name: string
  values: number[]
  current: number
  onPick: (v: number) => void
}) {
  return (
    <>
      {values.map((v) => (
        <label className="chip" key={v}>
          <input
            type="radio"
            name={name}
            value={v}
            checked={v === current}
            onChange={() => onPick(v)}
          />
          <span>{v} min</span>
        </label>
      ))}
    </>
  )
}

/**
 * A small strip under the early/late choices: each past landing of the chosen flight as a dot around the landing
 * time, the chosen window shaded, and how many landings it covers. Landings more than an hour off sit at the edge.
 */
function BufHint({ a, entry }: { a: Asha; entry: FlightEntry | undefined }) {
  const { st, ev } = a
  const [ref, box] = useBox<HTMLDivElement>()
  const show = !!entry && entry.landings.length >= 3 && !ev.own
  let body: React.ReactNode = null
  if (show && entry) {
    const offs = offsetsFrom(entry, st.t)
    const n = offs.length
    const R = 60
    const w = Math.max(220, box.w || 300)
    const h = 34
    const pl = 6
    const pr = 6
    const iw = w - pl - pr
    const X = (d: number) => pl + ((Math.max(-R, Math.min(R, d)) + R) / (2 * R)) * iw
    // Stack dots that fall on the same spot so each landing stays visible.
    const seen: Record<number, number> = {}
    const dots = offs
      .slice()
      .sort((x, y) => x - y)
      .map((d, i) => {
        const x = Math.round(X(d) / 5) * 5
        const k = (seen[x] = (seen[x] || 0) + 1)
        const y = h / 2 + (k % 2 ? -1 : 1) * Math.floor(k / 2) * 5
        return (
          <circle
            key={i}
            className={Math.abs(d) <= st.buf ? 'you-dot' : 'dot'}
            cx={X(d)}
            cy={Math.max(3, Math.min(h - 3, y))}
            r={3}
          />
        )
      })
    const c = covered(offs, st.buf)
    const sug = suggestedBuf(entry, st.t)
    const far = offs.filter((d) => Math.abs(d) > R).length
    let text =
      st.buf +
      ' min covers ' +
      c +
      ' of ' +
      n +
      ' past landings (' +
      Math.round((c / n) * 100) +
      ' percent).'
    if (sug !== st.buf) text += ' ' + sug + ' min would cover ' + covered(offs, sug) + '.'
    if (far) text += ' ' + far + ' landed more than an hour off, shown at the edges.'
    body = (
      <>
        <svg width={w} height={h + 14} viewBox={`0 0 ${w} ${h + 14}`} aria-hidden="true">
          {st.buf > 0 && (
            <rect
              className="win"
              x={X(-st.buf)}
              y={2}
              width={X(st.buf) - X(-st.buf)}
              height={h - 4}
            />
          )}
          <line className="grid" x1={pl} x2={w - pr} y1={h / 2} y2={h / 2} />
          <line className="you" x1={X(0)} x2={X(0)} y1={2} y2={h - 2} />
          {dots}
          {[-R, -30, 0, 30, R].map((v, i) => (
            <text
              key={v}
              className="tick"
              x={X(v)}
              y={h + 11}
              textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
            >
              {v === 0 ? 'your time' : (v > 0 ? '+' : '\u2212') + Math.abs(v)}
            </text>
          ))}
        </svg>
        <p className="hint">{text}</p>
      </>
    )
  }
  return (
    <div className="buf-hint" id="buf-hint" ref={ref} hidden={!show}>
      {body}
    </div>
  )
}

/** The "in" panel: flight search, landing time, date, max wait and early/late. */
export function InputsPanel({ a }: { a: Asha }) {
  const { airport, cfg, data, st, idx, tm, holiday, patch, setTime, setFormat } = a

  // ---- flight ----
  const flightRef = useRef<HTMLInputElement>(null)
  const [flightText, setFlightText] = useState(() => (st.fl ? flightNo(st.fl, data.airlines) : ''))
  const [flightErr, setFlightErr] = useState('')
  const dirty = useRef(false)
  // An unknown number stays in the box next to its error; a known one shows in its IATA form.
  useEffect(() => {
    if (st.fl && document.activeElement !== flightRef.current) {
      setFlightText(flightNo(st.fl, data.airlines))
    }
  }, [st.fl, data.airlines])
  const flights = Object.keys(idx)
    .map((k) => idx[k])
    .sort((x, y) => (x.no < y.no ? -1 : x.no > y.no ? 1 : 0))
  const prefix = airport.site.example_flight_prefix
  const exampleKey = prefix ? Object.keys(idx).filter((k) => k.indexOf(prefix) === 0)[0] : undefined
  const example = exampleKey ? idx[exampleKey] : undefined
  const entry = st.fl ? idx[st.fl] : undefined

  function tryApply(raw0: string, final: boolean) {
    const raw = raw0.trim()
    if (!raw) {
      if (final && st.fl) a.clearFlight()
      setFlightErr('')
      return
    }
    const e = findFlight(idx, raw)
    if (e) {
      setFlightErr('')
      if (e.cs !== st.fl || final) a.chooseFlight(e.cs)
    } else if (final) {
      if (st.fl) a.clearFlight()
      setFlightErr(flightMiss(raw, data, idx))
    }
  }
  function commitFlight() {
    dirty.current = false
    tryApply(flightText, true)
  }

  // ---- landing time ----
  const typedRef = useRef<HTMLInputElement>(null)
  // null: show the time in the chosen format; a string: what is being typed.
  const [typed, setTyped] = useState<string | null>(null)
  const [timeErr, setTimeErr] = useState('')
  // Any change that arrives while the box is not being edited puts its text back to the formatted time.
  useEffect(() => {
    if (document.activeElement !== typedRef.current) {
      setTyped(null)
      setTimeErr('')
    }
  }, [st])
  function applyTyped() {
    const raw = typed ?? ''
    if (typed === null) return
    if (!raw.trim()) {
      setTyped(null)
      setTimeErr('')
      return
    }
    const t = parseTypedTime(raw)
    if (t == null) {
      setTimeErr('Could not read "' + raw.trim() + '" as a time. Try 16:05, 4:05 pm, 4pm or 0405.')
      return
    }
    setTimeErr('')
    setTyped(null)
    patch({ t })
  }
  // "[" and "]" move the time one hour from anywhere on the page except a text field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || inTextField(e.target)) return
      if (e.key === '[') {
        e.preventDefault()
        setTime(st.t - 60)
      } else if (e.key === ']') {
        e.preventDefault()
        setTime(st.t + 60)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [st.t, setTime])

  // ---- date ----
  const [dateText, setDateText] = useState(st.date)
  useEffect(() => setDateText(st.date), [st.date])

  return (
    <section className="panel panel-in" aria-labelledby="in-title">
      <h2 id="in-title" className="panel-title">
        <span className="io">in</span> your flight
      </h2>
      <form id="inputs" className="inputs" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <div className="field field-flight">
          <div className="flight-row">
            <span className="lbl">
              <label htmlFor="in-flight">flight</label>{' '}
              <Tip id="flight" about="flight number">
                Optional. Pick your flight to fill in the landing time and aircraft size from its
                arrivals on past days. Only international flights that landed at{' '}
                <span id="airport-iata">{airport.iata}</span> in the data are listed.
              </Tip>
            </span>
            <input
              type="text"
              id="in-flight"
              ref={flightRef}
              list="flight-list"
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="characters"
              aria-describedby="flight-msg flight-err"
              placeholder={example ? 'e.g. ' + example.no : undefined}
              value={flightText}
              onChange={(e) => {
                dirty.current = true
                setFlightText(e.target.value)
                // A pick from the suggestion list arrives as one input event with a full match.
                if (findFlight(idx, e.target.value)) tryApply(e.target.value, false)
              }}
              onBlur={() => {
                if (dirty.current) commitFlight()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitFlight()
                }
              }}
            />
            <button
              type="button"
              id="flight-clear"
              className="link-btn"
              hidden={!st.fl}
              onClick={() => {
                dirty.current = false
                setFlightText('')
                setFlightErr('')
                a.clearFlight()
                flightRef.current?.focus()
              }}
            >
              clear
            </button>
          </div>
          <datalist id="flight-list">
            {flights.map((e) => (
              <option key={e.cs} value={e.no}>
                {(e.origin
                  ? 'from ' + (airportName(data.airports, e.origin) || e.origin) + ', '
                  : '') +
                  'usually lands ' +
                  tm(e.usual)}
              </option>
            ))}
          </datalist>
          <p className="hint" id="flight-msg" aria-live="polite">
            {entry
              ? entry.no +
                (entry.origin
                  ? ' from ' + (airportName(data.airports, entry.origin) || entry.origin)
                  : '') +
                ', ' +
                (entry.type || 'aircraft unknown') +
                (entry.wide ? ' (wide)' : '') +
                '. Usually lands ' +
                tm(entry.usual) +
                ', based on ' +
                entry.landings.length +
                ' landing' +
                (entry.landings.length === 1 ? '' : 's') +
                '.' +
                (entry.landings.length < 3 ? ' Too few to judge how early or late it runs.' : '')
              : ''}
          </p>
          <p className="err" id="flight-err" role="alert" hidden={!flightErr}>
            {flightErr}
          </p>
        </div>

        <div className="field field-time">
          <div className="time-head">
            <span className="lbl">
              <span id="time-lbl">landing time</span>{' '}
              <Tip id="time" about="landing time">
                Local {airport.city} time. Arrow keys move 15 min and Page Up/Down one hour.{' '}
                <kbd>[</kbd> and <kbd>]</kbd> move it one hour from anywhere on the page.
              </Tip>
            </span>
            <div className="seg" role="group" aria-label="Time format">
              <button
                type="button"
                id="fmt-24"
                aria-pressed={st.f === '24'}
                onClick={() => setFormat('24')}
              >
                24h
              </button>
              <button
                type="button"
                id="fmt-12"
                aria-pressed={st.f === '12'}
                onClick={() => setFormat('12')}
              >
                am/pm
              </button>
            </div>
          </div>
          <div className="time-main">
            <output id="time-out" className="time-readout" htmlFor="in-t" aria-hidden="true">
              {tm(st.t)}
            </output>
            <div className="steps" role="group" aria-label="Adjust landing time">
              <button
                type="button"
                aria-label="−1h, back one hour"
                onClick={() => setTime(st.t - 60)}
              >
                &minus;1h
              </button>
              <button type="button" aria-label="Back 15 minutes" onClick={() => setTime(st.t - 15)}>
                &minus;15
              </button>
              <button
                type="button"
                aria-label="Forward 15 minutes"
                onClick={() => setTime(st.t + 15)}
              >
                +15
              </button>
              <button
                type="button"
                aria-label="+1h, forward one hour"
                onClick={() => setTime(st.t + 60)}
              >
                +1h
              </button>
            </div>
          </div>
          <input
            type="range"
            id="in-t"
            min={0}
            max={1425}
            step={15}
            value={Math.min(1425, Math.round(st.t / 15) * 15)}
            aria-labelledby="time-lbl"
            aria-describedby="tip-time"
            aria-valuetext={tm(st.t)}
            onChange={(e) => patch({ t: +e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'PageUp' || e.key === 'PageDown') {
                e.preventDefault()
                patch({ t: Math.max(0, Math.min(1425, st.t + (e.key === 'PageUp' ? 60 : -60))) })
              }
            }}
          />
          <div className="typed">
            <label htmlFor="in-typed">exact time</label>
            <input
              type="text"
              id="in-typed"
              ref={typedRef}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="time-err"
              aria-invalid={timeErr ? true : undefined}
              value={typed ?? tm(st.t)}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={applyTyped}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyTyped()
                } else if (e.key === 'Escape') {
                  setTyped(null)
                  setTimeErr('')
                }
              }}
            />
            <p className="err" id="time-err" role="alert" hidden={!timeErr}>
              {timeErr}
            </p>
          </div>
        </div>

        <div className="field row field-date">
          <span className="lbl">
            <label htmlFor="in-date">landing date</label>{' '}
            <Tip id="date" about="landing date">
              Local date. Dates inside a holiday peak, such as Christmas, New Year or Tet, use more
              passengers and more open counters.
            </Tip>
          </span>
          <input
            type="date"
            id="in-date"
            required
            value={dateText}
            onChange={(e) => {
              setDateText(e.target.value)
              if (parseDate(e.target.value) != null) patch({ date: e.target.value })
            }}
          />
          <p className="hint" id="day-note" aria-live="polite" hidden={!holiday}>
            {dayNote(cfg, holiday)}
          </p>
        </div>
        <fieldset className="field row">
          <legend>
            max wait{' '}
            <Tip id="tol" about="max wait">
              The longest queue you would accept before fast track is worth paying for.
            </Tip>
          </legend>
          <div className="chips" id="tol-chips">
            <Chips
              name="tol"
              values={cfg.toleranceOptionsMin}
              current={st.tol}
              onPick={(tol) => patch({ tol })}
            />
          </div>
        </fieldset>

        <fieldset className="field row">
          <legend>
            early/late{' '}
            <Tip id="buf" about="early or late">
              Flights rarely land on the minute. We also check the wait this many minutes either
              side of your landing.
            </Tip>
          </legend>
          <div className="chips" id="buf-chips">
            <Chips name="buf" values={BUFS} current={st.buf} onPick={(buf) => patch({ buf })} />
          </div>
          <BufHint a={a} entry={entry} />
        </fieldset>
      </form>
    </section>
  )
}
