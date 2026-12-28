/* Visitor sends (Dec 28 2026). Watches every request a public form makes to save something. When one fails it is written to the
   private upload_errors table (time, town, step, error; never an email), and a send that stalls is stopped so the form
   can say so instead of showing "Sending…" forever. The forms show their own message. Loaded before the other scripts. */
(function () {
  "use strict";
  if (window.ttSendError || !window.fetch) return;
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpwcXdyenNncHd3anJsYm5meW5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNDI4MzQsImV4cCI6MjEwNzkxODgzNH0.0SuQ5vpg21azn5g6wzqE7o-mGbH9TCl8LyyR2zXUqIA";
  var STORE = "tt-send-errors", real = window.fetch.bind(window), recent = {};
  // [address, step name, minutes before a stalled send is stopped]
  var WATCH = [
    [/\/storage\/v1\/object\/uploads\//, "photo upload", 5],
    [/\/storage\/v1\/object\/clippings\//, "clipping photo upload", 5],
    [/\/storage\/v1\/object\/honour\//, "memorial photo upload", 5],
    [/\/storage\/v1\/object\/book-pages\//, "book page upload", 5],
    [/\/storage\/v1\/object\/community-covers-pending\//, "book cover upload", 5],
    [/\/rest\/v1\/items$/, "save item", 1],
    [/\/rest\/v1\/reports$/, "send report", 1],
    [/\/rest\/v1\/towns$/, "add town", 1],
    [/\/rest\/v1\/(?:rm_)?book_interest$/, "book request", 1],
    [/\/rest\/v1\/rm_map_suggestions$/, "map suggestion", 1],
    [/\/rest\/v1\/rpc\/((?:submit|start_book|finish_book)_[a-z_]+)$/, "", 1],
    [/\/functions\/v1\/login-code$/, "log-in code", 1],
    [/\/functions\/v1\/item-contact$/, "message to sharer", 1]
  ];

  function post(row) {
    return real(SB + "/rest/v1/rpc/log_upload_error", { method: "POST", keepalive: true,
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: JSON.stringify(row) })
      .then(function (r) { if (!r.ok) throw new Error("log"); });
  }
  function kept() { try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch (e) { return []; } }
  function keep(list) { try { if (list.length) localStorage.setItem(STORE, JSON.stringify(list.slice(-20))); else localStorage.removeItem(STORE); } catch (e) {} }
  // Failures that happened with no signal are kept on the device and sent the next time there is one.
  function flush() { var list = kept(); if (!list.length) return; keep([]); list.forEach(function (row) { post(row).catch(function () { keep(kept().concat(row)); }); }); }

  function pageTown() {
    var m = (location.pathname + location.hash).match(/(?:\/|#(?:t|door)-)([a-z0-9-]+-(?:sk|mb|ab|bc|on|qc|nb|ns|pe|nl|yt|nt|nu))(?=$|[\/#])/);
    return m ? m[1] : "";
  }
  function bodyTown(b) {
    if (typeof b !== "string") return "";
    try { var o = JSON.parse(b); if (Array.isArray(o)) o = o[0] || {}; return o.town || o.p_town || o.slug || ""; } catch (e) { return ""; }
  }
  window.ttSendError = function (step, error, town) {
    error = String(error || "").replace(/\s+/g, " ").replace(/[^\s@"]+@[^\s@"]+/g, "[email]").slice(0, 300);
    var k = step + "|" + error, now = Date.now();
    if (recent[k] && now - recent[k] < 60000) return; // one line per problem per minute, however many retries
    recent[k] = now;
    var row = { p_town: town || pageTown(), p_step: step, p_error: error };
    post(row).catch(function () { keep(kept().concat(row)); });
  };

  window.fetch = function (input, init) {
    var url = String((input && input.url) || input).split("?")[0], method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    if (method !== "POST" || url.indexOf(SB) !== 0) return real(input, init);
    var w, m; for (var i = 0; i < WATCH.length && !m; i++) { m = WATCH[i][0].exec(url); if (m) w = WATCH[i]; }
    if (!m) return real(input, init);
    var step = w[1] || m[1].replace(/_/g, " "), town = bodyTown(init && init.body), timer, opts = init;
    if (window.AbortController && !(init && init.signal)) {
      var stop = new AbortController(); opts = Object.assign({}, init, { signal: stop.signal });
      timer = setTimeout(function () { stop.abort(); }, w[2] * 60000);
    }
    return real(input, opts).then(function (r) {
      clearTimeout(timer);
      var c; try { c = r.clone(); } catch (e) { return r; }
      if (!r.ok) c.text().then(function (t) { window.ttSendError(step, r.status + " " + t, town); }, function () { window.ttSendError(step, r.status, town); });
      // these answer 200 with { ok: false, error } when the database turns a send down
      else if (/\/rpc\//.test(url)) c.json().then(function (j) { if (j && j.ok === false) window.ttSendError(step, "turned down: " + (j.error || ""), town); }, function () {});
      return r;
    }, function (e) {
      clearTimeout(timer);
      window.ttSendError(step, e && e.name === "AbortError" ? "stalled, stopped after " + w[2] + " min" : "no connection: " + ((e && e.message) || e), town);
      throw e;
    });
  };
  window.addEventListener("online", flush);
  flush();
})();
