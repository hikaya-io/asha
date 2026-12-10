# SGN arrivals: research for the queue model

Researched 2026-12-09. Confidence: high, medium or low. "Not found" means I searched and found nothing usable. Several pages (Klook, FlyerTalk, two Lao Dong articles) blocked fetching, so those facts come from search snippets only.

## Numbers for the model

| Input | Value | Confidence | Basis |
|---|---|---|---|
| Load factor, ordinary | 0.82 (range 0.78 to 0.87) | low | No SGN international figure found. Vietjet reported an 87% network average for 2024 (all routes). Turkish Airlines said about 92% on its Vietnam routes. I shaded down for international on ordinary days. This is my assumption. |
| Load factor, holiday | 0.90 (range 0.87 to 0.93) | low | Same sources, no holiday split published. Assumption. |
| Holiday traffic multiplier, Dec 28 to Jan 5 vs early Dec | 1.10 for international arrivals (range 1.05 to 1.20) | medium-low | Airport forecast for the New Year peak: 131,000 passengers a day, 9% above a normal day (all passengers). Planned international flights were 310 a day. Actual Jan 1 was about 117,000 and Jan 4 about 140,000. No international-only split exists. Tet 2026 was larger: about 20% above normal, 340 international flights. |
| Tet 2026 multiplier | 1.20 (Tet peak days up to 1.25) | medium | Airport forecast, see Q3. |
| Clearance capacity, foreigner lanes, passengers per hour | low 700, mid 1,100, high 1,600 | low | No published figure and no counter count found. Derived, see below. |
| Hall arrival lag | 15 to 20 min after touchdown | not tested | Not covered by any source. Reports of 90 min touchdown to exit are mostly queue time. |
| Fast track price | USD 20 to 55 per person. Mid about USD 30 to 35 | medium | Reseller listings only, see Q1. |
| How to book | Online through a reseller (Klook, Headout, KKday, Trip.com, Expedia). Foreign passport holders only. Provide flight number and arrival time. Reseller pages say to book at least 2 to 4 hours ahead. Check the listing for night hours. | medium | Q1 |

How I got the capacity range (my reasoning, not a sourced fact):
- 2025 SGN international traffic was reported at about 17.8 million passengers, which is about 49,000 a day both ways, so roughly 24,000 arrivals a day. This number came from a search summary I could not trace to a page. Low confidence.
- Some arrivals are Vietnamese citizens, who use separate counters and the e-gates. Foreigners are perhaps 55 to 65%, so about 13,000 to 16,000 a day, or 550 to 700 an hour averaged over 24 hours.
- Arrivals come in banks, so peak demand is 2 to 3 times the average. Reports of 60 to 120 minute waits at peaks (Q5) mean peak demand exceeds capacity for stretches.
- So capacity must sit near or just under peak-hour demand: about 700 an hour low, 1,100 mid, 1,600 high for the foreigner lanes. Tune mid so the model gives 30 to 45 minutes at ordinary peak and 60 to 120 on holiday peaks.
- If you model all arrivals in one pool, add the citizen lanes and e-gates, roughly 1.4 times these values.

## 1. Fast track at SGN arrivals

- Sellers are resellers and local agencies: Klook, Headout, KKday, Trip.com, Expedia, GlobalTix, Travelocity. I found no airport-run or ACV-run fast-track product and no official price list. (high that none was found in search; medium overall)
- Price (reseller listings, undated, so check live):
  - Standard arrival about USD 20.25 (a reseller listing seen in search; Headout says from EUR 20.18).
  - Premium arrival about USD 33.80, with luggage help and car escort.
  - Another listing: USD 28 for an 08:00 to 22:00 window.
  - VIP about USD 49. Packages with a private transfer up to about USD 55 to 65.
  - GlobalTix USD 30. Travelocity USD 33.
  - Confidence: medium.
  - Sources: https://www.klook.com/en-US/activity/196249-vip-fast-track-service-for-immigration-at-ho-chi-minh-city-tan-son-nhat-international-airport-sgn/ (could not fetch, snippet only), https://www.headout.com/airport-lounges/tan-son-nhat-airport-fast-track-immigration-service-arrival-or-departure-e-52224/ (fetched 2026-12-09, page undated).
