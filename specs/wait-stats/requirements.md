# Wait statistics: requirements

**Feature:** the wait estimate and the verdict come from the variation across real days.
**Status:** Draft for review. Cutoffs (bookShare 0.5, considerShare 0.3, marginMin 10) and `minFlightDays` (10) confirmed by Andrew.
**Product:** asha (`site/app.js` part 1, `airports/<code>/airport.json`, `pipeline/airports.py`).
**Note (2026-12-10):** `site/` is now a Next.js app. Read `site/app.js` part 1 as `site/src/lib/model/`, part 2 and `renderHow` as `site/src/components/asha/`, `site/data/<code>.js` as `site/public/data/<code>.json`, and `index.html?a=<code>` as `/<code>/`. `window.ASHA_MODEL` is set in `AshaApp.tsx`.
**Priority legend:** P0 foundation, P1 MVP, P2 later.
**Decision record:** "Wait statistics (decided 2026-12-09)" in `~/Projects/brains/work/projects/asha.md`. The sensitivity evidence is in `design.md`.

## Introduction

Today the card shows the average day's wait at your hall minute, a range from the average day with fast officers to the average day with slow officers, and a verdict from fixed thresholds on that average, on the worst hour in your window and on a "worst day" built from slow officers. The range comes from an assumption (officer speed), not from the data, and the verdict is "consider" for 1,325 of 1,440 landing minutes at a 45 min max wait.

The model already computes one wait curve per real day (`waits.mid`, 1,440 minutes each, in `buildModel()`). This feature reads the variation between those days directly. The median and the 10th to 90th percentile of the days at your hall minute become the likely wait and the range. The verdict becomes a count of days: on X of the last N days, people landing at this time waited over the max wait. Assumptions that the data cannot check (capacity, how full the flights are) are shown as separate, labeled scenarios and never widen the range.

The model reads whatever days are in `site/data/<code>.js`. It updates itself when `update-data.yml` adds a day and when old days leave the window. It has no flight, airport or day written into it.

### Outcomes

1. At any landing time, the card gives a median wait and a 10th to 90th percentile range computed from the days in the data, with the number of days used.
2. For any flight number in the data, the card uses only the days that flight landed, at its real minute on each day.
3. The card shows the number the verdict uses: a share of time for an unknown flight with an early/late window, a count of days for a known flight or a window of 0. Book, consider and skip are decided by two cutoffs in `airport.json`.
4. One labeled scenario shows the same count when capacity is lower or flights are fuller, and when capacity is higher. It is never part of the range.
5. Adding a day or removing the oldest seven days changes the numbers and breaks nothing.

### Scope boundaries

In scope: `site/app.js` part 1 (model) and the parts of part 2 that show its results; the "how-body" method notes; `model.minFlightDays` and `model.verdict` in `airport.json`, `pipeline/airports.py check` and the README field table; the card, the "wait" tile and the wait chart's band.

Out of scope:

| Item | Owner |
|---|---|
| Negative binomial GLM on passengers per 15 min | Turned down, project note 2026-12-09 |
| Monte Carlo draws of officer speed | Turned down, project note 2026-12-09 |
| Bootstrap on the probability | Turned down, project note 2026-12-09 |
| Wait-report form | Turned down for now; the calibration log below replaces it |
| Filtering days by schedule season or by a dated event (Long Thanh, summer season from late March 2027) | The planned dated-events list (project note, "Dated events per airport"). All days are one IATA winter season today (2026-10-25 on). |
| Per-weekday statistics | Not planned. About 6 days per weekday is too few; all days are pooled. |
| Changing the pipeline's cleaning, gap detection or seats | Unchanged |

Not yet specified: how the model behaves when an airport has no days at all (the page already shows its load error then).

## Glossary

