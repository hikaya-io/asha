/* Immigration queue dashboard for one airport at a time (chosen by ?a=<code>, see select-airport.js). Classic script, no dependencies.
   Part 1 is the queue model (pure functions). Part 2 reads the URL hash, draws and wires the page. */
(function () {
  "use strict";

  var AIRPORT = window.ASHA_AIRPORT;   // airports/<code>/airport.json as written into data/<code>.js
  var CFG = AIRPORT && AIRPORT.model;
  var SITE = (AIRPORT && AIRPORT.site) || {};
  var DATA = window.ASHA_DATA;
  /* data/<code>.js stores flights compactly (pipeline/clean.py, "COMPACT flights"). Expand them once into one object
     per flight: { day, min, cs, origin, country, type, wide, seats, cls, conf, note }. days[i].arrivals is how many
     flights belong to day i, in order; "m" is the minutes since the previous flight of that day, so a running sum mod 1440
     gives the minute of the day. */
  function expandFlights(D) {
    var T = D.tables, F = D.flights, tp = D.templates, out = new Array(F.t.length), i = 0;
    D.days.forEach(function (d) {
      var prev = 0;
      for (var k = 0; k < d.arrivals; k++, i++) {
        prev = (prev + F.m[i]) % 1440;
        var t = tp[F.t[i]], o = T.origin[t[1]], ty = T.type[t[2]];
        out[i] = {
          day: d.date, min: prev, cs: t[0], origin: o[0], country: o[1], type: ty[0], wide: ty[1] === 1,
          seats: t[3], cls: T.cls[t[4]], conf: T.conf[t[5]], note: T.note[t[6]]
        };
      }
    });
    return out;
  }
  if (DATA && DATA.templates && DATA.tables && DATA.days && DATA.flights) DATA.flights = expandFlights(DATA);
  var DAY = 1440;

  /* ------------------------------------------------------------------ */
  /* Part 1. Model                                                       */
  /* ------------------------------------------------------------------ */

  function wrap(m) { return ((m % DAY) + DAY) % DAY; }

  function isInternational(f) { return f.cls === "international" && f.seats > 0; }

  function walkMin(cfg, wide) { return wide ? cfg.taxiWalkMin.wide : cfg.taxiWalkMin.narrow; }

  /* Passengers reaching the hall in each minute of one day, before gap fill and holiday uplift. */
  function rawArrivals(flights, cfg, holiday) {
    var a = new Array(DAY).fill(0);
    var lf = holiday ? cfg.loadFactor.holiday : cfg.loadFactor.ordinary;
    var spread = cfg.deplaneSpreadMin;
    flights.forEach(function (f) {
      if (!isInternational(f)) return;
      var start = f.min + walkMin(cfg, f.wide);
      var perMin = (f.seats * lf) / spread;
      for (var i = 0; i < spread; i++) a[wrap(start + i)] += perMin;
    });
    return a;
  }

  /* True for each minute of the day that falls inside one of the day's data gaps, and for `after` more minutes past
     each gap's end. */
  function gapMask(day, after) {
    var mask = new Array(DAY).fill(false);
    (day.gaps || []).forEach(function (g) {
      for (var m = g[0]; m < g[1] + (after || 0); m++) mask[wrap(m)] = true;
    });
    return mask;
  }

  /* A day's modeled line empties during a gap (no arrivals recorded) and takes about this long to build back up,
     so its waits are left out until then too. */
  var WAIT_RECOVERY_MIN = 60;

  /* Values at minute m from the days whose mask is clear there. Missing data is left out, never filled in. Only when
     no day has data at m (a very short window) are all days used, so the curves stay continuous. */
  function valuesAt(series, masks, m) {
    var v = [];
    series.forEach(function (s, i) { if (!masks[i][m]) v.push(s[m]); });
    return v.length ? v : series.map(function (s) { return s[m]; });
  }

  /* Fluid queue with booths that follow the line. Every 15 minutes the hall opens enough booths to clear the people
     already waiting within booths.clearLineMin minutes and keep up with the next hour's expected arrivals
     (`expected`, the average day), between booths.min and booths.max. Each booth clears 3600 / sec passengers an hour. Runs two full cycles so the line at
     midnight carries over. Returns { wait, open }: minutes of wait and booths open, per minute of day. */
  function queueWait(a, expected, sec, booths, base) {
    base = base || 0;
    var perBooth = 3600 / sec, line = 0, n = booths.min;
    var wait = new Array(DAY).fill(0), open = new Array(DAY).fill(0);
    for (var m = 0; m < DAY * 2; m++) {
      var t = m % DAY;
      if (t % 15 === 0) {
        var next = 0;
        for (var j = 0; j < 60; j++) next += expected[(t + j) % DAY];
        n = Math.max(booths.min, Math.min(booths.max, Math.ceil((next + line * 60 / booths.clearLineMin) / perBooth)));
      }
      var c = n * perBooth / 60;
      line = Math.max(0, line + a[t] - c);
      if (m >= DAY) { wait[t] = base + line / c; open[t] = n; }
    }
    return { wait: wait, open: open };
  }
  function mean(list) {
    return list.length ? list.reduce(function (s, v) { return s + v; }, 0) / list.length : 0;
  }

  /* Everything that depends on the day type, not on the landing time. */
  function buildModel(data, cfg, holiday) {
    var byDay = data.days.map(function (d) {
      return data.flights.filter(function (f) { return f.day === d.date; });
    });
    var raws = byDay.map(function (fl) { return rawArrivals(fl, cfg, holiday); });
    var masks = data.days.map(function (d) { return gapMask(d, 0); });
    var waitMasks = data.days.map(function (d) { return gapMask(d, WAIT_RECOVERY_MIN); });
    var uplift = holiday ? cfg.holidayTrafficUplift : 1;
    var arrivals = raws.map(function (a) { return a.map(function (v) { return v * uplift; }); });
    var meanArr = [];
    for (var m0 = 0; m0 < DAY; m0++) meanArr.push(mean(valuesAt(arrivals, masks, m0)));
    // In peaks the airport staffs more booths, so holiday mode raises the most booths it can open.
    var k = holiday ? (cfg.holidayCapacityUplift || 1) : 1;
    var B = cfg.booths, booths = { min: B.min, max: Math.round(B.max * k), clearLineMin: B.clearLineMin || 30 }, sec = B.secondsPerPassenger;
    function run(s) {
      var r = arrivals.map(function (a) { return queueWait(a, meanArr, s, booths, cfg.baseMin); });
      r.open = r.map(function (x) { return x.open; });
      return r;
    }
    var runs = { low: run(sec.slow), mid: run(sec.mid), high: run(sec.fast) };
    var waits = {
      low: runs.low.map(function (x) { return x.wait; }),
      mid: runs.mid.map(function (x) { return x.wait; }),
      high: runs.high.map(function (x) { return x.wait; })
    };
    var meanOpen = [];
    for (var m1 = 0; m1 < DAY; m1++) meanOpen.push(mean(valuesAt(runs.mid.open, waitMasks, m1)));
    var cap = { booths: booths, sec: sec, perBooth: { fast: 3600 / sec.fast, mid: 3600 / sec.mid, slow: 3600 / sec.slow } };
    var model = {
      holiday: holiday, days: data.days, arrivals: arrivals, masks: masks, waitMasks: waitMasks, byDay: byDay,
      waits: waits, cap: cap, meanOpen: meanOpen, meanArr: meanArr
    };
    // The wait at each minute across days (median and 10th to 90th percentile at mid settings), for the chart.
    model.p10Mid = []; model.p50Mid = []; model.p90Mid = []; model.nMid = [];
    for (var m = 0; m < DAY; m++) {
      var d = distAt(model, m, "mid");
      model.p10Mid.push(d.p10); model.p50Mid.push(d.median); model.p90Mid.push(d.p90); model.nMid.push(d.n);
    }
    return model;
  }

  /* Sum of mean arrivals over the `len` minutes before minute m. */
  function hourBefore(model, m, len) {
    var s = 0;
    for (var i = 1; i <= len; i++) s += model.meanArr[wrap(m - i)];
    return s;
  }

  /* Everything the page shows for one landing time. */
  /* Share of passengers on wide bodies among international flights landing within `buf` minutes of t, across all days.
     With none in the window it falls back to the whole day. Returns { share, flights, wideFlights }. */
  function wideMix(model, t, buf) {
    function tally(all) {
      var pax = 0, widePax = 0, n = 0, nw = 0;
      model.byDay.forEach(function (fl) {
        fl.forEach(function (f) {
          if (!isInternational(f) || (!all && !inWindow(f.min, t, buf))) return;
          pax += f.seats; n++;
          if (f.wide) { widePax += f.seats; nw++; }
        });
      });
      return { share: pax ? widePax / pax : 0, flights: n, wideFlights: nw };
    }
    var w = tally(false);
    return w.flights ? w : tally(true);
  }
  /* ---- wait statistics (specs/wait-stats) ----
     The model keeps one wait curve per day. These functions read the variation between days at one minute instead
     of averaging first. waits.mid is the assumed capacity; waits.low (slow) and waits.high (fast) are the scenarios. */
  var SPEED_KEY = { mid: "mid", slow: "low", fast: "high" };

  /* p-th percentile (0 to 1) of a list, interpolating between neighbours (position (n - 1) * p). */
  function quantile(list, p) {
    var a = list.slice().sort(function (x, y) { return x - y; });
    if (!a.length) return NaN;
    var i = (a.length - 1) * p, f = Math.floor(i), c = Math.ceil(i);
    return a[f] + (a[c] - a[f]) * (i - f);
  }

  /* Minute a passenger reaches immigration: landing + walk + the middle of the deplaning spread. */
  function hallMin(t, walk, cfg) { return wrap(t + walk + Math.round(cfg.deplaneSpreadMin / 2)); }

  /* Median and 10th and 90th percentile of a list of waits, with how many there are. */
  function summarize(v) {
    return { n: v.length, median: quantile(v, 0.5), p10: quantile(v, 0.1), p90: quantile(v, 0.9) };
  }

  /* The wait at hall minute m across the days with data there. When no day has data, all days are used and
     noData is true. */
  function distAt(model, m, speed) {
    var series = model.waits[SPEED_KEY[speed]], v = [];
    series.forEach(function (s, i) { if (!model.waitMasks[i][m]) v.push(s[m]); });
    var d = summarize(v.length ? v : series.map(function (s) { return s[m]; }));
    d.noData = !v.length;
    if (d.noData) d.n = 0;
    return d;
  }

  /* Share of the time, over days, that the wait at an unknown flight's landing time ran over tol. Each day scores
     the share of the landing minutes in t +- buf whose hall-minute wait is over tol; minutes inside a gap are left
     out of that day, and a day with none left is not counted. p is the mean of the scores. x (days with a score of 1)
     is set only for a window of 0, where p = x / n. over is the median overrun (wait minus tol) among the (day, minute)
     pairs that ran over, or null when none did. With no usable day anywhere, all days are used (noData). */
  function countUnknown(model, speed, t, walk, buf, tol, cfg) {
    var series = model.waits[SPEED_KEY[speed]];
    function run(honorGaps) {
      var days = 0, sum = 0, x = 0, ov = [];
      series.forEach(function (w, i) {
        var n = 0, over = 0;
        for (var L = t - buf; L <= t + buf; L++) {
          var h = hallMin(L, walk, cfg);
          if (honorGaps && model.waitMasks[i][h]) continue;
          n++;
          if (w[h] > tol) { over++; ov.push(w[h] - tol); }
        }
        if (!n) return;
        days++; sum += over / n;
        if (over === n) x++;
      });
      return { n: days, p: days ? sum / days : 0, x: buf === 0 ? x : null, over: ov.length ? quantile(ov, 0.5) : null };
    }
    var r = run(true);
    if (r.n) { r.noData = false; return r; }
    r = run(false);
    r.noData = true;
    return r;
  }

  /* One flight's usable landings: for each day it landed with data at its hall minute, that day's wait at the
     flight's real minute. Returns { landings, n, values: { mid, slow, fast } } with the waits in landing order. */
  function knownWaits(model, entry, cfg) {
    var dayIx = {}, out = { landings: entry.landings.length, n: 0, values: { mid: [], slow: [], fast: [] } };
    model.days.forEach(function (d, i) { dayIx[d.date] = i; });
    entry.landings.forEach(function (l) {
      var i = dayIx[l.day];
      if (i === undefined) return;
      var h = hallMin(l.min, walkMin(cfg, l.wide), cfg);
      if (model.waitMasks[i][h]) return;
      out.n++;
      Object.keys(SPEED_KEY).forEach(function (k) { out.values[k].push(model.waits[SPEED_KEY[k]][i][h]); });
    });
    return out;
  }
  /* Days over tol among a flight's usable days: { n, x, p, over }, over being the median overrun on those days or null. */
  function countKnown(kw, speed, tol) {
    var v = kw.values[speed], x = 0, ov = [];
    v.forEach(function (w) { if (w > tol) { x++; ov.push(w - tol); } });
    return { n: v.length, x: x, p: v.length ? x / v.length : 0, over: ov.length ? quantile(ov, 0.5) : null };
  }

  /* Book, consider or skip (specs/wait-stats, D12). pBook is the share of time (or days) over the max wait plus
     verdict.marginMin, p the share over the max wait, pSlow the share over the max wait with the slow scenario.
     The slow scenario can raise skip to consider (byScenario) and never makes book. */
  function verdictFrom(pBook, p, pSlow, cfg) {
    var v = cfg.verdict;
    if (pBook >= v.bookShare) return { verdict: "book", byScenario: false };
    if (p >= v.considerShare) return { verdict: "consider", byScenario: false };
    if (pSlow >= v.bookShare) return { verdict: "consider", byScenario: true };
    return { verdict: "skip", byScenario: false };
  }

  /* 95 percent Wilson score interval for x of n. */
  function wilson(x, n) {
    if (!n) return { lo: 0, hi: 1 };
    var z = 1.96, p = x / n, d = 1 + z * z / n;
    var c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return { lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
  }

  /* Everything the page shows for one landing time or one flight. A flight with at least cfg.minFlightDays usable
     landings uses only its own days (own); otherwise, and for no flight, the figures are for the landing time. */
  function evaluate(model, cfg, st) {
    var known = st.fl && flightIndex()[st.fl];
    var kw = known ? knownWaits(model, known, cfg) : null;
    var own = !!(known && kw.n >= cfg.minFlightDays);
    // The aircraft is never asked for. A chosen flight has its own type; otherwise the walk is the average
    // of narrow and wide, weighted by the passengers of the flights that land around this time.
    var t = known ? known.usual : st.t;
    var buf = own ? 0 : st.buf;
    var mix = wideMix(model, t, Math.max(st.buf, 15));
    var wideShare = known ? (known.wide ? 1 : 0) : mix.share;
    var walk = Math.round(cfg.taxiWalkMin.narrow + (cfg.taxiWalkMin.wide - cfg.taxiWalkMin.narrow) * wideShare);
    var hall = hallMin(t, walk, cfg);
    var dist, count = {}, countBook, margin = cfg.verdict.marginMin;
    if (own) {
      dist = summarize(kw.values.mid);
      Object.keys(SPEED_KEY).forEach(function (k) { count[k] = countKnown(kw, k, st.tol); });
      countBook = countKnown(kw, "mid", st.tol + margin);
    } else {
      dist = distAt(model, hall, "mid");
      Object.keys(SPEED_KEY).forEach(function (k) { count[k] = countUnknown(model, k, t, walk, buf, st.tol, cfg); });
      countBook = countUnknown(model, "mid", t, walk, buf, st.tol + margin, cfg);
    }
    var est = dist.median, higher = 0;
    for (var m = 0; m < DAY; m++) if (model.p50Mid[m] > est + 0.5) higher++;
    // Mean number of international flights landing in the window, skipping days with a gap in it.
    var counts = [];
    model.days.forEach(function (d, i) {
      var mask = model.masks[i], n = 0, gap = false;
      for (var x = t - buf; x <= t + buf; x++) if (mask[wrap(x)]) gap = true;
      if (gap) return;
      model.byDay[i].forEach(function (f) {
        if (isInternational(f) && inWindow(f.min, t, buf)) n++;
      });
      counts.push(n);
    });
    var vd = verdictFrom(countBook.p, count.mid.p, count.slow.p, cfg);
    return {
      t: t, buf: buf, own: own, flightKnown: !!known, landings: known ? known.landings.length : 0, usableLandings: kw ? kw.n : 0,
      walk: walk, wideShare: wideShare, mix: mix, hall: hall, dist: dist, est: est, range: { lo: dist.p10, hi: dist.p90 },
      count: count, countBook: countBook, margin: margin, verdict: vd.verdict, byScenario: vd.byScenario,
      before: hourBefore(model, hall, 60),
      share: higher / DAY,
      flightsInWindow: counts.length ? mean(counts) : null,
      daysCounted: counts.length
    };
  }

  function inWindow(min, center, buf) {
    var d = Math.abs(wrap(min - center + DAY / 2) - DAY / 2);
    return d <= buf;
  }

  /* ---- holidays ----
     The airport's model.holidays lists peaks. A rule is either fixed ("from" and "to" as MM-DD) or lunar
     (the Lunar New Year, with daysBefore and daysAfter around it). Lunar dates come from the browser's own
     Chinese calendar, so Tet moves every year without anyone editing this file. */
  var DAY_MS = 86400000;
  var lunarFmt = null, tetCache = {};
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return ymd(ms) === s ? ms : null;
  }
  function ymd(ms) { return new Date(ms).toISOString().slice(0, 10); }
  /* First day of the Chinese lunar year in calendar year y, as UTC milliseconds, or null if the browser has no Chinese calendar. */
  function lunarNewYear(y) {
    if (y in tetCache) return tetCache[y];
    var found = null;
    try {
      lunarFmt = lunarFmt || new Intl.DateTimeFormat("en-u-ca-chinese-nu-latn", { month: "numeric", day: "numeric", timeZone: "UTC" });
      for (var d = Date.UTC(y, 0, 15, 12); d < Date.UTC(y, 2, 1) && found == null; d += DAY_MS) {
        var p = {};
        lunarFmt.formatToParts(new Date(d)).forEach(function (x) { p[x.type] = x.value; });
        if (p.month === "1" && p.day === "1") found = d - 12 * 3600000;
      }
    } catch (e) { found = null; }
    return (tetCache[y] = found);
  }
  /* The window of one rule that ends on or after ms and starts earliest, as { start, end, anchor } in UTC ms, or null. */
  function ruleWindow(rule, ms) {
    var y = new Date(ms).getUTCFullYear(), best = null;
    for (var yy = y - 1; yy <= y + 1; yy++) {
      var w = null;
      if (rule.lunar) {
        var t = lunarNewYear(yy);
        if (t != null) w = { start: t - (rule.daysBefore || 0) * DAY_MS, end: t + (rule.daysAfter || 0) * DAY_MS, anchor: t };
      } else if (rule.from && rule.to) {
        var f = rule.from.split("-"), e = rule.to.split("-");
        var endY = rule.to < rule.from ? yy + 1 : yy;
        w = { start: Date.UTC(yy, +f[0] - 1, +f[1]), end: Date.UTC(endY, +e[0] - 1, +e[1]), anchor: null };
      }
      if (w && w.end >= ms && (!best || w.start < best.start)) best = w;
    }
    return best;
  }
  /* The holiday peak that the date falls in, as { name, start, end, anchor }, or null. */
  function holidayFor(cfg, date) {
    var ms = parseDate(date), hit = null;
    if (ms == null) return null;
    (cfg.holidays || []).forEach(function (r) {
      var w = ruleWindow(r, ms);
      if (!hit && w && w.start <= ms) hit = { name: r.name, start: w.start, end: w.end, anchor: w.anchor };
    });
    return hit;
  }
  /* ------------------------------------------------------------------ */
  /* Part 2. Page                                                        */
  /* ------------------------------------------------------------------ */

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  /* The one time formatter. state.f is "12" or "24". */
  function hhmm(m) {
    m = wrap(Math.round(m));
    var h = Math.floor(m / 60), mi = m % 60;
    if (state.f === "24") return pad(h) + ":" + pad(mi);
    return (h % 12 === 0 ? 12 : h % 12) + ":" + pad(mi) + " " + (h < 12 ? "AM" : "PM");
  }
  /* Short form for axis ticks, on whole hours. */
  function hourTick(h) {
    h = h % 24;
    return state.f === "24" ? pad(h) + ":00" : (h % 12 === 0 ? 12 : h % 12) + " " + (h < 12 ? "AM" : "PM");
  }
  function localHour12() {
    try { return !!new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12; } catch (e) { return false; }
  }
  function storedFormat() {
    try { var v = localStorage.getItem("asha-time-format"); return v === "12" || v === "24" ? v : null; } catch (e) { return null; }
  }
  function storeFormat(f) {
    try { localStorage.setItem("asha-time-format", f); } catch (e) { /* private mode: the hash still holds it */ }
  }
  function nf(n) { return Math.round(n).toLocaleString("en-US"); }
  function round10(n) { return Math.round(n / 10) * 10; }
  function dayLabel(d) {
    var p = d.date.split("-");
    return String(d.weekday || "").slice(0, 3) + " " + MONTHS[+p[1] - 1] + " " + +p[2];
  }
  function shortDate(d) {
    var p = d.date.split("-");
    return MONTHS[+p[1] - 1] + " " + +p[2];
  }
  var WD = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  var WD_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  /* Weekday index of a "YYYY-MM-DD" date, 0 = Monday. Calendar arithmetic only, so no time zone applies. */
  function weekdayOf(date) {
    var p = String(date).split("-");
    return (new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay() + 6) % 7;
  }
  function median(list) {
    var a = list.slice().sort(function (x, y) { return x - y; }), n = a.length;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }
  function mins(n) { return Math.round(n) + " min"; }

  /* ---- state and hash ---- */

  function parseTime(s) {
    var m = /^(\d{1,2}):?(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    return h < 24 && mi < 60 ? h * 60 + mi : null;
  }

  /* Typed input: "16:05", "4:05 pm", "4pm", "0405", "12am". "24:00" counts as 00:00. Returns minutes or null. */
  function parseTypedTime(s) {
    var m = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?(m)?\.?$/.exec(String(s || "").trim().toLowerCase());
    if (!m || (m[4] && !m[3])) return null;
    var h = +m[1], mi = m[2] == null ? 0 : +m[2];
    if (mi > 59) return null;
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (m[3] === "p" ? 12 : 0);
    } else if (h === 24 && mi === 0) {
      h = 0;
    } else if (h > 23) return null;
    return h * 60 + mi;
  }

  /* Today's date at the airport, as YYYY-MM-DD. */
  function todayLocal() {
    try {
      var s = new Intl.DateTimeFormat("en-CA", { timeZone: (AIRPORT && AIRPORT.timezone) || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      if (parseDate(s) != null) return s;
    } catch (e) { /* fall through */ }
    return ymd(Date.now());
  }
  function fullMs(ms) { return shortMs(ms) + ", " + new Date(ms).getUTCFullYear(); }
  function shortMs(ms) { var d = new Date(ms); return MONTHS[d.getUTCMonth()] + " " + d.getUTCDate(); }
  function readHash() {
    var p = {};
    location.hash.replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    var tol = +p.tol, buf = +p.buf;
    var wd = WD.indexOf(p.w);
    if (wd < 0) wd = (new Date().getDay() + 6) % 7;
    var t = parseTime(p.t);
    return {
      f: p.f === "12" || p.f === "24" ? p.f : (storedFormat() || (localHour12() ? "12" : "24")),
      t: t == null ? 16 * 60 : t,
      date: parseDate(p.d) != null ? p.d : todayLocal(),
      tol: CFG.toleranceOptionsMin.indexOf(tol) >= 0 ? tol : CFG.defaultToleranceMin,
      buf: [0, 15, 30, 45].indexOf(buf) >= 0 ? buf : CFG.defaultBufferMin,
      fl: /^[A-Z0-9]{2,8}$/.test(p.fl || "") ? p.fl : "",
      wd: wd
    };
  }

  function writeHash(st) {
    var h = "#t=" + pad(Math.floor(st.t / 60)) + pad(st.t % 60) + "&d=" + st.date +
      "&tol=" + st.tol + "&buf=" + st.buf + "&f=" + st.f + "&w=" + WD[st.wd] + (st.fl ? "&fl=" + st.fl : "");
    try { history.replaceState(null, "", h); } catch (e) { location.hash = h; }
  }

  var state = readHash();
  var models = {};
  function modelFor(day) {
    if (!models[day]) models[day] = buildModel(DATA, CFG, day === "holiday");
    return models[day];
  }
  /* The holiday peak the chosen date falls in, or null. */
  function currentHoliday() { return holidayFor(CFG, state.date); }
  function pct(x) { return Math.round((x - 1) * 100); }
  /* What a holiday peak does to the figures, in words. */
  function holidayEffect() {
    return "passengers +" + pct(CFG.holidayTrafficUplift) + " percent, " + Math.round(CFG.loadFactor.holiday * 100) + " percent of seats filled instead of " +
      Math.round(CFG.loadFactor.ordinary * 100) + ", and counters +" + pct(CFG.holidayCapacityUplift || 1) + " percent";
  }
  function holidayWindowText(h) {
    return shortMs(h.start) + " to " + shortMs(h.end) + (h.anchor != null ? ", with the lunar new year on " + shortMs(h.anchor) : "");
  }
  function renderDayNote() {
    var h = currentHoliday(), el = $("day-note");
    if (h) { el.textContent = h.name + " peak (" + holidayWindowText(h) + "): " + holidayEffect() + "."; return; }
    var names = (CFG.holidays || []).map(function (r) { return r.name; });
    el.textContent = "Ordinary day." + (names.length ? " Holiday peaks: " + names.join("; ") + ". Pick a date in one to see the effect." : "");
  }

  /* ---- inputs ---- */

  function buildChips(container, name, values, suffix) {
    container.innerHTML = values.map(function (v) {
      return '<label class="chip"><input type="radio" name="' + name + '" value="' + v + '"><span>' + v + suffix + "</span></label>";
    }).join("");
  }

  function syncInputs() {
    // An unknown number stays in the box next to its error; a known one shows in its IATA form.
    if (state.fl && document.activeElement !== $("in-flight")) $("in-flight").value = flightNo(state.fl);
    $("flight-clear").hidden = !state.fl;
    if ($("in-date").value !== state.date) $("in-date").value = state.date;
    $("in-t").value = String(Math.min(1425, Math.round(state.t / 15) * 15));
    $("in-t").setAttribute("aria-valuetext", hhmm(state.t));
    $("time-out").textContent = hhmm(state.t);
    $("fmt-24").setAttribute("aria-pressed", String(state.f === "24"));
    $("fmt-12").setAttribute("aria-pressed", String(state.f === "12"));
    if (document.activeElement !== $("in-typed")) {
      $("in-typed").value = hhmm(state.t);
      setTimeError("");
    }
    document.querySelectorAll("#wd-chips input").forEach(function (r) { r.checked = +r.value === state.wd; });
    document.querySelectorAll("#inputs input[type=radio]").forEach(function (r) {
      var cur = { tol: String(state.tol), buf: String(state.buf) }[r.name];
      r.checked = r.value === cur;
    });
  }

  function onInput(e) {
    var el = e.target;
    if (el.id === "in-t") {
      state.t = +el.value;
    } else if (el.id === "in-date") {
      if (parseDate(el.value) == null) return;
      state.date = el.value;
    } else if (el.name === "tol") state.tol = +el.value;
    else if (el.name === "buf") state.buf = +el.value;
    else return;
    update();
  }

  function setTimeError(msg) {
    var err = $("time-err"), inp = $("in-typed");
    err.textContent = msg;
    err.hidden = !msg;
    if (msg) inp.setAttribute("aria-invalid", "true"); else inp.removeAttribute("aria-invalid");
  }

  function setTime(t) { state.t = wrap(t); update(); }

  function applyTyped() {
    var raw = $("in-typed").value;
    if (!raw.trim()) { $("in-typed").value = hhmm(state.t); setTimeError(""); return; }
    var t = parseTypedTime(raw);
    if (t == null) {
      setTimeError("Could not read \"" + raw.trim() + "\" as a time. Try 16:05, 4:05 pm, 4pm or 0405.");
      return;
    }
    setTimeError("");
    state.t = t;
    update();
    $("in-typed").value = hhmm(state.t);
  }

  function inTextField(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toLowerCase();
    if (tag === "textarea" || tag === "select" || el.isContentEditable) return true;
    return tag === "input" && ["range", "radio", "checkbox", "button"].indexOf((el.type || "").toLowerCase()) < 0;
  }

  function wireTimePicker() {
    var slider = $("in-t");
    slider.addEventListener("keydown", function (e) {
      if (e.key === "PageUp" || e.key === "PageDown") {
        e.preventDefault();
        state.t = Math.max(0, Math.min(1425, state.t + (e.key === "PageUp" ? 60 : -60)));
        update();
      }
    });
    document.querySelectorAll(".steps button").forEach(function (b) {
      b.addEventListener("click", function () { setTime(state.t + +b.getAttribute("data-step")); });
    });
    $("fmt-24").addEventListener("click", function () { setFormat("24"); });
    $("fmt-12").addEventListener("click", function () { setFormat("12"); });
    var typed = $("in-typed");
    typed.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); applyTyped(); }
      else if (e.key === "Escape") { typed.value = hhmm(state.t); setTimeError(""); }
    });
    typed.addEventListener("blur", applyTyped);
    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || inTextField(e.target)) return;
      if (e.key === "[") { e.preventDefault(); setTime(state.t - 60); }
      else if (e.key === "]") { e.preventDefault(); setTime(state.t + 60); }
    });
  }

  function setFormat(f) {
    state.f = f;
    storeFormat(f);
    $("in-typed").value = hhmm(state.t);
    setTimeError("");
    update();
  }

  /* ---- flight number ---- */

  /* Callsigns use the airline's ICAO prefix (VJC821); people know the IATA flight number (VJ821). */
  function flightNo(cs) {
    var pre = String(cs).slice(0, 3), num = String(cs).slice(3), al = (DATA.airlines || {})[pre];
    return al && /^[0-9]+[A-Z]?$/.test(num) ? al + num.replace(/^0+(?=\d)/, "") : String(cs);
  }
  function normFlight(s) {
    var t = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var m = /^([A-Z0-9]{2}[A-Z]?)0*([0-9]+[A-Z]?)$/.exec(t);
    return m ? m[1] + m[2] : t;
  }

  /* International flights by callsign: when each landed, its usual time and how much that varies. */
  var flightsByCs = null;
  function flightIndex() {
    if (flightsByCs) return flightsByCs;
    flightsByCs = {};
    sortedFlights().forEach(function (f) {
      if (!isInternational(f) || !f.cs) return;
      var e = flightsByCs[f.cs] || (flightsByCs[f.cs] = { cs: f.cs, no: flightNo(f.cs), origin: f.origin, type: f.type, wide: f.wide, landings: [] });
      e.landings.push({ day: f.day, min: f.min, wide: f.wide });
    });
    Object.keys(flightsByCs).forEach(function (k) {
      var e = flightsByCs[k], first = e.landings[0].min;
      // Unwrap around the first landing so 23:55 and 00:05 count as 10 minutes apart.
      var ms = e.landings.map(function (l) { return first + (wrap(l.min - first + DAY / 2) - DAY / 2); }).sort(function (a, b) { return a - b; });
      var med = ms[Math.floor((ms.length - 1) / 2)];
      e.usual = wrap(med);
      e.spread = ms.reduce(function (m, x) { return Math.max(m, Math.abs(x - med)); }, 0);
    });
    return flightsByCs;
  }
  function findFlight(text) {
    var q = normFlight(text), idx = flightIndex();
    if (!q) return null;
    if (idx[q]) return idx[q];
    for (var k in idx) if (normFlight(idx[k].no) === q) return idx[k];
    return null;
  }
  function airportName(code) {
    var a = (DATA.airports || {})[code];
    return a ? a[3] || a[2] : "";
  }

  function fillFlightList() {
    var idx = flightIndex();
    $("flight-list").innerHTML = Object.keys(idx).map(function (k) { return idx[k]; })
      .sort(function (a, b) { return a.no < b.no ? -1 : a.no > b.no ? 1 : 0; })
      .map(function (e) {
        return '<option value="' + esc(e.no) + '">' + esc((e.origin ? "from " + (airportName(e.origin) || e.origin) + ", " : "") + "usually lands " + hhmm(e.usual)) + "</option>";
      }).join("");
    var eg = SITE.example_flight_prefix && idx[Object.keys(idx).filter(function (k) { return k.indexOf(SITE.example_flight_prefix) === 0; })[0]];
    if (eg) $("in-flight").placeholder = "e.g. " + eg.no;
  }

  /* Choosing a flight sets the landing time, and its aircraft type sets the walk to immigration. With 3 or more days of landings it
     also sets early/late to the smallest choice that covers 80 percent of its landings. */
  function applyFlight(e) {
    state.fl = e.cs;
    state.t = e.usual;
    if (e.landings.length >= 3) state.buf = suggestedBuf(e, e.usual);
    update();
  }

  var BUFS = [0, 15, 30, 45];
  /* Minutes between each landing of a flight and time t, negative when it landed earlier. */
  function offsetsFrom(e, t) {
    return e.landings.map(function (l) { return wrap(l.min - t + DAY / 2) - DAY / 2; });
  }
  function covered(offs, buf) { return offs.filter(function (d) { return Math.abs(d) <= buf; }).length; }
  /* The smallest early/late choice that covers at least 80 percent of the flight's landings, or the largest. */
  function suggestedBuf(e, t) {
    var offs = offsetsFrom(e, t);
    for (var i = 0; i < BUFS.length; i++) if (covered(offs, BUFS[i]) >= 0.8 * offs.length) return BUFS[i];
    return BUFS[BUFS.length - 1];
  }
  /* A small strip under the early/late choices: each past landing of the chosen flight as a dot around the landing
     time, the chosen window shaded, and how many landings it covers. Landings more than an hour off sit at the edge. */
  function renderBufHint() {
    var host = $("buf-hint"), e = state.fl && flightIndex()[state.fl];
    if (!e || e.landings.length < 3 || (last && last.ev.own)) { host.hidden = true; host.innerHTML = ""; return; }
    host.hidden = false;
    var offs = offsetsFrom(e, state.t), n = offs.length, R = 60;
    var w = Math.max(220, $("buf-hint").clientWidth || 300), h = 34, pl = 6, pr = 6, iw = w - pl - pr;
    var X = function (d) { return pl + (Math.max(-R, Math.min(R, d)) + R) / (2 * R) * iw; };
    var out = '<svg width="' + w + '" height="' + (h + 14) + '" viewBox="0 0 ' + w + " " + (h + 14) + '" aria-hidden="true">';
    if (state.buf > 0) out += '<rect class="win" x="' + X(-state.buf) + '" y="2" width="' + (X(state.buf) - X(-state.buf)) + '" height="' + (h - 4) + '"/>';
    out += '<line class="grid" x1="' + pl + '" x2="' + (w - pr) + '" y1="' + (h / 2) + '" y2="' + (h / 2) + '"/>';
    out += '<line class="you" x1="' + X(0) + '" x2="' + X(0) + '" y1="2" y2="' + (h - 2) + '"/>';
    // Stack dots that fall on the same spot so each landing stays visible.
    var seen = {};
    offs.slice().sort(function (a, b) { return a - b; }).forEach(function (d) {
      var x = Math.round(X(d) / 5) * 5, k = seen[x] = (seen[x] || 0) + 1;
      var y = h / 2 + (k % 2 ? -1 : 1) * Math.floor(k / 2) * 5;
      out += '<circle class="' + (Math.abs(d) <= state.buf ? "you-dot" : "dot") + '" cx="' + X(d) + '" cy="' + Math.max(3, Math.min(h - 3, y)) + '" r="3"/>';
    });
    [-R, -30, 0, 30, R].forEach(function (v, i) {
      out += '<text class="tick" x="' + X(v) + '" y="' + (h + 11) + '" text-anchor="' + (i === 0 ? "start" : i === 4 ? "end" : "middle") + '">' +
        (v === 0 ? "your time" : (v > 0 ? "+" : "\u2212") + Math.abs(v)) + "</text>";
    });
    out += "</svg>";
    var c = covered(offs, state.buf), sug = suggestedBuf(e, state.t), far = offs.filter(function (d) { return Math.abs(d) > R; }).length;
    var text = state.buf + " min covers " + c + " of " + n + " past landings (" + Math.round(c / n * 100) + " percent).";
    if (sug !== state.buf) text += " " + sug + " min would cover " + covered(offs, sug) + ".";
    if (far) text += " " + far + " landed more than an hour off, shown at the edges.";
    host.innerHTML = out + '<p class="hint">' + esc(text) + "</p>";
  }
  function flightMessage() {
    var msg = $("flight-msg");
    if (!state.fl) { msg.textContent = ""; return; }
    var e = flightIndex()[state.fl];
    if (!e) { msg.textContent = ""; return; }
    var n = e.landings.length;
    msg.textContent = e.no + (e.origin ? " from " + (airportName(e.origin) || e.origin) : "") + ", " + (e.type || "aircraft unknown") + (e.wide ? " (wide)" : "") +
      ". Usually lands " + hhmm(e.usual) + ", based on " + n + " landing" + (n === 1 ? "" : "s") + "." + (n < 3 ? " Too few to judge how early or late it runs." : "");
  }

  /* Why a typed flight is not in the list: a domestic or cargo flight (no immigration), a partial number, or not in the data. */
  function flightMiss(raw) {
    var q = normFlight(raw), other = null, idx = flightIndex();
    sortedFlights().forEach(function (f) {
      if (f.cs && (normFlight(f.cs) === q || normFlight(flightNo(f.cs)) === q)) other = f;
    });
    if (other) {
      var no = flightNo(other.cs);
      if (other.cls === "domestic") return no + " is a domestic flight, so its passengers do not go through immigration.";
      if (other.cls === "cargo") return no + " is a cargo flight, so it carries no passengers.";
      return no + " is in the data, but its route could not be confirmed as international.";
    }
    var starts = Object.keys(idx).filter(function (k) { return normFlight(idx[k].no).indexOf(q) === 0 || k.indexOf(q) === 0; });
    if (q && starts.length) return starts.length + " international flight" + (starts.length === 1 ? "" : "s") + " start with \u201c" + raw + "\u201d. Pick one from the list.";
    return "\u201c" + raw + "\u201d did not land at " + DATA.home + " in the last " + DATA.days.length + " days of data. Set the landing time below.";
  }
  function wireFlight() {
    var inp = $("in-flight");
    fillFlightList();
    function tryApply(final) {
      var raw = inp.value.trim();
      if (!raw) { if (final && state.fl) { state.fl = ""; update(); } $("flight-err").hidden = true; return; }
      var e = findFlight(raw);
      if (e) { $("flight-err").hidden = true; if (e.cs !== state.fl || final) applyFlight(e); }
      else if (final) {
        if (state.fl) { state.fl = ""; update(); }
        $("flight-err").textContent = flightMiss(raw);
        $("flight-err").hidden = false;
      }
    }
    // A pick from the suggestion list arrives as one input event with a full match.
    inp.addEventListener("input", function () { if (findFlight(inp.value)) tryApply(false); });
    inp.addEventListener("change", function () { tryApply(true); });
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); tryApply(true); } });
    $("flight-clear").addEventListener("click", function () {
      inp.value = ""; state.fl = ""; $("flight-err").hidden = true; update(); inp.focus();
    });
  }

  /* ---- route map ---- */

  var routesFC = null;
  function mapReady() { return !!(window.AshaMap && window.ASHA_WORLD && DATA.home && DATA.airports && DATA.airports[DATA.home]); }

  /* One line per origin airport, as GeoJSON, so a MapLibre map could take the same object. */
  function buildRoutes() {
    var ap = DATA.airports, h = ap[DATA.home], by = {};
    sortedFlights().forEach(function (f) {
      if (isInternational(f) && f.origin && ap[f.origin]) by[f.origin] = (by[f.origin] || 0) + 1;
    });
    routesFC = {
      type: "FeatureCollection", features: Object.keys(by).map(function (o) {
        var a = ap[o];
        return {
          type: "Feature", properties: { id: o, label: o, title: o + ", " + (a[3] || a[2]) + ": " + by[o] + " flight" + (by[o] === 1 ? "" : "s") + " in the data" },
          geometry: { type: "LineString", coordinates: [[a[1], a[0]], [h[1], h[0]]] }
        };
      })
    };
    return routesFC;
  }

  function renderMap(st, nearOrigins) {
    var host = $("route-map");
    if (!mapReady()) { $("map-block").hidden = true; return; }
    var h = DATA.airports[DATA.home];
    var fl = st.fl ? flightIndex()[st.fl] : null;
    window.AshaMap.render(host, {
      land: window.ASHA_WORLD, routes: routesFC || buildRoutes(), home: { lon: h[1], lat: h[0], label: DATA.home },
      near: nearOrigins, selected: fl && fl.origin ? fl.origin : null,
      // Side by side with the table (wide screens), the map fills the same height as the table box.
      height: window.matchMedia && window.matchMedia("(min-width: 1024px)").matches ? host.clientHeight : 0
    });
  }

  // Rows drive the map: pointing at or focusing a row shows its route; a click, tap, Enter or Space pins it
  // so it stays shown (on touch screens there is no hover). Pinning the pinned row again unpins it.
  var pinnedRow = null;
  function wireMapHover() {
    var tb = document.querySelector("#flight-table tbody");
    function to(id) { if (mapReady()) window.AshaMap.hover($("route-map"), id); }
    function rowOf(e) { return e.target.closest && e.target.closest("tr[data-o]"); }
    function rest() { to(pinnedRow && tb.contains(pinnedRow) ? pinnedRow.getAttribute("data-o") : null); }
    function pin(tr) {
      if (pinnedRow) pinnedRow.classList.remove("pinned");
      pinnedRow = tr && tr !== pinnedRow ? tr : null;
      if (pinnedRow) pinnedRow.classList.add("pinned");
      rest();
    }
    tb.addEventListener("mouseover", function (e) { var tr = rowOf(e); if (tr) to(tr.getAttribute("data-o")); });
    tb.addEventListener("mouseleave", rest);
    tb.addEventListener("focusin", function (e) { var tr = rowOf(e); if (tr) to(tr.getAttribute("data-o")); });
    tb.addEventListener("focusout", function (e) { if (!tb.contains(e.relatedTarget)) rest(); });
    tb.addEventListener("click", function (e) { var tr = rowOf(e); if (tr) pin(tr); });
    tb.addEventListener("keydown", function (e) {
      var tr = rowOf(e);
      if (!tr) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pin(tr); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        var next = e.key === "ArrowDown" ? tr.nextElementSibling : tr.previousElementSibling;
        if (next && next.hasAttribute("data-o")) { e.preventDefault(); next.focus(); }
      }
    });
  }

  /* ---- recommendation card and tiles ---- */

  var VERDICT_TEXT = { book: "Book fast track", consider: "Worth considering", skip: "Skip it" };

  /* A share as "about N%" in whole percent; a share above 0 and under half a percent reads "under 1%". */
  function pctText(p) { return p > 0 && p < 0.005 ? "under 1%" : "about " + Math.round(p * 100) + "%"; }
  function dayText(n) { return n + " day" + (n === 1 ? "" : "s"); }

  /* The number the verdict uses (R4.4). An unknown flight with an early/late window gets a share of the time over the
     last N days; a known flight, or a window of 0, gets a count of days. `c` is one entry of ev.count. */
  function countSentence(c, ev, st, thr) {
    thr = thr || st.tol;
    // Over the max wait plus the margin (the book test, D12) names both, so the number on the card is the one that decided.
    var over = thr === st.tol ? thr + " min" : thr + " min (your " + st.tol + " min max wait plus " + ev.margin + ")";
    var win = ev.buf > 0 ? "between " + hhmm(ev.t - ev.buf) + " and " + hhmm(ev.t + ev.buf) : "at " + hhmm(ev.t);
    if (!ev.own && ev.buf > 0) {
      return "Landing " + win + ", the wait ran over " + over + " <strong>" + pctText(c.p) + "</strong> of the time over the last " + dayText(c.n) + ".";
    }
    return "On <strong>" + c.x + " of the last " + dayText(c.n) + "</strong>, " + (ev.own ? "passengers on " + flightNo(st.fl) : "people landing " + win) +
      " waited over " + over + ".";
  }
  /* How far over the max wait it ran, typically, on the days (or minutes) that ran over; empty when none did. */
  function overrunLine(c) {
    if (c.over === null || c.over === undefined) return "";
    var n = Math.round(c.over);
    return "When it ran over, it was typically <strong>" + (n < 1 ? "under 1 min" : n + " min") + "</strong> over your max wait.";
  }
  /* The same as a clause for the line under the verdict word ("it ran over ..."). */
  function countClause(c, ev) {
    return !ev.own && ev.buf > 0 ? "it ran over " + pctText(c.p) + " of the time" : "it ran over on " + c.x + " of the last " + dayText(c.n);
  }
  var SCEN_LABEL = {
    slow: "If immigration handles fewer passengers an hour than assumed, or flights are fuller (an assumption, not data)",
    fast: "If immigration handles more passengers an hour than assumed, or flights are emptier (an assumption, not data)"
  };

  function renderCard(ev, st, model) {
    var ft = CFG.fastTrack || {};
    var lines = [], d = ev.dist, nDays = DATA.days.length;
    lines.push("Likely wait <strong>" + mins(ev.est) + "</strong>, between " + Math.round(d.p10) + " and " + Math.round(d.p90) + " min on 8 days in 10" +
      (d.noData ? "" : " (" + dayText(d.n) + ")") + ". Your max wait is " + st.tol + " min.");
    if (d.noData) lines.push("No tracker data for this time on any day, so these figures use all days.");
    // The line that decided the verdict: book is decided at the max wait plus the margin, consider and skip at the max wait.
    lines.push(ev.verdict === "book" ? countSentence(ev.countBook, ev, st, st.tol + ev.margin) : countSentence(ev.count.mid, ev, st));
    var over = overrunLine(ev.count.mid);
    if (over && ev.count.mid.p >= 0.01) lines.push(over);
    ["slow", "fast"].forEach(function (k) {
      lines.push(SCEN_LABEL[k] + ": " + countSentence(ev.count[k], ev, st).replace(/<\/?strong>/g, "").replace(/^./, function (c) { return c.toLowerCase(); }));
    });
    if (ev.flightKnown) {
      var no = flightNo(st.fl);
      if (ev.own) lines.push("These figures use only the " + dayText(ev.usableLandings) + " " + no + " landed, at its time each day. The landing time and early/late choice above do not change them.");
      else lines.push(no + " has " + ev.usableLandings + " usable landing" + (ev.usableLandings === 1 ? "" : "s") + " in the data, fewer than the " + CFG.minFlightDays + " needed for its own figures. These are the figures for landing at its usual time, " + hhmm(ev.t) + ".");
    }
    var why = "";
    if (ev.byScenario) {
      why = '<p class="verdict-why">Usually under your max wait (' + esc(countClause(ev.count.mid, ev)) + "), but if immigration handles fewer passengers an hour than assumed, " +
        esc(countClause(ev.count.slow, ev)) + ".</p>";
    }

    var gapMinutes = 0;
    model.masks.forEach(function (mk) { mk.forEach(function (g) { if (g) gapMinutes++; }); });
    var conf = "Based on the last " + nDays + " day" + (nDays === 1 ? "" : "s") + " of flight data (up to " + (DATA.window_days || 90) + "). " +
      (gapMinutes ? nf(gapMinutes) + " minutes had no tracker data. Each day is left out where its data is missing" +
        (!ev.own && !d.noData && d.n < nDays ? ", so your time uses " + d.n + " of the " + nDays + " days" : "") + ". " : "") + (model.holiday ? currentHoliday().name + " peak adjustment is on (" + holidayEffect() + ")." : "No holiday adjustment on this date.");

    var steps = ["skip", "consider", "book"].map(function (k) {
      return '<li' + (k === ev.verdict ? ' class="on" aria-current="true"' : "") + ">" +
        k + "</li>";
    }).join("");

    $("card").className = "card v-" + ev.verdict;
    $("card").innerHTML =
      '<div class="card-top"><div><p class="label">' + (ev.own ? esc(flightNo(st.fl)) + ", usually landing at " : "landing at ") + hhmm(ev.t) + "</p>" +
      '<h2 class="verdict">' + VERDICT_TEXT[ev.verdict] + "</h2></div>" +
      '<ol class="scale" aria-hidden="true">' + steps + "</ol></div>" + why +
      '<ul class="why plain">' + lines.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ul>";
    $("ft").innerHTML =
      "<div><dt>fast track price</dt><dd>" + esc(ft.priceNote) + "</dd></div>" +
      "<div><dt>how to book</dt><dd>" + esc(ft.howToBook) + "</dd></div>" +
      "<div><dt>confidence " + infoTip("conf", "confidence", esc(conf), true) + "</dt><dd>" + nDays + " day" + (nDays === 1 ? "" : "s") + " of flight data</dd></div>";
  }

  /* An "i" button whose help text shows on hover and on focus (so a tap works too). Escape hides it. */
  function infoTip(id, about, html, end) {
    return '<span class="tipwrap' + (end ? " tip-end" : "") + '"><button type="button" class="info" aria-label="About ' + about +
      '" aria-describedby="tip-' + id + '">i</button><span role="tooltip" id="tip-' + id + '" class="tip">' + html + "</span></span>";
  }

  function tile(id, label, value, note, help) {
    return '<div class="tile"><p class="label">' + label + " " + infoTip(id, label, help, id === "rank" || id === "fl") + '</p><p class="num">' + value +
      '</p><p class="note">' + note + "</p></div>";
  }

  function renderTiles(ev, st) {
    var fl = ev.flightsInWindow;
    var flText = fl == null ? "n/a" : (Math.round(fl * 10) / 10).toString();
    var win = ev.buf === 0 ? "at " + hhmm(ev.t) : hhmm(ev.t - ev.buf) + " to " + hhmm(ev.t + ev.buf);
    $("tiles").innerHTML =
      tile("est", "wait", Math.round(ev.est) + " min", "8 days in 10: " + Math.round(ev.range.lo) + " to " + Math.round(ev.range.hi),
        "The median wait at your time across the recent days of data. The range is the 10th to 90th percentile of those days, so it shows how much the wait changes from day to day under one capacity estimate.") +
      tile("before", "hour before", "~" + nf(round10(ev.before)), "passengers",
        "International passengers reaching immigration in the hour before you, on an average day. They are the queue ahead of you.") +
      tile("fl", "flights", flText, win,
        "International flights landing in your early/late window, on an average day.") +
      tile("rank", "busier times", Math.round(ev.share * 100) + "%", "of the day",
        "Share of the day with a longer median wait than at your time.");
  }

  /* ---- charts ---- */

  var SVGNS = "http://www.w3.org/2000/svg";
  var M = { l: 48, r: 12, t: 14, b: 44 };
  var H = 280;

  function niceMax(v) {
    var steps = [10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 5000];
    for (var i = 0; i < steps.length; i++) if (v <= steps[i]) return steps[i];
    return Math.ceil(v / 1000) * 1000;
  }

  /* A scale from minute of day to x pixels and from value to y pixels. */
  function makeScales(w, ymax) {
    var iw = w - M.l - M.r, ih = H - M.t - M.b;
    return {
      iw: iw, ih: ih,
      x: function (m) { return M.l + (m / DAY) * iw; },
      y: function (v) { return M.t + ih - (v / ymax) * ih; },
      toMin: function (px) { return Math.max(0, Math.min(DAY - 1, Math.floor(((px - M.l) / iw) * DAY))); }
    };
  }

  function axes(sc, ymax, yTitle, w) {
    var out = "";
    var tickEvery = w < 520 ? 6 : 3;
    var ticks = 4;
    for (var i = 0; i <= ticks; i++) {
      var v = (ymax / ticks) * i, y = sc.y(v);
      out += '<line class="grid" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + y + '" y2="' + y + '"/>' +
        '<text class="tick" x="' + (M.l - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(v) + "</text>";
    }
    for (var h = 0; h <= 24; h += tickEvery) {
      var x = sc.x(h * 60);
      out += '<line class="tickmark" x1="' + x + '" x2="' + x + '" y1="' + (H - M.b) + '" y2="' + (H - M.b + 4) + '"/>' +
        '<text class="tick" x="' + x + '" y="' + (H - M.b + 18) + '" text-anchor="' + (h === 0 ? "start" : h === 24 ? "end" : "middle") + '">' + hourTick(h) + "</text>";
    }
    out += '<text class="axis-title" x="' + (M.l + sc.iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">Time passengers reach the immigration hall (local)</text>';
    out += '<text class="axis-title" transform="translate(12 ' + (M.t + sc.ih / 2) + ') rotate(-90)" text-anchor="middle">' + yTitle + "</text>";
    return out;
  }

  /* Shaded buffer window and the marker for the user's time. Splits in two if it wraps midnight. */
  function windowAndMarker(sc, ev, st) {
    var lo = ev.hall - ev.buf, hi = ev.hall + ev.buf, out = "";
    function rect(a, b) {
      return '<rect class="win" x="' + sc.x(a) + '" y="' + M.t + '" width="' + Math.max(1.5, sc.x(b) - sc.x(a)) + '" height="' + sc.ih + '"/>';
    }
    if (ev.buf > 0) {
      if (lo < 0) { out += rect(0, hi) + rect(DAY + lo, DAY); }
      else if (hi > DAY) { out += rect(lo, DAY) + rect(0, hi - DAY); }
      else out += rect(lo, hi);
    }
    return out;
  }

  function markerLine(sc, ev) {
    var x = sc.x(ev.hall + 0.5);
    var anchor = ev.hall > DAY * 0.8 ? "end" : "start";
    var tx = anchor === "end" ? x - 5 : x + 5;
    return '<line class="you" x1="' + x + '" x2="' + x + '" y1="' + M.t + '" y2="' + (H - M.b) + '"/>' +
      '<text class="you-label" x="' + tx + '" y="' + (M.t + 11) + '" text-anchor="' + anchor + '">You: lands ' + hhmm(ev.t) + '</text>';
  }

  function setupInteraction(host, sc, readoutEl, readoutFor, defaultMin, slot) {
    var svg = host.querySelector("svg");
    var cursor = svg.querySelector(".cursor");
    var cur = null;
    function show(m) {
      cur = m;
      if (m == null) {
        cursor.setAttribute("visibility", "hidden");
        readoutEl.innerHTML = readoutFor(defaultMin, true);
        return;
      }
      var s = Math.floor(m / slot) * slot;
      var x1 = sc.x(s), x2 = sc.x(s + slot);
      cursor.setAttribute("x", x1);
      cursor.setAttribute("width", Math.max(2, x2 - x1));
      cursor.setAttribute("visibility", "visible");
      readoutEl.innerHTML = readoutFor(m, false);
    }
    function fromEvent(e) {
      var r = svg.getBoundingClientRect();
      return sc.toMin(e.clientX - r.left);
    }
    svg.addEventListener("pointerdown", function (e) { show(fromEvent(e)); });
    svg.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.buttons) show(fromEvent(e)); });
    svg.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") show(null); });
    svg.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 60 : slot;
      if (e.key === "ArrowRight") { show(wrap((cur == null ? defaultMin : cur) + step)); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { show(wrap((cur == null ? defaultMin : cur) - step)); e.preventDefault(); }
      else if (e.key === "Escape") show(null);
    });
    svg.addEventListener("blur", function () { show(null); });
    show(null);
  }

  /* How the hall minute is reached, for the chart summaries: the walk, plus the middle of the deplaning spread. */
  function walkText(ev) {
    return ev.walk + " min walk after landing at " + hhmm(ev.t) + ", plus about " + Math.round(CFG.deplaneSpreadMin / 2) + " min for your place in the plane. The front and back of the plane differ by up to " + CFG.deplaneSpreadMin + " min";
  }
  function svgOpen(w, titleId, title, descId, desc) {
    return '<svg xmlns="' + SVGNS + '" width="' + w + '" height="' + H + '" viewBox="0 0 ' + w + " " + H +
      '" role="img" tabindex="0" aria-labelledby="' + titleId + " " + descId + '" focusable="true">' +
      '<title id="' + titleId + '">' + esc(title) + '</title><desc id="' + descId + '">' + esc(desc) + "</desc>";
  }

  /* Quiet and busy day at a slot: the 10th and 90th percentile of the days with data, so one odd day does not pin a dot to the floor or ceiling. */
  function slotSpread(vals, imp, s) {
    var known = [];
    vals.forEach(function (v, d) { if (!imp[s][d]) known.push(v[s]); });
    return known.length ? { lo: quantile(known, 0.1), hi: quantile(known, 0.9) } : null;
  }

  function chart1(model, ev, st) {
    var host = $("chart1");
    var w = Math.max(280, host.clientWidth);
    var slots = 96, per = 15;
    var nDays = model.days.length;
    var dayVals = model.arrivals.map(function (a) {
      var v = [];
      for (var s = 0; s < slots; s++) { var t = 0; for (var i = 0; i < per; i++) t += a[s * per + i]; v.push(t); }
      return v;
    });
    // A day with a gap anywhere in a 15-minute slot is left out of that slot's bar and dots (dayImp[slot][day]).
    var meanVals = [], dayImp = [], slotDays = [];
    for (var s = 0; s < slots; s++) {
      var flags = model.masks.map(function (mk) {
        for (var i = 0; i < per; i++) if (mk[s * per + i]) return true;
        return false;
      });
      dayImp.push(flags);
      var known = dayVals.filter(function (v, di) { return !flags[di]; }).map(function (v) { return v[s]; });
      slotDays.push(known.length);
      meanVals.push(mean(known.length ? known : dayVals.map(function (v) { return v[s]; })));
    }
    var anyLeftOut = slotDays.some(function (n) { return n < nDays; });
    // Scale to the bars and to the busy-day dots, so no dot is drawn clipped at the top edge.
    var dotCap = 0;
    for (var q = 0; q < slots; q++) {
      var sp0 = slotSpread(dayVals, dayImp, q);
      if (sp0 && sp0.hi > dotCap) dotCap = sp0.hi;
    }
    var ymax = niceMax(Math.max(Math.max.apply(null, meanVals) * 1.1, dotCap) * 1.05);
    var sc = makeScales(w, ymax);
    var bw = Math.max(1, sc.iw / slots - 1);

    var peak = 0;
    meanVals.forEach(function (v, i) { if (v > meanVals[peak]) peak = i; });
    var yourSlot = Math.floor(ev.hall / per);
    var desc = "Bar chart over 24 hours starting at " + hhmm(0) + ". Busiest 15 minutes are " + hhmm(peak * per) + " to " + hhmm((peak + 1) * per) +
      " with about " + nf(round10(meanVals[peak])) + " passengers. At your time, " + hhmm(yourSlot * per) + ", the average is about " + nf(round10(meanVals[yourSlot])) + ".";

    var out = svgOpen(w, "c1t", "Passengers arriving at immigration by time of day", "c1d", desc);
    out += axes(sc, ymax, "Passengers per 15 min", w);
    out += windowAndMarker(sc, ev, st);
    for (var k = 0; k < slots; k++) {
      var x = sc.x(k * per) + 0.5, y = sc.y(meanVals[k]);
      var h = Math.max(0, H - M.b - y);
      out += '<rect class="bar" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '"/>';
    }
    // Day marks: a quiet and a busy day (10th and 90th percentile) at each time, skipping days with missing data there.
    if (nDays > 1) {
      for (var k2 = 0; k2 < slots; k2++) {
        var sp = slotSpread(dayVals, dayImp, k2);
        if (!sp) continue;
        var cx = sc.x(k2 * per) + bw / 2 + 0.5;
        out += '<circle class="dot" cx="' + cx + '" cy="' + sc.y(sp.lo) + '" r="2"/>';
        if (sp.hi !== sp.lo) out += '<circle class="dot" cx="' + cx + '" cy="' + sc.y(sp.hi) + '" r="2"/>';
      }
    }
    out += markerLine(sc, ev);
    out += '<rect class="cursor" y="' + M.t + '" height="' + sc.ih + '" visibility="hidden"/>';
    out += "</svg>";
    host.innerHTML = out;

    // The visible summary gives the key values in bold; the chart's own description (desc) keeps the full detail for screen readers.
    var B = function (t) { return "<strong>" + esc(t) + "</strong>"; };
    var yours = meanVals[yourSlot], share = meanVals[peak] ? Math.round(yours / meanVals[peak] * 100) : 0;
    var walkNote = walkText(ev);
    var sum1 = "You reach immigration at about " + B(hhmm(ev.hall)) + " (" + walkNote + "). " +
      "In the 15 minutes from " + B(hhmm(yourSlot * per)) + ", about " + B(nf(round10(yours)) + " passengers") + " arrive, " +
      (yourSlot === peak ? "the busiest time of day." : B(share + " percent") + " of the busiest time.") +
      " The busiest 15 minutes are " + B(hhmm(peak * per) + " to " + hhmm((peak + 1) * per)) + ", with about " + B(nf(round10(meanVals[peak])) + " passengers") + ".";
    if (ev.buf > 0) sum1 += " The shaded band is your " + ev.buf + " minute early/late window.";
    if (anyLeftOut) sum1 += " Where the tracker missed part of a day, that day is left out of the average at those times.";
    $("summary1").innerHTML = sum1;

    function readout(m, isDefault) {
      var s = Math.floor(m / per);
      var sp = slotSpread(dayVals, dayImp, s), lo = sp ? sp.lo : NaN, hi = sp ? sp.hi : NaN;
      return "<strong>" + (isDefault ? "Your time, " : "") + hhmm(s * per) + " to " + hhmm((s + 1) * per) + "</strong>: about " + nf(round10(meanVals[s])) +
        " passengers on average over " + (slotDays[s] && slotDays[s] < nDays ? slotDays[s] + " of the last " : "the last ") + nDays + " day" + (nDays === 1 ? "" : "s") + (isFinite(lo) && nDays > 1 ? ", from " + nf(round10(lo)) + " on a quiet day to " + nf(round10(hi)) + " on a busy one." : ".");
    }
    setupInteraction(host, sc, $("readout1"), readout, ev.hall, per);
  }

  /* How early or late the chosen flight has landed, one dot per day in the data, against its usual (median) landing time.
     The data has no schedule, so "early" and "late" mean earlier or later than the flight usually lands. */
  function chart3() {
    var block = $("chart3-block"), e = state.fl && flightIndex()[state.fl];
    if (!e) { block.hidden = true; return; }
    block.hidden = false;
    $("c3-title").textContent = "How early or late " + e.no + " lands";
    var host = $("chart3"), w = Math.max(280, host.clientWidth);
    if (e.landings.length < 2) {
      host.innerHTML = "";
      $("summary3").textContent = e.no + " landed once in the last " + DATA.days.length + " days, so there is nothing to compare it with.";
      return;
    }
    var days = DATA.days.map(function (d) { return d.date; }), n = days.length;
    var devs = e.landings.map(function (l) { return { day: l.day, d: wrap(l.min - e.usual + DAY / 2) - DAY / 2 }; });
    var worst = devs.reduce(function (m, x) { return Math.max(m, Math.abs(x.d)); }, 0);
    var ymax = niceMax(Math.max(worst * 1.15, 15));
    var iw = w - M.l - M.r, ih = H - M.t - M.b;
    var X = function (i) { return M.l + (n > 1 ? i / (n - 1) : 0.5) * iw; };
    var Y = function (v) { return M.t + ih / 2 - (v / ymax) * (ih / 2); };
    var early = devs.filter(function (x) { return x.d < -5; }).length, late = devs.filter(function (x) { return x.d > 5; }).length;
    var onTime = devs.length - early - late;
    var avgAbs = devs.reduce(function (t, x) { return t + Math.abs(x.d); }, 0) / devs.length;
    var desc = e.no + " landed " + devs.length + " times in the last " + n + " days. " + early + " earlier than usual by more than 5 minutes, " +
      onTime + " within 5 minutes, " + late + " later by more than 5 minutes. The biggest gap from the usual time is " + Math.round(worst) + " minutes.";
    var out = svgOpen(w, "c3t", e.no + " landing time against its usual time", "c3d", desc);
    [-ymax, -ymax / 2, 0, ymax / 2, ymax].forEach(function (v) {
      out += '<line class="grid" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>' +
        '<text class="tick" x="' + (M.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + (v > 0 ? "+" : "") + Math.round(v) + "</text>";
    });
    out += '<line class="mid" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    [0, n - 1].forEach(function (i) {
      out += '<text class="tick" x="' + X(i) + '" y="' + (H - M.b + 18) + '" text-anchor="' + (i === 0 ? "start" : "end") + '">' + esc(shortDate({ date: days[i] })) + "</text>";
    });
    out += '<text class="axis-title" x="' + (M.l + iw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">Day</text>';
    out += '<text class="axis-title" transform="translate(12 ' + (M.t + ih / 2) + ') rotate(-90)" text-anchor="middle">Minutes early (-) or late (+)</text>';
    devs.forEach(function (x) {
      var i = days.indexOf(x.day);
      if (i >= 0) out += '<circle class="you-dot" cx="' + X(i) + '" cy="' + Y(x.d) + '" r="4"><title>' + esc(shortDate({ date: x.day }) + ": " + (x.d === 0 ? "usual time" : Math.abs(Math.round(x.d)) + " min " + (x.d < 0 ? "early" : "late"))) + "</title></circle>";
    });
    out += "</svg>";
    host.innerHTML = out;
    var B = function (t) { return "<strong>" + esc(t) + "</strong>"; };
    $("summary3").innerHTML = "Usually lands " + B(hhmm(e.usual)) + ". Over " + B(devs.length + " landings") + ": " + B(early + " early") + ", " + B(onTime + " within 5 minutes") + ", " +
      B(late + " late") + ". On average it lands " + B(Math.round(avgAbs) + " minutes") + " from its usual time, and at most " + B(Math.round(worst) + " minutes") + ".";
  }
  function chart2(model, ev, st) {
    var host = $("chart2");
    var w = Math.max(280, host.clientWidth);
    var med = model.p50Mid, lo = model.p10Mid, hi = model.p90Mid;
    var maxMed = Math.max.apply(null, med), maxHi = Math.max.apply(null, hi);
    var ymax = niceMax(Math.max(maxMed * 1.2, st.tol * 2, Math.min(maxHi, st.tol * 4)) * 1.05);
    var clip = function (v) { return Math.min(v, ymax); };
    var clipped = maxHi > ymax;
    var sc = makeScales(w, ymax);
    var nDays = model.days.length;

    var peak = 0;
    med.forEach(function (v, i) { if (v > med[peak]) peak = i; });
    var over = 0;
    med.forEach(function (v) { if (v >= st.tol) over++; });
    var desc = "Line chart of the median wait over 24 hours starting at " + hhmm(0) + ", across the last " + nDays + " days. The median peaks at about " + Math.round(med[peak]) +
      " minutes around " + hhmm(peak) + ", with 8 days in 10 between " + Math.round(lo[peak]) + " and " + Math.round(hi[peak]) + ". The median is at or above your " + st.tol + " minute max wait for people reaching immigration during " + (Math.round(over / 6) / 10) +
      " hours of the day. At your time the median is " + Math.round(ev.est) + " minutes.";

    var out = svgOpen(w, "c2t", "Immigration wait by landing time", "c2d", desc);
    out += axes(sc, ymax, "Wait (minutes)", w);
    out += windowAndMarker(sc, ev, st);
    var top = [], bottom = [], line = [];
    for (var m = 0; m < DAY; m += 5) {
      top.push(sc.x(m) + "," + sc.y(clip(hi[m])));
      bottom.unshift(sc.x(m) + "," + sc.y(clip(lo[m])));
      line.push(sc.x(m) + "," + sc.y(med[m]));
    }
    out += '<polygon class="band" points="' + top.join(" ") + " " + bottom.join(" ") + '"/>';
    var ty = sc.y(st.tol);
    out += '<line class="tol" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + ty + '" y2="' + ty + '"/>' +
      '<text class="tol-label" x="' + (w - M.r - 4) + '" y="' + (ty - 5) + '" text-anchor="end">Your max wait: ' + st.tol + " min</text>";
    out += '<polyline class="mid" points="' + line.join(" ") + '"/>';
    out += markerLine(sc, ev);
    out += '<circle class="you-dot" cx="' + sc.x(ev.hall + 0.5) + '" cy="' + sc.y(clip(ev.est)) + '" r="4.5"/>';
    out += '<rect class="cursor" y="' + M.t + '" height="' + sc.ih + '" visibility="hidden"/>';
    out += "</svg>";
    host.innerHTML = out;
    var B = function (t) { return "<strong>" + esc(t) + "</strong>"; };
    var walkNote = walkText(ev);
    // Stretches of the day (by time reaching immigration) when the median wait is at or over the max wait, rounded to 5 minutes.
    var runs = [], first = -1, k2;
    for (k2 = 0; k2 < DAY; k2++) {
      var hot = med[k2] >= st.tol;
      if (hot && first < 0) first = k2;
      if (!hot && first >= 0) { runs.push([first, k2]); first = -1; }
    }
    if (first >= 0) runs.push([first, DAY]);
    if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][1] === DAY) {
      runs[0][0] = runs.pop()[0] - DAY;
    }
    // Stretches less than 15 minutes apart read as one.
    for (var q2 = runs.length - 1; q2 > 0; q2--) if (runs[q2][0] - runs[q2 - 1][1] < 15) { runs[q2 - 1][1] = runs[q2][1]; runs.splice(q2, 1); }
    var r5 = function (m) { return Math.round(m / 5) * 5; };
    var longText;
    if (!runs.length) longText = "The median wait stays under your max wait all day.";
    else if (over >= DAY) longText = "The median wait is at or over your max wait all day.";
    else if (runs.length <= 3) longText = "The median wait is at or over your max wait for people reaching immigration " +
      runs.map(function (r) { return B("from " + hhmm(r5(r[0])) + " to " + hhmm(r5(r[1]))); }).join(" and ") + ".";
    else longText = "The median wait is at or over your max wait in " + runs.length + " separate stretches, " + B(Math.round(over / 6) / 10 + " hours") + " in total.";
    var sum2 = "At about " + B(hhmm(ev.hall)) + " (" + walkNote + ") the median wait is " + B(Math.round(ev.est) + " minutes") + ", " +
      (ev.est >= st.tol ? "at or over" : "under") + " your " + B(st.tol + " minute") + " max wait, with about " + B(Math.round(model.meanOpen[ev.hall]) + " of " + model.cap.booths.max + " booths") + " open. " + longText +
      " The longest median wait is about " + B(Math.round(med[peak]) + " minutes") + ", for people reaching immigration at " + B(hhmm(peak)) + "." +
      " The line is the median across " + B(nDays + " day" + (nDays === 1 ? "" : "s")) + ". The shaded band is the middle 80 percent of those days (10th to 90th percentile). It shows how much days differ under one capacity estimate, and it does not include the chance that immigration clears more or fewer passengers an hour than assumed." +
      (clipped ? " The band is cut off at " + ymax + " minutes." : "");
    $("summary2").innerHTML = sum2;

    function readout(m, isDefault) {
      return "<strong>" + (isDefault ? "Your time, reaching the hall at " : "") + hhmm(m) + "</strong>: median wait " + Math.round(med[m]) +
        " min, middle 80 percent of days " + Math.round(lo[m]) + " to " + Math.round(hi[m]) + " min (about " + Math.round(model.meanOpen[m]) + " booths open).";
    }
    setupInteraction(host, sc, $("readout2"), readout, ev.hall, 1);
  }

  /* ---- table ---- */

  /* The pipeline's notes are written for the data, so the table gives a plain reason for any flight that is not high confidence. */
  var CONF_RANK = { high: 0, medium: 1, low: 2 };
  function confReason(note) {
    var n = String(note || ""), out = [];
    if (/no type or route/.test(n)) out.push("charter operator, aircraft and route unknown");
    else if (/type unknown/.test(n)) out.push("aircraft unknown, seats guessed");
    if (/flight_no_heuristic|foreign_carrier/.test(n)) out.push("route not confirmed");
    if (/coverage gap/.test(n)) out.push("near a gap in the tracker data");
    return out;
  }
  function renderTable(model, st, ev) {
    var lf = model.holiday ? CFG.loadFactor.holiday : CFG.loadFactor.ordinary;
    var upl = model.holiday ? CFG.holidayTrafficUplift : 1;
    var gapDays = 0, nDays = 0, byFlight = {};
    model.days.forEach(function (d, i) {
      if (weekdayOf(d.date) !== st.wd) return;
      nDays++;
      var hasGap = false;
      for (var x = st.t - 60; x <= st.t + 60; x++) if (model.masks[i][wrap(x)]) hasGap = true;
      if (hasGap) gapDays++;
      model.byDay[i].forEach(function (f) {
        if (!isInternational(f) || !inWindow(f.min, st.t, 60)) return;
        (byFlight[f.cs] || (byFlight[f.cs] = [])).push(f);
      });
    });
    // One row per flight number: the same flight lands at about the same time on each of these weekdays.
    var rows = Object.keys(byFlight).map(function (cs) {
      var list = byFlight[cs];
      return {
        cs: cs, list: list, f: list[list.length - 1], min: Math.round(median(list.map(function (f) { return f.min; }))),
        seats: mean(list.map(function (f) { return f.seats; }))
      };
    });
    rows.sort(function (a, b) { return a.min - b.min; });
    var wdName = WD_NAMES[st.wd];
    $("table-sub").textContent = "Flights that usually land on a " + wdName + " within 60 minutes of " + hhmm(st.t) + ". Based on " + nDays + " " + wdName + (nDays === 1 ? "" : "s") + " of data. Est. passengers are seats times a load factor" +
      (model.holiday ? " (the holiday one)" : "") + " and are not counted passengers.";
    if (ev && ev.mix && ev.mix.flights) {
      $("table-sub").textContent += " Around your landing time " + ev.mix.wideFlights + " of " + ev.mix.flights + " international flights (" + Math.round(ev.mix.share * 100) +
        "% of passengers) are wide bodies. " + (ev.flightKnown ? "Your flight's own aircraft type sets your walk to immigration (" + ev.walk + " min)." :
          "That mix sets your walk to immigration at " + ev.walk + " min, between " + CFG.taxiWalkMin.narrow + " for narrow bodies and " + CFG.taxiWalkMin.wide + " for wide bodies.");
    }
    var tb = document.querySelector("#flight-table tbody");
    pinnedRow = null;
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="6">No international flights in this window on ' + wdName + "s.</td></tr>";
    } else {
      tb.innerHTML = rows.map(function (r) {
        var f = r.f;
        var conf = "high", reasons = [];
        r.list.forEach(function (x) {
          var c = String(x.conf || "high").toLowerCase();
          if ((CONF_RANK[c] || 0) > CONF_RANK[conf]) conf = c;
          confReason(x.note).forEach(function (t) { if (reasons.indexOf(t) < 0) reasons.push(t); });
        });
        var confCell = conf === "low" ? '<span class="flag">Low</span>' : conf === "medium" ? "Medium" : "High";
        if (conf !== "high" && reasons.length) confCell += ": " + esc(reasons.join("; "));
        return "<tr" + (f.origin ? ' data-o="' + esc(f.origin) + '" tabindex="0"' : "") + (r.cs === st.fl ? ' class="mine"' : "") + "><td>" + hhmm(r.min) + "</td><td>" + esc(r.cs ? flightNo(r.cs) : "No callsign") + "</td><td>" +
          (f.origin ? esc(f.origin) + (f.country ? ", " + esc(f.country) : "") : "Unknown") + "</td><td>" + (esc(f.type) || "Unknown") + (f.wide ? " (wide)" : "") + '</td><td class="num">' +
          nf(r.seats * lf) + "</td><td>" + confCell + "</td></tr>";
      }).join("");
    }
    var note = rows.length ? "Each flight is listed once, at its usual landing time. " : "";
    if (gapDays) note += "No flight data for part of this window on " + (nDays === 1 ? "the " + wdName : gapDays + " of the " + nDays + " " + wdName + "s") + ". The table has fewer flights than really landed. The charts leave those days out at these times.";
    if (upl !== 1) note += (note ? " " : "") + "The holiday multiplier (" + upl + ") applies to the charts only.";
    $("table-note").textContent = note.trim();
    var near = {};
    rows.forEach(function (r) { if (r.f.origin) near[r.f.origin] = true; });
    renderMap(st, Object.keys(near));
  }

  /* ---- how this works ---- */
  /* Each peak's next or current window, counted from the chosen date. */
  function holidayList() {
    var ms = parseDate(state.date);
    var parts = (CFG.holidays || []).map(function (r) {
      var w = ruleWindow(r, ms);
      if (!w) return "";
      return r.name + " (" + fullMs(w.start) + " to " + fullMs(w.end) + (w.anchor != null ? ", lunar new year on " + shortMs(w.anchor) : "") + ")";
    }).filter(Boolean);
    return parts.length ? "The next peaks from your date are " + parts.join("; ") + "." : "This airport has no holiday peaks set.";
  }

  /* How far the slow scenario moves the peak, against the range at the same peak, from the model itself. */
  function capacityFacts(model) {
    if (!model.capFacts) {
      var sec = CFG.booths.secondsPerPassenger, pk = 0, slowPeak = 0;
      model.p50Mid.forEach(function (v, i) { if (v > model.p50Mid[pk]) pk = i; });
      for (var m = 0; m < DAY; m++) slowPeak = Math.max(slowPeak, distAt(model, m, "slow").median);
      model.capFacts = { less: Math.round((1 - sec.mid / sec.slow) * 100), slowPeak: slowPeak, midP90: model.p90Mid[pk], midPeak: model.p50Mid[pk] };
    }
    return model.capFacts;
  }
  function rangeNote() {
    var f = capacityFacts(last.model), sec = CFG.booths.secondsPerPassenger;
    return "<strong>The range shows how days differ, under one capacity estimate.</strong> It is the middle 80 percent of the days in the data, and it holds no allowance for immigration clearing more or fewer passengers an hour than assumed. That assumption moves the wait more than the range does: with officers at " +
      sec.slow + " seconds a passenger instead of " + sec.mid + " (" + f.less + " percent less capacity), the median wait at the busiest time is " + Math.round(f.slowPeak) + " minutes. At the assumed speed the median there is " + Math.round(f.midPeak) +
      " minutes and the 90th percentile " + Math.round(f.midP90) + (f.slowPeak > f.midP90 ? ", so the lower capacity lands above the top of the range." : ".");
  }
  function scenarioNote() {
    var sec = CFG.booths.secondsPerPassenger;
    return "<strong>The scenarios are assumptions, not data.</strong> The page repeats the count with " + sec.slow + " seconds a passenger (" + Math.round((1 - sec.mid / sec.slow) * 100) + " percent less capacity) and with " + sec.fast + " seconds (" + Math.round((sec.mid / sec.fast - 1) * 100) +
      " percent more). Fuller or emptier flights act the same way, because they change passengers an hour against capacity. The scenarios never change the median, the range or the chart. The slow one can raise a skip to consider, and never to book.";
  }
  /* Why "book" is rare under the current capacity assumption (R7.8). The peak is the highest median wait of an ordinary day. */
  function bookNote() {
    var mg = CFG.verdict.marginMin, peak = Math.max.apply(null, modelFor("ordinary").p50Mid);
    var never = (CFG.toleranceOptionsMin || []).filter(function (t) { return t + mg >= peak; });
    return "<strong>Book is rare under these assumptions.</strong> The page says book only when the usual wait is at least " + mg + " minutes over your max wait, so a close call reads worth considering. " +
      "At the assumed capacity the highest median wait on an ordinary day is " + (Math.round(peak * 10) / 10) + " minutes" +
      (never.length ? ", so a max wait of " + (never.length > 1 ? never.slice(0, -1).join(", ") + " or " + never[never.length - 1] : never[0]) + " minutes never gets a book on an ordinary day." : ".") +
      " That rests on the capacity assumption, which has no measured peak wait behind it, and travel sources describe longer queues. If real waits are longer, the capacity is the number to fix, not the cutoff.";
  }
  function sampleNote() {
    var ev = last.ev, c = ev.verdict === "book" ? ev.countBook : ev.count.mid;
    var thr = ev.verdict === "book" ? "your max wait plus " + ev.margin + " minutes" : "your max wait";
    if (ev.own || ev.buf === 0) {
      var w = wilson(c.x, c.n);
      return "<strong>" + c.n + " days is a limit.</strong> On " + c.x + " of " + dayText(c.n) + " the wait ran over " + thr + ". With " + dayText(c.n) + ", the true share of days could plausibly be anywhere from " + Math.round(w.lo * 100) + " to " + Math.round(w.hi * 100) + " percent (a 95 percent Wilson interval). More days narrow it.";
    }
    return "<strong>The share rests on " + dayText(c.n) + ".</strong> For a landing time with an early/late window it averages each day's share of minutes over " + thr + ", so it is not a count of days and no interval is given. Pick a window of 0 min, or a flight number, to see a count of days with its interval.";
  }

  function renderHow() {
    var days = DATA.days;
    var windowDays = DATA.window_days || 90;
    var n = days.length;
    var gaps = [];
    days.forEach(function (d) { (d.gaps || []).forEach(function (g) { gaps.push(g); }); });
    var bo = CFG.booths;
    var lfo = Math.round(CFG.loadFactor.ordinary * 100);
    var lfh = Math.round(CFG.loadFactor.holiday * 100);
    var gapMin = 0;
    gaps.forEach(function (g) { gapMin += g[1] - g[0]; });
    var steps = [
      "<strong>Find the flights.</strong> Volunteers around the world run small radio receivers that pick up the positions of aircraft overhead. A public archive collects those tracks each day. We pull out the flights that landed here.",
      "<strong>Sort them.</strong> Each flight's number tells us where it came from and what type of aircraft it was. We keep the international arrivals, because only they go through immigration.",
      "<strong>Estimate the passengers.</strong> The tracker gives the aircraft type, not a passenger count, so we guess the seats from the type (for example about 180 for an A320 and about 300 for an A330), using the airline's own layout where we know it. We assume " + lfo + " percent of seats are filled on an ordinary day and " + lfh + " percent in a holiday peak.",
      "<strong>Walk to immigration.</strong> Passengers reach the hall " + CFG.taxiWalkMin.narrow + " minutes after landing from a narrow body and " + CFG.taxiWalkMin.wide + " from a wide body (more doors to clear, a longer taxi and walk), spread over " + CFG.deplaneSpreadMin + " minutes. Each flight in the data carries its own type, so the charts use the right delay for every flight. You are never asked for your aircraft. If you enter a flight number, its type is used. Otherwise your walk is the average of the two, weighted by the passengers on the flights that land around your time, and the flights table shows that mix.",
      "<strong>Open the booths.</strong> Every 15 minutes the hall opens enough passport booths to keep up with the next hour's expected arrivals and to clear the people already waiting within " + (bo.clearLineMin || 30) + " minutes. It keeps at least " + bo.min + " open and can open at most " + bo.max + ". Each officer takes about " + bo.secondsPerPassenger.mid + " seconds per passenger, so one booth clears about " + Math.round(3600 / bo.secondsPerPassenger.mid) + " an hour.",
      "<strong>Run the queue.</strong> Each minute, new passengers join the line and the open booths clear what they can. Anyone not cleared stays in the line. The wait is " + (CFG.baseMin || 0) + " minutes to walk to the booth and be processed, plus the time the line takes to clear.",
      "<strong>Count the days.</strong> The model keeps one wait curve for each day of data. For your landing time it reads each day's wait at the minute you would reach immigration: your landing, plus the walk, plus about " + Math.round(CFG.deplaneSpreadMin / 2) + " minutes for your place in the plane. The likely wait is the median of those days, and the range is their 10th to 90th percentile. All days count the same, whatever the weekday. If you enter a flight number that has landed on at least " + CFG.minFlightDays + " days, only the days that flight landed count, at the time it landed each day. Otherwise the figures are for your landing time.",
      "<strong>Give a recommendation.</strong> The page counts how often the wait ran over your max wait. For a landing time with an early/late window, it is the share of the minutes in the window, averaged over the days. For a flight, or a window of 0, it is the share of days. It says to book fast track when the wait ran more than " + CFG.verdict.marginMin + " minutes over your max wait for " + Math.round(CFG.verdict.bookShare * 100) + " percent or more of the time or days. At " + Math.round(CFG.verdict.considerShare * 100) + " percent or more over your max wait it says to consider it, and below that it says skip. The card also gives the typical overrun on the days it ran over. If immigration handled fewer passengers an hour, so that the slow scenario would reach the book level, it says to consider it and tells you why. The scenario never raises it to book."
    ];
    var dataLine = "<strong>It is a " + windowDays + "-day rolling window.</strong> The page uses the last " + windowDays + " days of flights. Every morning the newest day is added and the oldest drops off, so the result follows recent traffic. The newest day is usually yesterday, because the archive publishes about a day late and today's flights are not in it yet." +
      (n < windowDays ? " The page holds " + n + " day" + (n === 1 ? "" : "s") + " so far, so one unusual day still moves the result. It settles as more days are added." : "");
    var items = [
      rangeNote(),
      scenarioNote(),
      bookNote(),
      sampleNote(),
      dataLine,
      "<strong>Holiday peaks.</strong> The landing date decides whether a peak applies, so you do not pick it. " + holidayList() + " In a peak the model multiplies the passengers by " + CFG.holidayTrafficUplift + ", fills " + lfh + " percent of seats instead of " + lfo + ", and raises counter capacity by " + pct(CFG.holidayCapacityUplift || 1) + " percent. These three numbers are assumptions, because the data holds no real holiday days yet. Tet is found from the lunar calendar in your browser, so it moves each year. It can be a day off the official Vietnamese date, and the days around it are a judgment call.",
      gaps.length ? "<strong>Some hours are missing.</strong> A receiver sometimes goes offline and misses flights. Across these days that left " + gaps.length + " stretch" + (gaps.length === 1 ? "" : "es") + " of 90 minutes or more with no flights recorded (" + nf(gapMin) + " minutes in all). Nothing is filled in. Each figure uses only the days with data at that time. The wait leaves a day out until " + WAIT_RECOVERY_MIN + " minutes after its gap ends, because the modeled line takes about that long to build up again." : "",
      "<strong>Some flights are missed.</strong> Receivers lose some aircraft on final approach, and landing times are estimates. Seats are estimates by aircraft type and are not counted passengers.",
      "<strong>Capacity is an assumption.</strong> The airport does not publish how many booths it has or how fast officers work. The model uses at most " + bo.max + " booths and " + bo.secondsPerPassenger.mid + " seconds per passenger (" + bo.secondsPerPassenger.fast + " fast, " + bo.secondsPerPassenger.slow + " slow), chosen so that waits fall within those reported by travel guides. What matters is passengers an hour against what the booths clear an hour, so the number of booths, seconds per passenger, seats and how full the flights are all move the same ratio. Holiday mode raises the most booths by " + pct(CFG.holidayCapacityUplift || 1) + " percent for extra staff.",
      "<strong>How to check capacity.</strong> Time a few real waits in the busiest hour of the day, from joining the queue to the booth, and note the passport type. A handful of timings at the peak fixes capacity better than any other number. The page has no form for them yet.",
      "<strong>One queue.</strong> Foreign and " + (SITE.home_passport || "national") + " passport lanes differ, but the model treats everyone as one line. A foreign passport holder may wait longer or shorter than shown.",
      "<strong>Not official data.</strong> The airport and immigration authorities do not publish these figures. Use the result as a guide."
    ].filter(Boolean);
    $("how-body").innerHTML = "<p>The page estimates how long the immigration line will be when you land. It works from the flights that actually arrived on recent days, so a landing time that is busy on those days shows a longer wait.</p>" +
      '<ol class="plain method-steps">' + steps.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ol>" +
      '<h4 class="h-small sub">What to keep in mind</h4>' +
      '<ul class="plain">' + items.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ul>" +
      "<p>Flight data: " + esc(DATA.source) + ". Generated " + esc(DATA.generated) + ".</p>" +
      '<p>The technical details are in the <a href="https://github.com/hikaya-io/asha#readme">project readme</a>. Data licenses and credits are on the <a href="privacy.html#credits">privacy page</a>.</p>';
    var src = CFG.sources || [];
    $("sources").innerHTML = src.length ? src.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" rel="noopener">' + esc(s.label) + "</a></li>";
    }).join("") : "<li>Sources are listed here once they are added.</li>";
  }

  /* ---- section nav ---- */

  /* The hash holds the inputs, so nav links scroll with JS and leave the hash alone. */
  function wireNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll("[data-nav]"));
    var sections = links.map(function (a) { return $(a.getAttribute("data-nav")); });
    links.forEach(function (a, i) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sections[i].scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
        setActive(i);
      });
    });
    var current = -1, ticking = false;
    function setActive(i) {
      if (i === current) return;
      current = i;
      links.forEach(function (a, j) { if (j === i) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    }
    /* The current section is the last one whose top has passed a line a third of the way down the
       screen. At the very bottom of the page the last section wins, since it may be too short to reach that line. */
    function spy() {
      ticking = false;
      var line = window.innerHeight / 3, i = 0;
      sections.forEach(function (sec, j) { if (sec.getBoundingClientRect().top <= line) i = j; });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) i = sections.length - 1;
      setActive(i);
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, { passive: true });
    window.addEventListener("resize", spy);
    spy();
  }

  function drawCharts() {
    if (!last) return;
    chart1(last.model, last.ev, state);
    chart2(last.model, last.ev, state);
    chart3();
  }

  /* ---- all data ---- */

  var MAX_ROWS = 500;
  var allSorted = null, daySummary = null, allBuilt = false;

  function sortedFlights() {
    if (!allSorted) {
      allSorted = (DATA.flights || []).slice().sort(function (a, b) {
        var da = String(a.day || ""), db = String(b.day || "");
        return da < db ? -1 : da > db ? 1 : (a.min || 0) - (b.min || 0);
      });
    }
    return allSorted;
  }

  function localTime(f) {
    // Always 24 hour, whatever the 12/24 setting, as the stored local time was.
    return typeof f.min === "number" ? pad(Math.floor(f.min / 60)) + ":" + pad(f.min % 60) : "";
  }

  function matching() {
    var cls = $("f-cls").value, wd = $("f-day").value;
    return sortedFlights().filter(function (f) {
      return (cls === "all" || f.cls === cls) && (wd === "all" || String(weekdayOf(f.day)) === wd);
    });
  }

  function buildDaySummary() {
    var by = {};
    (DATA.flights || []).forEach(function (f) {
      var o = by[f.day] || (by[f.day] = { flights: 0, seats: 0 });
      if (f.cls === "international") { o.flights++; o.seats += +f.seats || 0; }
    });
    daySummary = by;
  }

  function renderDaySummary() {
    if (!daySummary) buildDaySummary();
    $("day-summary").innerHTML = (DATA.days || []).slice(-7).reverse().map(function (d) {
      var o = daySummary[d.date] || { flights: 0, seats: 0 };
      var g = d.gaps || [];
      var gapText = g.length ? g.length + (g.length === 1 ? " gap" : " gaps") + " (" +
        g.map(function (x) { return hhmm(x[0]) + " to " + hhmm(x[1]); }).join(", ") + ")" : "no gaps";
      return "<li><strong>" + esc(dayLabel(d)) + "</strong>: " + (d.arrivals != null ? nf(d.arrivals) + " arrivals, " : "") +
        nf(o.flights) + " international flights, " + nf(o.seats) + " seats, " + gapText + ".</li>";
    }).join("");
  }

  function renderAll(rows) {
    if (!allBuilt) {
      $("f-day").innerHTML = '<option value="all">All days</option>' + WD_NAMES.map(function (n, i) {
        return '<option value="' + i + '">' + n + "</option>";
      }).join("");
      allBuilt = true;
      rows = true;
    }
    renderDaySummary();
    if (!rows) return;
    var list = matching();
    var shown = list.slice(0, MAX_ROWS);
    $("all-table").querySelector("tbody").innerHTML = shown.length ? shown.map(function (f) {
      return "<tr><td>" + WD_NAMES[weekdayOf(f.day)].slice(0, 3) + "</td><td>" + esc(localTime(f)) + "</td><td>" + esc(f.cs || "No callsign") + "</td><td>" +
        esc(f.origin || "Unknown") + "</td><td>" + esc(f.country) + "</td><td>" + esc(f.type || "Unknown") + (f.wide ? " (wide)" : "") +
        '</td><td class="num">' + (f.seats != null ? nf(f.seats) : "") + "</td><td>" + esc(f.cls) + "</td><td>" + esc(f.conf) + "</td><td>" + esc(f.note) + "</td></tr>";
    }).join("") : '<tr><td colspan="10">No flights match these filters.</td></tr>';
    $("all-count").textContent = list.length > MAX_ROWS
      ? "Showing the first " + nf(MAX_ROWS) + " of " + nf(list.length) + " matching flights. Download the CSV to get all " + nf(list.length) + "."
      : "Showing all " + nf(list.length) + " matching flights.";
    $("dl-csv").textContent = "Download CSV (" + nf(list.length) + " rows)";
  }

  function csvCell(v) {
    var t = String(v == null ? "" : v);
    return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  function downloadCsv() {
    var head = ["date", "weekday", "local_time", "flight", "from", "country", "aircraft", "seats", "class", "confidence", "note"];
    var lines = [head.join(",")];
    matching().forEach(function (f) {
      lines.push([f.day, WD_NAMES[weekdayOf(f.day)], localTime(f), f.cs, f.origin, f.country, f.type, f.seats, f.cls, f.conf, f.note].map(csvCell).join(","));
    });
    var blob = new Blob(["\ufeff" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var cls = $("f-cls").value, wd = $("f-day").value;
    a.href = url;
    a.download = AIRPORT.code + "-flights-" + cls + (wd === "all" ? "" : "-" + WD[+wd]) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---- update loop ---- */

  var resizeTimer = null;
  var last = null;
  function update() {
    state.day = currentHoliday() ? "holiday" : "ordinary";
    var model = modelFor(state.day);
    var ev = evaluate(model, CFG, state);
    last = { model: model, ev: ev };
    syncInputs();
    writeHash(state);
    renderHow();
    renderDayNote();
    renderCard(ev, state, model);
    renderTiles(ev, state);
    drawCharts();
    renderTable(model, state, ev);
    flightMessage();
    renderBufHint();
    renderAll(false);
    window.ASHA_LAST = { state: state, ev: ev };
  }

  /* Escape hides an open tip until the pointer or focus leaves it (WCAG 1.4.13). */
  function wireTips() {
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var w = document.activeElement && document.activeElement.closest && document.activeElement.closest(".tipwrap");
      document.querySelectorAll(".tipwrap:hover").forEach(function (h) { h.classList.add("tip-off"); });
      if (w) w.classList.add("tip-off");
    });
    ["mouseout", "focusout"].forEach(function (t) {
      document.addEventListener(t, function (e) {
        var w = e.target.closest && e.target.closest(".tipwrap");
        if (w && !w.contains(e.relatedTarget)) w.classList.remove("tip-off");
      });
    });
  }

  /* The page's own text names the airport; it comes from the airport's settings, not from this file. */
  function applyAirportText() {
    if (SITE.title) { document.title = SITE.title; $("page-title").textContent = SITE.title; }
    if (SITE.lede) $("page-lede").textContent = SITE.lede;
    if (SITE.tracker_note) $("tracker-note").textContent = SITE.tracker_note;
    $("airport-iata").textContent = AIRPORT.iata;
    var m = document.querySelector('meta[name="description"]');
    if (m && SITE.description) m.setAttribute("content", SITE.description);
  }

  /* With more than one airport, a select in the header switches between them (?a=<code>); with one it stays hidden. */
  function wireAirportSwitch() {
    var list = window.ASHA_AIRPORTS || [];
    var sel = $("airport-select");
    if (!sel || list.length < 2) return;
    sel.innerHTML = list.map(function (a) {
      return '<option value="' + esc(a.code) + '"' + (a.code === AIRPORT.code ? " selected" : "") + ">" + esc(a.iata + " " + a.name) + "</option>";
    }).join("");
    sel.hidden = false;
    sel.addEventListener("change", function () {
      var u = new URL(window.location.href);
      u.searchParams.set("a", sel.value);
      u.hash = "";
      window.location.href = u.toString();
    });
  }

  function init() {
    wireTips();
    if (!AIRPORT || !CFG || !DATA || !DATA.days || !DATA.flights) {
      $("load-error").hidden = false;
      return;
    }
    applyAirportText();
    wireAirportSwitch();
    buildChips($("tol-chips"), "tol", CFG.toleranceOptionsMin, " min");
    buildChips($("buf-chips"), "buf", BUFS, " min");
    $("wd-chips").innerHTML = WD_NAMES.map(function (n, i) {
      return '<label class="chip"><input type="radio" name="wd" value="' + i + '"><span>' + n.slice(0, 3) + "</span></label>";
    }).join("");
    $("wd-chips").addEventListener("change", function (e) {
      if (e.target.name !== "wd") return;
      state.wd = +e.target.value;
      update();
    });
    wireTimePicker();
    wireNav();
    wireFlight();
    wireMapHover();
    $("f-cls").addEventListener("change", function () { renderAll(true); });
    $("f-day").addEventListener("change", function () { renderAll(true); });
    $("dl-csv").addEventListener("click", downloadCsv);
    $("inputs").addEventListener("input", onInput);
    $("inputs").addEventListener("change", onInput);
    window.addEventListener("hashchange", function () { state = readHash(); update(); });
    var lastW = document.documentElement.clientWidth;
    window.addEventListener("resize", function () {
      if (document.documentElement.clientWidth === lastW) return;
      lastW = document.documentElement.clientWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(update, 120);
    });
    update();
  }

  // Exposed for checks from the console.
  window.ASHA_MODEL = { buildModel: buildModel, evaluate: evaluate, queueWait: queueWait, rawArrivals: rawArrivals, parseTypedTime: parseTypedTime };

  init();
})();