- What it covers (Headout, fetched 2026-12-09): meet-and-greet at the International Arrival Hall or gate, escort to priority lane. Standard uses Lane 4. VIP uses Lanes 2 or 3. Passport, boarding pass and booking confirmation needed. You continue alone after immigration. Excludes lounge, porterage, transfers, visa stamping fee, and the USD 25 visa-on-arrival fee. It does not mention e-visa. Confidence: medium.
- Booking lead: "at least 2 to 4 hours before your flight", urgent bookings may carry a surcharge. This is written for departures, so arrival lead time is unconfirmed. Confidence: low.
- Night: Headout says departure fast track is unavailable for flights between 02:00 and 05:00. It gives no arrival hours. One reseller lists an 08:00 to 22:00 window. So a 04:00 arrival may not be covered by every product. Not confirmed that any product runs 24 hours. Confidence: low.
- Eligibility: foreign passport holders only. Vietnamese passport holders excluded. A reseller listing said the airport suspended the service for Vietnamese passport holders from 07:00 on 12 Feb 2026 for peak-season security. No official source. Confidence: low.
- Reported effect: providers claim waits fall from 2 to 3 hours to 5 to 15 minutes. The Traveler, 2025-12-21, https://www.thetraveler.org/hours-long-immigration-queues-at-ho-chi-minh-citys-tan-son-nhat-spur-fast-track-boom/. It is a travel-news site citing unnamed providers. Confidence: low.
- Caveat for the tool: if all fast-track users share a few lanes, a big flight bank can slow those lanes too. Not tested by any source.

## 2. Immigration capacity at T2

- Counter count for arrivals: not found. The Traveler (2025-12-21) says "a constrained number of staffed booths" and often a single snaking queue. Confidence: low.
- Separate lanes: Headout names numbered lanes (2, 3, 4) for fast track, so lanes are numbered. A visa-on-arrival counter must be cleared first for VOA travelers. Citizen, APEC and diplomat lane details: not found.
- Automated gates (autogates):
  - Piloted since August 2023. Passport and boarding pass scan, face and fingerprint check, no officer. DTiNews 2026-03-27, https://dtinews.dantri.com.vn/print/20260327105446467.htm. Confidence: high.
  - 2026-03-27: five more inbound gates being installed. Outbound gates suspended two months for upgrades. Inbound stayed open.
  - VietnamNet, 2026-11-24, https://vietnamnet.vn/en/tan-son-nhat-airport-to-install-and-upgrade-20-automated-immigration-gates-2578299.html: 10 new arrival gates and 10 departure gates upgraded, running "in early December". Users are Vietnamese citizens and "eligible foreign nationals", undefined. Warns of local congestion at peaks while work is under way. Confidence: high for the announcement.
  - Foreigners: older reports (VnExpress, Saigon Times, undated) say foreigners could not use the gates on entry. Exit was open to residence-card holders, ABTC holders and temporary residents. I found no 2025 to 2026 source confirming foreigners can use entry gates. Treat as no for ordinary tourists. Confidence: medium.
- Holiday staffing: for Tet 2026, shifts set at maximum, two to three times normal, counters reinforced, 24/24 duty, officers up to 18 hours. Dai Bieu Nhan Dan, 2026-02-16, https://daibieunhandan.vn/san-bay-quoc-te-tan-son-nhat-cong-nghe-gop-phan-thong-suot-hanh-trinh-cao-diem-tet-10407056.html. Confidence: high. Staffing for the New Year window: not found.
- Seconds per passenger: not found for either group. Hourly capacity: not found. The only per-passenger anchors are anecdotal (a March 2023 Noi Bai entry took about 20 min door to door).
- T2 terminal capacity: 10 million a year by design (VnExpress, old), later reported raised to 13 million (VietNamNet, undated). Terminal T3 (20 million a year) took domestic load at Tet 2026. Confidence: low to medium.
- Outage: 2025-08-26 immigration exit system froze about 10:00 to 11:10. Tuoi Tre, https://news.tuoitre.vn/passenger-gridlock-hits-ho-chi-minh-city-airport-following-system-outage-103250826140818401.htm. Confidence: high. Shows outages are a tail risk.

## 3. Traffic

