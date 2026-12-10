'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import {
  DAY,
  WAIT_RECOVERY_MIN,
  dayText,
  distAt,
  fullMs,
  nf,
  parseDate,
  ruleWindow,
  shortMs,
  wilson,
} from '@/lib/model'
import type { Model } from '@/lib/model'
import type { AirportModelConfig } from '@/types'
import { Rich } from './Rich'
import { pct, rangeSentence } from './text'
import type { Asha } from './useAsha'

/** How far the slow scenario moves the peak, against the range at the same peak, from the model itself. */
function capacityFacts(cfg: AirportModelConfig, model: Model) {
  const sec = cfg.booths.secondsPerPassenger
  let pk = 0
  let slowPeak = 0
  model.p50Mid.forEach((v, i) => {
    if (v > model.p50Mid[pk]) pk = i
  })
  for (let m = 0; m < DAY; m++) slowPeak = Math.max(slowPeak, distAt(model, m, 'slow').median)
  return {
    less: Math.round((1 - sec.mid / sec.slow) * 100),
    slowPeak,
    midP90: model.p90Mid[pk],
    midPeak: model.p50Mid[pk],
  }
}

/** Each peak's next or current window, counted from the chosen date. */
function holidayList(a: Asha): string {
  const ms = parseDate(a.st.date)
  const parts = (a.cfg.holidays || [])
    .map((r) => {
      const w = ms == null ? null : ruleWindow(r, ms)
      if (!w) return ''
      return (
        r.name +
        ' (' +
        fullMs(w.start) +
        ' to ' +
        fullMs(w.end) +
        (w.anchor != null ? ', lunar new year on ' + shortMs(w.anchor) : '') +
        ')'
      )
    })
    .filter(Boolean)
  return parts.length
    ? 'The next peaks from your date are ' + parts.join('; ') + '.'
    : 'This airport has no holiday peaks set.'
}

