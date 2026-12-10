'use client'
import { useEffect, useState } from 'react'
import {
  buildModel,
  evaluate,
  expandData,
  parseTypedTime,
  queueWait,
  rawArrivals,
} from '@/lib/model'
import { publicPath } from '@/lib/site'
import type { AshaAirport, AshaData } from '@/types'
import { Charts } from './Charts'
import { DayData } from './DayData'
import { FlightsTable } from './FlightsTable'
import { InputsPanel } from './InputsPanel'
import { KeyTiles } from './KeyTiles'
import { Methodology, Sources } from './Methodology'
import { FastTrackFacts, ResultCard } from './ResultCard'
import type { AirportFile } from './types'
import { useAsha } from './useAsha'

type Loaded = { airport: AshaAirport; data: AshaData }
declare global {
  interface Window {
    /** The model functions, for checks from the console (R11.2 in specs/wait-stats). */
    ASHA_MODEL?: {
      buildModel: typeof buildModel
      evaluate: typeof evaluate
      queueWait: typeof queueWait
      rawArrivals: typeof rawArrivals
      parseTypedTime: typeof parseTypedTime
    }
  }
}
type Load = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & Loaded)

/** The page above the data: the server-rendered title and lede, then a message until the model runs. */
function Shell({ intro, children }: { intro: React.ReactNode; children?: React.ReactNode }) {
  return (
    // A full screen tall, so the footer stays below the fold and does not jump when the page fills in.
    <main id="main" className="wrap min-h-svh">
      <section id="check" className="check" aria-labelledby="page-title">
        {intro}
        {children}
      </section>
    </main>
  )
}

function Ready({ intro, airport, data }: { intro: React.ReactNode } & Loaded) {
  const a = useAsha(airport, data)
  return (
    <main id="main" className="wrap">
      <section id="check" className="check" aria-labelledby="page-title">
        {intro}
        <div className="workspace">
          <InputsPanel a={a} />
          <section className="panel panel-out" aria-labelledby="out-title">
            <h2 id="out-title" className="panel-title">
              <span className="io">out</span> your result
            </h2>
            <ResultCard a={a} />
            <KeyTiles a={a} />
            <FastTrackFacts a={a} />
          </section>
        </div>
      </section>
      <Charts a={a} />
      <FlightsTable a={a} />
      <section id="method" className="block" aria-labelledby="how-title">
        <h2 id="how-title" className="h-medium">
          Methodology
        </h2>
        <Methodology a={a} />
        <DayData a={a} />
        <Sources a={a} />
      </section>
    </main>
  )
}

/**
 * The airport's page. The server renders the title and lede (`intro`); the browser then loads
 * `public/data/<code>.json` and runs the model on it.
 */
export function AshaApp({ code, intro }: { code: string; intro: React.ReactNode }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  useEffect(() => {
    window.ASHA_MODEL = { buildModel, evaluate, queueWait, rawArrivals, parseTypedTime }
  }, [])
  useEffect(() => {
    let live = true
    fetch(publicPath(`/data/${encodeURIComponent(code)}.json`))
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<AirportFile>
      })
      .then((file) => {
        if (!live) return
        const ok =
          file.airport && file.airport.model && file.data && file.data.days && file.data.flights
        setLoad(
          ok
            ? { status: 'ready', airport: file.airport, data: expandData(file.data) }
            : { status: 'error' },
        )
      })
      .catch(() => live && setLoad({ status: 'error' }))
    return () => {
      live = false
    }
  }, [code])

  if (load.status === 'ready')
    return <Ready intro={intro} airport={load.airport} data={load.data} />
  return (
    <Shell intro={intro}>
      {load.status === 'error' ? (
        <p id="load-error" className="callout" role="alert">
          The flight data did not load, so the model cannot run. Reload the page, or check that the
          airport's data file (data/{code}.json) is published next to the site.
        </p>
      ) : (
        <p className="hint" role="status">
          Loading the flight data.
        </p>
      )}
    </Shell>
  )
}