- Full-year 2025 SGN: over 42.4 million passengers, of which about 17.8 million international and 24.6 million domestic (from a search summary, source page not identified). Confidence: low to medium.
- New Year 2026 forecast: about 131,000 passengers a day, 9% above normal days and 17% above the 2025 New Year peak. About 760 flights a day: 450 domestic, 310 international. Peak days Jan 1 and Jan 4 about 135,000 and 786 flights. SGGP, 2025-12-31, https://www.sggp.org.vn/san-bay-tan-son-nhat-du-kien-phuc-vu-131000-luot-hanh-khachngay-trong-dip-tet-duong-lich-2026-post831491.html. Confidence: high (forecast, not actual).
- New Year actuals (Lao Dong and Tien Phong via search snippets): Jan 1 over 117,000 passengers. Jan 4 about 140,000 and 809 flights, with growth credited to international routes. Confidence: medium. Note the Jan 1 actual was below the forecast average.
- International-only daily split for New Year: not found. Normal-day international passengers: not found directly. The 49,000 a day from the annual figure is an average.
- Tet 2026 forecast: about 145,000 a day average (85,000 domestic, 60,000 international), about 940 flights (340 international, 600 domestic), 20% above normal days, 25% above the then schedule of 754 flights. VnExpress, 2026-02-12, https://e.vnexpress.net/news/news/traffic/vietnam-s-two-busiest-airports-brace-for-record-tet-crowds-5040449.html. Confidence: high for the forecast.
- Tet 2026 actuals: record about 178,000 passengers on 22 Feb (sixth day of Tet). About 105,000 inbound (71,000 domestic) and about 32,000 outbound international. VietNam News, 2026-02-22, https://vietnamnews.vn/society/1766086/tan-son-nhat-handles-record-passenger-surge-on-sixth-day-of-tet.html. Airport reported no major congestion. Confidence: high. This implies inbound international of about 34,000 on that day.
- Ratio used: international arrivals Dec 28 to Jan 5 vs an ordinary early-December day, about 1.1 (310 planned international flights vs about 280 to 290 on a normal day, my estimate from the 760 flights and 6% above schedule figures). Confidence: low to medium.

## 4. Load factors

- Vietnam-wide international load factor, Vietnam Airlines international load factor, SGN international load factor: not found.
- Vietjet 2024 network average 87% (all routes). Source: Vietjet results coverage found via search (VCCI), https://www.vcci.com.vn/tin-tuc/ket-qua-kinh-doanh-vietjet-2024-mo-rong-manh-mang-bay-quoc-te. Confidence: medium, wrong scope.
- Turkish Airlines: about 92% on Vietnam flights. https://www.turkiyetoday.com/nation/turkish-airlines-reports-nearly-92-load-factor-on-vietnam-flights-3231245 (date not checked). Confidence: low to medium.
- Vietnam Airlines 2025: record revenue, passengers up 12.7% to 25.64 million, "high" load factor with no percentage. Annual report PDF exists: https://www.vietnamairlines.com/content/dam/vna/vna-footer/investor-relations/bao-cao-thuong-nien/2026/BCTN2025.TIENGANH.pdf. I did not open it. Worth checking for the ASK and RPK based load factor.
- Holiday vs ordinary split: not found.

## 5. Reported waits (calibration anchors)

- 2025-12-21, The Traveler: peak waits "past two hours". Across 2025, 60 min to over 2 hours before passport control. Touchdown to terminal exit up to 90 min. 2023 to early 2024 was 20 to 30 min. Peak windows about 10:00 to 14:00 and 20:00 to midnight. Visa-on-arrival counter alone 60 to 90 min. Source quality: low (secondary, unnamed providers).
- Lunar New Year Jan and Feb 2025: close to 1,000 flights and 130,000 passengers a day, queues "barely moving" (same article). Low.
- 2025-08-26: system outage, one passenger waited over 40 min (Tuoi Tre). High, but an outage.
- 2026-02-22: official statement "no major congestion" at the 178,000 record day, but longer baggage waits (VietNam News). Medium.
- VTC News, 2026-02-14: the international terminal "crowded day and night" for about two weeks (via search snippet). Low to medium.
- MainlyMiles, 2026-04-20: 30 to 45 min common, over an hour at peaks. Low (blog).
- Nomad Lawyer 2026 guide: 20 to over 120 min. Ignore, image is labeled AI generated.
- VnExpress, 2023-04-03: Eurocham reported complaints of hours-long waits. Old.
- No official live wait data exists, and no source measures the effect of the April 2026 declaration.

