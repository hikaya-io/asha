# Wait statistics: tasks

Build order: settings and validation first, then the pure model functions, then the page, then the cross-checks. Reuses `buildModel()`, `waitMasks`, `valuesAt()`, `flightIndex()` and the existing part 2 renderers. No new files in `site/`, no new dependencies. Andrew approved this spec, including D11 (recorded in design.md).

Only the person running the plan ticks the boxes, after the task's Check passes.
Note (2026-12-09): `site/` is now a Next.js app in TypeScript. The model functions named below live in `site/src/lib/model/`; `site/app.js` is gone (the old copy is in `site/legacy/` until it moves out).

### Phase 1 — Settings (R9)

- [x] 1. Add `model.minFlightDays` (10) and `model.verdict` (`bookShare`, `considerShare`) to `airports/sgn/airport.json`.
  - Requirements: R9.1
  - Files: `airports/sgn/airport.json`
  - Check: `python3 -c "import json;print(json.load(open('airports/sgn/airport.json'))['model']['verdict'])"` prints both cutoffs.
- [x] 2. Validate both in `pipeline/airports.py check`.
  - Requirements: R9.2
  - Files: `pipeline/airports.py`
  - Check: `python3 pipeline/airports.py check` passes. With `considerShare` set above `bookShare`, or `minFlightDays` 0, or either key removed, it fails and the message names the field. Restore the file after.
- [x] 3. Document both in the README field table.
  - Requirements: R9.3
  - Files: `README.md`
  - Check: the table has the three fields, with type, range and the SGN value.
- [x] 3a. Get the new settings into `site/data/sgn.js`. Run `ASHA_SITE_JS=<temp file> python3 pipeline/clean.py sgn`, which reads `data/sgn/combined.csv` and fetches nothing, and diff the temp file against `site/data/sgn.js`. If the only difference is the `ASHA_AIRPORT` settings line, carry that line over by hand. The `generated` and `updated` stamps will differ: report them and leave them in the file as they are, without stopping. If anything else differs, stop and tell Andrew before touching the file.
  - Requirements: R9.4
  - Files: `site/data/sgn.js`
  - Check: `grep -c minFlightDays site/data/sgn.js` is 1, and `diff` of the temp file against `site/data/sgn.js` shows no other change.

### Checkpoint — `airports.py check` passes; ask Andrew if questions arise.

### Phase 2 — Model (R1, R2, R3, R4, R5)

- [x] 4. Move `quantile()` into part 1. Add `hallMin`, `usableAt`, `distAt`, `wilson`.
  - Requirements: R1.1, R2.1 to R2.3, R2.5, R7.2
  - Files: `site/app.js`
  - Check: in a node harness that loads `app.js`, P1 holds for all 1,440 minutes.
- [x] 5. Add `countUnknown`, `countKnown`, `verdictFrom` (with D11); extend `flightIndex()` landings if the day index is needed. `countUnknown` returns p and N, and X only for a window of 0.
  - Requirements: R3.1 to R3.4, R4.1 to R4.3, R4.6, R5.1
  - Files: `site/app.js`
  - Check: P2, P3, P5 and P6a hold in the harness for every minute and every callsign.
- [x] 6. Rewrite `evaluate()` to return `dist`, `count`, `scenarios`, `fallback`, `verdict` with the new hall minute. Remove `risk`, `worst`, `bandLow`, `bandHigh`, `avgLow`, `avgHigh` and the old `verdict()` once grep shows no use.
  - Requirements: R1, R4.5, R11.2
  - Files: `site/app.js`
  - Check: `grep -n "risk\|worst\|avgLow\|avgHigh\|bandLow\|bandHigh" site/app.js` finds nothing. `window.ASHA_MODEL` still lists `buildModel`, `evaluate`, `queueWait`, `rawArrivals`, `parseTypedTime`.

### Phase 3 — Page (R1, R3.5, R4.4, R5, R6, R7)

- [x] 7. Card: median, range, N, the main line in the form of R4.4, scenario lines in the same form with the labels of R5.2, the fallback line, the line that early/late does not change a known flight.
  - Requirements: R3.4, R3.5, R4.4, R4.7, R5.2, R5.3, R5.5
  - Files: `site/app.js`
  - Check: at `index.html?a=sgn` the cases of the end-to-end scenarios read as written. Include one landing time where D11 decides the verdict (mid p under 0.2, slow p at least 0.5; at max wait 45 and early/late 30 these are among the 511 minutes in the D11 table) and confirm the line of R4.7 is visible directly under the verdict word, and absent at a time where the verdict is consider by R4.3.
- [x] 8. "Wait" tile, "your time" text with the front-and-back note, chart 2 band, summary, readout, legend.
  - Requirements: R1.3, R1.4, R6
  - Files: `site/app.js`, `site/index.html`
  - Check: the band touches the 10th and 90th percentile values the readout prints at three sample minutes.
