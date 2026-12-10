'use client'
import { nf, round10 } from '@/lib/model'
import { rangeSentence } from './text'
import { Tip } from './Tip'
import type { Asha } from './useAsha'

function Tile({
  id,
  label,
  value,
  note,
  help,
  end,
}: {
  id: string
  label: string
  value: string
  note: string
  help: string
  end?: boolean
}) {
  return (
    <div className="tile">
      <p className="label">
        {label}{' '}
        <Tip id={id} about={label} end={end}>
          {help}
        </Tip>
      </p>
      <p className="num">{value}</p>
      <p className="note">{note}</p>
    </div>
  )
}

/** Four figures: the wait, the hour before, flights in the window and how busy your time is. */
export function KeyTiles({ a }: { a: Asha }) {
  const { ev, tm } = a
  const fl = ev.flightsInWindow
  const flText = fl == null ? 'n/a' : (Math.round(fl * 10) / 10).toString()
  const win = ev.buf === 0 ? 'at ' + tm(ev.t) : tm(ev.t - ev.buf) + ' to ' + tm(ev.t + ev.buf)
  return (
    <div className="tiles" id="tiles" role="group" aria-label="Key numbers">
      <Tile
        id="est"
        label="wait"
        value={Math.round(ev.est) + ' min'}
        note={'most days (8 in 10): ' + Math.round(ev.range.lo) + ' to ' + Math.round(ev.range.hi)}
        help={
          'The median wait at your time across the recent days of data. ' +
          rangeSentence(ev.dist.n || a.model.days.length) +
          ' It is the 10th to 90th percentile of those days, under one capacity estimate.'
        }
      />
      <Tile
        id="before"
        label="hour before"
        value={'~' + nf(round10(ev.before))}
        note="passengers"
        help="International passengers reaching immigration in the hour before you, on an average day. They are the queue ahead of you."
      />
      <Tile
        id="fl"
        label="flights"
        value={flText}
        note={win}
        help="International flights landing in your early/late window, on an average day."
        end
      />
      <Tile
        id="rank"
        label="busier times"
        value={Math.round(ev.share * 100) + '%'}
        note="of the day"
        help="Share of the day with a longer median wait than at your time."
        end
      />
    </div>
  )
}
