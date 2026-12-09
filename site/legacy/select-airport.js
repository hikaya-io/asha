/* Picks the airport from ?a=<code> (the first one in airports.js when it is missing or unknown) and loads that airport's
   data file, data/<code>.js, right here so it runs before app.js. A classic script with document.write, because the
   page must also work from file:// where fetch() of local files is blocked. */
(function () {
  "use strict";
  var list = window.ASHA_AIRPORTS || [];
  var want = new URLSearchParams(window.location.search).get("a");
  var pick = list.filter(function (a) { return a.code === want; })[0] || list[0];
  if (!pick) return;
  document.write('<script src="data/' + encodeURIComponent(pick.code) + '.js"><\/script>');
})();
