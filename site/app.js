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
        out[i] = { day: d.date, min: prev, cs: t[0], origin: o[0], country: o[1], type: ty[0], wide: ty[1] === 1,
                   seats: t[3], cls: T.cls[t[4]], conf: T.conf[t[5]], note: T.note[t[6]] };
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

  /* True for each minute of the day that falls inside one of the day's data gaps. */
  function gapMask(day) {
    var mask = new Array(DAY).fill(false);
    (day.gaps || []).forEach(function (g) {
      for (var m = g[0]; m < g[1]; m++) mask[wrap(m)] = true;
    });
    return mask;
  }

  /* Gap minutes take the mean of the other days at that minute. Holiday mode then applies the uplift. */
  function fillGaps(raws, masks, uplift) {
    return raws.map(function (a, i) {
      return a.map(function (v, m) {
        if (masks[i][m]) {
          var sum = 0, n = 0;
          raws.forEach(function (b, j) {
            if (j !== i && !masks[j][m]) { sum += b[m]; n++; }
          });
          v = n ? sum / n : 0;
        }
        return v * uplift;
      });
    });
  }

  /* Fluid queue. Runs two full cycles so the backlog at midnight carries over. Returns wait in minutes per minute of day. */
  function queueWait(a, capPerHour, base) {
    base = base || 0;
    var c = capPerHour / 60;
    var backlog = 0;
    var wait = new Array(DAY).fill(0);
    for (var m = 0; m < DAY * 2; m++) {
      backlog = Math.max(0, backlog + a[m % DAY] - c);
      if (m >= DAY) wait[m - DAY] = base + backlog / c;
    }
    return wait;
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
    var masks = data.days.map(gapMask);
    var uplift = holiday ? cfg.holidayTrafficUplift : 1;
    var arrivals = fillGaps(raws, masks, uplift);
    // In peaks the airport opens more counters, so holiday mode raises capacity too.
    var k = holiday ? (cfg.holidayCapacityUplift || 1) : 1;
    var cap = { low: cfg.capacityPaxPerHour.low * k, mid: cfg.capacityPaxPerHour.mid * k, high: cfg.capacityPaxPerHour.high * k };
    var waits = {
      low: arrivals.map(function (a) { return queueWait(a, cap.low, cfg.baseMin); }),
      mid: arrivals.map(function (a) { return queueWait(a, cap.mid, cfg.baseMin); }),
      high: arrivals.map(function (a) { return queueWait(a, cap.high, cfg.baseMin); })
    };
    var meanMid = [], bandLow = [], bandHigh = [], meanArr = [];
    for (var m = 0; m < DAY; m++) {
      meanMid.push(mean(waits.mid.map(function (w) { return w[m]; })));
      bandLow.push(Math.min.apply(null, waits.high.map(function (w) { return w[m]; })));
      bandHigh.push(Math.max.apply(null, waits.low.map(function (w) { return w[m]; })));
      meanArr.push(mean(arrivals.map(function (a) { return a[m]; })));
    }
    return {
      holiday: holiday, days: data.days, arrivals: arrivals, masks: masks, byDay: byDay,
      waits: waits, meanMid: meanMid, bandLow: bandLow, bandHigh: bandHigh, meanArr: meanArr
    };
  }

  /* Sum of mean arrivals over the `len` minutes before minute m. */
  function hourBefore(model, m, len) {
    var s = 0;
    for (var i = 1; i <= len; i++) s += model.meanArr[wrap(m - i)];
    return s;
  }

  /* Verdict rules from the brief. */
  function verdict(est, risk, worst, tol) {
    if (est >= tol || risk >= tol + 15) return "book";
    if (risk >= tol || worst >= tol) return "consider";
    return "skip";
  }

  /* Everything the page shows for one landing time. */
  function evaluate(model, cfg, st) {
    var walk = walkMin(cfg, st.size === "wide");
    var hall = wrap(st.t + walk);
    var est = model.meanMid[hall];
    var range = {
      lo: model.bandLow[hall],
      hi: model.bandHigh[hall]
    };
    var risk = 0, riskAt = st.t, worst = 0;
    for (var L = st.t - st.buf; L <= st.t + st.buf; L++) {
      var w = model.meanMid[wrap(L + walk)];
      if (w > risk) { risk = w; riskAt = wrap(L); }
      var wh = model.bandHigh[wrap(L + walk)];
      if (wh > worst) worst = wh;
    }
    var higher = 0;
    for (var m = 0; m < DAY; m++) if (model.meanMid[m] > est + 0.5) higher++;
    // Mean number of international flights landing in the window, skipping days with a gap in it.
    var counts = [];
    model.days.forEach(function (d, i) {
      var mask = model.masks[i], n = 0, gap = false;
      for (var x = st.t - st.buf; x <= st.t + st.buf; x++) if (mask[wrap(x)]) gap = true;
      if (gap) return;
      model.byDay[i].forEach(function (f) {
        if (isInternational(f) && inWindow(f.min, st.t, st.buf)) n++;
      });
      counts.push(n);
    });
    return {
      walk: walk, hall: hall, est: est, range: range, risk: risk, riskAt: riskAt, worst: worst,
      before: hourBefore(model, hall, 60),
      share: higher / DAY,
      flightsInWindow: counts.length ? mean(counts) : null,
      daysCounted: counts.length,
      verdict: verdict(est, risk, worst, st.tol),
      hallImputed: model.masks.some(function (mk) { return mk[hall]; })
    };
  }

  function inWindow(min, center, buf) {
    var d = Math.abs(wrap(min - center + DAY / 2) - DAY / 2);
    return d <= buf;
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

  function readHash() {
    var p = {};
    location.hash.replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    var tol = +p.tol, buf = +p.buf;
    var t = parseTime(p.t);
    return {
      f: p.f === "12" || p.f === "24" ? p.f : (storedFormat() || (localHour12() ? "12" : "24")),
      t: t == null ? 16 * 60 : t,
      day: p.d === "holiday" ? "holiday" : "ordinary",
      size: p.a === "wide" ? "wide" : "narrow",
      tol: CFG.toleranceOptionsMin.indexOf(tol) >= 0 ? tol : CFG.defaultToleranceMin,
      buf: [0, 15, 30, 45].indexOf(buf) >= 0 ? buf : CFG.defaultBufferMin,
      fl: /^[A-Z0-9]{2,8}$/.test(p.fl || "") ? p.fl : ""
    };
  }

  function writeHash(st) {
    var h = "#t=" + pad(Math.floor(st.t / 60)) + pad(st.t % 60) + "&d=" + st.day + "&a=" + st.size +
      "&tol=" + st.tol + "&buf=" + st.buf + "&f=" + st.f + (st.fl ? "&fl=" + st.fl : "");
    try { history.replaceState(null, "", h); } catch (e) { location.hash = h; }
  }

  var state = readHash();
  var models = {};
  function modelFor(day) {
    if (!models[day]) models[day] = buildModel(DATA, CFG, day === "holiday");
    return models[day];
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
    $("in-t").value = String(Math.min(1425, Math.round(state.t / 15) * 15));
    $("in-t").setAttribute("aria-valuetext", hhmm(state.t));
    $("time-out").textContent = hhmm(state.t);
    $("fmt-24").setAttribute("aria-pressed", String(state.f === "24"));
    $("fmt-12").setAttribute("aria-pressed", String(state.f === "12"));
    if (document.activeElement !== $("in-typed")) {
      $("in-typed").value = hhmm(state.t);
      setTimeError("");
    }
    document.querySelectorAll("#inputs input[type=radio]").forEach(function (r) {
      var cur = { day: state.day, size: state.size, tol: String(state.tol), buf: String(state.buf) }[r.name];
      r.checked = r.value === cur;
    });
  }

  function onInput(e) {
    var el = e.target;
    if (el.id === "in-t") {
      state.t = +el.value;
    } else if (el.name === "day") state.day = el.value;
    else if (el.name === "size") state.size = el.value;
    else if (el.name === "tol") state.tol = +el.value;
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
      if (!isInternational(f)) return;
      var e = flightsByCs[f.cs] || (flightsByCs[f.cs] = { cs: f.cs, no: flightNo(f.cs), origin: f.origin, type: f.type, wide: f.wide, landings: [] });
      e.landings.push({ day: f.day, min: f.min });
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

  /* Choosing a flight sets the landing time and aircraft size. With 3 or more days of landings it
     also sets early/late to cover how far its landings strayed from the usual time. */
  function applyFlight(e) {
    state.fl = e.cs;
    state.t = e.usual;
    state.size = e.wide ? "wide" : "narrow";
    if (e.landings.length >= 3) {
      var bufs = [0, 15, 30, 45];
      state.buf = bufs.filter(function (b) { return b >= e.spread; })[0];
      if (state.buf == null) state.buf = 45;
    }
    update();
  }

  function flightMessage() {
    var msg = $("flight-msg");
    if (!state.fl) { msg.textContent = ""; return; }
    var e = flightIndex()[state.fl];
    if (!e) { msg.textContent = ""; return; }
    var times = e.landings.map(function (l) { return hhmm(l.min); }).join(", ");
    msg.textContent = e.no + (e.origin ? " from " + (airportName(e.origin) || e.origin) : "") + ", " + (e.type || "aircraft unknown") + (e.wide ? " (wide)" : "") +
      ". Landed " + times + "." + (e.landings.length < 3 ? " Too few days to judge how early or late it runs." : " Early/late set to cover that spread.");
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
        $("flight-err").textContent = "\u201c" + raw + "\u201d is not in the last " + DATA.days.length + " days of data. Set the landing time below.";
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
    routesFC = { type: "FeatureCollection", features: Object.keys(by).map(function (o) {
      var a = ap[o];
      return { type: "Feature", properties: { id: o, label: o, title: o + ", " + (a[3] || a[2]) + ": " + by[o] + " flight" + (by[o] === 1 ? "" : "s") + " in the data" },
        geometry: { type: "LineString", coordinates: [[a[1], a[0]], [h[1], h[0]]] } };
    }) };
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

  function renderCard(ev, st, model) {
    var ft = CFG.fastTrack || {};
    var lines = [];
    lines.push("Likely wait <strong>" + mins(ev.est) + "</strong> against your " + st.tol + " min limit.");
    if (st.buf > 0 && ev.risk - ev.est < 1) {
      lines.push("Landing up to " + st.buf + " min early or late barely changes it.");
    } else if (st.buf > 0) {
      var rel = wrap(ev.riskAt - st.t + DAY / 2) - DAY / 2;
      lines.push("Land " + Math.abs(rel) + " min " + (rel < 0 ? "early" : "late") + " (" + hhmm(ev.riskAt) + ") and it could reach <strong>" + mins(ev.risk) + "</strong>.");
    }
    if (ev.verdict === "consider" && ev.risk < st.tol && ev.worst >= st.tol) {
      lines.push("On a bad day with fewer counters open: up to <strong>" + mins(ev.worst) + "</strong>.");
    }

    var gapMinutes = 0;
    model.masks.forEach(function (mk) { mk.forEach(function (g) { if (g) gapMinutes++; }); });
    var conf = "Based on " + DATA.days.length + " day" + (DATA.days.length === 1 ? "" : "s") + " of flight data (" +
      DATA.days.map(shortDate).join(", ") + "). " + nf(gapMinutes) + " minutes were missing and filled from other days" +
      (ev.hallImputed ? ", and your time is one of the filled ones" : "") + ". Holiday adjustment is " + (model.holiday ? "on" : "off") + ".";

    var steps = ["skip", "consider", "book"].map(function (k) {
      return '<li' + (k === ev.verdict ? ' class="on" aria-current="true"' : "") + ">" +
        k + "</li>";
    }).join("");

    $("card").className = "card v-" + ev.verdict;
    $("card").innerHTML =
      '<div class="card-top"><div><p class="label">landing at ' + hhmm(st.t) + "</p>" +
      '<h2 class="verdict">' + VERDICT_TEXT[ev.verdict] + "</h2></div>" +
      '<ol class="scale" aria-hidden="true">' + steps + "</ol></div>" +
      '<ul class="why plain">' + lines.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ul>";
    $("ft").innerHTML =
      "<div><dt>fast track price</dt><dd>" + esc(ft.priceNote) + "</dd></div>" +
      "<div><dt>how to book</dt><dd>" + esc(ft.howToBook) + "</dd></div>" +
      "<div><dt>confidence " + infoTip("conf", "confidence", esc(conf), true) + "</dt><dd>" + DATA.days.length + " day" + (DATA.days.length === 1 ? "" : "s") + " of flight data</dd></div>";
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
    var win = st.buf === 0 ? "at " + hhmm(st.t) : hhmm(st.t - st.buf) + " to " + hhmm(st.t + st.buf);
    $("tiles").innerHTML =
      tile("est", "wait", Math.round(ev.est) + " min", "range " + Math.round(ev.range.lo) + " to " + Math.round(ev.range.hi),
        "Middle capacity scenario on an average sample day. The range runs from the best day with high capacity to the worst day with low capacity.") +
      tile("before", "hour before", "~" + nf(round10(ev.before)), "passengers",
        "International passengers reaching immigration in the hour before you, on an average sample day. They are the queue ahead of you.") +
      tile("fl", "flights", flText, win,
        "International flights landing in your early/late window, averaged per sample day.") +
      tile("rank", "busier times", Math.round(ev.share * 100) + "%", "of the day",
        "Share of the day with a longer modeled wait than at your time.");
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
    var lo = ev.hall - st.buf, hi = ev.hall + st.buf, out = "";
    function rect(a, b) {
      return '<rect class="win" x="' + sc.x(a) + '" y="' + M.t + '" width="' + Math.max(1.5, sc.x(b) - sc.x(a)) + '" height="' + sc.ih + '"/>';
    }
    if (st.buf > 0) {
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
      '<text class="you-label" x="' + tx + '" y="' + (M.t + 11) + '" text-anchor="' + anchor + '">You: lands ' + hhmm(ev.hall - ev.walk) + '</text>';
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

  function svgOpen(w, titleId, title, descId, desc) {
    return '<svg xmlns="' + SVGNS + '" width="' + w + '" height="' + H + '" viewBox="0 0 ' + w + " " + H +
      '" role="img" tabindex="0" aria-labelledby="' + titleId + " " + descId + '" focusable="true">' +
      '<title id="' + titleId + '">' + esc(title) + '</title><desc id="' + descId + '">' + esc(desc) + "</desc>";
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
    var meanVals = [], imputedSlot = [], dayImp = [];
    for (var s = 0; s < slots; s++) {
      meanVals.push(mean(dayVals.map(function (v) { return v[s]; })));
      var flags = model.masks.map(function (mk) {
        for (var i = 0; i < per; i++) if (mk[s * per + i]) return true;
        return false;
      });
      dayImp.push(flags);
      imputedSlot.push(flags.some(Boolean));
    }
    var maxV = 0;
    dayVals.forEach(function (v) { v.forEach(function (x) { if (x > maxV) maxV = x; }); });
    var ymax = niceMax(maxV * 1.05);
    var sc = makeScales(w, ymax);
    var bw = Math.max(1, sc.iw / slots - 1);

    var peak = 0;
    meanVals.forEach(function (v, i) { if (v > meanVals[peak]) peak = i; });
    var yourSlot = Math.floor(ev.hall / per);
    var desc = "Bar chart over 24 hours starting at " + hhmm(0) + ". Busiest 15 minutes are " + hhmm(peak * per) + " to " + hhmm((peak + 1) * per) +
      " with about " + nf(round10(meanVals[peak])) + " passengers. At your time, " + hhmm(yourSlot * per) + ", the average is about " + nf(round10(meanVals[yourSlot])) + ".";

    var out = svgOpen(w, "c1t", "Passengers reaching immigration per 15 minutes", "c1d", desc);
    out += '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="hatch-bg"/><line x1="0" y1="0" x2="0" y2="6" class="hatch-line"/></pattern></defs>';
    out += axes(sc, ymax, "Passengers per 15 min", w);
    out += windowAndMarker(sc, ev, st);
    for (var k = 0; k < slots; k++) {
      var x = sc.x(k * per) + 0.5, y = sc.y(meanVals[k]);
      var h = Math.max(0, H - M.b - y);
      out += '<rect class="bar" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '"/>';
      if (imputedSlot[k]) out += '<rect class="bar-hatch" x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '"/>';
    }
    // Day marks: small dots, skipped where that day's value was filled in.
    if (nDays > 1) {
      for (var k2 = 0; k2 < slots; k2++) {
        for (var d = 0; d < nDays; d++) {
          if (dayImp[k2][d]) continue;
          out += '<circle class="dot" cx="' + (sc.x(k2 * per) + bw / 2 + 0.5) + '" cy="' + sc.y(dayVals[d][k2]) + '" r="2"/>';
        }
      }
    }
    out += markerLine(sc, ev);
    out += '<rect class="cursor" y="' + M.t + '" height="' + sc.ih + '" visibility="hidden"/>';
    out += "</svg>";
    host.innerHTML = out;

    var hatchNote = imputedSlot.some(Boolean) ? " Hatched bars include minutes filled in from other days." : "";
    var shaded = st.buf > 0 ? " The shaded band is your " + st.buf + " minute buffer." : "";
    $("summary1").textContent = desc + shaded + hatchNote;

    function readout(m, isDefault) {
      var s = Math.floor(m / per);
      var parts = model.days.map(function (d, i) {
        return shortDate(d) + ": " + nf(round10(dayVals[i][s])) + (dayImp[s][i] ? " (filled in)" : "");
      });
      return "<strong>" + (isDefault ? "Your time, " : "") + hhmm(s * per) + " to " + hhmm((s + 1) * per) + "</strong>: about " + nf(round10(meanVals[s])) +
        " passengers on average. " + esc(parts.join("; ")) + ".";
    }
    setupInteraction(host, sc, $("readout1"), readout, ev.hall, per);
  }

  function chart2(model, ev, st) {
    var host = $("chart2");
    var w = Math.max(280, host.clientWidth);
    var maxMid = Math.max.apply(null, model.meanMid);
    var ymax = niceMax(Math.max(maxMid * 1.2, st.tol * 2, Math.min(ev.range.hi, st.tol * 4)) * 1.05);
    var clip = function (v) { return Math.min(v, ymax); };
    var clipped = Math.max.apply(null, model.bandHigh) > ymax;
    var sc = makeScales(w, ymax);

    var peak = 0;
    model.meanMid.forEach(function (v, i) { if (v > model.meanMid[peak]) peak = i; });
    var over = 0;
    model.meanMid.forEach(function (v) { if (v >= st.tol) over++; });
    var desc = "Line chart of modeled wait over 24 hours starting at " + hhmm(0) + ". The middle scenario peaks at about " + Math.round(model.meanMid[peak]) +
      " minutes around " + hhmm(peak) + ". The wait is at or above your " + st.tol + " minute limit for " + (Math.round(over / 6) / 10) +
      " hours of the day. At your time the estimate is " + Math.round(ev.est) + " minutes.";

    var out = svgOpen(w, "c2t", "Modeled queue wait over the day", "c2d", desc);
    out += axes(sc, ymax, "Wait (minutes)", w);
    out += windowAndMarker(sc, ev, st);
    var top = [], bottom = [], line = [];
    for (var m = 0; m < DAY; m += 5) {
      top.push(sc.x(m) + "," + sc.y(clip(model.bandHigh[m])));
      bottom.unshift(sc.x(m) + "," + sc.y(clip(model.bandLow[m])));
      line.push(sc.x(m) + "," + sc.y(model.meanMid[m]));
    }
    out += '<polygon class="band" points="' + top.join(" ") + " " + bottom.join(" ") + '"/>';
    var ty = sc.y(st.tol);
    out += '<line class="tol" x1="' + M.l + '" x2="' + (w - M.r) + '" y1="' + ty + '" y2="' + ty + '"/>' +
      '<text class="tol-label" x="' + (w - M.r - 4) + '" y="' + (ty - 5) + '" text-anchor="end">Your limit: ' + st.tol + " min</text>";
    out += '<polyline class="mid" points="' + line.join(" ") + '"/>';
    out += markerLine(sc, ev);
    out += '<circle class="you-dot" cx="' + sc.x(ev.hall + 0.5) + '" cy="' + sc.y(ev.est) + '" r="4.5"/>';
    out += '<rect class="cursor" y="' + M.t + '" height="' + sc.ih + '" visibility="hidden"/>';
    out += "</svg>";
    host.innerHTML = out;
    $("summary2").textContent = desc + " The dashed line is your limit. The shaded band around the line is the range between scenarios." + (clipped ? " The band runs off the top of the chart where the low-capacity scenario builds a backlog beyond " + ymax + " minutes." : "");

    function readout(m, isDefault) {
      return "<strong>" + (isDefault ? "Your time, reaching the hall at " : "") + hhmm(m) + "</strong>: wait about " + Math.round(model.meanMid[m]) +
        " min (range " + Math.round(model.bandLow[m]) + " to " + Math.round(model.bandHigh[m]) + " min).";
    }
    setupInteraction(host, sc, $("readout2"), readout, ev.hall, 1);
  }

  /* ---- table ---- */

  function renderTable(model, st) {
    var rows = [];
    var lf = model.holiday ? CFG.loadFactor.holiday : CFG.loadFactor.ordinary;
    var upl = model.holiday ? CFG.holidayTrafficUplift : 1;
    var gapDays = [];
    model.days.forEach(function (d, i) {
      var hasGap = false;
      for (var x = st.t - 60; x <= st.t + 60; x++) if (model.masks[i][wrap(x)]) hasGap = true;
      if (hasGap) gapDays.push(shortDate(d));
      model.byDay[i].forEach(function (f) {
        if (isInternational(f) && inWindow(f.min, st.t, 60)) rows.push({ d: d, f: f });
      });
    });
    rows.sort(function (a, b) {
      return a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : a.f.min - b.f.min;
    });
    $("table-sub").textContent = "Flights that landed within 60 minutes of " + hhmm(st.t) + " on the sample days. Passenger counts are seats times load factor" +
      (model.holiday ? ", with the holiday load factor" : "") + ", not counted passengers.";
    var tb = document.querySelector("#flight-table tbody");
    pinnedRow = null;
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="7">No international flights in this window on the sample days.</td></tr>';
    } else {
      tb.innerHTML = rows.map(function (r) {
        var f = r.f;
        var low = /low/i.test(String(f.conf || ""));
        return "<tr" + (f.origin ? ' data-o="' + esc(f.origin) + '" tabindex="0"' : "") + (f.cs === st.fl ? ' class="mine"' : "") + "><td>" + esc(dayLabel(r.d)) + "</td><td>" + hhmm(f.min) + "</td><td>" + esc(flightNo(f.cs)) + "</td><td>" +
          (f.origin ? esc(f.origin) + (f.country ? ", " + esc(f.country) : "") : "Unknown") + "</td><td>" + (esc(f.type) || "Unknown") + (f.wide ? " (wide)" : "") + '</td><td class="num">' +
          nf(f.seats * lf) + "</td><td>" + (low ? '<span class="flag">Low confidence</span>' + (f.note ? " " + esc(f.note) : "") : "Normal") + "</td></tr>";
      }).join("");
    }
    var note = "";
    if (gapDays.length) note = "No flight data for part of this window on " + gapDays.join(", ") + ". The table has fewer flights than really landed. The charts fill that gap from other days.";
    if (upl !== 1) note += (note ? " " : "") + "The holiday multiplier (" + upl + ") applies to the charts, not to this table.";
    $("table-note").textContent = note;
    var near = {};
    rows.forEach(function (r) { if (r.f.origin) near[r.f.origin] = true; });
    renderMap(st, Object.keys(near));
  }

  /* ---- how this works ---- */

  function renderHow() {
    var days = DATA.days;
    var dates = days.map(function (d) { return dayLabel(d); }).join(", ");
    var gaps = [];
    days.forEach(function (d) {
      (d.gaps || []).forEach(function (g) { gaps.push(shortDate(d) + " " + hhmm(g[0]) + " to " + hhmm(g[1])); });
    });
    var cap = CFG.capacityPaxPerHour;
    var items = [
      "<strong>Passengers are estimated, not counted.</strong> Each flight's seats are multiplied by a load factor (" + Math.round(CFG.loadFactor.ordinary * 100) +
        " percent on ordinary days, " + Math.round(CFG.loadFactor.holiday * 100) + " percent in holiday peaks). Passengers reach the hall " + CFG.taxiWalkMin.narrow +
        " minutes (narrow body) or " + CFG.taxiWalkMin.wide + " minutes (wide body) after touchdown, spread over " + CFG.deplaneSpreadMin + " minutes.",
      "<strong>The flight list is incomplete.</strong> It comes from ADS-B tracking, which misses some flights. Touchdown times are estimates.",
      "<strong>Only " + days.length + " day" + (days.length === 1 ? "" : "s") + " of data:</strong> " + esc(dates) + ". These are " + (SITE.ordinary_days_note || "ordinary days") + ". Holiday peaks (" + (SITE.holiday_names || "public holidays") + ") are the ordinary days times a multiplier of " +
        CFG.holidayTrafficUplift + ", plus a higher load factor. That multiplier is an assumption.",
      gaps.length ? "<strong>Data gaps:</strong> " + esc(gaps.join("; ")) + ". Those minutes use the average of the other days and are hatched in the first chart." : "",
      "<strong>Capacity is an assumption.</strong> The model clears " + nf(cap.low) + ", " + nf(cap.mid) + " or " + nf(cap.high) + " passengers per hour (low, middle, high). The line uses the middle value. No published figure exists, so these are calibrated against reported peak waits. Holiday mode raises capacity by " + Math.round(((CFG.holidayCapacityUplift || 1) - 1) * 100) + " percent, because the airport adds staff in peaks. Staffing at night may be lower than the model assumes.",
      "<strong>The recommendation rule.</strong> Book fast track if the typical wait at your time reaches your limit or the typical wait in your early or late window is 15 minutes or more over it; consider it if the typical wait in that window, or the worst-day wait with fewer counters open, reaches your limit; otherwise skip it.",
      "<strong>One queue.</strong> Foreign and " + (SITE.home_passport || "national") + " passport lanes differ. The model treats everyone as one queue, so a foreign passport holder may wait longer or shorter than shown.",
      "<strong>Not official data.</strong> The airport and immigration authorities do not publish these figures. Treat the result as a guide."
    ].filter(Boolean);
    $("how-body").innerHTML = '<ul class="plain">' + items.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ul>" +
      '<p>Flight data: ' + esc(DATA.source) + ". Generated " + esc(DATA.generated) + ".</p>" +
      '<p>Data licenses and credits are on the <a href="privacy.html#credits">privacy page</a>.</p>' +
      "<p>The wait comes from a simple queue. Passengers arrive minute by minute, the counters clear a fixed number per minute, and anyone not cleared joins a backlog that carries across midnight. Wait is a base of " + (CFG.baseMin || 0) + " minutes to walk and clear the counter, plus the backlog divided by the clearing rate.</p>";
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
    var cls = $("f-cls").value, day = $("f-day").value;
    return sortedFlights().filter(function (f) {
      return (cls === "all" || f.cls === cls) && (day === "all" || f.day === day);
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
    $("day-summary").innerHTML = (DATA.days || []).map(function (d) {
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
      var days = {};
      (DATA.days || []).forEach(function (d) { days[d.date] = true; });
      sortedFlights().forEach(function (f) { days[f.day] = true; });
      $("f-day").innerHTML = '<option value="all">All days</option>' + Object.keys(days).sort().map(function (d) {
        return '<option value="' + esc(d) + '">' + esc(d) + "</option>";
      }).join("");
      allBuilt = true;
      rows = true;
    }
    renderDaySummary();
    if (!rows) return;
    var list = matching();
    var shown = list.slice(0, MAX_ROWS);
    var dayObj = {};
    (DATA.days || []).forEach(function (d) { dayObj[d.date] = d; });
    $("all-table").querySelector("tbody").innerHTML = shown.length ? shown.map(function (f) {
      var d = dayObj[f.day];
      return "<tr><td>" + esc(d ? dayLabel(d) : f.day) + "</td><td>" + esc(localTime(f)) + "</td><td>" + esc(f.cs) + "</td><td>" +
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
    var head = ["day", "local_time", "flight", "from", "country", "aircraft", "seats", "class", "confidence", "note"];
    var lines = [head.join(",")];
    matching().forEach(function (f) {
      lines.push([f.day, localTime(f), f.cs, f.origin, f.country, f.type, f.seats, f.cls, f.conf, f.note].map(csvCell).join(","));
    });
    var blob = new Blob(["\ufeff" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var cls = $("f-cls").value, day = $("f-day").value;
    a.href = url;
    a.download = AIRPORT.code + "-flights-" + cls + (day === "all" ? "" : "-" + day) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---- update loop ---- */

  var resizeTimer = null;
  var last = null;
  function update() {
    var model = modelFor(state.day);
    var ev = evaluate(model, CFG, state);
    last = { model: model, ev: ev };
    syncInputs();
    writeHash(state);
    renderHow();
    renderCard(ev, state, model);
    renderTiles(ev, state);
    drawCharts();
    renderTable(model, state);
    flightMessage();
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
    buildChips($("buf-chips"), "buf", [0, 15, 30, 45], " min");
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
  window.ASHA_MODEL = { buildModel: buildModel, evaluate: evaluate, queueWait: queueWait, rawArrivals: rawArrivals, verdict: verdict, parseTypedTime: parseTypedTime };

  init();
})();
