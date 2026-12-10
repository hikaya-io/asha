/* Light and dark theme toggle, shared by every page. The theme is set before first paint by an inline script in each
   page's head; this wires the #theme-toggle button. The button shows the theme it switches to. No stored choice
   follows the system setting. */
(function () {
  "use strict";
  var btn = document.getElementById("theme-toggle");
  if (!btn) return;
  function shown() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "light" || t === "dark") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function label() {
    var next = shown() === "dark" ? "light" : "dark";
    btn.textContent = next;
    btn.setAttribute("aria-label", "Switch to " + next + " theme");
  }
  btn.addEventListener("click", function () {
    var next = shown() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("asha-theme", next); } catch (e) { /* private mode: this visit only */ }
    label();
  });
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) mq.addEventListener("change", label);
  }
  label();
})();