- **Day**: one archive day in `DATA.days`, with its flights and its gaps.
- **Hall minute**: the minute of the day when a passenger reaches immigration. For a landing at minute `t`: `t + walk + h`, where `h = round(deplaneSpreadMin / 2)` (8 min at 15). `walk` is `taxiWalkMin.narrow` or `.wide`.
- **Masked**: a minute of a day inside one of its gaps or within 60 min after one (`WAIT_RECOVERY_MIN`). `waitMasks` in `buildModel()`.
- **Usable days at a minute**: days not masked at that minute.
- **Max wait**: the user's tolerance, one of `toleranceOptionsMin` (30, 45, 60; default 45).
- **Window**: landing minutes `t - buf` to `t + buf`, with `buf` the early/late choice (0, 15, 30, 45; default 30).
- **Over**: a wait strictly greater than the max wait.
- **Margin**: `model.verdict.marginMin` (SGN 10), the number of minutes over the max wait that is big enough to be worth paying for. It is a round number chosen for that purpose. It is not an estimate of model error.
- **p**: the share of time, or of days, over the max wait (R4). **pBook** is the same share with `max wait + margin` in place of the max wait. **pSlow** is p computed from `waits.low`.
- **Overrun**: how many minutes a wait is over the max wait. The typical overrun is the median of the overruns among the days (or minutes) that ran over.
- **X of N**: N is the number of days used, X the number of those days with the wait over the max wait. It is shown only where X / N equals p: a known flight, or a window of 0.
- **Known flight**: a callsign in `flightIndex()`.
- **Scenario**: the same calculation with `waits.high` (fast, `secondsPerPassenger.fast`) or `waits.low` (slow, `.slow`).
- **Capacity**: passengers an hour the hall can clear, `booths.max` times 3600 over seconds per passenger.

## Requirements

### R1 — Place in your own flight (P1)

As a passenger, I want the hall minute to reflect where I sit in the plane, so that I stop reading a time that is only right for the first row.

1. The model shall compute the hall minute as `t + walk + round(deplaneSpreadMin / 2)`, wrapped to 0 to 1,439.
2. The page shall not add a control for seat position.
3. The "your time" text shall say that the front and the back of the plane differ by up to `deplaneSpreadMin` minutes (15 for SGN, read from `airport.json`).
4. The wait chart marker and window shall sit on the new hall minute.

### R2 — Likely wait from the days, any landing time (P0)

As a passenger without a flight number, I want the wait for my landing time to come from how real days went, so that the range is not an officer-speed guess.

1. For the hall minute, the model shall take `waits.mid[day][hall]` for every usable day.
2. The likely wait shall be the median of those values. The range shall be their 10th and 90th percentiles. Quantiles shall use linear interpolation between neighbours (type 7: position `(n - 1) * p`).
3. All usable days shall be pooled, not grouped by weekday.
4. The card shall show the number of usable days (N) used for the figures.
5. WHEN no day is usable at a minute, the model shall use all days and the card shall say that data is missing for that time (same fallback as `valuesAt()`).
6. The model shall not depend on any callsign, airport, date or minute written into the code.

### R3 — Known flight (P0)

As a passenger with a flight number, I want only the days my flight actually landed to count, at the time it landed each day, so that a late arrival is not counted as another flight's early one.

1. The model shall build this for every callsign in `flightIndex()`, not for a chosen few.
2. For each day the flight landed and was usable, the model shall use hall minute `f.min + walk(f.wide) + h` for that day's landing and `waits.mid` of that same day.
3. The likely wait and range shall be the median and 10th to 90th percentile (R2.2) of those values.
4. WHEN the flight has fewer than `model.minFlightDays` usable landings (default 10), the model shall use the estimate of R2 at the flight's usual time and its own walk, and the card shall say so, with the number of landings it has.
5. The early/late choice shall not change a known flight's figures when it has enough landings. The page shall say that when the flight is chosen.
6. This applies to new, seasonal and rare flights without a list of exceptions.

### R4 — Verdict as a count (P0)

