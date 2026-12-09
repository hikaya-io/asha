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
import { pct } from './text'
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
    '**Book is rare under these assumptions.** The page says book only when the usual wait is at least ' +
    mg +
    ' minutes over your max wait, so a close call reads worth considering. ' +
    'At the assumed capacity the highest median wait on an ordinary day is ' +
    Math.round(peak * 10) / 10 +
    ' minutes' +
    (never.length
      ? ', so a max wait of ' +
        (never.length > 1
          ? never.slice(0, -1).join(', ') + ' or ' + never[never.length - 1]
          : never[0]) +
        ' minutes never gets a book on an ordinary day.'
      : '.') +
    ' That rests on the capacity assumption, which has no measured peak wait behind it, and travel sources describe longer queues. If real waits are longer, the capacity is the number to fix, not the cutoff.'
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
      '**' +
      c.n +
      ' days is a limit.** On ' +
      c.x +
      ' of ' +
      dayText(c.n) +
      ' the wait ran over ' +
      thr +
      '. With ' +
      dayText(c.n) +
      ', the true share of days could plausibly be anywhere from ' +
      Math.round(w.lo * 100) +
      ' to ' +
      Math.round(w.hi * 100) +
      ' percent (a 95 percent Wilson interval). More days narrow it.'
    )
  }
  return (
    '**The share rests on ' +
    dayText(c.n) +
    ".** For a landing time with an early/late window it averages each day's share of minutes over " +
    thr +
    ', so it is not a count of days and no interval is given. Pick a window of 0 min, or a flight number, to see a count of days with its interval.'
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
    '**Find the flights.** Volunteers around the world run small radio receivers that pick up the positions of aircraft overhead. A public archive collects those tracks each day. We pull out the flights that landed here.',
    "**Sort them.** Each flight's number tells us where it came from and what type of aircraft it was. We keep the international arrivals, because only they go through immigration.",
    "**Estimate the passengers.** The tracker gives the aircraft type, not a passenger count, so we guess the seats from the type (for example about 180 for an A320 and about 300 for an A330), using the airline's own layout where we know it. We assume " +
      lfo +
      ' percent of seats are filled on an ordinary day and ' +
      lfh +
      ' percent in a holiday peak.',
    '**Walk to immigration.** Passengers reach the hall ' +
      cfg.taxiWalkMin.narrow +
      ' minutes after landing from a narrow body and ' +
      cfg.taxiWalkMin.wide +
      ' from a wide body (more doors to clear, a longer taxi and walk), spread over ' +
      cfg.deplaneSpreadMin +
      ' minutes. Each flight in the data carries its own type, so the charts use the right delay for every flight. You are never asked for your aircraft. If you enter a flight number, its type is used. Otherwise your walk is the average of the two, weighted by the passengers on the flights that land around your time, and the flights table shows that mix.',
    "**Open the booths.** Every 15 minutes the hall opens enough passport booths to keep up with the next hour's expected arrivals and to clear the people already waiting within " +
      (bo.clearLineMin || 30) +
      ' minutes. It keeps at least ' +
      bo.min +
      ' open and can open at most ' +
      bo.max +
      '. Each officer takes about ' +
      sec.mid +
      ' seconds per passenger, so one booth clears about ' +
      Math.round(3600 / sec.mid) +
      ' an hour.',
    '**Run the queue.** Each minute, new passengers join the line and the open booths clear what they can. Anyone not cleared stays in the line. The wait is ' +
      (cfg.baseMin || 0) +
      ' minutes to walk to the booth and be processed, plus the time the line takes to clear.',
    "**Count the days.** The model keeps one wait curve for each day of data. For your landing time it reads each day's wait at the minute you would reach immigration: your landing, plus the walk, plus about " +
      Math.round(cfg.deplaneSpreadMin / 2) +
      ' minutes for your place in the plane. The likely wait is the median of those days, and the range is their 10th to 90th percentile. All days count the same, whatever the weekday. If you enter a flight number that has landed on at least ' +
      cfg.minFlightDays +
      ' days, only the days that flight landed count, at the time it landed each day. Otherwise the figures are for your landing time.',
    '**Give a recommendation.** The page counts how often the wait ran over your max wait. For a landing time with an early/late window, it is the share of the minutes in the window, averaged over the days. For a flight, or a window of 0, it is the share of days. It says to book fast track when the wait ran more than ' +
      cfg.verdict.marginMin +
      ' minutes over your max wait for ' +
      Math.round(cfg.verdict.bookShare * 100) +
      ' percent or more of the time or days. At ' +
      Math.round(cfg.verdict.considerShare * 100) +
      ' percent or more over your max wait it says to consider it, and below that it says skip. The card also gives the typical overrun on the days it ran over. If immigration handled fewer passengers an hour, so that the slow scenario would reach the book level, it says to consider it and tells you why. The scenario never raises it to book.',
  ]
  const dataLine =
    '**It is a ' +
    windowDays +
    '-day rolling window.** The page uses the last ' +
    windowDays +
    " days of flights. Every morning the newest day is added and the oldest drops off, so the result follows recent traffic. The newest day is usually yesterday, because the archive publishes about a day late and today's flights are not in it yet." +
    (n < windowDays
      ? ' The page holds ' +
        n +
        ' day' +
        (n === 1 ? '' : 's') +
        ' so far, so one unusual day still moves the result. It settles as more days are added.'
      : '')
  const items = [
    '**The range shows how days differ, under one capacity estimate.** It is the middle 80 percent of the days in the data, and it holds no allowance for immigration clearing more or fewer passengers an hour than assumed. That assumption moves the wait more than the range does: with officers at ' +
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
    '**The scenarios are assumptions, not data.** The page repeats the count with ' +
      sec.slow +
      ' seconds a passenger (' +
      Math.round((1 - sec.mid / sec.slow) * 100) +
      ' percent less capacity) and with ' +
      sec.fast +
      ' seconds (' +
      Math.round((sec.mid / sec.fast - 1) * 100) +
      ' percent more). Fuller or emptier flights act the same way, because they change passengers an hour against capacity. The scenarios never change the median, the range or the chart. The slow one can raise a skip to consider, and never to book.',
    bookNote(a),
    sampleNote(a),
    dataLine,
    '**Holiday peaks.** The landing date decides whether a peak applies, so you do not pick it. ' +
      holidayList(a) +
      ' In a peak the model multiplies the passengers by ' +
      cfg.holidayTrafficUplift +
      ', fills ' +
      lfh +
      ' percent of seats instead of ' +
      lfo +
      ', and raises counter capacity by ' +
      pct(cfg.holidayCapacityUplift || 1) +
      ' percent. These three numbers are assumptions, because the data holds no real holiday days yet. Tet is found from the lunar calendar in your browser, so it moves each year. It can be a day off the official Vietnamese date, and the days around it are a judgment call.',
    gaps.length
      ? '**Some hours are missing.** A receiver sometimes goes offline and misses flights. Across these days that left ' +
        gaps.length +
        ' stretch' +
        (gaps.length === 1 ? '' : 'es') +
        ' of 90 minutes or more with no flights recorded (' +
        nf(gapMin) +
        ' minutes in all). Nothing is filled in. Each figure uses only the days with data at that time. The wait leaves a day out until ' +
        WAIT_RECOVERY_MIN +
        ' minutes after its gap ends, because the modeled line takes about that long to build up again.'
      : '',
    '**Some flights are missed.** Receivers lose some aircraft on final approach, and landing times are estimates. Seats are estimates by aircraft type and are not counted passengers.',
    '**Capacity is an assumption.** The airport does not publish how many booths it has or how fast officers work. The model uses at most ' +
      bo.max +
      ' booths and ' +
      sec.mid +
      ' seconds per passenger (' +
      sec.fast +
      ' fast, ' +
      sec.slow +
      ' slow), chosen so that waits fall within those reported by travel guides. What matters is passengers an hour against what the booths clear an hour, so the number of booths, seconds per passenger, seats and how full the flights are all move the same ratio. Holiday mode raises the most booths by ' +
      pct(cfg.holidayCapacityUplift || 1) +
      ' percent for extra staff.',
    '**How to check capacity.** Time a few real waits in the busiest hour of the day, from joining the queue to the booth, and note the passport type. A handful of timings at the peak fixes capacity better than any other number. The page has no form for them yet.',
    '**One queue.** Foreign and ' +
      (airport.site.home_passport || 'national') +
      ' passport lanes differ, but the model treats everyone as one line. A foreign passport holder may wait longer or shorter than shown.',
    '**Not official data.** The airport and immigration authorities do not publish these figures. Use the result as a guide.',
  ].filter(Boolean)

  return (
    <div className="how">
      <h3 className="h-small sub">How the model works</h3>
      <div id="how-body">
        <p>
          The page estimates how long the immigration line will be when you land. It works from the
          flights that actually arrived on recent days, so a landing time that is busy on those days
          shows a longer wait.
        </p>
        <ol className="plain method-steps">
          {steps.map((s, i) => (
            <li key={i}>
              <Rich text={s} />
            </li>
          ))}
        </ol>
        <h4 className="h-small sub">What to keep in mind</h4>
        <ul className="plain">
          {items.map((s, i) => (
            <li key={i}>
              <Rich text={s} />
            </li>
          ))}
        </ul>
        <p>
          Flight data: {data.source}. Generated {data.generated}.
        </p>
        <p>
          The technical details are in the{' '}
          <a href="https://github.com/hikaya-io/asha#readme">project readme</a>. Data licenses and
          credits are on the <Link href="/privacy/#credits">privacy page</Link>.
        </p>
      </div>
    </div>
  )
}

/** The list of data sources the airport's settings name. */
export function Sources({ a }: { a: Asha }) {
  const src = a.cfg.sources || []
  return (
    <div className="how">
      <h3 className="h-small sub">Sources</h3>
      <ul id="sources" className="plain">
        {src.length ? (
          src.map((s) => (
            <li key={s.url}>
              <a href={s.url} rel="noopener">
                {s.label}
              </a>
            </li>
          ))
        ) : (
          <li>Sources are listed here once they are added.</li>
        )}
      </ul>
    </div>
  )
}
