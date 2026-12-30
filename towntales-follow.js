/* TownTales — Follow (Dec 6 2026). Loaded after the app on every page, including the server-rendered ones
   (RM pages, memorial pages). Needs a free account (same sign-in as Family trees).
   - Follow button on town pages, RM pages and memorial pages.
   - A "Following" bell in the header: new things on followed pages, and a list to unfollow.
   Nothing here can break a page: if the database tables aren't there yet, the button simply doesn't appear. */
(function () {
  "use strict";
  var SB_URL = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var SB_KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU";
  var SB_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
  var TOKEN_KEY = "sb-zpqwrzsgpwwjrlbnfynn-auth-token";
  var PEND = "tt-follow-pending";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }

  /* ---------- sign-in client (shares the session with Family trees) ---------- */
  var sb = null, sbLoading = null;
  function hasSession() { try { return !!localStorage.getItem(TOKEN_KEY); } catch (e) { return false; } }
  function loadSB() {
    if (sb) return Promise.resolve(sb);
    if (sbLoading) return sbLoading;
    sbLoading = new Promise(function (res, rej) {
      function go() {
        try {
          sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: "pkce" } });
          res(sb);
        } catch (e) { rej(e); }
      }
      if (window.supabase && window.supabase.createClient) return go();
      var s = document.createElement("script");
      s.src = SB_JS; s.async = true; s.onload = go; s.onerror = function () { sbLoading = null; rej(new Error("Could not load the sign-in library.")); };
      document.head.appendChild(s);
    });
    return sbLoading;
  }
  function getUser() { return loadSB().then(function (c) { return c.auth.getSession(); }).then(function (r) { return r.data && r.data.session ? r.data.session.user : null; }, function () { return null; }); }
  function rpc(name, args) { return loadSB().then(function (c) { return c.rpc(name, args || {}); }).then(function (r) { if (r.error) throw r.error; return r.data; }); }

  /* ---------- which page are we on ---------- */
  function target() {
    if (/Page not found/i.test(document.title)) return null;
    var path = location.pathname.replace(/\/+$/, "");
    var view = document.getElementById("view") || document.body;
    var h1 = view.querySelector("h1");
    var m = /^\/rm\/([a-z0-9-]+)$/.exec(path);
    if (m && h1) return { kind: "rm", ref: m[1], name: h1.textContent.trim(), anchor: h1 };
    m = /^\/[^/.]+-(?:sk|mb|ab|bc|on|qc|nb|ns|pe|nl|yt|nt|nu)\/remembrance\/([A-Za-z0-9._-]+)$/.exec(path);
    if (m && m[1] !== "add" && h1) return { kind: "memorial", ref: m[1], name: h1.textContent.trim(), anchor: h1 };
    // Town page: the app puts the town's slug on a "settown" element, and the page's own address names the same town.
    var th = view.querySelector("section.feature h1");
    var hooks = view.querySelectorAll("[data-act=settown][data-town]");
    for (var i = 0; th && i < hooks.length; i++) {
      var slug = hooks[i].getAttribute("data-town");
      if (slug && (path === "/" + slug || (location.hash || "").indexOf("#t-" + slug) === 0)) return { kind: "town", ref: slug, name: th.textContent.split(",")[0].trim(), anchor: th };
    }
    return null;
  }

  /* ---------- styles ---------- */
  function addStyle() {
    if ($("#tt-follow-css")) return;
    var st = document.createElement("style"); st.id = "tt-follow-css";
    st.textContent =
      ".tt-fw{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:10px 0}" +
      ".tt-fw .btn{min-height:56px;font-size:1.25rem;padding:14px 30px}.tt-fw-why{flex:1 1 100%;margin:0;font-size:1rem;color:var(--ink-2,#5b6770)}" +
      ".tt-fw .btn.on{background:var(--card,#fff);color:var(--ink,#2E251D);border:2px solid var(--ink,#2E251D)}" +
      ".tt-fw-note{font-size:.95rem;color:var(--ink-2,#5b6770);margin:0}" +
      ".tt-bell{position:relative;background:none;border:2px solid transparent;font:inherit;color:inherit;cursor:pointer;padding:8px 10px;min-height:44px;border-radius:4px}" +
      "@media(min-width:761px){.tt-bell-w{display:none}nav.main:has(.tt-bell){align-items:center}nav.main:has(.tt-bell) a{padding-inline:9px}}@media(min-width:761px) and (max-width:1099px){nav.main:has(.tt-bell) a{padding-inline:7px;font-size:.94rem}}" +
      ".tt-bell:hover,.tt-bell:focus-visible{border-color:currentColor}" +
      ".tt-bell b{position:absolute;top:2px;right:0;background:#B4512C;color:#fff;border-radius:10px;min-width:20px;height:20px;font-size:.78rem;line-height:20px;text-align:center;padding:0 5px}" +
      ".tt-panel{position:fixed;z-index:9999;top:70px;right:10px;left:10px;max-width:440px;margin-left:auto;max-height:calc(100vh - 90px);overflow:auto;background:var(--card,#fff);color:var(--ink,#2E251D);border:2px solid var(--ink,#2E251D);box-shadow:6px 6px 0 var(--rule,#d8cfbd);padding:16px 18px}" +
      ".tt-panel h2{font-size:1.3rem;margin:0 0 8px}.tt-panel ul{list-style:none;margin:0;padding:0}" +
      ".tt-panel li{border-top:1px solid var(--rule,#d8cfbd);padding:10px 0;display:flex;flex-direction:column;gap:4px}" +
      ".tt-panel li .row{display:flex;gap:8px;justify-content:space-between;align-items:baseline;flex-wrap:wrap}" +
      ".tt-panel .new{background:#E3B34A;color:#2E251D;border-radius:10px;padding:1px 8px;font-size:.82rem;font-weight:700}" +
      ".tt-panel .small{font-size:.92rem;color:var(--ink-2,#5b6770)}" +
      ".tt-panel .link{background:none;border:0;padding:6px 0;font:inherit;text-decoration:underline;cursor:pointer;color:inherit;min-height:36px}" +
      ".tt-panel .x{float:right}";
    document.head.appendChild(st);
  }

  /* ---------- is the feature switched on in the database yet? ---------- */
  // One tiny anonymous call. If the follow functions aren't installed (404), no button is shown anywhere.
  var ready = null;
  function isReady() {
    if (!ready) ready = fetch(SB_URL + "/rest/v1/rpc/follow_state", { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_kind: "town", p_ref: "x" }) })
      .then(function (r) { return r.ok; }, function () { return false; });
    return ready;
  }

  /* ---------- the Follow button ---------- */
  var KIND_WORD = { town: "town", rm: "RM", memorial: "page" };
  var on = null;
  function mountButton() {
    if (on === null) { isReady().then(function (v) { on = v; if (v) soon(); }); return; }
    if (!on) return;
    var t = target();
    var old = $(".tt-fw");
    if (!t) { if (old) old.remove(); return; }
    if (old && old.getAttribute("data-key") === t.kind + ":" + t.ref && old.previousElementSibling === t.anchor) return;
    if (old) old.remove();
    addStyle();
    var box = document.createElement("div");
    box.className = "tt-fw"; box.setAttribute("data-key", t.kind + ":" + t.ref);
    box.innerHTML = '<button type="button" class="btn" aria-pressed="false"><span>Follow</span></button><p class="tt-fw-why"></p><p class="tt-fw-note" role="status"></p>';
    t.anchor.insertAdjacentElement("afterend", box);
    var btn = $("button", box), note = $(".tt-fw-note", box), why = $(".tt-fw-why", box), following = false;
    why.textContent = t.kind === "town" ? "Get a notice when new history is added to " + t.name + ", and an email when its book reaches a new goal. Free account."
      : t.kind === "rm" ? "Get a notice when new history is added to " + t.name + ". Free account." : "Get a notice when something new is added to this page. Free account.";
    function paint() {
      btn.className = "btn" + (following ? " on" : "");
      btn.setAttribute("aria-pressed", following ? "true" : "false");
      $("span", btn).textContent = following ? "Following \u2713" : "\uD83D\uDD14 Follow " + (t.kind === "memorial" ? "this page" : t.name);
      why.hidden = following;
    }
    // Only ask the database about this visitor's follow if they look signed in; everyone else just sees "Follow".
    paint();
    var welcome = ""; try { welcome = sessionStorage.getItem("tt-follow-welcome") || ""; sessionStorage.removeItem("tt-follow-welcome"); } catch (e) {}
    if (welcome && welcome === t.name) { following = true; paint(); note.textContent = "You\u2019re now following " + t.name + ". We\u2019ll let you know when something new is added."; }
    if (hasSession()) {
      rpc("follow_state", { p_kind: t.kind, p_ref: t.ref }).then(function (s) { following = !!(s && s.following); paint(); }, function () {});
    }
    btn.onclick = function () {
      btn.disabled = true; note.textContent = "";
      getUser().then(function (user) {
        if (!user) { goSignIn(t); return; }
        var call = following ? rpc("follow_remove", { p_kind: t.kind, p_ref: t.ref }) : rpc("follow_add", { p_kind: t.kind, p_ref: t.ref });
        return call.then(function (r) {
          if (r && r.ok === false) { note.textContent = r.error === "login" ? "Please sign in first." : (r.error || "Couldn't do that. Please try again."); return; }
          following = !following; paint();
          note.textContent = following
            ? "You’re following " + t.name + ". We’ll let you know when something new is added" + (t.kind === "town" ? ", and send you an email when its book reaches a new stage." : ".")
            : "You’ve stopped following " + t.name + ".";
          refreshBell();
        });
      }).catch(function () { note.textContent = "Couldn’t do that just now. Please check your connection and try again."; })
        .then(function () { btn.disabled = false; });
    };
  }
  function goSignIn(t) {
    // Remember what they wanted; once signed in we follow it and bring them back here.
    try { localStorage.setItem(PEND, JSON.stringify({ kind: t.kind, ref: t.ref, name: t.name, path: location.pathname, at: Date.now() })); } catch (e) {}
    try { sessionStorage.setItem("fam-next", "#home"); } catch (e) {}
    location.href = "/#fam-login";
  }
  function pendingDone() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(PEND) || "null"); } catch (e) {}
    if (!p) return;
    if (!p.at || Date.now() - p.at > 24 * 3600 * 1000) { try { localStorage.removeItem(PEND); } catch (e) {} return; }
    getUser().then(function (user) {
      if (!user) return;
      try { localStorage.removeItem(PEND); } catch (e) {}
      return rpc("follow_add", { p_kind: p.kind, p_ref: p.ref }).then(function () {
        try { sessionStorage.setItem("tt-follow-welcome", p.name || ""); } catch (e) {}
        if (location.pathname !== p.path) location.href = p.path; else { mountButton(); refreshBell(); }
      });
    }).catch(function () {});
  }

  /* ---------- the bell ---------- */
  var bell = null, feed = null;
  function mountBell() {
    if (bell && document.body.contains(bell)) return;
    var nav = $("header nav.main");
    if (!nav) return;
    addStyle();
    bell = document.createElement("button");
    bell.type = "button"; bell.className = "tt-bell"; bell.setAttribute("aria-haspopup", "dialog");
    bell.innerHTML = '<span aria-hidden="true">🔔</span><span class="tt-bell-w"> Following</span><b hidden></b>'; bell.title = "Pages you follow";
    bell.onclick = openPanel;
    nav.insertBefore(bell, nav.firstChild);
  }
  function setBadge(n) {
    if (!bell) return;
    var b = $("b", bell); b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n || "");
    bell.setAttribute("aria-label", "Following" + (n ? ", " + n + " new" : ""));
  }
  function refreshBell() {
    if (on === false) return Promise.resolve();
    if (!hasSession()) { if (bell) { bell.remove(); bell = null; } feed = null; return Promise.resolve(); }
    return rpc("follow_feed").then(function (f) { feed = f; mountBell(); setBadge(f && f.unseen ? Number(f.unseen) : 0); if ($(".tt-panel")) drawPanel(); }, function () {});
  }
  function when(s) { try { return new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); } catch (e) { return ""; } }
  var STAGE = { book: "reached the Book goal", hardcover: "reached the Hardcover goal", big: "reached the Big Book goal", ready: "is finished" };
  function drawPanel() {
    var p = $(".tt-panel"); if (!p) return;
    var list = (feed && feed.follows) || [];
    var html = '<button type="button" class="link x" data-close>Close</button><h2>Pages you follow</h2>';
    if (!list.length) html += '<p>You aren’t following anything yet. Open a town, an RM or a memorial page and tap <b>Follow</b>.</p>';
    else html += "<ul>" + list.map(function (f) {
      var recent = (f.recent || []).map(function (r) {
        var line = r.stage ? "The book " + (STAGE[r.stage] || "moved forward") : r.what + (r.title ? ": " + r.title : "");
        return '<span class="small">' + esc(line) + " · " + esc(when(r.at)) + "</span>";
      }).join("");
      return '<li><div class="row"><a href="' + esc(f.path) + '" data-seen="' + esc(f.kind + "|" + f.ref) + '"><b>' + esc(f.label) + "</b></a>" +
        (f.unseen ? '<span class="new">' + f.unseen + " new</span>" : "") + "</div>" + recent +
        '<div class="row">' + (f.kind === "town" ? '<label class="small"><input type="checkbox" data-mail="' + esc(f.kind + "|" + f.ref) + '"' + (f.email_ok ? " checked" : "") + "> Email me about the book</label>" : "<span></span>") +
        '<button type="button" class="link" data-unf="' + esc(f.kind + "|" + f.ref) + '">Unfollow</button></div></li>';
    }).join("") + "</ul>";
    p.innerHTML = html;
  }
  function openPanel() {
    var ex = $(".tt-panel"); if (ex) { ex.remove(); return; }
    var p = document.createElement("div");
    p.className = "tt-panel"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Pages you follow");
    document.body.appendChild(p);
    drawPanel();
    p.addEventListener("click", function (e) {
      var t = e.target;
      if (t.closest && t.closest("[data-close]")) { p.remove(); return; }
      var u = t.closest && t.closest("[data-unf]");
      if (u) { var k = u.getAttribute("data-unf").split("|"); rpc("follow_remove", { p_kind: k[0], p_ref: k[1] }).then(function () { refreshBell(); mountButton(); }); return; }
      var a = t.closest && t.closest("[data-seen]");
      if (a) { var s = a.getAttribute("data-seen").split("|"); rpc("follow_mark_seen", { p_kind: s[0], p_ref: s[1] }).catch(function () {}); }
    });
    p.addEventListener("change", function (e) {
      var m = e.target.getAttribute && e.target.getAttribute("data-mail");
      if (m) { var k = m.split("|"); rpc("follow_set_email", { p_kind: k[0], p_ref: k[1], p_on: e.target.checked }).catch(function () {}); }
    });
    // Opening the list counts as having looked: clear the badge (the "new" tags stay until the next refresh).
    rpc("follow_mark_seen").then(function () { setBadge(0); }, function () {});
    document.addEventListener("keydown", function esc1(e) { if (e.key === "Escape") { p.remove(); document.removeEventListener("keydown", esc1); } });
  }

  /* ---------- Log out on Books, RM and other standalone pages (the main app has its own in family.js) ---------- */
  function authLink() {
    var a = $("a[data-tt-auth]");
    if (!a || !hasSession()) return;
    a.textContent = "Log out"; a.href = "#";
    a.onclick = function (e) {
      e.preventDefault();
      loadSB().then(function (c) { return c.auth.signOut(); }).then(function () { location.reload(); }, function () { location.reload(); });
    };
  }

  /* ---------- boot ---------- */
  var timer = null;
  // Throttled (not debounced): the page animates constantly, so waiting for "quiet" would never happen.
  function soon() { if (timer) return; timer = setTimeout(function () { timer = null; try { mountButton(); } catch (e) { if (window.console) console.error("follow:", e); } }, 250); }
  function boot() {
    authLink();
    if (location.hash === "#following") { loadSB().then(function () { return refreshBell(); }).then(function () { if (bell) openPanel(); }); }
    var v = document.getElementById("view");
    if (v) new MutationObserver(soon).observe(v, { childList: true, subtree: true });
    window.addEventListener("hashchange", function () { soon(); pendingDone(); });
    soon();
    // signing in or out on this page: the bell and the Follow button change right away
    window.addEventListener("tt-auth", function () { setTimeout(function () { if (!hasSession()) { var p = $(".tt-panel"); if (p) p.remove(); } refreshBell(); soon(); }, 0); });
    if (hasSession()) { refreshBell(); pendingDone(); } else if (localStorage.getItem(PEND)) pendingDone();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