/** Why "book" is rare under the current capacity assumption (R7.8). The peak is the highest median wait of an ordinary day. */
function bookNote(a: Asha): string {
  const { cfg } = a
  const mg = cfg.verdict.marginMin
  const peak = Math.max(...a.modelFor('ordinary').p50Mid)
  const never = (cfg.toleranceOptionsMin || []).filter((t) => t + mg >= peak)
  return (
    'Only when the usual wait is at least ' +
    mg +
    ' minutes over your max wait. A closer call reads "worth considering". The model\'s longest median wait on an ordinary day is ' +
    Math.round(peak * 10) / 10 +
    ' minutes' +
    (never.length
      ? ', so a max wait of ' +
        (never.length > 1
          ? never.slice(0, -1).join(', ') + ' or ' + never[never.length - 1]
          : never[0]) +
        ' minutes cannot reach it.'
      : '.') +
    ' That follows from the capacity guess. No measured wait backs it up, and travel sources describe longer queues. If real waits are longer, fix the capacity assumption and leave the cutoff alone.'
  )
}
function sampleNote(a: Asha): string {
  const { ev } = a
  const c = ev.verdict === 'book' ? ev.countBook : ev.count.mid
  const thr =
    ev.verdict === 'book' ? 'your max wait plus ' + ev.margin + ' minutes' : 'your max wait'
  if (ev.own || ev.buf === 0) {
    const w = wilson(c.x ?? 0, c.n)
    return (
      'Only ' +
      dayText(c.n) +
      ' count here. The wait ran over ' +
      thr +
      ' on ' +
      c.x +
      ' of them, so the true share could plausibly be ' +
      Math.round(w.lo * 100) +
      ' to ' +
      Math.round(w.hi * 100) +
      ' percent (a 95 percent Wilson interval). More days narrow it.'
    )
  }
  return (
    'The share is an average over ' +
    dayText(c.n) +
    ", using each day's share of minutes over " +
    thr +
    '. Pick an early/late window of 0, or a flight number, to see a count of days with its interval.'
  )
}
/** The "How the model works" block: the steps, then what to keep in mind. */
export function Methodology({ a }: { a: Asha }) {
  const { airport, cfg, data, model } = a
  const days = data.days
  const windowDays = data.window_days || 90
  const n = days.length
  const gaps: [number, number][] = []
  days.forEach((d) => (d.gaps || []).forEach((g) => gaps.push(g)))
  const bo = cfg.booths
  const lfo = Math.round(cfg.loadFactor.ordinary * 100)
  const lfh = Math.round(cfg.loadFactor.holiday * 100)
  let gapMin = 0
  gaps.forEach((g) => {
    gapMin += g[1] - g[0]
  })
  const f = useMemo(() => capacityFacts(cfg, model), [cfg, model])
  const sec = bo.secondsPerPassenger

  const steps = [
    '**Find the flights.** adsb.lol publishes a daily archive of flight data. We pull out the flights that landed here.',
    "**Sort them.** A flight's number gives its origin and aircraft type. We keep international arrivals, because only they go through immigration.",
    "**Estimate the passengers.** The data gives the aircraft type but no passenger count. We estimate seats from the type (about 180 for an A320, about 300 for an A330), using the airline's own layout where known. We assume " +
      lfo +
      ' percent of seats are filled on an ordinary day and ' +
      lfh +
      ' percent in a holiday peak.',
    '**Walk to immigration.** Passengers reach the hall ' +
      cfg.taxiWalkMin.narrow +
      ' minutes after landing from a narrow body and ' +
      cfg.taxiWalkMin.wide +
      ' from a wide body, spread over ' +
      cfg.deplaneSpreadMin +
      ' minutes. Each flight in the data has its own type, so the charts use the right delay for each. If you enter a flight number, we use its type. Otherwise your walk is the average of the two, weighted by passengers on flights landing around your time. The flights table shows that mix.',
    "**Open the booths.** Every 15 minutes the hall opens enough booths to handle the next hour's arrivals and clear the people already waiting within " +
      (bo.clearLineMin || 30) +
      ' minutes. Between ' +
      bo.min +
      ' and ' +
      bo.max +
      ' booths stay open. An officer takes about ' +
      sec.mid +
      ' seconds per passenger, so one booth clears about ' +
      Math.round(3600 / sec.mid) +
      ' an hour.',
    '**Run the queue.** Each minute, new passengers join the line and the open booths clear what they can. Your wait is ' +
      (cfg.baseMin || 0) +
      ' minutes to reach the booth and be processed, plus the time the line takes to clear.',
    "**Count the days.** The model keeps one wait curve for each day of data. For your landing time it reads each day's wait at the minute you would reach immigration: landing, plus the walk, plus about " +
      Math.round(cfg.deplaneSpreadMin / 2) +
      ' minutes for your seat in the plane. The likely wait is the median of those days and the range is their 10th to 90th percentile. Every day counts the same, whatever the weekday. If your flight landed on at least ' +
      cfg.minFlightDays +
      ' days, only those days count, at the time it landed each day. Otherwise the figures use your landing time.',
    '**Give a recommendation.** The page counts how often the wait ran over your max wait. With an early/late window, that is the share of minutes in the window, averaged over the days. For a flight, or a window of 0, it is the share of days. It says to book fast track when the wait ran over your max wait by more than ' +
      cfg.verdict.marginMin +
      ' minutes on ' +
      Math.round(cfg.verdict.bookShare * 100) +
      ' percent or more of the time or days. At ' +
      Math.round(cfg.verdict.considerShare * 100) +
      ' percent or more over your max wait it says to consider it, and below that it says skip. The card also gives the typical overrun on the days it ran over. If the slow scenario (immigration clearing fewer passengers an hour) would reach the book level, the page says to consider it and says why. The slow scenario can raise skip to consider but never to book.',
  ]
  const dataLine =
    'The page uses the last ' +
    windowDays +
    ' days of flights. Each morning the newest day is added and the oldest drops off. The newest is usually yesterday, because the archive publishes about a day late.' +
    (n < windowDays
      ? ' It holds ' +
        n +
        ' day' +
        (n === 1 ? '' : 's') +
        ' so far, so one unusual day still moves the result until more days are added.'
      : '')
  const faq: [string, string][] = [
    [
      'What does the range mean?',
      rangeSentence(n) +
        ' It comes from real days, so it shows how days differ. It does not cover immigration clearing more or fewer passengers an hour than assumed. The data cannot check that, and it moves the wait more. At ' +
        sec.slow +
        ' seconds a passenger instead of ' +
        sec.mid +
        ' (' +
        f.less +
        ' percent less capacity), the median wait at the busiest time is ' +
        Math.round(f.slowPeak) +
        ' minutes. At the assumed speed the median there is ' +
        Math.round(f.midPeak) +
        ' minutes and the 90th percentile ' +
        Math.round(f.midP90) +
        (f.slowPeak > f.midP90 ? ', so the lower capacity lands above the top of the range.' : '.'),
    ],
    [
      'Which statistics does it use?',
      'Simple statistics on the days themselves, with no fitted model. The queue is run once for each of the ' +
        dayText(n) +
        ", which gives one wait curve per day. At the minute you reach immigration, the likely wait is the median of the days with data there, and the range is their 10th to 90th percentile, interpolated between neighboring days. As a prediction interval, it assumes the next day is like the past ones: every day counts the same, whatever the weekday or how recent, and days are treated as independent. The share over your max wait is the share of days over it, or with an early/late window the average of each day's share of minutes over it. Where the card gives a count of days, its uncertainty is a 95 percent Wilson interval. The typical overrun is the median of the overruns. The passengers chart shows the mean of each 15 minutes over the days, with dots at the 10th and 90th percentiles. The scenarios rerun the same queue at other officer speeds and are never mixed into the range.",
    ],
    [
      'What are the slow and fast scenarios?',
      'Both are assumptions. The card repeats the count with ' +
        sec.slow +
        ' seconds a passenger (' +
        f.less +
        ' percent less capacity) and with ' +
        sec.fast +
        ' seconds (' +
        Math.round((sec.mid / sec.fast - 1) * 100) +
        ' percent more). Fuller or emptier flights would have the same effect. They do not change the median, the range or the charts. The slow one can raise skip to worth considering but not to book.',
    ],
    ['When does it say book?', bookNote(a)],
    ['How sure is the share of days?', sampleNote(a)],
    ['How many days does it use?', dataLine],
    [
      'How are holidays handled?',
      'The landing date decides, so you do not pick. ' +
        holidayList(a) +
        ' In a peak the model multiplies the passengers by ' +
        cfg.holidayTrafficUplift +
        ', fills ' +
        lfh +
        ' percent of seats instead of ' +
        lfo +
        ', and raises counter capacity by ' +
        pct(cfg.holidayCapacityUplift || 1) +
        ' percent. These three numbers are assumptions, because the data has no holiday days yet. Tet is worked out from the lunar calendar and can be a day off the official date.',
    ],
    ...(gaps.length
      ? ([
          [
            'What if some hours are missing?',
            'These days include ' +
              gaps.length +
              ' stretch' +
              (gaps.length === 1 ? '' : 'es') +
              ' of 90 minutes or more with no flights (' +
              nf(gapMin) +
              ' minutes in all). Nothing is filled in. Each figure uses only the days with data at that time, and the wait skips a day until ' +
              WAIT_RECOVERY_MIN +
              ' minutes after its gap ends.',
          ],
        ] as [string, string][])
      : []),
    [
      'How accurate are the flights and seats?',
      'Some aircraft are missed on final approach, and landing times are estimates. Seats are estimated from the aircraft type and are not counted passengers.',
    ],
    [
      'How was capacity chosen?',
      'The airport does not publish its booths or officer speed. The model uses at most ' +
        bo.max +
        ' booths and ' +
        sec.mid +
        ' seconds per passenger, chosen to fall within the waits travel guides report. Booths, seconds per passenger, seats and how full the flights are all move one ratio: passengers an hour against what the booths clear. Holiday mode adds ' +
        pct(cfg.holidayCapacityUplift || 1) +
        ' percent capacity. To check it, time a few real waits in the busiest hour, from joining the queue to the booth, and note the passport type. The page has no form for that yet.',
    ],
    [
      'Does it separate foreign and ' + (airport.site.home_passport || 'national') + ' passports?',
      'No. The lanes differ, but the model treats everyone as one line, so a foreign passport holder may wait more or less than shown.',
    ],
    [
      'Is this official data?',
      'No. The airport and immigration authorities do not publish these figures. Use the result as a guide.',
    ],
  ]

  return (
    <div className="how">
      <h3 className="h-small sub">How the model works</h3>
      <div id="how-body">
        <p>
          The page estimates the immigration wait when you land, based on flights from recent days.
          A landing time that was busy on those days shows a longer wait.
        </p>
        <ol className="plain method-steps">
          {steps.map((s, i) => (
            <li key={i}>
              <Rich text={s} />
            </li>
          ))}
        </ol>
        <h4 className="h-small sub">Questions</h4>
        <div className="faq">
          {faq.map(([q, ans]) => (
            <details key={q} className="faq-item">
              <summary>{q}</summary>
              <p>
                <Rich text={ans} />
              </p>
            </details>
          ))}
        </div>
        <p>
          Data generated {data.generated.slice(0, 10)}. The method and code are in the{' '}
          <a href="https://github.com/hikaya-io/asha">GitHub repo</a>. Data sources, licenses and
          credits are on the <Link href="/privacy/#credits">privacy page</Link>.
        </p>
      </div>
    </div>
  )
}
