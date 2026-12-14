/* boot diagnostics: records stages + errors into a visible box and document.title. */
(function () {
  "use strict";
  var log = [];
  var box = document.createElement("div");
  box.id = "bootlog";
  box.style.cssText =
    "position:fixed;left:4px;top:4px;z-index:9999;max-width:520px;max-height:40vh;overflow:auto;" +
    "background:rgba(0,0,0,.82);color:#7fff7f;font:11px/1.5 Consolas,monospace;padding:6px 8px;" +
    "border:1px solid #2a5;border-radius:6px;white-space:pre-wrap;";
  function render() {
    box.textContent = log.join("\n");
    document.title = "boot[" + log.length + "]: " + (log[log.length - 1] || "");
  }
  window.blog = function (msg) {
    log.push(String(msg));
    if (log.length > 40) log.shift();
    render();
  };
  window.addEventListener("error", function (e) {
    window.blog("ERR: " + e.message + (e.error && e.error.stack ? "\n" + String(e.error.stack).split("\n").slice(0, 4).join("\n") : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    window.blog("REJ: " + ((r && r.stack) || (r && r.message) || String(r)));
  });
  if (document.body) document.body.appendChild(box);
  else document.addEventListener("DOMContentLoaded", function () { document.body.appendChild(box); });
  window.blog("bootlog ready");
})();