As a passenger, I want "how often would I have waited too long" in days, so that I can judge the risk myself.

1. Unknown flight: for each usable day, the day's score shall be the share of the landing minutes `L` in the window whose wait `waits.mid[day][hall(L)]` is over the max wait. Minutes masked on that day are left out of its share. A day with no unmasked minute in the window is not counted. p shall be the mean of the scores. N shall be the days counted. WHERE the window is 0, each score is 0 or 1, so X (the days with score 1) equals p times N.
2. Known flight (R3.1 to 3.3): p = days over / days used. X is that numerator, N the denominator.
3. The verdict shall be, in this order:
   - **book** when pBook is at least `model.verdict.bookShare`;
   - **consider** when p is at least `model.verdict.considerShare`;
   - **skip** otherwise, subject to R4.6.
   SGN: bookShare 0.5, considerShare 0.3, marginMin 10. The settings shall be read from `airport.json`, never from the code. Book therefore needs the usual wait to be at least the margin over the max wait. For a known flight or a window of 0, pBook of at least 0.5 is the same as the median wait being above `max wait + margin`, apart from ties exactly at that value. For a window wider than 0 it is a share of time, not a median of days.
4. The card shall show the number that decided the verdict, in one of two forms, and then the typical overrun (R4.8).
   - Unknown flight with a window wider than 0: "Landing between hh:mm and hh:mm, the wait ran over <T> min about <share>% of the time over the last N days." The share is rounded to a whole percent; a share above 0 and under 0.5% reads "under 1%".
   - Known flight, or a window of 0: "On X of the last N days, people landing at this time waited over <T> min." For a known flight "people landing at this time" reads "passengers on <flight number>".
   T and the share depend on the verdict. WHEN the verdict is book, T is `max wait + margin` (the card says "your <max wait> min max wait plus <margin>") and the share is pBook. Otherwise T is the max wait and the share is p. For a verdict of consider by D11 the line of R4.7 gives both numbers.
5. The old `risk`, `worst`, `bandLow`, `bandHigh`, `avgLow`, `avgHigh` and `verdict(est, risk, worst, tol)` shall be removed once nothing uses them.
6. WHEN the verdict from R4.3 is skip and the slow scenario's p (R5.1) is at least `model.verdict.bookShare`, the verdict shall be consider (decision D11). The slow scenario shall never make the verdict book, and this rule shall not change the median, the range, the chart band or any p shown.
7. WHEN D11 is what makes the verdict consider, the card shall say why, in the line directly under the verdict word, using the form of the main line (R4.4) for both numbers:
   - With a share: "Usually under your max wait (it ran over about <p>% of the time), but if immigration handles fewer passengers an hour than assumed, it ran over about <slow p>% of the time."
   - With a count: "Usually under your max wait (it ran over on X of the last N days), but if immigration handles fewer passengers an hour than assumed, it ran over on X of the last N days."
   The line shall not appear when the verdict is consider because of R4.3 alone.
8. Below the line of R4.4 the card shall give the typical overrun when at least one day (or minute) ran over the max wait: "When it ran over, it was typically <n> min over your max wait." The overrun is `wait - max wait` at mid settings, over the same days and minutes as p (unknown flight: every unmasked (day, landing minute) pair in the window; known flight: the usable landing days). n is the median, rounded to a whole minute. The line shall not appear when nothing ran over, or when the share over the max wait (p) is under 1 percent, where one stray day would set the figure. Scenario lines (R5) do not show an overrun.

### R5 — Scenarios, labeled as assumptions (P1)

As a passenger, I want to see how much the answer depends on an assumption, kept apart from what the data shows.

