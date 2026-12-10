# Wait statistics: design

Implements `requirements.md` in this folder. Defers to the project note `~/Projects/brains/work/projects/asha.md` ("Wait statistics (decided 2026-12-09)") for the decision, to `README.md` for the `airport.json` field table, and to `pipeline/airports.py` for the settings checks.

## Overview

`buildModel()` already runs `queueWait()` for every day at three officer speeds and keeps one 1,440-minute wait array per day (`waits.low`, `.mid`, `.high`). The change reads those arrays across days instead of averaging them first.

- A pure function `distAt(model, hall)` gathers the usable days' `waits.mid` at a minute and returns the median, 10th and 90th percentiles and N.
- A pure function `countOver(model, speed, minutes, tol)` returns X, N and p for a list of (day, hall minute) pairs.
- Unknown flight: the pairs are every day crossed with the window. Known flight: the pairs are that flight's own landings.
- The old average, band, `risk` and `worst` are deleted.

Patterns mirrored: `valuesAt()` and `waitMasks` for gaps (unchanged), `quantile()` already in part 2 (moved into part 1 as a pure function, same interpolation), `flightIndex()` for per-callsign landings (extended to carry each landing's day).

## Evidence: capacity and demand are one lever

Throwaway Python port of `rawArrivals` and `queueWait` (session scratchpad, `wm.py` and `sens.py`), run on the 43 days of `data/sgn/arrivals_clean.csv` (the cleaned form of `combined.csv`, 12,920 international rows, the same rows as `site/data/sgn.js`). The port matches the page's `meanMid` to 0.000000 min at all 1,440 minutes.

Baseline at mid settings: peak median wait 39.5 min, mean of the day's median 21.1 min, 197 minutes of the day with at least 20 percent of days over 45 min, none with at least 50 percent. The busiest hour brings a median of 2,304 passengers against 1,440 an hour of capacity.

One setting changed at a time. Changes against the baseline. Rank is the larger end's |Δ min ≥ 20%| + |Δ min ≥ 50%|.

| Rank | Setting | Value | Peak median wait | Mean over day | Min ≥ 20% | Min ≥ 50% |
|---|---|---|---|---|---|---|
| 1 | booths.max | 20 | +506 min | +324 min | +1243 | +1440 |
| | | 40 | −9 min | −7 min | −197 | 0 |
| 2 | seconds per passenger (mid) | 65 | −8 min | −6 min | −197 | 0 |
| | | 85 | +52 min | +23 min | +672 | +728 |
| 3 | seats | −10% | −9 min | −5 min | −197 | 0 |
| | | +10% | +36 min | +15 min | +601 | +588 |
| 4 | ordinary load factor | 0.75 | −9 min | −5 min | −197 | 0 |
| | | 0.90 | +35 min | +14 min | +598 | +575 |
| 5 | baseMin | 5 | −5 min | −5 min | −163 | 0 |
| | | 15 | +5 min | +5 min | +230 | 0 |
| 6 | deplaneSpreadMin | 10 | +1 min | +1 min | +75 | 0 |
| | | 20 | −0.5 min | −0.7 min | −48 | 0 |
| 7 | clearLineMin | 20 | 0 | −0.6 min | 0 | 0 |
| | | 45 | +3 min | +1 min | +13 | 0 |
| 8 | taxiWalkMin (both) | −5 | 0 | 0 | +4 | 0 |
| | | +5 | 0 | −0.1 min | −1 | 0 |

Capacity cut, `booths.max` alone: 34 gives a peak median of 31 min, 30 gives 40, 28 gives 63, 26 gives 105, 24 gives 165, 22 gives 269.

A 10 percent lower capacity (max 27 booths, or 83.3 s per passenger; both give the same result to the decimal) moves the peak median from 39.5 to 79.4 min. The 10th to 90th percentile at the baseline peak minute (19:19) is 15.8 to 59.6 min, 43.8 min wide. The 10 percent cut raises the median by 39.9 min, which lands above the top of that range. The widest 10th to 90th spread anywhere in the day is 48.4 min.

**What it means.** The queue is a fluid queue: when arrivals exceed capacity the line grows, otherwise it drains. Booths times 3600 over seconds per passenger is the capacity. Seats times load factor is the number of arriving passengers. A change in any of the four moves the same ratio, passengers an hour over capacity, and nothing else matters to the line. A 10 percent change in the ratio matters more than the day-to-day variation, because the busiest hour sits above capacity. Taxi walk, clear-line minutes and deplane spread move the result by minutes at most.

## Key decisions

| Id | Decision | Why | Rejected | Req |
|---|---|---|---|---|
| D1 | One capacity scenario (slow 85 s, fast 65 s) labeled "fewer passengers an hour than assumed, or flights are fuller". No separate booths or load-factor scenario. | The table: booths.max, seconds per passenger, seats and load factor move one ratio. Max 27 and 83.3 s give identical output. A second scenario would show the same shift twice. Andrew agreed. | A booths scenario (max 26); a load-factor scenario | R5 |
| D2 | Hall minute = `t + walk + round(deplaneSpreadMin / 2)` | A passenger is on average in the middle of the deplaning spread. Round half up: 8 at 15. | A seat position control (more UI, no data to calibrate it) | R1 |
| D3 | Median and 10th to 90th percentile of `waits.mid` over usable days, pooled | Variation across real days only. About 6 days per weekday is too few. | Per weekday; bands from officer speed; bootstrap | R2 |
| D4 | Known flight: that flight's days only, at its own minute each day | Same-day delays stay together. A flight is not counted at a time it did not land. | Using the usual time on every day | R3 |
| D5 | Below `minFlightDays` (10, confirmed) fall back to the unknown-flight estimate and say so | With fewer than about 10 landings X of N is too coarse. Landing-count cutoffs: see the table below. | Showing X of 3 | R3.4 |
| D6 | **Superseded by D12.** Verdict from p with two cutoffs in `airport.json` (0.5 and 0.2). | Thresholds are data about the airport, not code. That part stands. The rule itself did not: a median of 31 min against a 30 min max gave p near 0.5 and the verdict book. | Fixed thresholds in `app.js` | R4, R9 |
| D12 | **Superseded by D13.** The verdict uses a margin. Book: the share over `max wait + marginMin` is at least `bookShare`. Consider: the share over the max wait is at least `considerShare`, or D11. Skip otherwise. SGN: `bookShare` 0.5, `considerShare` 0.3, `marginMin` 10 (confirmed). The card shows the share that decided, and the typical overrun in minutes among the days that ran over. | The old rule counted how often, not how much, and had no margin, so a toss-up about a minute over the max wait read "book". With the margin, book needs a usual wait at least 10 min over the max wait (for a known flight or a window of 0, pBook ≥ 0.5 is the same as the median being above max wait + margin, apart from ties). 10 is a round number picked to be big enough to be worth paying for. It is not model error, which is not estimated here. Capacity uncertainty stays with D11. See the evidence below. | Margin 5 (still books 297 holiday minutes at max 30, many close calls); margin 15 (books nothing anywhere); considerShare 0.2 (about 80 more consider minutes at max 30, no change at 45 and 60); lowering `bookShare` to get more books (the missing books come from capacity, not from the cutoff, see Risks) | R4, R5, R9 |
| D13 | (2026-12-10) One share, two cutoffs, no margin. Book when p (the share over the max wait) is at least `bookShare` 0.4; consider at `considerShare` 0.2 or more; skip below. The scenarios never change the verdict (D11 withdrawn). | Under D12 plus D11 the rule was lopsided: book needed the usual wait 10 min over the max wait, which no ordinary day reaches (the highest median is 39.5), while D11 turned unmeasured guesses into consider. At 40 percent, book already needs the wait over the max wait on most of the bad days, so the margin is no longer needed against near misses. Counts below. | Keeping the margin; book 0.5 and consider 0.25 (book at 30 only 40 of 288 times on an ordinary day); book 0.35 | R4, R5, R7.8, R9 |
| D7 | The card shows the number the verdict uses. Unknown flight with a window: p as "about p% of the time over the last N days". Known flight or window 0: X of N, which equals p. | A different number on the card than the one deciding the verdict would mislead. With a window, p is an average of daily shares, so no day count equals it. | X as days with any minute over; X as days with a share of 50% or more | R4.1, R4.4 |
| D8 | Masked minutes are skipped per day, not filled | Same rule as `valuesAt()`: missing data is left out, never filled | Filling from the mean | R2, R4 |
| D9 | Wilson 95% interval only in the method notes, and only where the card shows X of N | It is the interval for a count of days. For an average of daily shares it does not apply, so the note says the share rests on N days. No bootstrap. | A bootstrap; an interval on the card; Wilson on p with N days | R7 |
| D11 | **Withdrawn 2026-12-10.** Was: the verdict is at least consider when the slow scenario's p is at least `bookShare`. Now the verdict comes from the mid-setting shares alone (D12), and when the slow p reaches `bookShare` and the verdict is not book, the card warns that the answer depends on immigration speed and gives the slow count (R4.7). | The rule let an unmeasured assumption set the verdict: at max wait 45 it made 511 of the 716 consider minutes (table below), for example "consider" on a 28 min likely wait with 19% over 45 min. Capacity is still the biggest unknown (D1), so the card says so in words instead. | Keeping D11; letting the slow scenario make book | R4.6, R4.7, R5.3 |
| D10 | Settings validation in `airports.py check` | Same place as the other airport checks | JS-side defaults | R9 |

### Cutoffs, evidence (D6, superseded by D12)

This table is kept as history. It compares the old average-based rule with the first count rule.

Buffer ±30, walk by the flight mix, every landing minute of the day (1,440), hall minute with the half spread. "Old" is `verdict(est, risk, worst, tol)` as it stands in `app.js`.

| Max wait | Old rule | New: bookShare 0.5, consider 0.2 | New: bookShare 0.4, consider 0.2 |
|---|---|---|---|
| 30 | book 392, consider 1048, skip 0 | book 200, consider 571, skip 669 | book 485, consider 286, skip 669 |
| 45 | book 0, consider 1325, skip 115 | book 0, consider 205, skip 1235 | book 0, consider 205, skip 1235 |
| 60 | book 0, consider 1076, skip 364 | book 0, consider 0, skip 1440 | book 0, consider 0, skip 1440 |

Minutes that change verdict, old to new: at 30, 867 (0.5) or 798 (0.4); at 45, 1,120; at 60, 1,076. At 45 and 60 every change is consider to skip. At 30 with 0.5: 669 consider to skip, 195 book to consider, 3 consider to book. With 0.4: 669 consider to skip, 18 book to consider, 111 consider to book.

Reading: the old rule's "worst day with slow officers" made "consider" cover most of the day. The count rule reaches "book" only at a 30 min max wait, and the two bookShare values differ only there. Andrew chose 0.5 and 0.2.

### One-share rule, evidence (D13)

Basis: the TypeScript model (`evaluate`) on the 43 days in `site/public/data/sgn.json`, landing times every 5 minutes (288), early/late window 30, unknown flight. Every cell is skip / consider / book.

| Case | D12 with D11 withdrawn | D13: book 0.4, consider 0.2 | Book 0.5, consider 0.25 |
|---|---|---|---|
| Max 30, ordinary | 171 / 117 / 0 | 133 / 59 / 96 | 151 / 97 / 40 |
| Max 45, ordinary | 288 / 0 / 0 | 247 / 41 / 0 | 280 / 8 / 0 |
| Max 60, ordinary | 288 / 0 / 0 | 288 / 0 / 0 | 288 / 0 / 0 |
| Max 30, holiday | 135 / 141 / 12 | 111 / 54 / 123 | 122 / 65 / 101 |
| Max 45, holiday | 224 / 64 / 0 | 177 / 98 / 13 | 194 / 94 / 0 |
| Max 60, holiday | 288 / 0 / 0 | 279 / 9 / 0 | 288 / 0 / 0 |

On an ordinary day the share over 45 min never passes 28 percent at any landing time, so no cutoff gives book there. That comes from the assumed capacity (75 s a passenger), not the rule.

### Margin rule, evidence (D12, superseded by D13)

Basis: the page's own model code, run on the 43 days in `site/data/sgn.js` (a node script that loads part 1 of `app.js`; scratch only, `/tmp/asha-stab/run.js`). Buffer ±30, walk by the flight mix, all 1,440 landing minutes, bookShare 0.5. "Old" is the first count rule (book at p ≥ 0.5 with no margin, consider at p ≥ 0.2) with D11. Every cell is minutes of book / consider / skip. In the new rows book uses pBook; consider and D11 use the unmargined p and slow p.

Ordinary day. At max wait 45 and 60 every margin gives the same counts as the old rule.

| Rule | Max 30 | Max 45 | Max 60 |
|---|---|---|---|
| Old | 200 / 669 / 571 | 0 / 716 / 724 | 0 / 507 / 933 |
| Margin 5, 10 or 15; consider 0.2 | 0 / 869 / 571 | 0 / 716 / 724 | 0 / 507 / 933 |
| Margin 5, 10 or 15; consider 0.3 | 0 / 788 / 652 | 0 / 716 / 724 | 0 / 507 / 933 |

Holiday date (`model.holiday`). At max wait 45 and 60 every margin gives the same counts as the old rule, with consider 0.2 or 0.3.

| Rule | Max 30 | Max 45 | Max 60 |
|---|---|---|---|
| Old | 511 / 414 / 515 | 0 / 768 / 672 | 0 / 679 / 761 |
| Margin 5; consider 0.2 or 0.3 | 297 / 628 / 515 or 297 / 598 / 545 | 0 / 768 / 672 | 0 / 679 / 761 |
| Margin 10; consider 0.2 or 0.3 | 58 / 867 / 515 or 58 / 837 / 545 | 0 / 768 / 672 | 0 / 679 / 761 |
| Margin 15; consider 0.2 or 0.3 | 0 / 925 / 515 or 0 / 895 / 545 | 0 / 768 / 672 | 0 / 679 / 761 |

Reading:

- The old rule's 200 ordinary-day books at max 30 are the only ordinary-day books. The highest median wait is 39.5 min, so all of them are within 10 min of the max wait. Any margin from 5 up removes them.
- At 45 and 60 min nothing books under any margin, the old rule included. The margin therefore rests on one case, the holiday date at max 30, which uses the assumed holiday uplifts (traffic +10%, load factor 0.9, booths +15%).
- On an ordinary day margin 10 gives no book at 30 either (the highest median wait, 39.5, is below 30 + 10). Book at 30 min happens only on a holiday date.
- Margin 10 keeps 58 holiday minutes as book (a usual wait of 40 min or more against a 30 min max).
- considerShare only matters at max 30. At 45 and 60, consider comes from D11.
- Flip test: the minutes that change book to skip directly when the landing time moves ±5 min, or the max wait moves ±5 min, are 0 for every rule above, the old one included, on both the ordinary and the holiday model. The test passes for all rules, so it does not tell them apart. The counts above are the evidence, not the flips.

### D11, evidence (withdrawn rule, kept as history)

Same basis as the cutoffs table (buffer ±30, walk by the flight mix, 1,440 landing minutes, bookShare 0.5, considerShare 0.2, no margin). D12 sets considerShare to 0.3 and adds the margin. D11 itself, its test (slow p ≥ bookShare) and the counts of skip raised to consider at 45 and 60 do not change (see the D12 tables). "Slow p" is p computed from `waits.low` (85 s).

| Max wait | Without D11 (book / consider / skip) | With D11 (book / consider / skip) | Skip to consider | Minutes with slow p ≥ 0.5 |
|---|---|---|---|---|
| 30 | 200 / 571 / 669 | 200 / 669 / 571 | 98 | 788 |
| 45 | 0 / 205 / 1,235 | 0 / 716 / 724 | 511 | 716 |
| 60 | 0 / 0 / 1,440 | 0 / 507 / 933 | 507 | 507 |

The slow scenario is 12 percent less capacity (75 to 85 s: 1 − 75/85 = 11.8%). At 45 and 60 min most of "consider" comes from D11. The rule changes no "book", median, range or band.

### minFlightDays, evidence (D5)

272 international callsigns in the 43 days. Share of international passengers (seats) they carry:

| Landings below | Callsigns | Share of passengers |
|---|---|---|
| 5 | 68 (25%) | 1.8% |
| 10 | 91 (33%) | 4.2% |
| 20 | 122 (45%) | 13.0% |

Andrew chose 10. It sends a third of the callsigns, 4.2 percent of passengers, to the unknown-flight estimate. At 20, 13 percent of passengers lose their own-flight figure.

## Architecture

```mermaid
flowchart LR
  D[site/data/code.js days, flights, gaps] --> B[buildModel]
  B --> W[waits.low / mid / high per day]
  B --> M[waitMasks]
  W --> Q[distAt: median, p10, p90, N]
  M --> Q
  W --> C[countOver: X, N, p]
  F[flightIndex: landings with day] --> C
  S[airport.json model.verdict, minFlightDays] --> V[verdictFrom p]
  C --> V
  Q --> E[evaluate] --> P[card, tile, chart, method notes]
  V --> E
```

## Data model

`airport.json` `model` gains:

```json
"minFlightDays": 10,
"verdict": { "bookShare": 0.5, "considerShare": 0.3, "marginMin": 10 }
```

`model.scenarios` is not added: the scenarios are the existing `booths.secondsPerPassenger.fast` and `.slow` (D1).

`flightIndex()` landings gain the day index. Today `e.landings` holds `{ day, min }` with the day's date string; `countOver` looks the day up in `model.days` once into a `Map`.

## Components and interfaces

### `site/app.js`, part 1

```js
quantile(list, p)                          // moved from part 2; linear interpolation, position (n-1)*p
hallMin(t, walk, cfg)                      // wrap(t + walk + Math.round(cfg.deplaneSpreadMin / 2))
usableAt(model, m)                         // day indexes with waitMasks[i][m] false; [] when none
distAt(model, m, speed)                    // { n, median, p10, p90 } over usableAt; all days when none usable, with n = 0 flagged
countUnknown(model, speed, t, walk, buf, tol)   // { n, p, x, over } per R4.1; x is set only when buf is 0; over is the median overrun in min among the over (day, minute) pairs, null when none (R4.8)
countKnown(model, speed, entry, tol, cfg)       // { x, n, p, over } per R4.2, entry from flightIndex()
verdictFrom(p, cfg)                        // 'book' | 'consider' | 'skip' from cfg.verdict (D13). evaluate() adds capacityWarning: verdict not book and slow p ≥ bookShare (R4.7)
wilson(x, n)                               // { lo, hi }, z = 1.96
evaluate(model, cfg, st)                   // returns { walk, hall, dist, count, scenarios: {slow, fast}, fallback, verdict, ... }
```

`buildModel()` keeps `waits`, `waitMasks`, `masks`, `meanArr`, `meanOpen`, `meanMid` (still needed by the "hour before", "busier times" tiles and the chart's open-booth readout). It drops `bandLow`, `bandHigh`, `avgLow`, `avgHigh`. It adds per-minute percentile arrays `p10Mid`, `p50Mid`, `p90Mid` (and N) computed once per model for the chart: 1,440 minutes by up to 90 days.

`evaluate()` for a known flight: if `entry.landings` usable count is at least `cfg.minFlightDays`, `dist` and `count` use `countKnown`; otherwise it falls back to the unknown-flight path at `entry.usual` with the flight's own walk and sets `fallback = { landings }`.

### `site/app.js`, part 2

- `renderCard`: median, range, N; the main line (R4.4); the scenario lines; the capacity warning directly under the verdict word when `capacityWarning` is true (R4.7); the fallback line. Drops the `risk`, `worst` lines.
- `renderTiles`: the "wait" tile shows the median and "10th to 90th: a to b". The help text names days, not officers.
- `chart2`: band from `p10Mid`/`p90Mid`, line from `p50Mid`; summary and readout per R6.
- `renderHow`: the notes of R7. The old step "Give a recommendation" and the "fewer counters" wording are replaced by the count rule and the scenario note. The "Booths and officer speed are assumptions" note becomes the capacity note.
- `index.html`: the chart legend "range, fast to slow officers" becomes "middle 80 percent of days"; the chart text that names fast and slow officers is updated.

### `pipeline/airports.py`

`check()` gains, after the required keys:

```python
mv = a['model'].get('verdict'); n = a['model'].get('minFlightDays')
# minFlightDays: integer >= 1. verdict: bookShare and considerShare numbers with 0 < considerShare < bookShare <= 1; marginMin a number > 0.
```

### `README.md`

Rows in the `airport.json` field table: `model.minFlightDays`, `model.verdict.bookShare`, `.considerShare` and `.marginMin`.

## Error handling

| Condition | Handling | User-facing | Req |
|---|---|---|---|
| `model.verdict` or `minFlightDays` missing in the file the page loads | `airports.py check` fails the workflow before publish | None (build fails) | R9.2 |
| No usable day at the hall minute | Use all days, n flagged | Card line: "No data for this time on any day; this uses all days." | R2.5 |
| Flight with fewer than `minFlightDays` landings | Unknown-flight path | Card line with its landing count | R3.4 |
| A day with no unmasked minute in the window | Day not counted | N shows the days counted | R4.1 |
| Typed flight not found | Unchanged | Unchanged | R11.1 |

## Correctness properties

P1. For every minute of the day, the median is at least the 10th percentile and at most the 90th. Validates: R2.2.
P2. For every unknown-flight window, 0 ≤ p ≤ 1 and N is at most the number of days in the file, and p is the mean of the daily shares. WHERE the window is 0, X is an integer from 0 to N and p = X / N. Validates: R4.1, R4.4.
P3. For every callsign, N is at most its number of landings, and X ≤ N. Validates: R3.2, R4.2.
P4. Removing the oldest k days from the data changes N by at most k and nothing else in the page's behavior. Validates: R10.1.
P5. Scenario counts use the same days and minutes as the base count. Validates: R5.1.
P6a. For every landing minute, the verdict does not depend on the slow or fast counts, and the warning shows exactly where the verdict is not book and slow p ≥ bookShare. Validates: R4.6, R4.7.
P6. Changing a callsign, an airport code or a date in the data does not change the code path taken. Validates: R2.6, R3.6.

## Testing strategy

Asha has no test suite and this spec adds none. The checks are in `tasks.md`: `airports.py check`, a Python cross-check over all minutes and all callsigns diffed against values exported from the page, the same with the oldest 7 days removed, and the page at 1,440 and 390 px.

## Risks

| Risk | Mitigation |
|---|---|
| The answer depends on capacity more than on the days (table above) | The scenario line and the first method note say so; calibration step R8 |
| The line at the end of one day carries into the next, but the model runs each day alone | Unchanged from today; the first cycle is a warm-up |
| 43 days is one winter season; a rare event is not in it | Method note states N; seasons and events are the dated-events spec |
| p changes in steps when N is small | The card shows X of N, so the step size is visible |
| **On an ordinary day the page never says book at a 45 or 60 min max wait, nor at 30 min (30 + 10 is above 39.5).** The model's highest median wait is 39.5 min. The figure follows from the capacity assumption (30 booths, 75 s each), which has no measured peak wait behind it, and travel sources describe much longer queues. If the real peak is longer, the assumed capacity is wrong, not the verdict rule | The method notes say plainly that book is rare and why (R7.8). Calibration (R8) is the first thing to revisit. `bookShare` is not lowered to get more books; that would book on coin flips again |
| The margin (10) rests on one case, the holiday date at max wait 30, which depends on assumed holiday uplifts | The D12 tables show it; revisit with calibration |
| A flip test between book and skip cannot tell rules apart here, because book is rare and never sits next to skip | Counts of book, consider and skip are the evidence (D12) |

## Open questions

- None for Andrew at this stage. D12 (0.5, 0.3 and a margin of 10), D5 (10) and D7 are confirmed.
