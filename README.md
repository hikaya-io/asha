# asha

Helping you navigate flight arrivals.

asha estimates how crowded immigration is at an airport from each day's flight arrivals. You enter a landing time, and the page shows the likely queue, a route map of the inbound flights and a flight-number search. It is a model with stated assumptions, not official data. Tan Son Nhat in Ho Chi Minh City (SGN) is the only airport so far.

## The data

1. Every UTC day, adsb.lol publishes an archive of flight positions. The pipeline reads it and keeps the flights that land at each airport in `airports/`.
2. It looks up each callsign's route and aircraft type in vradarserver standing-data and classifies each arrival as international, domestic, cargo or other.
3. It estimates seats from the airline and aircraft type and adds the rows to that airport's `combined.csv`, which holds every day.
4. `clean.py` fixes known problems (freighters, duplicates, seat counts), finds gaps in coverage and writes the airport's data file with the last 90 days.
5. The site shows one airport at a time. It turns international seats into passengers per minute and runs a simple queue model on them.

The origin airports' coordinates and the airlines' ICAO-to-IATA codes also go into the data file, for the flight-number search (callsign VJC821 is flight VJ821) and the route map.

Each airport's assumptions are in `airports/<code>/airport.json`, under `model`. Their sources are in `REFERENCE.md` and `airports/<code>/research.md`.

## The queue model

The "Methodology" section of the page gives a plain-language version of this. All values come from the airport's `model` settings; SGN's are shown.

1. **Passengers.** Each international arrival's seats are multiplied by a load factor (`loadFactor`: 0.82 ordinary, 0.90 holiday). Seats come from the airline and aircraft type tables in `seats`.
2. **Arrival at the hall.** Touchdown is the last recorded position plus 3 minutes. Passengers reach immigration `taxiWalkMin` minutes later (15 narrow body, 20 wide body, by each flight's own type). A chosen flight uses its own type. Otherwise the walk is the average weighted by the passengers of wide and narrow flights landing near the chosen time. Passengers are spread evenly over `deplaneSpreadMin` (15) minutes, which gives passengers per minute.
3. **Queue.** Booths follow the line. Every 15 minutes the model opens enough booths to keep up with the next hour's expected arrivals (the average day) and clear the people already waiting within `booths.clearLineMin` (30) minutes, between `booths.min` (6) and `booths.max` (30). Each booth clears 3600 / `booths.secondsPerPassenger` passengers an hour (65, 75 or 85 seconds for fast, middle and slow officers; the line uses the middle value). Passengers not cleared stay in the line, which carries across midnight. Wait = `baseMin` (10) + line / clearing rate.
4. **Holiday mode.** The landing date picks it, from `holidays`: fixed rules (`from`, `to` as MM-DD) and lunar rules (`daysBefore` and `daysAfter` around the lunar new year, so Tet moves each year). Traffic is the ordinary days times `holidayTrafficUplift` (1.1), with the holiday load factor and capacity times `holidayCapacityUplift` (1.15). The uplifts are assumptions until the data holds real holiday days.
5. **Waits across days.** The model runs the queue once for every day in the window and keeps each day's wait curve. The wait at a landing time is read across days at the minute passengers reach immigration, `taxiWalkMin` plus half of `deplaneSpreadMin` after landing. The likely wait is the median of the days with data at that minute, and the range is their 10th to 90th percentile. Gaps in coverage leave a day out at those minutes and for 60 minutes after; nothing is filled in. All days count the same, whatever the weekday. A chosen flight with at least `minFlightDays` (10) usable landings uses only the days it landed, at its own minute each day.
6. **Recommendation.** The page counts how often the wait ran over the user's max wait. For a landing time with an early/late window, each day scores the share of the minutes in the window that ran over, and the result is the mean over days. For a flight, or a window of 0, it is the share of days. The verdict is book when that share is at `verdict.bookShare` (40 percent) or more, consider at `considerShare` (20 percent) or more, otherwise skip. The card shows the share and the typical overrun, in minutes, on the days that ran over.
7. **Scenarios.** The slow and fast officer speeds rerun the same queue. They are assumptions about capacity and never change the range or the verdict. When the slow scenario would reach `bookShare` and the verdict is not book, the card warns that the answer depends on how fast immigration works.

Under the current capacity assumption the share over 45 minutes never passes 28 percent on an ordinary day, so the page does not say book at a 45 or 60 minute max wait on an ordinary day. Timing real waits in the peak hour is the first thing to revisit. The design is in `specs/wait-stats/`.

The page reads whatever days the data file holds, up to the last 90. While the window is short, the Methodology text says how many days it holds and that one unusual day moves the result.

## Limits and caveats

- The source does not cover every flight. Some hours have almost no arrivals in it. The pipeline flags any daytime stretch of 90 minutes or more without an arrival as a gap, and the model leaves that day out at those times instead of filling it in. Known case at SGN: 2026-12-08, about 15:20 to 19:30 local.
- Records often end on final approach around 1,000 to 1,500 ft. A landing counts when a descending flight path ends low within 14 km of the airport (or at 1,200 ft or lower within 20 km).
- Touchdown time is the last recorded position plus 3 minutes. Seats are estimates by aircraft type and airline, not real passenger counts. Some freighters and charter flights can be misclassified.
- An archive day runs from 00:00 to 24:00 UTC, so in local time it starts and ends at an offset. At SGN that is 07:00 to 07:00.
- The model treats all passport lanes as one queue. It does not know about staffing, e-gates or visa rules on the day.
- adsb.lol sometimes skips a day, which then stays missing.
- SGN's numbers will drop when Long Thanh opens, expected in January 2027, and international flights move there. The dates are not confirmed, and the averages will run across that change.

## Data and credits

Flight data: adsb.lol globe_history, under the Open Database License. Routes and aircraft types: vradarserver standing-data, under CC0. The generated data files are offered under the ODbL. The site lists these credits on its privacy page. See `ATTRIBUTION.md` for what each license requires and how this project meets it. The code is under the Apache License 2.0 (`LICENSE`). Copies must credit Hikaya, and the Hikaya and asha names and logos are not licensed (`NOTICE`).

Made by [Hikaya](https://hikaya.io).