- [x] 9. Method notes: range statement first, the 12 percent capacity figure for the slow scenario and its effect on the verdict (R7.7), Wilson limit only where the card shows X of N (R7.2), scenarios as assumptions, capacity and fullness as one ratio, calibration step; drop "fewer counters".
  - Requirements: R7
  - Files: `site/app.js`
  - Check: `grep -n "fewer counters" site/app.js site/index.html` finds nothing. The numbers in the first note equal the slow-scenario peak median and the mid p90 at that peak.
- [x] 10. README: describe the new card, in the section that names the verdict rules, if one exists.
  - Requirements: R11
  - Files: `README.md`
  - Check: no sentence in the README still names officer speed as the range.

### Checkpoint — page loads with no console error; ask Andrew if questions arise.

### Phase 4 — Verification (R10, properties P1 to P6)

- [x] 11. Python cross-check over all data. For every minute: median, p10, p90 and X of N for an unknown flight. For every callsign: landings, usable days and X of N. A temporary debug export in `app.js` (removed afterwards) or the console gives the page's values. Diff within 1 min and the same X. List the callsigns that fall back, with counts.
  - Requirements: R2, R3, R4
  - Files: scratchpad only; `app.js` debug function removed
  - Check: zero mismatches; `grep -n "debug\|ASHA_DEBUG" site/app.js` finds nothing.
- [x] 12. Rolling data: repeat task 11 with the oldest 7 days removed.
  - Requirements: R10.1
  - Files: scratchpad only
  - Check: zero mismatches; N falls by up to 7 per minute.
- [x] 13. Visual check at 1,440 and 390 px for no flight, a frequent flight and a flight below `minFlightDays`.
  - Requirements: R4.4, R5, R6, R7, cross-cutting width
  - Files: none
  - Check: no horizontal scroll, no console error, text as in the end-to-end scenarios.
### Phase 5 — Margin rule (D12; R4.3, R4.4, R4.8, R5.5, R7.8, R9)
Added after the first build. Tasks 1 to 13 above were checked against the first count rule; the rule, settings, card and notes change here.
- [x] 15. Settings: `model.verdict.considerShare` 0.3, add `marginMin` 10 in `airports/sgn/airport.json`; `airports.py check` requires `marginMin` to be a number above 0; the README field table documents it; carry the settings line into `site/data/sgn.js` as in task 3a.
  - Requirements: R9.1 to R9.4
  - Files: `airports/sgn/airport.json`, `pipeline/airports.py`, `README.md`, `site/data/sgn.js`
  - Check: `python3 pipeline/airports.py check` passes; with `marginMin` 0, a string or removed it fails and names the field (restore after); `grep -c marginMin site/data/sgn.js` is 1.
- [x] 16. Model: `countUnknown` and `countKnown` also return the typical overrun; `verdictFrom(pBook, p, pSlow, cfg)`; `evaluate()` computes pBook at `tol + marginMin` and returns the count that decided.
  - Requirements: R4.3, R4.8
  - Files: `site/app.js`
  - Check: in a node harness, the verdict counts at max wait 30, 45 and 60 equal the D12 tables (ordinary and holiday, margin 10, consider 0.3).
- [x] 17. Card: the main line shows the share that decided (at `max wait + margin` for book), then the typical overrun line; scenario lines stay at the max wait.
  - Requirements: R4.4, R4.8, R5.5
  - Files: `site/app.js`
  - Check: end-to-end scenarios 6 and 7 read as written; a known flight shows X of N for the count that decided.
- [x] 18. Method notes: the recommendation step names the margin; add the plain statement that book is rare and why (R7.8), with the peak median and the margin computed.
  - Requirements: R7.8
  - Files: `site/app.js`
  - Check: the notes at max wait 45 on an ordinary date name 39.5 min and the margin of 10; no number is typed into the text.
- [x] 19. Re-run tasks 11 to 13 against the D12 build. Task 11: for 43 days, 17,280 unknown-flight rows (8 max wait and window cases on an ordinary date, 4 on a holiday date) and 1,088 flight rows (all 272 callsigns at max waits 30, 45 and 60, plus 30 on a holiday date) compared with an independent Python port: 328,320 and 18,852 comparisons, 0 mismatches; median, 10th and 90th percentile within 4e-14 min; X, N, pBook, overrun and verdict exact. Task 12: the same with the oldest 7 days removed (36 days): 0 mismatches. Task 13: no flight, a frequent flight (HVN608) and a flight below `minFlightDays` (HVN351, 9 landings), each on an ordinary date and the holiday date, at 390 and 1,440 px: no console error, no horizontal scroll in the final run.
  - Requirements: R2, R3, R4, R10.1, cross-cutting width
  - Files: scratchpad only
  - Check: as above.
- [x] 14. Stage only this task's changes by path. Done 2026-12-10: the files named in the first note are gone with the Next.js port, and every changed file is staged by path; the old patches in the scratchpad (`stage/my-*.patch`) are no longer needed.
  - Requirements: all
  - Files: the files changed above, `specs/wait-stats/*`
  - Check: `git status` shows each in the index; no other session's lines staged (use `git add -p` where a file also holds other work).

