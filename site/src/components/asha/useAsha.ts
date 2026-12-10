'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BUFS,
  WD,
  buildModel,
  evaluate,
  flightIndex,
  hashFor,
  hhmm,
  holidayFor,
  parseDate,
  parseTime,
  suggestedBuf,
  todayLocal,
  wrap,
} from '@/lib/model'
import type { Model, TimeFormat } from '@/lib/model'
import { setPageInputs } from '@/lib/report'
import type { AshaAirport, AshaData, AirportModelConfig } from '@/types'
/** The inputs, as the URL hash holds them. `fl` is a callsign, or "" for no flight. */
export interface PageState {
  /** Landing minute of the local day. */
  t: number
  date: string
  /** Max wait, minutes. */
  tol: number
  /** Early/late window, minutes. */
  buf: number
  f: TimeFormat
  /** Weekday of the flights table, 0 = Monday. */
  wd: number
  fl: string
}
const FORMAT_KEY = 'asha-time-format'
function localHour12(): boolean {
  try {
    return !!new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12
  } catch {
    return false
  }
}
function storedFormat(): TimeFormat | null {
  try {
    const v = localStorage.getItem(FORMAT_KEY)
    return v === '12' || v === '24' ? v : null
  } catch {
    return null
  }
}
function storeFormat(f: TimeFormat) {
  try {
    localStorage.setItem(FORMAT_KEY, f)
  } catch {
    // Private mode: the hash still holds it.
  }
}
function decode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
/** The state the URL hash describes; anything missing or invalid gets its default. */
export function readHash(cfg: AirportModelConfig, timezone: string): PageState {
  const p: Record<string, string> = {}
  window.location.hash
    .replace(/^#/, '')
    .split('&')
    .forEach((kv) => {
      const i = kv.indexOf('=')
      if (i > 0) p[decode(kv.slice(0, i))] = decode(kv.slice(i + 1))
    })
  const tol = +p.tol
  const buf = +p.buf
  let wd = WD.indexOf(p.w)
  if (wd < 0) wd = (new Date().getDay() + 6) % 7
  const t = parseTime(p.t)
  return {
    f: p.f === '12' || p.f === '24' ? p.f : storedFormat() || (localHour12() ? '12' : '24'),
    t: t == null ? 16 * 60 : t,
    date: parseDate(p.d) != null ? p.d : todayLocal(timezone),
    tol: cfg.toleranceOptionsMin.indexOf(tol) >= 0 ? tol : cfg.defaultToleranceMin,
    buf: BUFS.indexOf(buf) >= 0 ? buf : cfg.defaultBufferMin,
    fl: /^[A-Z0-9]{2,8}$/.test(p.fl || '') ? p.fl : '',
    wd,
  }
}
/**
 * The page's one piece of state: the inputs, kept in the URL hash, and what the model makes of
 * them. Components read this and call its setters. The model itself is in lib/model.
 */
export function useAsha(airport: AshaAirport, data: AshaData) {
  const cfg = airport.model
  const [st, setSt] = useState<PageState>(() => readHash(cfg, airport.timezone))
  const patch = useCallback((p: Partial<PageState>) => setSt((s) => ({ ...s, ...p })), [])

  // The hash follows the inputs without adding history entries; a hash typed in by hand is read back. The state the
  // page opened with is not written, so a plain visit keeps a plain address.
  const opened = useRef(st)
  useEffect(() => {
    if (st === opened.current) return
    const h = hashFor(st)
    try {
      history.replaceState(null, '', h)
    } catch {
      window.location.hash = h
    }
  }, [st])
  useEffect(() => {
    const on = () => setSt(readHash(cfg, airport.timezone))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [cfg, airport.timezone])

  // One model per day type, built the first time it is needed.
  const models = useMemo<Partial<Record<'ordinary' | 'holiday', Model>>>(() => ({}), [data, cfg]) // eslint-disable-line react-hooks/exhaustive-deps
  const modelFor = useCallback(
    (day: 'ordinary' | 'holiday'): Model =>
      (models[day] ??= buildModel(data, cfg, day === 'holiday')),
    [models, data, cfg],
  )
  const holiday = useMemo(() => holidayFor(cfg, st.date), [cfg, st.date])
  const model = modelFor(holiday ? 'holiday' : 'ordinary')
  const ev = useMemo(
    () => evaluate(model, cfg, { t: st.t, tol: st.tol, buf: st.buf, fl: st.fl }),
    [model, cfg, st.t, st.tol, st.buf, st.fl],
  )
  const idx = useMemo(() => flightIndex(data), [data])
  // The help menu fills the wait report from what the reader entered: a landing time, date or flight counts once they
  // change it or it came in the address, so the page's defaults (4 PM, today) are never sent as their answer.
  const [fromHash] = useState(() => new URLSearchParams(window.location.hash.replace(/^#/, '')))
  useEffect(() => {
    const o = opened.current
    const set = (k: string, changed: boolean) => changed || fromHash.has(k)
    const fl = st.fl && idx[st.fl]
    setPageInputs({
      landingDate: set('d', st.date !== o.date) ? st.date : undefined,
      landingTime: set('t', st.t !== o.t) ? hhmm(st.t, '24') : undefined,
      flight: fl ? fl.no || fl.cs : undefined,
    })
    return () => setPageInputs({})
  }, [st, idx, fromHash])
  /** A minute of the day in the chosen 12 or 24 hour format. */
  const tm = useCallback((m: number) => hhmm(m, st.f), [st.f])

  const setTime = useCallback((t: number) => patch({ t: wrap(t) }), [patch])
  const setFormat = useCallback(
    (f: TimeFormat) => {
      storeFormat(f)
      patch({ f })
    },
    [patch],
  )
  /**
   * Choosing a flight sets the landing time, and its aircraft type sets the walk to immigration. With
   * 3 or more days of landings it also sets early/late to the smallest choice that covers 80 percent of its landings.
   */
  const chooseFlight = useCallback(
    (cs: string) => {
      const e = idx[cs]
      if (!e) return
      patch({
        fl: e.cs,
        t: e.usual,
        ...(e.landings.length >= 3 ? { buf: suggestedBuf(e, e.usual) } : {}),
      })
    },
    [idx, patch],
  )
  const clearFlight = useCallback(() => patch({ fl: '' }), [patch])

  return {
    airport,
    cfg,
    data,
    st,
    patch,
    holiday,
    model,
    modelFor,
    ev,
    idx,
    tm,
    setTime,
    setFormat,
    chooseFlight,
    clearFlight,
  }
}
export type Asha = ReturnType<typeof useAsha>
