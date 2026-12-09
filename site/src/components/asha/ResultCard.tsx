'use client'
import { dayText, flightNo, nf } from '@/lib/model'
import { Rich } from './Rich'
import { Tip } from './Tip'
import {
  SCEN_LABEL,
  countClause,
  countSentence,
  holidayEffect,
  overrunLine,
  scenarioLine,
} from './text'
import type { Asha } from './useAsha'

const VERDICT_TEXT = { book: 'Book fast track', consider: 'Worth considering', skip: 'Skip it' }

/** The recommendation: the verdict, the line that decided it and the figures behind it. */
export function ResultCard({ a }: { a: Asha }) {
  const { cfg, data, st, ev, tm } = a
  const d = ev.dist
  const fl = st.fl ? flightNo(st.fl, data.airlines) : ''
  const lines: string[] = []
  lines.push(
    'Likely wait **' +
      Math.round(ev.est) +
      ' min**, between ' +
      Math.round(d.p10) +
      ' and ' +
      Math.round(d.p90) +
      ' min on 8 days in 10' +
      ('noData' in d && d.noData ? '' : ' (' + dayText(d.n) + ')') +
      '. Your max wait is ' +
      st.tol +
      ' min.',
  )
  if ('noData' in d && d.noData) {
    lines.push('No tracker data for this time on any day, so these figures use all days.')
  }
  // The line that decided the verdict: book is decided at the max wait plus the margin, consider and skip at the max wait.
  lines.push(
    ev.verdict === 'book'
      ? countSentence(ev.countBook, ev, st.tol, fl, tm, st.tol + ev.margin)
      : countSentence(ev.count.mid, ev, st.tol, fl, tm),
  )
  const over = overrunLine(ev.count.mid)
  if (over && ev.count.mid.p >= 0.01) lines.push(over)
  ;(['slow', 'fast'] as const).forEach((k) => {
    lines.push(scenarioLine(SCEN_LABEL[k], countSentence(ev.count[k], ev, st.tol, fl, tm)))
  })
  if (ev.flightKnown) {
    if (ev.own) {
      lines.push(
        'These figures use only the ' +
          dayText(ev.usableLandings) +
          ' ' +
          fl +
          ' landed, at its time each day. The landing time and early/late choice above do not change them.',
      )
    } else {
      lines.push(
        fl +
          ' has ' +
          ev.usableLandings +
          ' usable landing' +
          (ev.usableLandings === 1 ? '' : 's') +
          ' in the data, fewer than the ' +
          cfg.minFlightDays +
          ' needed for its own figures. These are the figures for landing at its usual time, ' +
          tm(ev.t) +
          '.',
      )
    }
  }

  return (
    <article
      id="card"
      className={'card v-' + ev.verdict}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="card-top">
        <div>
          <p className="label">
            {ev.own ? fl + ', usually landing at ' : 'landing at '}
            {tm(ev.t)}
          </p>
          <h2 className="verdict">{VERDICT_TEXT[ev.verdict]}</h2>
        </div>
        <ol className="scale" aria-hidden="true">
          {(['skip', 'consider', 'book'] as const).map((k) => (
            <li
              key={k}
              className={k === ev.verdict ? 'on' : undefined}
              aria-current={k === ev.verdict ? 'true' : undefined}
            >
              {k}
            </li>
          ))}
        </ol>
      </div>
      {ev.byScenario && (
        <p className="verdict-why">
          Usually under your max wait ({countClause(ev.count.mid, ev)}), but if immigration handles
          fewer passengers an hour than assumed, {countClause(ev.count.slow, ev)}.
        </p>
      )}
      <ul className="why plain">
        {lines.map((l, i) => (
          <li key={i}>
            <Rich text={l} />
          </li>
        ))}
      </ul>
    </article>
  )
}

/** Fast track price, how to book and how much data the figures rest on. */
export function FastTrackFacts({ a }: { a: Asha }) {
  const { cfg, data, ev, model, holiday } = a
  const d = ev.dist
  const nDays = data.days.length
  let gapMinutes = 0
  model.masks.forEach((mk) =>
    mk.forEach((g) => {
      if (g) gapMinutes++
    }),
  )
  const conf =
    'Based on the last ' +
    nDays +
    ' day' +
    (nDays === 1 ? '' : 's') +
    ' of flight data (up to ' +
    (data.window_days || 90) +
    '). ' +
    (gapMinutes
      ? nf(gapMinutes) +
        ' minutes had no tracker data. Each day is left out where its data is missing' +
        (!ev.own && !('noData' in d && d.noData) && d.n < nDays
          ? ', so your time uses ' + d.n + ' of the ' + nDays + ' days'
          : '') +
        '. '
      : '') +
    (model.holiday && holiday
      ? holiday.name + ' peak adjustment is on (' + holidayEffect(cfg) + ').'
      : 'No holiday adjustment on this date.')

  return (
    <dl className="ft" id="ft">
      <div>
        <dt>fast track price</dt>
        <dd>{cfg.fastTrack?.priceNote}</dd>
      </div>
      <div>
        <dt>how to book</dt>
        <dd>{cfg.fastTrack?.howToBook}</dd>
      </div>
      <div>
        <dt>
          confidence{' '}
          <Tip id="conf" about="confidence" end>
            {conf}
          </Tip>
        </dt>
        <dd>
          {nDays} day{nDays === 1 ? '' : 's'} of flight data
        </dd>
      </div>
    </dl>
  )
}