### Phase 6 — Close-out after the Next.js port (R4.8, R7.9, R11.2)
- [x] 20. `overrunLine()` in `site/src/components/asha/text.ts` returns nothing when p is under 1 percent.
  - Requirements: R4.8
  - Check: at 07:30, max wait 45, early/late 15 (p under 1%) the card has no overrun line; at 12:08, max wait 30, window 0 (13 of 43) it does.
- [x] 21. The range as a prediction interval, one sentence from `rangeSentence()` in the range answer of the notes and in the "wait" tile help, with N computed. Restore the R1.3 front-and-back note, the R6.3 band naming in the wait chart summary and readout, the R7.1 90th percentile at the peak and the R7.8 travel-sources clause after the copy edit of 2026-12-10.
  - Requirements: R1.3, R6.3, R7.1, R7.8, R7.9
  - Check: the page text at 16:00, max wait 45, early/late 30 has each of them.
- [x] 22. `window.ASHA_MODEL` set in `AshaApp.tsx` with `buildModel`, `evaluate`, `queueWait`, `rawArrivals`, `parseTypedTime`.
  - Requirements: R11.2
  - Check: `Object.keys(window.ASHA_MODEL)` on the built page lists the five.
- [x] 23. Cross-check of the TypeScript model against the Python port (`/tmp/asha-scratch/v2/xcheck2.py`): every minute at 8 max wait and window cases and all callsigns at 30, 45 and 60, verdict with the margin; 43 days (203,762 and 12,780 comparisons) and the oldest 7 removed (36 days): 0 mismatches.
  - Requirements: R2, R3, R4, R10.1
  - Check: as above.

### Phase 7 — Capacity check from public reports (R8, before any change to capacity)
- [x] 24. Collect first-hand SGN immigration wait reports and compare them with the model. Change no setting.
  - Requirements: R8
  - Files: `airports/sgn/research.md` (section 5, "Reported waits") only
  - Scope: reports from 2025-06 on, foreign-passport arrivals, each with a date, a time (landing or reaching the queue), minutes waited and a link. Sources: Reddit (r/VietNam, r/travel, r/solotravel), TripAdvisor forums, Google Maps reviews of SGN, travel news. Skip reports with no date or no time, and ones already in section 5. Note visa-on-arrival and e-gate use, and where the timing started and stopped.
  - Model to compare with (ordinary day, 43 days to 2026-12-08, highest median / 90th percentile in minutes by time of reaching immigration): 00–02 31/54, 02–04 32/40, 04–06 17/33, 06–08 23/41, 08–10 21/29, 10–12 26/38, 12–14 30/52, 14–16 36/62, 16–18 36/56, 18–20 40/61, 20–22 26/44, 22–24 35/61. Holiday peak at 18–20: 50/76.
  - Check: section 5 has a table with one row per report (date, time, passport, minutes, start and stop, link, quality) and the model's median and 90th percentile for the same 2-hour stretch; a closing line says whether reports at 18:00 to 22:00 run above the model's 90th percentile, and recommends keeping or changing capacity. Note the bias: people who waited long post more.

### Phase 8 — Withdraw D11 (Andrew, 2026-12-10)
- [x] 25. The slow scenario no longer raises skip to consider. The verdict comes from the mid-setting shares alone; where the slow p reaches `bookShare` and the verdict is not book, the card warns that the answer depends on immigration speed.
  - Requirements: R4.3, R4.6, R4.7, R5.3, R7.7
  - Files: `site/src/lib/model/waits.ts`, `evaluate.ts`, `types.ts`, `site/src/components/asha/ResultCard.tsx`, `Methodology.tsx`, `site/tests/model.test.ts`, `helpers.test.ts`
  - Check: typecheck, lint and tests pass; the golden cases that had `byScenario` now expect skip with `capacityWarning`.
- [x] 26. One-share verdict (D13): `bookShare` 0.4, `considerShare` 0.2, `marginMin` removed from `airport.json`, `site/public/data/sgn.json`, `airports.py check`, the model, the card and the method notes.
  - Requirements: R4.3, R4.4, R7.8, R9.1
  - Files: `airports/sgn/airport.json`, `site/public/data/sgn.json`, `pipeline/airports.py`, `README.md`, `site/src/types/airport.ts`, `site/src/lib/model/*`, `site/src/components/asha/ResultCard.tsx`, `text.ts`, `Methodology.tsx`, `site/tests/*.test.ts`
  - Check: `python3 pipeline/airports.py check` passes; typecheck, lint, tests and build pass; the counts in the D13 table; the card and notes read right at 390 px.
### Checkpoint — all checks pass; report to Andrew.

## Notes

- `app.js`, `styles.css`, `index.html`, `README.md`, `airport.json`, `clean.py` and `site/data/sgn.js` hold another session's uncommitted work. Build on it. Do not revert it. Staging those files needs hunk-level care.
- The first calibration step (R8) is a manual job for Andrew: time a few waits in the peak hour (about 19:00 to 20:00 at SGN, the hall minute of the median peak), noting passport type and where the timing started and stopped.
- Scratch files from step 1: `wm.py` (port), `sens.py`, `verdicts.py`, `cap10.py`, `check_port.py`, in `/tmp/asha-scratch/`. They are not part of the repo.