1. The card shall show the count of R4 recomputed with `waits.low` (slow) and with `waits.high` (fast), over the same days and minutes.
2. The label shall read: "if immigration handles fewer passengers an hour than assumed, or flights are fuller (an assumption, not data)" for the slow side, and "if immigration handles more passengers an hour than assumed, or flights are emptier (an assumption, not data)" for the fast side.
3. The scenarios shall not change the median, the range or the chart band. The slow scenario shall change the verdict only by R4.6, from skip to consider, and the card shall say so (R4.7). The fast scenario shall not change the verdict.
4. The scenarios shall use the existing `secondsPerPassenger.slow` and `.fast`. There shall be no separate booths or load-factor scenario (decision D1 in `design.md`).
5. Each scenario line shall use the form of R4.4 at the max wait (not at `max wait + margin`), with that scenario's p, or X of N where the main line shows X of N.

### R6 — Wait chart band (P1)

1. The band shall run from the 10th to the 90th percentile across usable days at each minute, at mid settings.
2. The line shall be the median at each minute.
3. The chart's text summary and readout shall name the band as "the middle 80 percent of days" and give the 10th and 90th values at the minute read.

### R7 — Method notes (P1)

1. The first note in "how-body" about the range shall say that the range shows day-to-day variation under one capacity estimate, and that a lower capacity raises peak waits by more than that range. It shall give both numbers from the model: the peak median at slow officers and the 90th percentile at the same peak at mid settings.
2. WHERE the card shows X of N (a known flight, or a window of 0), the notes shall give a Wilson 95 percent interval for that X of N, phrased as a limit of N days ("with N days, the true share could plausibly be a to b percent"). For an unknown flight with a window wider than 0, the notes shall say the share rests on N days and shall not give an interval, because the share is an average of daily shares and not a count of days.
3. The notes shall say why the range is over days and the scenarios are assumptions.
4. The notes shall list what moves the answer most: capacity (booths, seconds per passenger) and how full the flights are, with the same ratio (design D1).
5. The notes shall not use the "fewer counters" wording or the "bad day with fewer counters" line.
6. The notes shall give the first calibration step: timing a few waits in the peak hour (R8).
7. The notes shall state how much capacity the slow scenario removes, computed from the settings: `1 - secondsPerPassenger.mid / secondsPerPassenger.slow` as a whole percent (12 percent for 75 and 85 s), so that "fewer passengers an hour" has a number. They shall also say that this scenario can raise a verdict from skip to consider and never to book (R4.6).
8. The notes shall say plainly that "book" is rare under the current assumptions, and why: book needs the usual wait to be at least the margin over the max wait, and under the assumed capacity the model's highest median wait is 39.5 min on an ordinary day, so on an ordinary day the page never says book at a 45 or 60 min max wait, and at 30 min only on a holiday date (30 + 10 is above 39.5). The notes shall say that this rests on the capacity assumption, which has no measured peak wait behind it (R8), and that travel sources describe longer queues. The 39.5 min and the margin shall be computed from the model and settings, not typed into the text, and the text shall list the max waits (`toleranceOptionsMin`) for which `max wait + margin` is at or above that peak.
9. The notes' answer about the range and the "wait" tile's help text shall say, in one plain sentence: "The range is a prediction interval: the span in which a traveler's own day is likely to fall (the middle 80 percent of the N days, under the assumed capacity), and not an uncertainty about the average." N is computed: the days in the data in the notes, the usable days at the hall minute in the tile.
10. The notes shall name the statistical methods behind every figure in plain words: one modeled wait curve per day; the median and the 10th to 90th percentile across usable days (linear interpolation), read as a prediction interval that assumes the next day is like the past ones, with days equally weighted and treated as independent; the share over the max wait (share of days, or the mean of daily shares of minutes); the Wilson 95 percent interval where the card gives a count of days; the median overrun; the mean and 10th and 90th percentiles of the passengers chart; and that the scenarios are reruns kept out of the range. There is no fitted model.

### R8 — Calibration log (P2, not built; the first thing to revisit)

