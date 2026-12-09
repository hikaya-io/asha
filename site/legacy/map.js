/* Route map: inbound routes drawn on land outlines, as SVG. Classic script, no dependencies.

   The projection is azimuthal equidistant, centered on the home airport. Every great circle through
   the center is a straight line, so each inbound route is a straight line from its origin, and
   distances from home are true. It works the same for any airport.

   Interface (kept small so a MapLibre version, such as Disha's map, can replace this file):
     AshaMap.render(host, { land, routes, home, near, selected, height })
       land     GeoJSON FeatureCollection of (Multi)Polygons
       routes   GeoJSON FeatureCollection of LineStrings [[lon, lat] origin, [lon, lat] home],
                properties { id, label, title }, one per origin airport
       home     { lon, lat, label }
       near     ids of routes to highlight (flights landing near your time)
       selected id of the route of the chosen flight, or null
       height   optional pixel height to fill (0 or missing: from the width)
     AshaMap.hover(host, id or null)   highlights one route without redrawing
   In MapLibre terms: land is the base map, routes is a GeoJSON source, and near, selected and hover
   are feature-state or filter changes on one line layer. */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var RAD = Math.PI / 180;
  // Near the point opposite home the projection tears, so land outlines that come within 10 degrees
  // of it are left out. For an airport in Asia that is part of South America, far outside any view.
  var FAR_C = 170 * RAD;
  // The view fits the origins within this distance of home (a hemisphere). Farther routes still
  // draw and run off the edge, so one long route does not shrink the rest of the map.
  var FIT_C = 100 * RAD;

  function projector(home) {
    var p0 = home.lat * RAD, l0 = home.lon * RAD, sp0 = Math.sin(p0), cp0 = Math.cos(p0);
    return function (lon, lat) {
      var p = lat * RAD, dl = lon * RAD - l0;
      var sp = Math.sin(p), cp = Math.cos(p), cdl = Math.cos(dl);
      var cc = Math.max(-1, Math.min(1, sp0 * sp + cp0 * cp * cdl));
      var c = Math.acos(cc);
      if (c < 1e-9) return [0, 0];
      if (c > FAR_C) return null;
      var x = cp * Math.sin(dl), y = cp0 * sp - sp0 * cp * cdl;
      var len = Math.sqrt(x * x + y * y) || 1;
      return [c * x / len, -c * y / len]; // y down, as SVG draws
    };
  }

  function el(name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  function polygons(fc) {
    var out = [];
    (fc.features || []).forEach(function (f) {
      var g = f.geometry;
      if (!g) return;
      if (g.type === "Polygon") out.push(g.coordinates);
      else if (g.type === "MultiPolygon") g.coordinates.forEach(function (p) { out.push(p); });
    });
    return out;
  }

  /* The drawing in projected units is cached per home; only the fit to the box changes with width. */
  var cache = { key: null, land: null };

  function render(host, o) {
    var proj = projector(o.home);
    var key = o.home.lon + "," + o.home.lat;
    if (cache.key !== key) {
      cache.key = key;
      cache.land = [];
      polygons(o.land).forEach(function (poly) {
        var rings = poly.map(function (ring) { return ring.map(function (c) { return proj(c[0], c[1]); }); });
        if (rings.every(function (r) { return r.every(Boolean); })) cache.land.push(rings);
      });
    }
    var routes = (o.routes.features || []).map(function (f) {
      var c = f.geometry.coordinates[0];
      return { id: f.properties.id, label: f.properties.label, title: f.properties.title, xy: proj(c[0], c[1]) };
    }).filter(function (r) { return r.xy; });

    // Fit the box around home and every origin, with room for labels.
    var minX = 0, maxX = 0, minY = 0, maxY = 0;
    routes.forEach(function (r) {
      if (Math.sqrt(r.xy[0] * r.xy[0] + r.xy[1] * r.xy[1]) > FIT_C) return;
      minX = Math.min(minX, r.xy[0]); maxX = Math.max(maxX, r.xy[0]);
      minY = Math.min(minY, r.xy[1]); maxY = Math.max(maxY, r.xy[1]);
    });
    var w = Math.max(280, host.clientWidth || 600);
    var h = o.height >= 200 ? Math.round(o.height) : Math.round(Math.max(240, Math.min(440, w * 0.55)));
    var pad = 28;
    var bw = Math.max(maxX - minX, 0.2), bh = Math.max(maxY - minY, 0.2);
    var s = Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh);
    var ox = w / 2 - s * (minX + maxX) / 2, oy = h / 2 - s * (minY + maxY) / 2;
    function X(p) { return (ox + s * p[0]).toFixed(1); }
    function Y(p) { return (oy + s * p[1]).toFixed(1); }
    var hx = X([0, 0]), hy = Y([0, 0]);

    var near = {}, sel = o.selected || null;
    (o.near || []).forEach(function (id) { near[id] = true; });

    var svg = el("svg", { viewBox: "0 0 " + w + " " + h, width: w, height: h, role: "img", "aria-labelledby": "map-title map-desc", "class": "route-map" });
    var nearList = routes.filter(function (r) { return near[r.id]; }).map(function (r) { return r.label; });
    svg.innerHTML = '<title id="map-title">Routes into ' + esc(o.home.label) + "</title>" +
      '<desc id="map-desc">' + esc(routes.length + " origin airports in the data." +
        (nearList.length ? " Landing near your time: " + nearList.join(", ") + "." : "") +
        (sel ? " Your flight comes from " + sel + "." : "")) + "</desc>";

    var d = "";
    cache.land.forEach(function (poly) {
      poly.forEach(function (ring) {
        d += "M" + ring.map(function (p) { return X(p) + " " + Y(p); }).join("L") + "Z";
      });
    });
    svg.appendChild(el("path", { d: d, "class": "land" }));

    // Labels: yours first, then the ones near your time; a label that would overlap one already
    // placed is left out (the line and dot still show, and hovering its row shows the label).
    var placed = [];
    function fits(x, y, text) {
      var bw = text.length * 7 + 4, b = [x - bw / 2, y - 11, x + bw / 2, y + 2];
      for (var i = 0; i < placed.length; i++) {
        var q = placed[i];
        if (b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) return false;
      }
      placed.push(b);
      return true;
    }
    placed.push([+hx - 16, +hy + 6, +hx + 16, +hy + 20]);
    var showLabel = {};
    routes.filter(function (r) { return r.id === sel; }).concat(routes.filter(function (r) { return near[r.id] && r.id !== sel; }))
      .forEach(function (r) { showLabel[r.id] = fits(+X(r.xy), +Y(r.xy) - 7, r.label); });

    // Faint routes first, then the ones near your time, then yours, so the important lines sit on top.
    function rank(r) { return r.id === sel ? 2 : near[r.id] ? 1 : 0; }
    var layer = el("g", { "class": "routes" });
    routes.slice().sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (r) {
      var cls = (r.id === sel ? "route sel" : near[r.id] ? "route near" : "route") + (showLabel[r.id] ? " labeled" : "");
      var g = el("g", { "class": cls, "data-id": r.id });
      g.appendChild(el("line", { x1: X(r.xy), y1: Y(r.xy), x2: hx, y2: hy }));
      g.appendChild(el("circle", { cx: X(r.xy), cy: Y(r.xy), r: 3 }));
      var t = el("text", { x: X(r.xy), y: (+Y(r.xy) - 7).toFixed(1), "text-anchor": "middle" });
      t.textContent = r.label;
      g.appendChild(t);
      var tt = el("title", {});
      tt.textContent = r.title;
      g.appendChild(tt);
      layer.appendChild(g);
    });
    svg.appendChild(layer);

    svg.appendChild(el("circle", { cx: hx, cy: hy, r: 5, "class": "home" }));
    var ht = el("text", { x: hx, y: (+hy + 18).toFixed(1), "text-anchor": "middle", "class": "home-label" });
    ht.textContent = o.home.label;
    svg.appendChild(ht);

    host.innerHTML = "";
    host.appendChild(svg);
  }

  function hover(host, id) {
    var svg = host.querySelector("svg");
    if (!svg) return;
    var on = svg.querySelector(".route.hover");
    if (on) on.classList.remove("hover");
    svg.classList.toggle("hovering", !!id);
    if (!id) return;
    var g = svg.querySelector('.route[data-id="' + id + '"]');
    if (g) { g.classList.add("hover"); g.parentNode.appendChild(g); }
  }

  window.AshaMap = { render: render, hover: hover };
})();
