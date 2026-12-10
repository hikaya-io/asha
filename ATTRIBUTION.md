# Attribution and data licenses

This project uses two data sources. Both are open. The first one has conditions. This file says what each source requires and how the project meets it. It is not legal advice.

## adsb.lol globe_history (ODbL 1.0)

- Source: https://github.com/adsblol/globe_history_2026 (and the other years). The same repos hold the daily releases the pipeline streams.
- License: Open Database License (ODbL) 1.0, http://opendatacommons.org/licenses/odbl/1.0/. Stated in each repo's README ("This database is made available under the Open Database License"), in its `LICENSE-ODbL.txt` and `README.txt`, and on https://www.adsb.lol/docs/open-data/historical/ ("license: ODbL 1.0, use it freely, just keep it open").
- The people who contribute the data waive their rights to it, under CC0 (https://www.adsb.lol/docs/privacy-license/). That does not change the ODbL terms for the archive.
- adsb.lol gives the data "as is", with no warranty of accuracy or completeness (https://www.adsb.lol/docs/privacy-license/).

What the ODbL asks (section numbers from the license text):

| Requirement | Applies to | How this project complies |
|---|---|---|
| 4.3 Notice: say that content came from the database and is under the ODbL, close to the thing people see. Suggested text: "Contains information from adsb.lol globe_history, which is made available here under the Open Database License (ODbL)." with links to the database and the license. | The dashboard, which is a Produced Work. | The site footer links to the "Data credits" section of the privacy page, which has the full notice and both links. The footer no longer repeats the notice. |
| 4.2 Keep the license (or its URI) and notices with any published copy of the database, in the files or in a place users look. | `combined.csv`, `arrivals_clean.csv`, `data.js` and `legs/` on the `data` branch. | `data.js` starts with a comment naming the source and license URI. `update.sh` puts `DATA-LICENSE.txt` (from `pipeline/DATA-LICENSE.txt`) beside the CSV files. |
| 4.4 Share alike: a published derived database stays under the ODbL (or a compatible license). | The same data files. Extracting the SGN arrivals into a new database counts as a derivative database (4.4 b). | The data files are offered under the ODbL. This is why the repo says so in the README and in `DATA-LICENSE.txt`. We treat all of them as covered, whether or not the SGN extract is a "substantial part". |
| 4.6 Offer the derived database to recipients in machine-readable form, free over the internet. | Same. | `combined.csv` (every day) and `arrivals_clean.csv` are public on the `data` branch. The scripts that make them are in the repo, which also meets the "method of making the alterations" option. |
| 4.7 No terms or technical measures that restrict the license. | The repo and site. | None added. |
| 4.5 b: a Produced Work does not need the share-alike. | The dashboard's charts and queue estimates. | The dashboard and the code can use any license. The code is under the Apache License 2.0 (`LICENSE`), with attribution and the branding terms in `NOTICE`. |

The ODbL covers the database, not the code. The pipeline scripts and the site are not derived databases, so their license is a free choice.

## vradarserver standing-data (CC0 1.0)

- Source: https://github.com/vradarserver/standing-data. Routes, airports and aircraft types. Built from data that Virtual Radar Server users submit at https://sdm.virtualradarserver.co.uk/ (README).
- License: CC0 1.0 Universal, the repo's `LICENSE` file (https://github.com/vradarserver/standing-data/blob/main/LICENSE).
- It asks for nothing: no attribution, no share-alike. Anything derived from it can carry any license, and CC0 content is compatible with the ODbL.
- How we comply: nothing is required. We credit it anyway, in the README, in `ASHA_DATA.sources` and in `DATA-LICENSE.txt`. The pipeline downloads it at run time and does not copy it into the repo or the data branch.

## What is not covered by these licenses

- Seats, route classes and touchdown times are our estimates. The data says so; do not present them as official figures.
- The Hikaya and asha names and logos are not under any data license or under the code license (`NOTICE`).
- Not checked: whether GitHub's terms for release downloads limit automated use at this volume (about 3.6 GB per day). The pipeline makes one HEAD request and one download per day.

## Checklist before the repo goes public

1. The ODbL notice with both links is on the privacy page's Data credits section, linked from the footer (4.3). The footer no longer carries the notice itself.
2. Done: the code is under the Apache License 2.0 (`LICENSE`). `NOTICE` asks for credit to Hikaya, keeps the names and logos out of the license and points the data files to the ODbL.
3. After the first update run, check that the `data` branch holds `DATA-LICENSE.txt`.