Recorded so the next step is clear. It is the first thing to revisit, before any change to the verdict settings: on an ordinary day the page never says book at a 45 or 60 min max wait because the modeled median wait peaks at 39.5 min (design, Risks), and no measured peak wait stands behind that figure. `bookShare` shall not be lowered to get more books. Timing a few real waits in the busiest hour is the first calibration task. Each record: date, local time of reaching the queue, passport type, where the timing started and stopped, minutes waited. A handful of records at the peak fixes capacity better than any other number, because capacity sets the peak (design D1). Later calibration fits capacity (max booths over seconds per passenger) and the base, not three separate parameters. Nothing here is built by this spec.

### R9 — Settings (P0)

1. `airports/<code>/airport.json` shall hold `model.minFlightDays` (integer, at least 1; SGN 10) and `model.verdict` with `bookShare`, `considerShare` (numbers; 0 < `considerShare` < `bookShare` ≤ 1) and `marginMin` (number, greater than 0; SGN 10).
2. `python3 pipeline/airports.py check` shall fail with a message naming the field when any of them is missing or out of range.
3. The README's `airport.json` field table shall document all of them.
4. `model.verdict` and `model.minFlightDays` shall reach the page through the existing `public()` copy of `model` (no change to `clean.py`).

### R10 — Rolling data (P0)

1. WHEN a day is added or the oldest days leave `site/data/<code>.js`, the page shall show the new figures with no code change.
2. WHEN fewer than 10 days are in the file, the card shall still render and shall show N, and the method notes shall say the figures rest on that few days.
3. A flight's landings counted for `minFlightDays` shall be only those in the file.

### R11 — Backward compatibility (P0)

1. The inputs (flight number, date, time, max wait, early/late), the hash format, the flights table, the map and the "all data" section shall keep working as they do.
2. `window.ASHA_MODEL` shall keep `buildModel`, `evaluate`, `queueWait`, `rawArrivals`, `parseTypedTime`. `verdict` leaves with R4.5.

### Cross-cutting

- **Dependencies:** none added. Python standard library for the pipeline, plain JS on the site, no stats library.
- **Width:** 390 px to 1,920 px with no horizontal page scroll. The card's scenario lines wrap.
- **Accessibility:** the verdict is conveyed by its word and by the count, never by color alone. The chart's `<desc>` states the median, the band at the peak and the day count.
- **Performance:** a landing-time change shall recompute the card in under 50 ms on a mid phone. Pre-sorting per-minute values once per model (1,440 minutes by up to 90 days) is allowed.
- **Privacy:** no new data leaves the page.

### End-to-end scenarios

1. Given no flight chosen and landing at 16:00 with max wait 45 and early/late 30, when the page loads, then the card shows the median and 10th to 90th percentile at 16:08+walk, "Landing between 15:30 and 16:30, the wait ran over 45 min about p% of the time over the last 43 days", a verdict word, and two scenario lines in the same form.
2. Given a flight with 30 landings in the data, when it is chosen, then the figures use only those days, the card reads "On X of the last N days, passengers on <flight> waited over 45 min", and the early/late choice no longer changes them.
3. Given a flight with 4 landings, when it is chosen, then the card says it has 4 landings, fewer than 10, and shows the estimate for its usual time.
4. Given landing at a time where the mid-setting p is under 0.3 and the slow p is 0.5 or more, when the page loads, then the verdict reads "Worth considering" and the line under it gives both numbers (R4.7).
5. Given the oldest 7 days are removed from the data file, when the page loads, then N falls by 7 and no console error appears.
6. Given a landing time and max wait where pBook is at least 0.5 (at SGN: a holiday date, max wait 30, landing around 18:30), when the page loads, then the verdict reads "Book fast track", the main line names `max wait + 10` and the share over it, and the line below gives the typical overrun. Given the same max wait at a time where p is 0.5 or more but pBook is under 0.5, the verdict reads "Worth considering".
7. Given an ordinary date and a max wait of 45, when any landing time is chosen with no flight, then the verdict is never "Book fast track", and the method notes say why.