### Dated first-hand reports, checked against the model (task 24)

Searched in December 2026 for reports from June 2025 on: Reddit, TripAdvisor, FlyerTalk, Google Maps reviews, blogs and news. Search did not return a usable Reddit thread or Google Maps review. FlyerTalk and LoyaltyLobby pages returned 403 to the fetch tool, so both rows come from search snippets and are not read in full. Model figures are the highest median and 90th percentile for the 2-hour stretch on an ordinary day (43 days to 2026-12-08).

| Date | Time | Passport | Minutes | Timing started and stopped | Model median / p90 | Source and quality |
|---|---|---|---|---|---|---|
| Nov 6, year not shown (probably 2025 or 2026) | landed about 20:00 | ASEAN, so not the foreign-passport pace at the counter | "well over half an hour" (about 35 to 45) | landing to leaving the hall, wording unclear | 20–22: 26 / 44 | [FlyerTalk, "Immigration Waiting Times", page 3](https://www.flyertalk.com/forum/asia/2185860-sgn-immigration-waiting-times-3.html). Low to medium: first-hand, but the year is unconfirmed and the wait is vague. |
| About 2025-12-21, exact arrival date not stated | arrived just before 07:00 on Qatar Airways | not stated, no e-gate for foreigners | "almost 2 hours" | not stated | 06–08: 23 / 41 | [LoyaltyLobby, "Hours long immigration lines"](https://loyaltylobby.com/2025/12/21/hours-long-immigration-lines-at-vietnams-tan-son-nhat-international-airport-sgn-in-ho-chi-minh-city/). Low: reader quote seen only as a snippet, date inferred from the article, and the week before Christmas is not an ordinary day. |

Visa-on-arrival use was not mentioned in either report.

Left out because they fail the scope: the liveandletsfly.com report of a 110-minute wait from 16:30 (December 2024, before June 2025), a Simple Flying review from November 2026 that gives 45 minutes as typical with no date or hour, and fast-track and tour-agency pages whose wait ranges come from staff logs or marketing copy. FlyerTalk's 13:15 report of 45 minutes is a departure.

Bias: people who waited a long time are more likely to post, so the reports lean long. A short wait rarely gets written up.

Result: only one usable report falls between 18:00 and 22:00, and at about 35 to 45 minutes it sits above the model's median (26) and below its 90th percentile (44, borderline). No report at 18:00 to 22:00 runs above the 90th percentile. The one long wait (about 2 hours, 07:00) is outside that window and in holiday season. Two soft reports cannot test the model. Recommendation: keep the current capacity, and collect timed waits at 19:00 to 20:00 (the calibration step in R8) before reconsidering.

## 6. Entry rules affecting processing

- Pre-arrival declaration at SGN only: mandatory since 2026-04-15 for foreign nationals and overseas Vietnamese on visas. Declare at prearrival.immigration.gov.vn, get a confirmation code or QR to show on arrival. Information to be complete three days before arrival. Exempt: Vietnamese passport holders and transit passengers. Aim is shorter processing. VnExpress, 2026-04-17, https://e.vnexpress.net/news/travel/vietnam-implements-pre-entry-declaration-for-foreign-arrivals-at-tan-son-nhat-airport-5063694.html. Confidence: high. Also reported by Tuoi Tre, VTV, The Star and EY.
- E-visa: reported open to all nationalities, up to 90 days, USD 25 single and USD 50 multiple entry. Secondary sources only (Vietcetera, Trip.com). Confidence: medium.
- Visa exemption: about 38 to 39 countries, 14 to 90 days, with an August 2025 expansion to more European countries. Counts differ by source and I found no 2026 government list. Confidence: low to medium. For the tool, ask the user to check their nationality.
- Visa on arrival: separate counter that adds queue time, USD 25 window fee per Headout. Confidence: medium.

## Facts I am least sure of

1. Clearance capacity: no counter count, per-passenger time or hourly figure was found. The 700 / 1,100 / 1,600 an hour range is my own derivation from daily traffic.
2. Load factors: no international or holiday split exists in what I found. 0.82 and 0.90 are assumptions anchored on one Vietjet network figure and one Turkish figure.
3. Whether any fast-track product runs for a 04:00 arrival and how far ahead to book. The only hours seen were reseller windows (08:00 to 22:00 on one) and a 2 to 4 hour lead written for departures.
