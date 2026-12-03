/* TownTales add-ons (loaded on every page, after the app):
   1. Cemetery & Remembrance block on each town page (+ live search on /<town>/remembrance)
   2. Family "add someone" form (on /<town>/remembrance)
   3. Newspaper clippings on each town's Archive tab, with an upload form
   4. Remembrance + clippings review queue on the #admin page
   5. Sports & Teams on each town page (only when the town has teams)
   6. Honour Pages: order form (photos + story → Stripe), offer after a family adds someone, admin review queue
   9. Train start: lands on the signed-in visitor's home town, else the stop matching their location
   8. Whole-book upload (/share-a-book): many page photos at once → private book-pages bucket; admin "Book uploads" queue
   10. "Part of the RM of …" link under the town name
   7. Homepage "Recently remembered" carousel (Honour Pages first, then the newest names, max 3 per town)
   11. RM pages: "Add history" (saved once per chosen town, approved once) and "Know of a map?" suggestions
   Nothing here can break the main app: every step is wrapped, and the app never depends on it. */
(function () {
  "use strict";
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  // Public (anon) key, already published in the site's own page source. Row-level security limits what it can do.
  var ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpwcXdyenNncHd3anJsYm5meW5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNDI4MzQsImV4cCI6MjEwNzkxODgzNH0.0SuQ5vpg21azn5g6wzqE7o-mGbH9TCl8LyyR2zXUqIA";
  var PROVRE = "(?:sk|mb|ab|bc|on|qc|nb|ns|pe|nl|yt|nt|nu)";
  var TIER = { documented: ["Verified", "rm-ver"], community: ["Community Memory", "rm-mem"] };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, ""); }
  function pill(t) { var x = TIER[t] || TIER.documented; return '<span class="rm-pill ' + x[1] + '">' + x[0] + "</span>"; }
  function okEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
  function H(extra) { var h = { apikey: ANON, Authorization: "Bearer " + ANON }; for (var k in extra) h[k] = extra[k]; return h; }

  function get(path, all) {
    var out = [], step = 1000;
    function page(from) {
      return fetch(SB + "/rest/v1/" + path, { headers: H({ "Range-Unit": "items", Range: from + "-" + (from + step - 1) }) })
        .then(function (r) { if (!r.ok) return r.text().then(function (t) { if (r.status === 404 || /does not exist|schema cache/i.test(t)) return []; throw new Error(t); }); return r.json(); })
        .then(function (rows) { out = out.concat(rows); return all && rows.length === step ? page(from + step) : out; });
    }
    return page(0);
  }
  function rpc(fn, args) {
    return fetch(SB + "/rest/v1/rpc/" + fn, { method: "POST", headers: H({ "Content-Type": "application/json" }), body: JSON.stringify(args) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.message) || "Request failed"); return j; }); });
  }
  function surnameKey(name) {
    var n = String(name || "").trim(); if (n.indexOf(",") >= 0) return n.toLowerCase();
    var w = n.split(/\s+/).filter(Boolean); while (w.length > 1 && /^(jr|sr|ii|iii|iv)\.?$/i.test(w[w.length - 1])) w.pop();
    var last = w.pop() || ""; return (last + ", " + w.join(" ")).toLowerCase();
  }
  function dates(m) { var b = m.birth_date_label, d = m.death_date_label; return b && d ? b + " – " + d : b ? "Born " + b : d ? "Died " + d : ""; }

  /* ---------- 1 & 2: standalone remembrance page ---------- */
  function wireIndexFilter() {
    // Nov 23 2026: the page shows 20 random names; searching submits to the server, which searches all of them.
  }


  function wireMemForm(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#mf-err"), btn = f.querySelector('button[type="submit"]');
      err.textContent = "";
      if (!v("name")) return (err.textContent = "Please enter their name.");
      if (!v("src")) return (err.textContent = "Please tell us how you know this. It's shown as the source.");
      if (!v("sname")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      btn.disabled = true; btn.textContent = "Sending…";
      rpc("submit_memorial", {
        p_town: f.getAttribute("data-town"), p_cemetery_id: v("cem"), p_name: v("name"), p_maiden_name: v("maiden"),
        p_birth_date_label: v("bd"), p_birth_place: v("bp"), p_death_date_label: v("dd"), p_death_place: v("dp"),
        p_note: v("note"), p_submitter_name: v("sname"), p_submitter_email: v("email"), p_relationship: v("rel"), p_attestation: v("src"),
      }).then(function (r) {
        if (!r || !r.ok) { err.textContent = (r && r.error) || "Couldn't send that. Please try again."; btn.disabled = false; btn.textContent = "Send for review"; return; }
        f.hidden = true;
        var hn = f.getAttribute("data-honour") && r.id ? '<div class="hn-offer hn-after"><p class="eyebrow">Want to do more?</p><h3>Give ' + esc(v("name")) + ' an Honour Page</h3><p>Add family photos and their life story to their page, with "Placed by" your family and a certificate to print. One time, no subscription.</p><div class="btns"><a class="btn" href="/' + encodeURIComponent(f.getAttribute("data-town")) + '/remembrance/' + encodeURIComponent(r.id) + '/honour">Add photos and their story</a></div></div>' : "";
        $("#mf-done").innerHTML = '<div class="rm-ok"><h3>Thank you.</h3><p>We\'ve received ' + esc(v("name")) + '. A volunteer will look it over, usually within a few days, and then it will appear here as Community Memory with you named as the source.</p><p><a href="" data-act="mf-again">Add another person</a></p></div>' + hn;
        var again = $('[data-act="mf-again"]'); if (again) again.addEventListener("click", function (e) { e.preventDefault(); f.reset(); f.hidden = false; $("#mf-done").innerHTML = ""; btn.disabled = false; btn.textContent = "Send for review"; f.scrollIntoView({ block: "start" }); });
      }).catch(function () { err.textContent = "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send for review"; });
    });
  }

  /* ---------- contact page (/contact): send to Formspree without leaving the page ---------- */
  function wireContact(f) {
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = $("#ct-err"), btn = f.querySelector('button[type="submit"]');
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      err.textContent = "";
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address so we can reply.");
      if (!v("message")) return (err.textContent = "Please write your message.");
      btn.disabled = true; btn.textContent = "Sending…";
      fetch(f.action, { method: "POST", body: new FormData(f), headers: { Accept: "application/json" } })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.errors && j.errors.map(function (e) { return e.message; }).join(" ")) || "send"); }); })
        .then(function () { f.hidden = true; $("#ct-done").innerHTML = '<div class="rm-ok"><h3>Thank you.</h3><p>Your message is on its way. We\'ll reply by email.</p></div>'; })
        .catch(function () { err.textContent = "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send message"; });
    });
  }

  /* ---------- town book request (DRAFT, Wapella only) → existing book_interest table ---------- */
  var BOOK_TOWNS = { "wapella-sk": true };
  function wireBookForm(f) {
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = $("#bk-err"), btn = f.querySelector('button[type="submit"]');
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      err.textContent = "";
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address.");
      btn.disabled = true; btn.textContent = "Sending…";
      // Nov 27 2026: RM pages use the same form with data-rm; those go to rm_book_interest.
      var rmSlug = f.getAttribute("data-rm");
      var row = { name: v("name").slice(0, 120), email: v("email").slice(0, 200).toLowerCase(), format: v("format"), copies: parseInt(v("copies"), 10) || 1, updates_ok: f.elements.updates.type === "hidden" ? true : !!f.elements.updates.checked };
      if (rmSlug) row.rm = rmSlug; else row.town = f.getAttribute("data-town");
      fetch(SB + "/rest/v1/" + (rmSlug ? "rm_book_interest" : "book_interest"), { method: "POST", headers: H({ "Content-Type": "application/json", Prefer: "return=minimal" }),
        body: JSON.stringify(row) })
        .then(function (r) {
          if (!r.ok) throw new Error("save");
          f.hidden = true;
          var share = f.getAttribute("data-share");
          $("#bk-done").innerHTML = f.getAttribute("data-waitlist")
            ? '<div class="rm-ok"><h3>You\'re on the list.</h3><p>Thank you. We\'ll email you at <b>' + esc(v("email")) + '</b> when ' + (rmSlug ? "the RM\'s" : "this town\'s") + ' book is ready, with a link to look through it first.</p>' +
              (share ? '<p>Know someone from here? The more people ask, the sooner the book gets built.</p><div class="btns"><a class="btn sm" href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(location.href.split("#")[0]) + '" rel="noopener" target="_blank">Share on Facebook</a><a class="btn sm alt" href="mailto:?subject=' + encodeURIComponent("A history book about " + (document.title.split(",")[0] || "our town")) + "&body=" + share + '">Email a friend</a></div>' : "") + "</div>"
            : '<div class="rm-ok"><h3>You\'re on the list.</h3><p>Thank you. We\'ll email you the price and let you know when your copy is ready to order.</p></div>';
        })
        .catch(function () { err.textContent = "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Request my copy"; });
    });
  }
  function bookBlock(t) {
    var view = $("#view"); if (!view || $("#tt-book", view)) return;
    var anchor = $("#history", view); if (!anchor) return;
    var put = function (html) {
      if ($("#tt-book", view)) return;
      var sec = document.createElement("section"); sec.className = "wrap"; sec.id = "tt-book";
      sec.innerHTML = '<div class="grow" style="max-width:none">' + html + "</div>";
      anchor.parentNode.insertBefore(sec, anchor);
    };
    var tn = townName();
    var ready = function () {
      put('<p class="eyebrow">The ' + esc(tn) + ' Book</p><h2>Get the ' + esc(tn) + ' Book</h2><p>' + esc(tn) + "'s history in one book: the timeline, the people, the cemeteries and the teams, with every source. See what's inside first.</p>" +
        '<div class="btns"><a class="btn" href="/' + esc(t.slug) + '/book">See the book</a><a class="btn alt" href="/' + esc(t.slug) + '/book#order">Buy a copy</a></div>');
    };
    var ask = function () {
      put('<p class="eyebrow">The ' + esc(tn) + ' Book</p><h2>Don\'t see ' + esc(tn) + '\'s book yet?</h2><p>Request it. When it\'s finished we\'ll email you a link to look through it, and you decide if you want a copy.</p>' +
        '<div class="btns"><a class="btn" href="/' + esc(t.slug) + '/book#request">Request the ' + esc(tn) + ' book</a></div>');
    };
    if (BOOK_TOWNS[t.slug]) return ready();
    fetch(SB + "/rest/v1/town_books?slug=eq." + encodeURIComponent(t.slug) + "&select=slug", { headers: H() })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { rows && rows.length ? ready() : ask(); })
      .catch(function () { ask(); });
  }

  /* ---------- 11: RM page forms (Nov 28 2026) ---------- */
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach(function (_, i) { b[i] = Math.floor(Math.random() * 256); });
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  function yearOf(s) { var m = String(s || "").match(/\b(1[89]\d\d|20\d\d)\b/); return m ? parseInt(m[1], 10) : null; }
  function watchUploadRm() {
    var last = null;
    setInterval(function () {
      var t = $("#u-town"), box = $("#u-rmask");
      if (!t || !box) { last = null; return; }
      var slug = String(t.value || "");
      if (slug === last && box.getAttribute("data-for") === slug) return;
      last = slug; box.setAttribute("data-for", slug); box.innerHTML = "";
      if (!slug) return;
      fetch(SB + "/rest/v1/towns?slug=eq." + encodeURIComponent(slug) + "&select=rm:rms(slug,name,number,prov,kind_label,full_name)", { headers: H() })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) {
          var r = rows && rows[0] && rows[0].rm;
          if (!r || box.getAttribute("data-for") !== slug) return;
          var nm = r.full_name || ((r.kind_label || "RM") + " of " + r.name + (r.number ? " No. " + r.number : ""));
          box.innerHTML = '<label class="check" style="margin-top:10px"><input type="checkbox" name="rmwide" data-rm="' + esc(r.slug) + '"> <span><b>Also add this to the ' + esc(nm) + '.</b> It will show on the RM\'s page too.</span></label>';
        }).catch(function () {});
    }, 700);
  }
  function wireRmHist(f) {
    var det = f.closest("details");
    $$('input[name="where"]', f).forEach(function (r) { r.addEventListener("change", function () { var b = f.querySelector(".mun-towns"); if (b) b.hidden = f.elements.where.value !== "both"; }); });
    if (det && location.hash === "#add-history") det.open = true;
    window.addEventListener("hashchange", function () { if (det && location.hash === "#add-history") det.open = true; });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = $("#rh-err"), btn = f.querySelector('button[type="submit"]');
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      err.textContent = "";
      if (v("website")) return;
      var both = f.elements.where && f.elements.where.value === "both";
      var towns = both ? $$('input[name="town"]:checked', f).map(function (c) { return c.value; }) : [];
      if (both && !towns.length) return (err.textContent = "Please tick at least one town, or choose just the RM page.");
      if (!v("title")) return (err.textContent = "Please give it a short name.");
      if (v("body").length < 30) return (err.textContent = "Tell us a little more of the story.");
      if (v("email") && !okEmail(v("email"))) return (err.textContent = "That email doesn't look right. You can leave it blank.");
      if (!f.elements.rights.checked) return (err.textContent = "Please tick the box to confirm it's OK to share.");
      var gid = uuid(), when = v("when");
      var rmSlug = f.getAttribute("data-rm");
      var rows = (towns.length ? towns : [null]).map(function (t) {
        return { town: t, rm: rmSlug, kind: "story", title: v("title").slice(0, 200), body: v("body").slice(0, 8000), year: yearOf(when), date_label: when || null,
          source: v("source") || null, contributor: v("name") || null, contact_email: v("email") ? v("email").toLowerCase() : null, scope: "rm", group_id: gid };
      });
      btn.disabled = true; btn.textContent = "Saving…";
      fetch(SB + "/rest/v1/items", { method: "POST", headers: H({ "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify(rows) })
        .then(function (r) {
          if (!r.ok) throw new Error("save");
          f.hidden = true;
          $("#rh-done").innerHTML = '<div class="rm-ok"><h3>Got it. Thank you' + (v("name") ? ", " + esc(v("name")) : "") + '.</h3><p>We take a quick look first. Once it\'s approved it appears on this page and in ' + (towns.length === 1 ? "that town's archive" : "each of those " + towns.length + " towns' archives") + ", and their timelines update.</p></div>";
        })
        .catch(function () { err.textContent = "Couldn't save that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Add this history"; });
    });
  }
  function wireFoFind() {
    var inp = $("#fo-find"), out = $("#fo-count");
    if (!inp) return;
    inp.addEventListener("input", function () {
      var q = inp.value.trim().toLowerCase(), hits = 0;
      $$("#first-owners li[data-fo]").forEach(function (li) {
        var on = !q || li.getAttribute("data-fo").indexOf(q) > -1;
        li.hidden = !on; if (on && q) hits++;
      });
      $$("#first-owners details.mun-hist").forEach(function (d) {
        var lis = $$("li[data-fo]", d);
        if (!lis.length) return;
        var any = lis.some(function (li) { return !li.hidden; });
        d.hidden = !any; if (q && any) d.open = true; else if (!q) d.open = false;
      });
      if (out) out.textContent = !q ? "" : hits === 0 ? "No one by that name yet." : hits === 1 ? "1 match" : hits + " matches";
    });
  }
  function wireRmNames() {
    var cb = $("#rm-names-only"), out = $("#rm-names-count");
    if (!cb) return;
    var apply = function () {
      var shown = 0;
      $$(".rm-prov li[data-names]").forEach(function (li) {
        var on = !cb.checked || li.getAttribute("data-names") === "1";
        li.hidden = !on; if (on) shown++;
      });
      $$(".rm-prov").forEach(function (sec) {
        var any = $$("li[data-names]", sec).some(function (li) { return !li.hidden; });
        sec.hidden = !any;
      });
      if (out) out.textContent = cb.checked ? (shown === 1 ? "1 municipality" : shown + " municipalities") : "";
    };
    cb.addEventListener("change", apply);
  }
  function wireMapForm(f) {
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = $("#mp-err"), btn = f.querySelector('button[type="submit"]');
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      err.textContent = "";
      if (v("website")) return;
      if (!v("title")) return (err.textContent = "Please tell us what the map is.");
      var link = v("link").replace(/\s+/g, "");
      if (link && !/^https?:\/\//i.test(link)) link = "https://" + link.replace(/^\/+/, "");
      if (link && !/^https?:\/\/[^\/\s.]+\.[^\/\s]+/i.test(link)) return (err.textContent = "That link doesn't look right. Copy it from the address bar and paste it again.");
      if (v("email") && !okEmail(v("email"))) return (err.textContent = "That email doesn't look right. You can leave it blank.");
      btn.disabled = true; btn.textContent = "Sending…";
      var row = { rm: f.getAttribute("data-rm"), title: v("title").slice(0, 200), year_label: v("year").slice(0, 40) || null, link: link.slice(0, 500) || null,
        note: v("note").slice(0, 2000) || null, name: v("name").slice(0, 120) || null, email: v("email") ? v("email").slice(0, 200).toLowerCase() : null };
      fetch(SB + "/rest/v1/rm_map_suggestions", { method: "POST", headers: H({ "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify(row) })
        .then(function (r) { if (!r.ok) throw new Error("save"); f.hidden = true; $("#mp-done").innerHTML = '<div class="rm-ok"><h3>Thank you.</h3><p>We\'ll look for it and add it to this page.</p></div>'; })
        .catch(function () { err.textContent = "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send"; });
    });
  }

  /* ---------- copy-to-clipboard (contact page email) ---------- */
  function copyText(t) {
    var say = function (ok) {
      var m = $(".ct-copied"); if (m) m.textContent = ok ? "Copied! Paste it into a new email." : "Couldn't copy. Please select the address and copy it.";
      $$(".ct-copy").forEach(function (b) { b.textContent = ok ? "Copied!" : "Copy"; setTimeout(function () { b.textContent = "Copy"; }, 2500); });
    };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(function () { say(true); }, function () { say(fallback(t)); });
    say(fallback(t));
  }
  function fallback(t) {
    try { var ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); var ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  }

  /* ---------- which town page is showing in the app ---------- */
  function currentTown() {
    var h = decodeURIComponent((location.hash || "").slice(1));
    var m = h.match(new RegExp("^(?:t|tl)-([a-z0-9-]+-" + PROVRE + ")(?:/(archive))?$"));
    if (!m && !h) m = location.pathname.match(new RegExp("^/([a-z0-9-]+-" + PROVRE + ")(?:/(archive))?/?$"));
    return m ? { slug: m[1], archive: m[2] === "archive" } : null;
  }

  /* ---------- 1: remembrance block on the town page ---------- */
  var memCache = {};
  function loadTownMem(slug) {
    if (memCache[slug]) return memCache[slug];
    var s = encodeURIComponent(slug);
    // Nov 23 2026: never load every name. Count + a random 12; searches run in the database.
    memCache[slug] = Promise.all([
      get("cemeteries?town=eq." + s + "&select=id,name,location_desc,affiliation&order=name"),
      rpc("memorials_summary", { p_town: slug }),
      rpc("memorials_sample", { p_town: slug, p_n: 12 }),
    ]).then(function (r) { var bySur = function (a, b) { return surnameKey(a.name).localeCompare(surnameKey(b.name)); }; return { cems: r[0], total: Number(r[1] && r[1].total) || 0, sample: (r[2] || []).sort(bySur), bySur: bySur }; })
      .catch(function (e) { delete memCache[slug]; throw e; });
    return memCache[slug];
  }

  function townName() { var h1 = $("#view h1"); return h1 ? h1.textContent.split(",")[0].trim() : "this town"; }

  function rmBlock(t) {
    var view = $("#view"); if (!view || $("#tt-rm", view)) return;
    var anchor = $("#history", view); if (!anchor) return;
    var sec = document.createElement("section");
    sec.className = "wrap tt-rm-block"; sec.id = "tt-rm"; sec.setAttribute("data-slug", t.slug);
    sec.innerHTML = '<p class="eyebrow">Cemetery &amp; Remembrance</p><h2>Remembering the people of ' + esc(townName()) + '</h2><p class="muted">Loading…</p>';
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    loadTownMem(t.slug).then(function (d) { if (sec.isConnected) drawRm(sec, t.slug, d); }).catch(function () { sec.remove(); });
  }

  function drawRm(sec, slug, d) {
    var tn = townName(), base = "/" + slug + "/remembrance";
    if (!d.total && !d.cems.length) {
      sec.innerHTML = '<p class="eyebrow">Cemetery &amp; Remembrance</p><h2>Remembering the people of ' + esc(tn) + '</h2>' +
        '<p>No names have been added for ' + esc(tn) + ' yet. If someone from your family rests here, you can be the first to add them. Every entry is checked by a volunteer and credited to you.</p>' +
        '<div class="btns"><a class="btn" href="' + base + '/add">Add a family member</a></div>';
      return;
    }
    var cname = {}; d.cems.forEach(function (c) { cname[c.id] = c.name; });
    sec.innerHTML = '<p class="eyebrow">Cemetery &amp; Remembrance</p><h2>Remembering the people of ' + esc(tn) + '</h2>' +
      '<p>' + (d.total === 1 ? "One person is" : d.total.toLocaleString("en-CA") + " people are") + ' remembered here' + (d.cems.length ? ", in " + d.cems.map(function (c) { return esc(c.name); }).join(", ").replace(/, ([^,]*)$/, " and $1") : "") + '. Every name carries its source: ' + pill("documented") + ' from records, ' + pill("community") + ' from families.</p>' +
      '<form class="tt-rm-search" role="search"><div class="field"><label for="tt-rm-q">Search by name</label><input type="search" id="tt-rm-q" placeholder="e.g. Anderson" autocomplete="off"></div>' +
      (d.cems.length > 1 ? '<div class="field"><label for="tt-rm-c">Cemetery</label><select id="tt-rm-c"><option value="">All cemeteries</option>' + d.cems.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + "</option>"; }).join("") + "</select></div>" : "") +
      '</form><p class="small muted" id="tt-rm-n" role="status"></p><ul class="rm-names" id="tt-rm-list"></ul>' +
      '<div class="btns"><a class="btn" href="' + base + '">See the names and the cemeteries</a><a class="btn alt" href="' + base + '/add">Add someone from your family</a></div>';
    var qi = $("#tt-rm-q", sec), ci = $("#tt-rm-c", sec), list = $("#tt-rm-list", sec), n = $("#tt-rm-n", sec);
    var seq = 0, timer = 0;
    function draw() {
      var q = String(qi.value || "").trim(), c = ci ? ci.value : "";
      if (!q && !c) { n.textContent = d.total > d.sample.length ? "A few of the names, picked at random:" : "The names, by surname:"; paint(d.sample); return; }
      var my = ++seq; n.textContent = "Searching…";
      rpc("memorials_search", { p_town: slug, p_q: q, p_cem: c || null, p_limit: 60 }).then(function (r) {
        if (my !== seq) return;
        var rows = (r.rows || []).sort(d.bySur), t = Number(r.total) || 0;
        n.textContent = t ? "Found " + t.toLocaleString("en-CA") + (t > rows.length ? ". Showing the first " + rows.length + "." : ".") : "No names match that search.";
        paint(rows);
      }, function () { if (my === seq) n.textContent = "Search isn't working right now. Please try again."; });
    }
    function paint(shown) {
      list.innerHTML = shown.map(function (m) {
        var cn = cname[m.cemetery_id] || m.cemetery_name || "", dt = dates(m);
        return '<li><a href="' + base + "/" + encodeURIComponent(m.id) + '"><b class="rm-name">' + esc(m.name) + (m.maiden_name ? ' <span class="rm-nee">(née ' + esc(m.maiden_name) + ")</span>" : "") + '</b></a><span class="rm-meta">' + (dt ? esc(dt) : '<span class="muted">Dates not recorded</span>') + (cn ? " · " + esc(cn) : "") + "</span>" + pill(m.tier) + "</li>";
      }).join("");
    }
    qi.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(draw, 300); }); if (ci) ci.addEventListener("change", draw);
    $(".tt-rm-search", sec).addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(timer); draw(); });
    draw();
  }

  /* ---------- 10: "Part of the RM of …" under the town's name (Nov 27 2026; hidden until the town is linked) ---------- */
  var rmCache = {};
  function rmTitle(r) {
    if (r.full_name) return r.full_name;
    var kl = r.kind_label || "Rural Municipality";
    return /^rural municipality$/i.test(kl) ? "RM of " + r.name + (r.number ? " No. " + r.number : "") : kl + " of " + r.name;
  }
  function rmLink(t) {
    var view = $("#view"); if (!view || $("#tt-rmlink", view)) return;
    rmCache[t.slug] = rmCache[t.slug] || get("towns?slug=eq." + encodeURIComponent(t.slug) + "&select=rm:rms(slug,name,number,kind_label,full_name)").catch(function () { return []; });
    rmCache[t.slug].then(function (rows) {
      var r = rows && rows[0] && rows[0].rm; if (!r || !r.slug) return;
      var h1 = $("#view h1"); if (!h1 || $("#tt-rmlink", view)) return;
      var p = document.createElement("p"); p.id = "tt-rmlink"; p.className = "mun-link small";
      p.innerHTML = 'Part of the <a href="/rm/' + esc(r.slug) + '">' + esc(rmTitle(r)) + "</a>";
      h1.parentNode.insertBefore(p, h1.nextSibling);
    });
  }

  /* ---------- 5: Sports & Teams on the town page (hidden when the town has no teams) ---------- */
  function champText(c) {
    if (c == null) return "";
    if (typeof c === "string" || typeof c === "number") return String(c);
    return [c.year || c.years || c.date, c.title || c.name || c.text].filter(Boolean).join(" — ");
  }
  var teamCache = {}, noTeams = {};
  function teamsBlock(t) {
    var view = $("#view"); if (!view || $("#tt-teams", view) || noTeams[t.slug]) return;
    var anchor = $("#tt-rm", view) || $("#history", view); if (!anchor) return;
    var sec = document.createElement("section");
    sec.className = "wrap stack"; sec.id = "tt-teams"; sec.hidden = true;
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    teamCache[t.slug] = teamCache[t.slug] || Promise.all([
      get("teams?town=eq." + encodeURIComponent(t.slug) + "&select=id,name,sport,league,years_label,home_venue,championships,note,tier,source,source_url&order=sport,name"),
      get("athletes?town=eq." + encodeURIComponent(t.slug) + "&select=id,name,sport,level&order=name").catch(function () { return []; }),
    ]);
    teamCache[t.slug].then(function (both) {
      var rows = both[0], ath = both[1];
      if (!rows.length && !ath.length) noTeams[t.slug] = true;
      if (!sec.isConnected) return;
      if (!rows.length && !ath.length) return sec.remove();
      var by = {}, order = [];
      rows.forEach(function (r) { if (!by[r.sport]) { by[r.sport] = []; order.push(r.sport); } by[r.sport].push(r); });
      var tn = townName();
      sec.innerHTML = '<p class="eyebrow">Sports History</p><h2>' + esc(tn) + "'s sports history</h2>" +
        '<p class="muted">The teams that played for ' + esc(tn) + ', with the source for each. ' + pill("documented") + " from records, " + pill("community") + " from local memory.</p>" +
        (ath.length ? '<div class="tm-sport"><h3 class="tm-sport-h">Hometown athletes</h3><ul class="rm-names">' + ath.map(function (x) { return '<li><a href="/' + esc(t.slug) + "/sports#athlete-" + encodeURIComponent(x.id) + '"><b class="rm-name">' + esc(x.name) + '</b></a><span class="rm-meta">' + esc([x.sport, x.level].filter(Boolean).join(" · ")) + "</span></li>"; }).join("") + "</ul></div>" : "") +
        order.map(function (sp) {
          return '<div class="tm-sport"><h3 class="tm-sport-h">' + esc(sp) + '</h3><div class="tm-list">' + by[sp].map(function (r) {
            var ch = (Array.isArray(r.championships) ? r.championships : []).map(champText).filter(Boolean);
            var kv = [];
            if (r.league) kv.push("<dt>League</dt><dd>" + esc(r.league) + "</dd>");
            if (r.years_label) kv.push("<dt>Years</dt><dd>" + esc(r.years_label) + "</dd>");
            if (r.home_venue) kv.push("<dt>Home</dt><dd>" + esc(r.home_venue) + "</dd>");
            var u = /^https?:\/\//i.test(r.source_url || "") ? r.source_url : "";
            return '<article class="rm-cem tm-team"><h4>' + esc(r.name) + "</h4>" + (kv.length ? '<dl class="kv">' + kv.join("") + "</dl>" : "") +
              (ch.length ? '<div><b>Championships</b><ul class="tm-ch">' + ch.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul></div>" : "") +
              (r.note ? "<p>" + esc(r.note) + "</p>" : "") + "<p>" + pill(r.tier) + "</p>" +
              '<p class="rm-src"><b>Source:</b> ' + esc(r.source) + (u ? ' · <a href="' + esc(u) + '" rel="nofollow noopener" target="_blank">View source</a>' : "") + "</p></article>";
          }).join("") + "</div></div>";
        }).join("") +
        '<div class="btns"><a class="btn alt" href="/' + esc(t.slug) + '/sports">' + esc(tn) + "'s sports history page</a></div>" +
        '<p class="small">Something wrong or missing? <a href="#corrections">Tell us</a>.</p>';
      sec.hidden = false;
    }).catch(function () { noTeams[t.slug] = true; sec.remove(); });
  }

  /* ---------- 3: clippings on the Archive tab ---------- */
  function clipLabel(c) {
    if (!c.transcription) return '<p class="small muted">Transcription coming soon.</p>';
    return c.transcription_status === "transcribed"
      ? '<p class="cl-warn"><span class="rm-pill rm-ai">AI transcription — not yet verified.</span></p>'
      : '<p class="small"><span class="rm-pill rm-ver">Checked by a volunteer</span></p>';
  }
  // Nov 26 2026: compact cards in a grid; click opens the full clipping (image + transcription + source).
  function clipHead(c) {
    if (c.headline) return c.headline;
    var first = String(c.transcription || "").split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean)[0] || "";
    return first && first.length <= 140 ? first : (c.description ? String(c.description).slice(0, 120) : "Newspaper clipping");
  }
  function clipSrc(c) {
    return '<p class="rm-src"><b>Source:</b> ' + esc(c.paper_name || "Newspaper clipping") + (c.date_label ? ", " + esc(c.date_label) : ", date unknown") + (c.submitter_name ? " · Shared by " + esc(c.submitter_name) : "") + "</p>";
  }
  function clipCard(c) {
    var paper = [c.paper_name, c.date_label].filter(Boolean).join(", ") || "Newspaper clipping";
    return '<button type="button" class="cl-card" id="clip-' + esc(c.id) + '" data-clip="' + esc(c.id) + '" data-created="' + esc(c.created_at || "") + '" data-shared="' + (c.submitter_name ? "1" : "") + '">' +
      '<span class="cl-thumb"><img src="' + esc(c.image_url) + '" alt="" loading="lazy"></span>' +
      '<span class="cl-meta">' + esc(paper) + "</span><b class=\"cl-title\">" + esc(clipHead(c)) + "</b>" +
      '<span class="cl-by">' + (c.submitter_name ? "Shared by " + esc(c.submitter_name) : "Shared by a community member") + "</span></button>";
  }
  function clipFull(c) {
    var paper = [c.paper_name, c.date_label].filter(Boolean).join(", ") || "Newspaper clipping";
    return '<p class="eyebrow">' + esc(paper) + "</p><h2>" + esc(clipHead(c)) + "</h2>" +
      '<a class="cl-big" href="' + esc(c.image_url) + '" target="_blank" rel="noopener"><img src="' + esc(c.image_url) + '" alt="Scan of ' + esc(paper) + '"></a>' +
      (c.description ? "<p>" + esc(c.description) + "</p>" : "") + clipLabel(c) +
      (c.transcription ? '<div class="cl-trans" tabindex="0" aria-label="Transcription">' + esc(c.transcription) + "</div>" : "") + clipSrc(c);
  }
  var CLIPS = {};
  function openClip(id) {
    var c = CLIPS[id]; if (!c) return;
    var d = $("#tt-cl-dlg");
    if (!d) {
      d = document.createElement("dialog"); d.id = "tt-cl-dlg"; d.className = "cl-dlg";
      d.innerHTML = '<form method="dialog" class="cl-x"><button class="btn sm alt" aria-label="Close">Close ✕</button></form><div class="cl-dlg-body"></div>';
      d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
      document.body.appendChild(d);
    }
    $(".cl-dlg-body", d).innerHTML = clipFull(c);
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  }
  window.ttClip = { full: clipFull, label: clipLabel, open: openClip, cache: CLIPS };
  function clipBlock(t) {
    var view = $("#view"); if (!view || $("#tt-cl", view)) return;
    var anchor = $("#history", view); if (!anchor) return;
    var sec = document.createElement("section");
    sec.className = "wrap stack"; sec.id = "tt-cl";
    var tn = townName();
    sec.innerHTML = '<p class="eyebrow">Newspaper clippings</p><h2>Clippings from ' + esc(tn) + '</h2><div id="tt-cl-list" class="cl-grid"><p class="muted">Loading…</p></div>' + clipForm(t.slug, tn);
    if (window.ttOpenClip) anchor.parentNode.insertBefore(sec, anchor); else anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    sec.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-clip]"); if (b) openClip(b.getAttribute("data-clip")); });
    get("clippings?town=eq." + encodeURIComponent(t.slug) + "&select=id,image_url,paper_name,date_label,headline,submitter_name,description,transcription,transcription_status,created_at&order=created_at.desc").then(function (rows) {
      var l = $("#tt-cl-list", sec); if (!l) return;
      rows.forEach(function (c) { CLIPS[c.id] = c; });
      l.innerHTML = rows.length ? rows.map(clipCard).join("") : '<div class="empty">No clippings for ' + esc(tn) + " yet. Have one in a scrapbook or a drawer? A phone photo is all it takes.</div>";
      var m = /[?&]clip=([0-9a-f-]{36})/.exec(location.search) || /clip-([0-9a-f-]{36})/.exec(location.hash);
      if (m && CLIPS[m[1]]) openClip(m[1]);
    }).catch(function () { var l = $("#tt-cl-list", sec); if (l) l.innerHTML = ""; });
    wireClipForm(sec, t.slug);
    if (window.ttOpenClip) { window.ttOpenClip = 0; setTimeout(function () { try { sec.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {} }, 300); }
  }
  function clipForm(slug, tn) {
    return '<details class="cl-form"' + (location.hash.indexOf("clip") >= 0 || window.ttOpenClip ? " open" : "") + '><summary class="btn">Share a newspaper clipping</summary>' +
      '<form class="formbox" data-tt-clipform novalidate style="margin-top:14px">' +
      '<p>Take a clear photo of the clipping, flat and in good light. We\'ll type out the words so they can be searched. Everything is checked before it appears.</p>' +
      '<div class="field"><label for="cl-file">Photo or scan of the clipping</label><input type="file" id="cl-file" name="file" accept="image/*"><div class="cl-prev" id="cl-prev"></div></div>' +
      '<div class="grid2"><div class="field"><label for="cl-paper">Newspaper <span class="hint">(if you know it)</span></label><input type="text" id="cl-paper" name="paper" placeholder="e.g. Wapella Post"></div>' +
      '<div class="field"><label for="cl-date">Date <span class="hint">(if you know it)</span></label><input type="text" id="cl-date" name="date" placeholder="e.g. June 1952"></div></div>' +
      '<div class="field"><label for="cl-desc">Who\'s in it, what it shows <span class="hint">(optional)</span></label><textarea id="cl-desc" name="desc"></textarea></div>' +
      '<div class="grid2"><div class="field"><label for="cl-name">Your name <span class="hint">(optional)</span></label><input type="text" id="cl-name" name="name"><span class="hint">Shown as "Shared by".</span></div>' +
      '<div class="field"><label for="cl-email">Your email</label><input type="email" id="cl-email" name="email" required><span class="hint">Never shown. So we can thank you, or ask a question about the clipping.</span></div></div>' +
      '<p class="err" id="cl-err" role="alert"></p><button class="btn" type="submit">Send the clipping</button></form><div id="cl-done" role="status"></div></details>';
  }
  // Shrink big phone photos before upload (also drops location data). Falls back to the original file.
  function shrink(file) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return resolve(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 3000, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        var cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        cv.toBlob(function (b) { resolve(b && b.size < file.size * 1.2 ? b : file); }, "image/jpeg", 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  function wireClipForm(root, slug) {
    var f = $("[data-tt-clipform]", root); if (!f) return;
    var fi = $("#cl-file", f);
    fi.addEventListener("change", function () { var p = $("#cl-prev", f), x = fi.files[0]; p.innerHTML = x && /^image\//.test(x.type) ? '<img alt="Preview" src="' + URL.createObjectURL(x) + '">' : ""; });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var err = $("#cl-err", f), btn = f.querySelector('button[type="submit"]'), file = fi.files[0];
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      err.textContent = "";
      if (!file) return (err.textContent = "Please choose a photo of the clipping.");
      if (!/^image\//.test(file.type)) return (err.textContent = "Please choose a photo (JPG or PNG).");
      if (file.size > 30 * 1024 * 1024) return (err.textContent = "That photo is very large. Please choose a smaller one.");
      if (!okEmail(v("email"))) return (err.textContent = v("email") ? "That email address doesn't look right." : "Please add your email. It's never shown.");
      btn.disabled = true; btn.textContent = "Sending… please wait";
      shrink(file).then(function (blob) {
        if (blob.size > 15 * 1024 * 1024) throw Object.assign(new Error("That photo is too large (15 MB maximum)."), { user: 1 });
        var ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        var path = slug + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
        return fetch(SB + "/storage/v1/object/clippings/" + path, { method: "POST", headers: H({ "Content-Type": blob.type || "image/jpeg" }), body: blob })
          .then(function (r) { if (!r.ok) throw new Error("upload"); return SB + "/storage/v1/object/public/clippings/" + path; });
      }).then(function (imageUrl) {
        return rpc("submit_clipping", { p_town: slug, p_image_url: imageUrl, p_paper_name: v("paper"), p_date_label: v("date"), p_description: v("desc"), p_submitter_name: v("name"), p_submitter_email: v("email") });
      }).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
        f.hidden = true;
        $("#cl-done", root).innerHTML = '<div class="rm-ok"><h3>Thank you!</h3><p>Your clipping is in. We\'ll type out the words and check it, then it will appear here with your name on it.</p></div>';
      }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send the clipping"; });
    });
  }

  /* ---------- 6: Honour Page order form (/<town>/remembrance/<id>/honour) ---------- */
  function wireHonourForm(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    var fi = $("#hn-files", f), prev = $("#hn-prev", f), picked = [];
    var radios = $$('input[name="tier"]', f);
    function sel() { for (var i = 0; i < radios.length; i++) if (radios[i].checked) return radios[i]; return null; }
    function maxPhotos() { var r = sel(); return r ? +r.getAttribute("data-max") || 6 : 6; }
    function onTier() {
      var r = sel(), mx = maxPhotos(), mel = $("#hn-max", f), pr = $("#hn-price", f), vf = $("#hn-vidfield", f);
      if (mel) mel.textContent = "(" + (mx === 1 ? "1 photo" : "up to " + mx) + ")";
      if (pr && r) pr.textContent = r.getAttribute("data-price");
      if (vf) vf.hidden = !(r && r.value === "bundle");
      if (picked.length > mx) { picked.length = mx; draw(); }
    }
    radios.forEach(function (r) { r.addEventListener("change", onTier); });
    function draw() {
      prev.innerHTML = picked.map(function (p, i) {
        return '<div class="hn-pic"><img alt="" src="' + p.preview + '"><div class="field"><label for="hn-cap-' + i + '">Caption <span class="hint">(optional)</span></label><input type="text" id="hn-cap-' + i + '" data-cap="' + i + '" maxlength="200" value="' + esc(p.caption) + '" placeholder="e.g. Harvest, 1948"></div><button type="button" class="btn sm alt" data-rm="' + i + '">Remove</button></div>';
      }).join("");
    }
    fi.addEventListener("change", function () {
      Array.prototype.slice.call(fi.files).forEach(function (x) { if (/^image\//.test(x.type) && picked.length < maxPhotos()) picked.push({ file: x, preview: URL.createObjectURL(x), caption: "" }); });
      fi.value = ""; draw();
    });
    onTier();
    prev.addEventListener("input", function (e) { var i = e.target.getAttribute("data-cap"); if (i != null) picked[+i].caption = e.target.value; });
    prev.addEventListener("click", function (e) { var i = e.target.getAttribute("data-rm"); if (i != null) { picked.splice(+i, 1); draw(); } });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#hn-err", f), btn = f.querySelector('button[type="submit"]'), mem = f.getAttribute("data-mem");
      err.textContent = "";
      if (!v("story") && !picked.length) return (err.textContent = "Please add their story or at least one photo.");
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      if (!f.elements.ok.checked) return (err.textContent = "Please tick the box to confirm you can share these.");
      var chosen = sel();
      if (chosen && picked.length > maxPhotos()) return (err.textContent = "This option includes " + maxPhotos() + " photo" + (maxPhotos() === 1 ? "" : "s") + ". Please remove some, or choose a bigger option.");
      if (chosen && chosen.value === "bundle" && !/^https:\/\//i.test(v("video"))) return (err.textContent = "Please paste a link to your video (it must start with https://), or choose the Full option.");
      var payLink = chosen ? chosen.getAttribute("data-link") : f.getAttribute("data-link");
      btn.disabled = true; btn.textContent = picked.length ? "Uploading photos…" : "One moment…";
      var urls = [];
      var chain = Promise.resolve();
      picked.forEach(function (p) {
        chain = chain.then(function () { return shrink(p.file); }).then(function (blob) {
          if (blob.size > 15 * 1024 * 1024) throw Object.assign(new Error("One of the photos is too large (15 MB maximum)."), { user: 1 });
          var ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
          var path = mem + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
          return fetch(SB + "/storage/v1/object/honour/" + path, { method: "POST", headers: H({ "Content-Type": blob.type || "image/jpeg" }), body: blob })
            .then(function (r) { if (!r.ok) throw new Error("upload"); urls.push({ url: SB + "/storage/v1/object/public/honour/" + path, caption: p.caption.trim() }); });
        });
      });
      chain.then(function () {
        var args = { p_memorial_id: mem, p_story: v("story"), p_photos: urls, p_placed_by: v("by"), p_purchaser_name: v("name"), p_purchaser_email: v("email"), p_relationship: v("rel") };
        if (chosen) { args.p_tier = chosen.value; args.p_video_link = chosen.value === "bundle" ? v("video") : ""; }
        return rpc("submit_honour", args);
      }).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
        btn.textContent = "Opening secure payment…";
        location.href = payLink + "?client_reference_id=" + encodeURIComponent(r.id) + "&prefilled_email=" + encodeURIComponent(v("email"));
      }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Continue to payment"; });
    });
  }


  /* ---------- Honour Page video add-on (/<town>/remembrance/<id>/video) ---------- */
  function wireVideoForm(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#hv-err", f), btn = f.querySelector('button[type="submit"]');
      err.textContent = "";
      if (!/^https:\/\//i.test(v("video"))) return (err.textContent = "Please paste a link to your video (it must start with https://).");
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      btn.disabled = true; btn.textContent = "One moment…";
      rpc("submit_honour_video", { p_memorial_id: f.getAttribute("data-mem"), p_video_link: v("video"), p_name: v("name"), p_email: v("email") }).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
        btn.textContent = "Opening secure payment…";
        location.href = f.getAttribute("data-link") + "?client_reference_id=" + encodeURIComponent(r.id) + "&prefilled_email=" + encodeURIComponent(v("email"));
      }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Continue to payment"; });
    });
  }

  /* ---------- Private edit link: Honour Page (/edit/hp_…) and "send me my link" (/edit) ---------- */
  function wireEditHonour(box) {
    if (box.getAttribute("data-wired")) return; box.setAttribute("data-wired", "1");
    var id = box.getAttribute("data-id"), key = ((location.hash || "").match(/k=([a-f0-9]+)/) || [])[1] || "";
    var bad = '<div class="notice warn"><p>This link isn\'t working. It may be missing part of the address, or the page may have been removed.</p><p><a class="btn alt" href="/edit">Send me a new link</a></p></div>';
    if (!key) { box.innerHTML = bad; return; }
    rpc("honour_edit_get", { p_id: id, p_key: key }).then(function (r) {
      if (!r || !r.ok) { box.innerHTML = bad; return; }
      var photos = (r.photos || []).slice(), fresh = [], max = r.max_photos || 6;
      box.innerHTML = '<p class="lede">' + esc(r.name || "Their") + '\'s page.' + '</p>' +
        '<p class="notice info">' + (r.status === "published" ? (r.has_pending ? "You have changes waiting for review. Saving again replaces them. " : "") + "Changes to a page that's live are checked by a volunteer before they show, usually within 2 days." : "Your page is still being checked. Changes you save now are included.") + "</p>" +
        '<form class="formbox hn-form" novalidate><div class="field"><label for="eh-story">Their story</label><textarea id="eh-story" rows="9" maxlength="6000"></textarea></div>' +
        '<div class="field"><label>Photos <span class="hint">(this option includes ' + (max === 1 ? "1 photo" : "up to " + max) + ')</span></label><div id="eh-pics" class="hn-prev"></div>' +
        '<input type="file" id="eh-files" accept="image/*" multiple><span class="hint" id="eh-room"></span></div>' +
        '<div class="field"><label for="eh-by">Placed by</label><input type="text" id="eh-by" maxlength="200"></div>' +
        '<p class="err" id="eh-err" role="alert"></p><button class="btn" type="submit">Save changes</button><div id="eh-done"></div></form>';
      var f = $("form", box), pics = $("#eh-pics", box);
      $("#eh-story", box).value = r.story || ""; $("#eh-by", box).value = r.placed_by || "";
      function draw() {
        pics.innerHTML = photos.map(function (p, i) { return '<div class="hn-pic"><img alt="" src="' + esc(p.url) + '"><div class="field"><label>Caption <span class="hint">(optional)</span></label><input type="text" data-pc="' + i + '" maxlength="200" value="' + esc(p.caption || "") + '"></div><button type="button" class="btn sm alt" data-prm="' + i + '">Remove</button></div>'; }).join("") +
          fresh.map(function (p, i) { return '<div class="hn-pic"><img alt="" src="' + p.preview + '"><div class="field"><label>Caption <span class="hint">(optional)</span></label><input type="text" data-fc="' + i + '" maxlength="200" value="' + esc(p.caption) + '"></div><button type="button" class="btn sm alt" data-frm="' + i + '">Remove</button></div>'; }).join("");
        var left = max - photos.length - fresh.length; $("#eh-room", box).textContent = left > 0 ? "You can add " + left + " more." : "This option's photo limit is reached.";
      }
      draw();
      pics.addEventListener("input", function (e) { var a = e.target.getAttribute("data-pc"), b = e.target.getAttribute("data-fc"); if (a != null) photos[+a].caption = e.target.value; if (b != null) fresh[+b].caption = e.target.value; });
      pics.addEventListener("click", function (e) { var a = e.target.getAttribute("data-prm"), b = e.target.getAttribute("data-frm"); if (a != null) photos.splice(+a, 1); else if (b != null) fresh.splice(+b, 1); else return; draw(); });
      $("#eh-files", box).addEventListener("change", function (e) {
        Array.prototype.slice.call(e.target.files).forEach(function (x) { if (/^image\//.test(x.type) && photos.length + fresh.length < max) fresh.push({ file: x, preview: URL.createObjectURL(x), caption: "" }); });
        e.target.value = ""; draw();
      });
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var err = $("#eh-err", box), btn = f.querySelector('button[type="submit"]'), story = $("#eh-story", box).value.trim();
        err.textContent = "";
        if (!story && !photos.length && !fresh.length) return (err.textContent = "Please keep their story or at least one photo.");
        btn.disabled = true; btn.textContent = fresh.length ? "Uploading photos…" : "Saving…";
        var out = photos.map(function (p) { return { url: p.url, caption: (p.caption || "").trim() }; }), chain = Promise.resolve();
        fresh.forEach(function (p) {
          chain = chain.then(function () { return shrink(p.file); }).then(function (blob) {
            if (blob.size > 15 * 1024 * 1024) throw Object.assign(new Error("One of the photos is too large (15 MB maximum)."), { user: 1 });
            var ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
            var path = id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
            return fetch(SB + "/storage/v1/object/honour/" + path, { method: "POST", headers: H({ "Content-Type": blob.type || "image/jpeg" }), body: blob })
              .then(function (x) { if (!x.ok) throw new Error("upload"); out.push({ url: SB + "/storage/v1/object/public/honour/" + path, caption: p.caption.trim() }); });
          });
        });
        chain.then(function () { return rpc("honour_edit_save", { p_id: id, p_key: key, p_story: story, p_photos: out, p_placed_by: $("#eh-by", box).value.trim() }); }).then(function (x) {
          if (!x || !x.ok) throw Object.assign(new Error((x && x.error) || "Couldn't save that."), { user: 1 });
          $("#eh-done", box).innerHTML = '<div class="rm-ok"><h3>Saved</h3><p>' + (x.applied ? "Your changes are saved." : "Thank you. A volunteer will check your changes, usually within 2 days, and we'll email you when they're live.") + "</p></div>";
          btn.disabled = false; btn.textContent = "Save changes";
        }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't save that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Save changes"; });
      });
    }).catch(function () { box.innerHTML = '<p class="notice warn">Couldn\'t load your page just now. Please try again in a minute.</p>'; });
  }
  function wireLinkForm(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var em = String(f.elements.email.value || "").trim(), err = $("#el-err", f), btn = f.querySelector('button[type="submit"]');
      err.textContent = "";
      if (!okEmail(em)) return (err.textContent = "Please enter a working email address.");
      btn.disabled = true; btn.textContent = "Sending…";
      fetch(SB + "/functions/v1/api/edit-link", { method: "POST", headers: H({ "Content-Type": "application/json" }), body: JSON.stringify({ email: em }) })
        .then(function (r) { if (!r.ok) throw new Error("x"); $("#el-done", f).innerHTML = '<div class="rm-ok"><p>If we have an Honour Page or family tree under that address, we\'ve just emailed the link. It can take a minute. Check your junk folder too.</p></div>'; btn.textContent = "Sent"; })
        .catch(function () { err.textContent = "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Email me my link"; });
    });
  }

  /* ---------- Family tree builder (/<town>/tree/new) ---------- */
  function wireTreeForm(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    var rowsEl = $("#tf-rows", f), town = f.getAttribute("data-town"), n = 0, MAXP = 60;
    var editId = f.getAttribute("data-edit"), editKey = ((location.hash || "").match(/k=([a-f0-9]+)/) || [])[1] || "";
    function rows() { return $$(".tf-row", f); }
    function nameOf(r) { var v = $('[data-f="name"]', r).value.trim(); return v || "Person " + r.getAttribute("data-n"); }
    function refreshSelects() {
      var rs = rows();
      rs.forEach(function (r) {
        ["parent", "spouse"].forEach(function (k) {
          var sel = $('[data-f="' + k + '"]', r), cur = sel.value;
          sel.innerHTML = '<option value="">' + (k === "parent" ? "(no one yet: top of the tree)" : "(no one)") + "</option>" +
            rs.filter(function (o) { return o !== r; }).map(function (o) { return '<option value="' + o.getAttribute("data-id") + '">' + esc(nameOf(o)) + "</option>"; }).join("");
          sel.value = cur;
        });
        var lg = $("legend", r); lg.textContent = nameOf(r);
      });
      var c = $("#tf-count", f); if (c) c.textContent = rs.length + " of " + MAXP + " people";
    }
    function addRow(pre) {
      if (rows().length >= MAXP) return null;
      n++;
      var id = (pre && pre.id) || ("p" + n + Math.random().toString(36).slice(2, 5));
      var r = document.createElement("fieldset"); r.className = "tf-row"; r.setAttribute("data-id", id); r.setAttribute("data-n", n);
      r.innerHTML = '<legend>Person ' + n + '</legend>' +
        '<div class="grid2"><div class="field"><label>Name</label><input type="text" data-f="name" maxlength="120" autocomplete="off"></div>' +
        '<div class="field"><label>Born <span class="hint">(year)</span></label><input type="text" data-f="born" inputmode="numeric" maxlength="4"></div></div>' +
        '<div class="grid2"><div class="field"><label>Died <span class="hint">(year)</span></label><input type="text" data-f="died" inputmode="numeric" maxlength="4"></div>' +
        '<label class="hn-check"><input type="checkbox" data-f="living"> Still living (shown by first name only)</label></div>' +
        '<div class="grid2"><div class="field"><label>Child of</label><select data-f="parent"></select></div>' +
        '<div class="field"><label>Married to</label><select data-f="spouse"></select></div></div>' +
        '<div class="field tf-link"><label>Rests in ' + esc(town.replace(/-[a-z]{2}$/, "").replace(/-/g, " ")) + '\'s cemetery records? <span class="hint">(search to link)</span></label>' +
        '<input type="text" data-f="msearch" placeholder="Start typing their name" autocomplete="off"><div class="tf-res"></div><p class="tf-picked"></p><input type="hidden" data-f="memorial"></div>' +
        '<div><button type="button" class="btn sm alt" data-rm>Remove this person</button></div>';
      rowsEl.appendChild(r);
      if (pre) {
        $('[data-f="name"]', r).value = pre.name || ""; if (pre.memorial) setLink(r, pre.memorial, pre.label || pre.name);
        if (pre.born) $('[data-f="born"]', r).value = pre.born; if (pre.died) $('[data-f="died"]', r).value = pre.died;
        if (pre.living) { $('[data-f="living"]', r).checked = true; $('[data-f="died"]', r).disabled = true; }
      }
      refreshSelects();
      return r;
    }
    function setLink(r, id, label) {
      $('[data-f="memorial"]', r).value = id; $(".tf-picked", r).textContent = id ? "✓ Linked to " + label : ""; $(".tf-res", r).innerHTML = "";
    }
    f.addEventListener("input", function (e) {
      var t = e.target, r = t.closest(".tf-row"); if (!r) return;
      var k = t.getAttribute("data-f");
      if (k === "name") refreshSelects();
      if (k === "living") { var d = $('[data-f="died"]', r); d.disabled = t.checked; if (t.checked) d.value = ""; }
      if (k === "msearch") {
        var qv = t.value.trim(), box = $(".tf-res", r);
        clearTimeout(r._t);
        if (qv.length < 3) { box.innerHTML = ""; return; }
        r._t = setTimeout(function () {
          get("memorials?town=eq." + encodeURIComponent(town) + "&status=eq.published&name=ilike." + encodeURIComponent("*" + qv.replace(/[*,()]/g, " ") + "*") + "&select=id,name,birth_date_label,death_date_label&order=name&limit=8").then(function (rs) {
            box.innerHTML = rs.length ? rs.map(function (m) { return '<button type="button" data-pick="' + esc(m.id) + '" data-label="' + esc(m.name) + '">' + esc(m.name) + ' <span class="small muted">' + esc(dates(m)) + "</span></button>"; }).join("") : '<p class="small muted">No match. You can still add them without a link.</p>';
          }).catch(function () { box.innerHTML = ""; });
        }, 250);
      }
    });
    f.addEventListener("click", function (e) {
      var pk = e.target.closest("[data-pick]");
      if (pk) { var r = pk.closest(".tf-row"); setLink(r, pk.getAttribute("data-pick"), pk.getAttribute("data-label")); var nm = $('[data-f="name"]', r); if (!nm.value.trim()) { nm.value = pk.getAttribute("data-label"); refreshSelects(); } $('[data-f="msearch"]', r).value = ""; return; }
      var rm = e.target.closest("[data-rm]");
      if (rm) { if (rows().length > 2) { rm.closest(".tf-row").remove(); refreshSelects(); } }
    });
    $("#tf-add", f).addEventListener("click", function () { var r = addRow(); if (r) $('[data-f="name"]', r).focus(); });
    var person = f.getAttribute("data-person");
    if (editId) {
      var note = $("#ft-edit-note");
      if (!editKey) { if (note) note.innerHTML = 'This link is missing its secret part. Please open the link from your email again, or <a href="/edit">ask for a new one</a>.'; f.hidden = true; return; }
      rpc("tree_edit_get", { p_id: editId, p_key: editKey }).then(function (r) {
        if (!r || !r.ok) { if (note) note.innerHTML = 'This link isn\'t working. <a href="/edit">Send me a new one</a>.'; f.hidden = true; return; }
        town = r.town; f.setAttribute("data-town", r.town);
        f.elements.title.value = r.title || ""; f.elements.by.value = r.placed_by || "";
        (r.people || []).forEach(function (p) { addRow({ id: p.id, name: p.name, born: p.born, died: p.died, living: p.living, memorial: p.memorial, label: p.name }); });
        refreshSelects();
        rows().forEach(function (row, i) { var p = r.people[i]; if (!p) return; if (p.parent) $('[data-f="parent"]', row).value = p.parent; if (p.spouse) $('[data-f="spouse"]', row).value = p.spouse; });
        if (note) note.textContent = r.status === "published" ? (r.has_pending ? "You have changes waiting for review. Saving again replaces them." : "Changes to a tree that's live are checked by a volunteer before they show.") : "Your tree is still being checked. Changes you save now are included.";
      }).catch(function () { if (note) note.textContent = "Couldn't load your tree just now. Please try again in a minute."; });
    } else if (person) {
      get("memorials?id=eq." + encodeURIComponent(person) + "&town=eq." + encodeURIComponent(town) + "&status=eq.published&select=id,name&limit=1").then(function (rs) {
        if (rs[0]) addRow({ name: rs[0].name, memorial: rs[0].id, label: rs[0].name }); else addRow();
        addRow(); addRow();
      }).catch(function () { addRow(); addRow(); });
    } else if (!editId) { addRow(); addRow(); addRow(); }
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (nm) { var el = f.elements[nm]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#tf-err", f), btn = f.querySelector('button[type="submit"]');
      err.textContent = "";
      if (!v("title")) return (err.textContent = "Please give the tree a title, like \"The Anderson family\".");
      var people = [], bad = "";
      rows().forEach(function (r) {
        var g = function (k) { var el = $('[data-f="' + k + '"]', r); return el ? el.value.trim() : ""; };
        if (!g("name")) { if (g("born") || g("died") || g("memorial")) bad = "Everyone you add needs a name. Remove the empty rows or fill them in."; return; }
        people.push({ id: r.getAttribute("data-id"), name: g("name"), born: g("born"), died: g("died"), living: $('[data-f="living"]', r).checked, memorial: g("memorial"), parent: g("parent"), spouse: g("spouse") });
      });
      if (bad) return (err.textContent = bad);
      if (people.length < 2) return (err.textContent = "Add at least two people.");
      if (editId) {
        btn.disabled = true; btn.textContent = "Saving…";
        return rpc("tree_edit_save", { p_id: editId, p_key: editKey, p_title: v("title"), p_placed_by: v("by"), p_people: people }).then(function (r) {
          if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
          $("#tf-done", f).innerHTML = '<div class="rm-ok"><h3>Saved</h3><p>' + (r.applied ? "Your changes are saved." : "Thank you. A volunteer will check your changes, usually within a few days, and we'll email you when they're live.") + "</p></div>";
          btn.disabled = false; btn.textContent = "Save changes";
        }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't save that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Save changes"; });
      }
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      if (!f.elements.ok.checked) return (err.textContent = "Please tick the box to confirm.");
      btn.disabled = true; btn.textContent = "Sending…";
      rpc("submit_family_tree", { p_town: town, p_title: v("title"), p_placed_by: v("by"), p_people: people, p_name: v("name"), p_email: v("email"), p_relationship: v("rel") }).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
        f.querySelectorAll("fieldset,.field,.grid2,p,button,label,#tf-rows").forEach(function (x) { x.hidden = true; });
        $("#tf-done", f).innerHTML = '<div class="rm-ok"><h3>Thank you!</h3><p>Your tree is in. A volunteer will check it, usually within a few days, and we\'ll email you when it\'s live, with a private link so you can add to it later.</p></div>';
      }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send the tree for checking"; });
    });
  }

  /* ---------- Family trees admin queue ---------- */
  function loadTrees(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("tree-queue", {}).then(function (r) {
      var rows = r.trees || [];
      if (!rows.length) { out.innerHTML = '<div class="empty">No family trees waiting.</div>'; return; }
      out.innerHTML = '<h3>Family trees (' + rows.length + ')</h3><p class="small muted">Check that names and links look right, and that no living person is shown with a surname.</p>' + rows.map(function (t) {
        var o = t.order || {}, pe = t.pending || null, pub = t.status === "published";
        if (pe) t = Object.assign({}, t, { title: pe.title, placed_by: pe.placed_by, people: pe.people || [] });
        var ppl = (t.people || []).map(function (p) {
          var par = (t.people || []).filter(function (x) { return x.id === p.parent; })[0], sp = (t.people || []).filter(function (x) { return x.id === p.spouse; })[0];
          return "<li>" + esc(p.name) + (p.living ? " (living" + (p.born ? ", b. " + p.born : "") + ")" : p.born || p.died ? " (" + esc((p.born || "?") + "–" + (p.died || "?")) + ")" : "") +
            (par ? " · child of " + esc(par.name) : "") + (sp ? " · married to " + esc(sp.name) : "") + (p.memorial ? ' · <a href="/' + esc(t.town) + "/remembrance/" + encodeURIComponent(p.memorial) + '" target="_blank" rel="noopener">linked</a>' : "") + "</li>";
        }).join("");
        return '<div class="formbox stack" data-id="' + esc(t.id) + '" style="gap:10px"><p><b>' + esc(t.title) + '</b> <span class="muted small">' + esc(t.town) + " · " + (t.people || []).length + ' people</span>' + (pe ? ' <span class="rm-pill rm-mem">EDIT WAITING: the family changed this tree, shown below</span>' : '') + '</p>' +
          '<p class="small">From <b>' + esc(o.submitter_name || "") + "</b>" + (o.relationship ? " (" + esc(o.relationship) + ")" : "") + ' · <a href="mailto:' + esc(o.submitter_email || "") + '">' + esc(o.submitter_email || "") + "</a></p>" +
          '<div class="field"><label>Title</label><input type="text" data-tf="title" value="' + esc(t.title) + '"></div><div class="field"><label>Placed by</label><input type="text" data-tf="placed_by" value="' + esc(t.placed_by || "") + '"></div>' +
          '<ul class="small">' + ppl + '</ul><div class="btns">' + (pe ? '<button class="btn sm" data-tt="tr-approve-edit">Approve edit</button><button class="btn sm alt" data-tt="tr-reject-edit">Reject edit</button>' : '') + (pub ? '' : '<button class="btn sm" data-tt="tr-publish">Publish</button>') + '<button class="btn sm alt" data-tt="tr-save">Save edits</button>' + (pub ? '' : '<button class="btn sm alt" data-tt="tr-decline">Decline</button>') + '</div><p class="tt-msg" role="status"></p></div>';
      }).join("");
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function trAct(b, a) {
    var card = b.closest("[data-id]"), msg = $(".tt-msg", card), act = a.slice(3);
    if (act === "decline" && !confirm("Decline this family tree?")) return;
    var patch = { title: $('[data-tf="title"]', card).value, placed_by: $('[data-tf="placed_by"]', card).value };
    b.disabled = true;
    api("tree-moderate", { id: card.getAttribute("data-id"), action: act, patch: patch }).then(function (r) {
      var fin = r.status === "declined" || r.edit || (r.status === "published" && act === "publish");
      msg.className = "tt-msg ok"; msg.textContent = r.edit ? (r.edit === "approved" ? "Edit approved and live. The family has been emailed." : "Edit rejected.") : r.status === "published" && act === "publish" ? "Published. The family has been emailed their link." : r.status === "declined" ? "Declined." : "Saved.";
      if (fin) $$("button", card).forEach(function (x) { x.disabled = true; }); else b.disabled = false;
    }).catch(function (e) { msg.className = "tt-msg err"; msg.textContent = e.message; b.disabled = false; });
  }

  /* ---------- free Remembrance photo (one per person, reviewed first) ---------- */
  function wireMemPhoto(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    var fi = f.elements.file, prev = $("#mp-prev", f);
    fi.addEventListener("change", function () { var x = fi.files[0]; prev.innerHTML = x && /^image\//.test(x.type) ? '<img alt="" src="' + URL.createObjectURL(x) + '">' : ""; });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#mp-err", f), btn = f.querySelector('button[type="submit"]'), mem = f.getAttribute("data-mem"), file = fi.files[0];
      err.textContent = "";
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return (err.textContent = "Please choose a JPG, PNG or WebP photo.");
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      if (!f.elements.ok.checked) return (err.textContent = "Please tick the box to confirm you can share this photo.");
      btn.disabled = true; btn.textContent = "Uploading…";
      shrink(file).then(function (blob) {
        if (blob.size > 15 * 1024 * 1024) throw Object.assign(new Error("That photo is too large (15 MB maximum)."), { user: 1 });
        var ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        var path = "photo/" + mem + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
        return fetch(SB + "/storage/v1/object/honour/" + path, { method: "POST", headers: H({ "Content-Type": blob.type || "image/jpeg" }), body: blob })
          .then(function (r) { if (!r.ok) throw new Error("upload"); return SB + "/storage/v1/object/public/honour/" + path; });
      }).then(function (url) {
        return rpc("submit_memorial_photo", { p_memorial_id: mem, p_url: url, p_caption: v("caption"), p_kind: v("kind"), p_shared_by: v("name"), p_relation: v("rel"), p_email: v("email") });
      }).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't save that."), { user: 1 });
        f.hidden = true;
        $("#mp-done").innerHTML = '<div class="rm-ok"><h3>Thank you.</h3><p>We got your photo. We look at every photo before it goes up, usually within a few days.</p></div>';
      }).catch(function (e) { err.textContent = e && e.user ? e.message : "Couldn't send that just now. Please try again in a minute."; btn.disabled = false; btn.textContent = "Send the photo"; });
    });
  }

  /* ---------- admin: free Remembrance photos waiting for review ---------- */
  function ph(action, payload) {
    var body = { action: action }; for (var k in payload) body[k] = payload[k];
    return fetch(SB + "/functions/v1/photos", { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": adminKey() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed"); return j; }); });
  }
  function loadMemPhotos(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    ph("queue").then(function (r) {
      var rows = r.photos || [];
      if (!rows.length) { out.innerHTML = '<div class="empty">No photos waiting.</div>'; return; }
      out.innerHTML = "<h3>Remembrance photos waiting (" + rows.length + ")</h3><p class=\"small muted\">One free photo per person. Approve shows it on their page with \"Photo shared by\".</p>" + rows.map(function (x) {
        var m = x.memorial || {};
        return '<div class="mp-q" data-id="' + esc(x.id) + '"><a href="' + esc(x.url) + '" target="_blank" rel="noopener"><img alt="" src="' + esc(x.url) + '"></a><div class="stack" style="gap:6px">' +
          '<p><a href="/' + esc(x.town) + '/remembrance/' + encodeURIComponent(x.memorial_id) + '" target="_blank" rel="noopener"><b>' + esc(m.name || x.memorial_id) + "</b></a> " + esc([m.birth_date_label, m.death_date_label].filter(Boolean).join(" – ")) + " · " + esc(x.kind) + "</p>" +
          (x.caption ? "<p>" + esc(x.caption) + "</p>" : "") +
          '<p class="small">From <b>' + esc(x.shared_by) + "</b>" + (x.relation ? " (" + esc(x.relation) + ")" : "") + ' · <a href="mailto:' + esc(x.email) + '">' + esc(x.email) + "</a> · " + esc(String(x.created_at).slice(0, 10)) + "</p>" +
          '<div class="btns"><button class="btn sm" data-tt="mp-ok" data-id="' + esc(x.id) + '">Approve</button><button class="btn sm alt" data-tt="mp-no" data-id="' + esc(x.id) + '">Reject</button></div></div></div>';
      }).join("");
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function memPhotoDecide(b, out, ok) {
    b.disabled = true;
    ph("decide", { id: b.getAttribute("data-id"), ok: ok }).then(function () { loadMemPhotos(out); }, function (e) { b.disabled = false; window.alert(e.message); });
  }

  /* ---------- 4: admin review queue ---------- */
  function adminKey() { try { return sessionStorage.getItem("tt-admin") || localStorage.getItem("tt-admin-saved") || ""; } catch (e) { return ""; } }
  function api(action, payload) {
    return fetch(SB + "/functions/v1/api/" + action, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": adminKey() }, body: JSON.stringify(payload || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed"); return j; }); });
  }
  function adminBlock() {
    var view = $("#view"); if (!view || $("#tt-adm", view) || !$("#adm-key", view)) return;
    var host = $("section", view); if (!host) return;
    var sec = document.createElement("section");
    sec.className = "wrap stack"; sec.id = "tt-adm";
    sec.innerHTML = '<h2>Review queues</h2><p class="muted">Nothing here is public until you approve it. Each queue is its own section.</p>' +
      '<div class="tt-qgroups">' +
      '<div class="tt-qg"><h3>Archive review</h3><p class="small muted">Newspaper clippings, photos, stories and documents. Clippings go here, never to Remembrance.</p><div class="btns"><button class="btn sm" data-tt="cl-load">Clippings waiting</button><button class="btn sm alt" data-tt="cl-all">All clippings (incl. approved)</button></div></div>' +
      '<div class="tt-qg"><h3>Remembrance review</h3><p class="small muted"><b>People only</b>: burials and family records. Something that isn\'t a person can be moved to the Archive in one click.</p><div class="btns"><button class="btn sm" data-tt="rm-load">People waiting</button><button class="btn sm alt" data-tt="hn-load">Honour Pages</button><button class="btn sm alt" data-tt="tr-load">Family trees</button><button class="btn sm alt" data-tt="mp-load">Photos waiting</button></div></div>' +
      '<div class="tt-qg"><h3>Other</h3><p class="small muted">Whole-book uploads, and everyone who has sent something in.</p><div class="btns"><button class="btn sm" data-tt="bk-load">Book uploads</button><button class="btn sm alt" data-tt="ct-load">Contacts by town</button><button class="btn sm alt" data-tt="wl-load">Book waitlist</button></div></div>' +
      '</div><div id="tt-adm-out" class="stack"></div>';
    host.parentNode.insertBefore(sec, host.nextSibling);
    linksBlock(sec);
    sec.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tt]"); if (!b) return;
      var a = b.getAttribute("data-tt"), out = $("#tt-adm-out", sec);
      if (a === "rm-load") return loadRm(out);
      if (a === "cl-load") return loadCl(out);
      if (a === "cl-all") return loadCl(out, true);
      if (a === "ct-load") return loadContacts(out);
      if (a === "wl-load") return loadWaitlist(out);
      if (a === "mp-load") return loadMemPhotos(out);
      if (a === "mp-ok") return memPhotoDecide(b, out, true);
      if (a === "mp-no") return memPhotoDecide(b, out, false);
      if (a === "bk-ready") return bkReady(b, out);
      if (a === "bk-changes") return bkChanges(b);
      if (a === "bk-revise") return bkRevise(b, out);
      if (a === "bk-test") return bkTest(b, out);
      if (a === "bk-send") return bkSend(b, out);
      if (a === "bk-unready") return bkUnready(b, out);
      if (a === "wl-copy") return wlCopy(b);
      if (a === "wl-del") return wlDel(b, out);
      if (a === "cl-tx") return clipTx(b);
      if (a === "cl-tlform") return clipTlForm(b);
      if (a === "hn-load") return loadHn(out);
      if (a === "tr-load") return loadTrees(out);
      if (a.indexOf("tr-") === 0) return trAct(b, a);
      if (a === "bk-load") return loadBk(out);
      if (a === "bk-all") { e.preventDefault(); return loadBk(out, true); }
      if (a === "bk-pages" || a === "bk-set") return bkAct(b, a);
      if (a.indexOf("hn-") === 0) return hnAct(b, a);
      var card = b.closest("[data-id]"), id = card && card.getAttribute("data-id");
      var fields = {}; $$("[data-f]", card).forEach(function (el) { fields[el.getAttribute("data-f")] = el.value; });
      var msg = $(".tt-msg", card);
      var done = function (t) { msg.textContent = t; msg.className = "tt-msg ok"; };
      var fail = function (er) { msg.textContent = er.message; msg.className = "tt-msg err"; };
      b.disabled = true;
      var p;
      if (a === "rm-pub" || a === "rm-ver") p = api("rem-moderate", { id: id, status: "published", tier: a === "rm-ver" ? "documented" : "community", patch: fields }).then(function () { card.remove(); });
      else if (a === "rm-dec") p = api("rem-moderate", { id: id, status: "declined" }).then(function () { card.remove(); });
      else if (a === "cl-save") p = api("clip-moderate", { id: id, patch: fields }).then(function (r) { done("Saved. Now: " + r.clipping.moderation + " / " + r.clipping.transcription_status); });
      else if (a === "cl-approve") p = api("clip-decide", { id: id, decision: "approve", patch: clipFields(card) }).then(function () { done("Approved. It's in the archive (not on the timeline)."); setClipState(card, "Approved · archive only"); });
      else if (a === "cl-reject") p = api("clip-decide", { id: id, decision: "reject" }).then(function () { done("Rejected. It won't appear on the site."); setClipState(card, "Rejected"); });
      else if (a === "cl-tlgo") {
        var tf = {}; $$("[data-tl]", card).forEach(function (el) { tf[el.getAttribute("data-tl")] = el.value; });
        p = api("clip-decide", { id: id, decision: "timeline", patch: clipFields(card), timeline: tf }).then(function () {
          done("Approved and added to the timeline. The town's timeline is rebuilding."); setClipState(card, "On timeline");
          var tb = $("[data-tt=cl-tlform]", card); if (tb) { tb.outerHTML = '<span class="pill ok">On timeline</span>'; }
          var fm = $(".cl-tlbox", card); if (fm) fm.remove();
        });
      }
      else if (a === "rm-move") p = api("rem-move", { id: id }).then(function () { card.innerHTML = '<p class="tt-msg ok">Moved to the Archive review queue (it isn\'t a person). Find it in the main review queue above.</p>'; });
      else if (a === "cl-item-yes" || a === "cl-item-no") p = api("clip-item", { id: id, decision: a === "cl-item-yes" ? "approve" : "decline" }).then(function (r) { done(r.item_id ? "Added to the archive. The timeline will rebuild." : "Suggested entry declined."); });
      if (p) p.catch(fail).then(function () { b.disabled = false; });
    });
  }

  /* ---------- 4b: AI link reader (admin) ---------- */
  function linksBlock(after) {
    var sec = document.createElement("section");
    sec.className = "wrap stack"; sec.id = "tt-links";
    sec.innerHTML = '<h2>Read links with AI</h2>' +
      '<p class="muted">Paste web pages about one town (museum pages, RM histories, old newspaper archives, Wikipedia). The AI reads each page and lines up dated facts, in its own words, each sourced to that page. They land in the review queue above as <b>pending</b>. Nothing goes public until you publish it. Photos are never taken.</p>' +
      '<div class="field"><label>Town</label><input type="text" id="lk-town" list="lk-towns" placeholder="Start typing a town, e.g. Wapella"><datalist id="lk-towns"></datalist></div>' +
      '<div class="field"><label>Links (one per line)</label><textarea id="lk-urls" rows="6" placeholder="https://..."></textarea></div>' +
      '<div class="btns"><button class="btn sm" data-lk="go">Read these links</button><button class="btn sm alt" data-lk="visitors">Check links visitors shared</button></div>' +
      '<p class="small muted" id="lk-cap"></p><div id="lk-out" class="stack"></div>';
    after.parentNode.insertBefore(sec, after.nextSibling);
    var towns = [];
    get("towns?select=slug,name,prov&order=name,slug", true).then(function (rows) {
      towns = rows || [];
      $("#lk-towns", sec).innerHTML = towns.map(function (t) { return '<option value="' + esc(t.name + ", " + t.prov) + '">'; }).join("");
    }).catch(function () {});
    function townSlug(v) {
      v = (v || "").trim().toLowerCase(); if (!v) return "";
      for (var i = 0; i < towns.length; i++) { var t = towns[i]; if ((t.name + ", " + t.prov).toLowerCase() === v || t.slug === v || t.name.toLowerCase() === v) return t.slug; }
      return "";
    }
    var out = $("#lk-out", sec), cap = $("#lk-cap", sec);
    function status() { return api("links-status").then(function (r) { cap.textContent = r.used_today + " of " + r.cap + " links read in the last 24 hours."; return r; }); }
    function row(label) { var d = document.createElement("div"); d.className = "qitem"; d.innerHTML = '<p class="small" style="word-break:break-all">' + esc(label) + '</p><p class="tt-msg" role="status">Waiting…</p>'; out.appendChild(d); return $(".tt-msg", d); }
    function runAll(jobs, btn) {
      btn.disabled = true; var total = 0, i = 0;
      (function next() {
        if (i >= jobs.length) {
          btn.disabled = false; status().catch(function () {});
          var s = document.createElement("div"); s.className = "notice ok";
          s.innerHTML = "<p><b>Done.</b> " + total + " facts are waiting in the review queue. Scroll up and press <b>Load queue</b> to check and publish them.</p>";
          out.appendChild(s); return;
        }
        var j = jobs[i++]; j.msg.textContent = "Reading… (about 20 to 40 seconds)"; j.msg.className = "tt-msg";
        api("read-link", j.payload).then(function (r) {
          total += r.facts || 0; j.msg.textContent = r.note || "Done."; j.msg.className = "tt-msg " + (r.ok === false ? "err" : "ok");
        }).catch(function (e) { j.msg.textContent = e.message; j.msg.className = "tt-msg err"; if (/limit/i.test(e.message)) i = jobs.length; }).then(next);
      })();
    }
    sec.addEventListener("click", function (e) {
      var b = e.target.closest("[data-lk]"); if (!b) return;
      if (!adminKey()) { out.innerHTML = '<div class="notice warn"><p>Enter the admin key at the top of this page first.</p></div>'; return; }
      var a = b.getAttribute("data-lk");
      if (a === "go") {
        var slug = townSlug($("#lk-town", sec).value);
        if (!slug) { out.innerHTML = '<div class="notice warn"><p>Pick a town from the list.</p></div>'; return; }
        var urls = $("#lk-urls", sec).value.split(/\s+/).map(function (u) { return u.trim(); }).filter(function (u) { return /^https?:\/\/\S+\.\S+/i.test(u); });
        urls = urls.filter(function (u, k) { return urls.indexOf(u) === k; }).slice(0, 25);
        if (!urls.length) { out.innerHTML = '<div class="notice warn"><p>Paste at least one link starting with https://</p></div>'; return; }
        out.innerHTML = "";
        runAll(urls.map(function (u) { return { payload: { town: slug, url: u }, msg: row(u) }; }), b);
      }
      if (a === "visitors") {
        out.innerHTML = '<p class="muted">Checking…</p>';
        status().then(function (r) {
          var L = r.visitor_links || []; out.innerHTML = "";
          if (!L.length) { out.innerHTML = '<div class="empty">No new links from visitors.</div>'; return; }
          var h = document.createElement("h3"); h.textContent = L.length + " visitor link" + (L.length > 1 ? "s" : "") + " to read"; out.appendChild(h);
          runAll(L.map(function (l) { return { payload: { town: l.town, url: l.source_url, item_id: l.id }, msg: row(l.town + " · " + (l.contributor || "Anonymous") + " · " + l.source_url) }; }), b);
        }).catch(function (er) { out.innerHTML = '<div class="notice warn"><p>' + esc(er.message) + ". Check the admin key above.</p></div>"; });
      }
    });
    if (adminKey()) status().catch(function () {});
  }
  function inp(label, f, v, area) {
    return '<div class="field"><label>' + label + "</label>" + (area ? '<textarea data-f="' + f + '" rows="' + (area === 2 ? 10 : 3) + '">' + esc(v) + "</textarea>" : '<input type="text" data-f="' + f + '" value="' + esc(v) + '">') + "</div>";
  }
  function loadRm(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("rem-queue").then(function (r) {
      out.innerHTML = r.memorials.length ? "<h3>Remembrance (people only): " + r.memorials.length + " waiting</h3>" + r.memorials.map(function (m) {
        var s = m.submission || {};
        return '<div class="qitem" data-id="' + esc(m.id) + '"><div class="top"><h3>' + esc(m.name) + '</h3><span class="pill new">' + esc(m.town) + '</span><span class="pill">Section: Remembrance</span></div>' +
          '<dl class="kv"><dt>From</dt><dd>' + esc(s.submitter_name || "?") + (s.relationship ? " (" + esc(s.relationship) + ")" : "") + " · " + esc(s.submitter_email || "") + "</dd><dt>How they know</dt><dd>" + esc(s.attestation || "") + "</dd><dt>Cemetery</dt><dd>" + esc(m.cemetery_name || "Not sure") + "</dd></dl>" +
          '<div class="grid2">' + inp("Name", "name", m.name) + inp("Maiden name", "maiden_name", m.maiden_name) + inp("Born", "birth_date_label", m.birth_date_label) + inp("Birth place", "birth_place", m.birth_place) + inp("Died", "death_date_label", m.death_date_label) + inp("Death place", "death_place", m.death_place) + "</div>" +
          inp("Note", "note", m.note, 1) + inp("Source (shown publicly)", "source", m.source) + inp("Source link (optional)", "source_url", m.source_url) +
          '<div class="btns"><button class="btn sm" data-tt="rm-pub">Publish as Community Memory</button><button class="btn sm alt" data-tt="rm-ver">Publish as Verified</button><button class="btn sm alt" data-tt="rm-dec">Decline</button><button class="btn sm alt" data-tt="rm-move" title="For a clipping, photo, story or document sent through the person form">Not a person: move to Archive</button></div><p class="tt-msg" role="status"></p></div>';
      }).join("") : '<div class="empty">No remembrance entries waiting.</div>';
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function sel(f, v, opts) { return '<select data-f="' + f + '">' + opts.map(function (o) { return '<option value="' + o + '"' + (o === v ? " selected" : "") + ">" + o + "</option>"; }).join("") + "</select>"; }
  // Nov 26 2026: Transcribe image (separate from Save), and Approve / Approve + add to timeline / Reject.
  function yearIn(v) { var m = String(v || "").match(/\b(1[6-9]\d\d|20\d\d)\b/); return m ? m[1] : ""; }
  function clipFields(card) { var f = {}; $$("[data-f]", card).forEach(function (el) { f[el.getAttribute("data-f")] = el.value; }); return f; }
  function setClipState(card, t) { var x = $(".cl-state", card); if (x) x.textContent = t; }
  function clipTx(b) {
    var card = b.closest("[data-id]"), note = $(".cl-txnote", card);
    b.disabled = true; var lbl = b.textContent; b.textContent = "Reading the image… (about 20 seconds)";
    note.textContent = ""; note.className = "cl-txnote small";
    api("clip-transcribe", { id: card.getAttribute("data-id") }).then(function (r) {
      if (!r.ok) { note.textContent = r.note || "Couldn't read this image."; note.className = "cl-txnote small err"; return; }
      var put = function (f, v, onlyEmpty) { var el = $('[data-f="' + f + '"]', card); if (el && v && (!onlyEmpty || !el.value.trim())) el.value = v; };
      put("transcription", r.transcription, false);
      put("headline", r.headline, true); put("paper_name", r.paper, true); put("date_label", r.date, true);
      note.innerHTML = "<b>Draft filled in — unverified.</b> Check the words against the image, fix anything, then press Save or Approve. Unreadable words are marked [illegible].";
      note.className = "cl-txnote small ok"; tlGate(card);
    }).catch(function (e) { note.textContent = "Couldn't read this image (" + e.message + ")."; note.className = "cl-txnote small err"; })
      .then(function () { b.disabled = false; b.textContent = lbl; });
  }
  function tlGate(card) {
    var b = $("[data-tt=cl-tlform]", card); if (!b) return;
    var d = $('[data-f="date_label"]', card), y = yearIn(d && d.value), n = $(".cl-tlneed", card);
    b.disabled = !y; if (n) n.hidden = !!y;
  }
  function summaryOf(c, f) {
    if (f.description && f.description.trim()) return f.description.trim().slice(0, 400);
    var t = String(f.transcription || "").replace(/\s+/g, " ").trim(), head = (f.headline || "").trim();
    if (head && t.indexOf(head) === 0) t = t.slice(head.length).trim();
    t = t.replace(/^\(?special despatch\)?\s*/i, "");
    // Up to two sentences, without cutting at abbreviations like "Sask." or "Oct."
    var ABBR = /(?:^|\s)(?:sask|man|alta|ont|que|jan|feb|mar|apr|aug|sept?|oct|nov|dec|mr|mrs|dr|st|co|ltd|no|rev|hon|lt|capt|gen)\.$/i;
    var out = "", count = 0, re = /[.!?]+["')\]]*(?=\s|$)/g, m, from = 0;
    while ((m = re.exec(t)) && count < 2) {
      var end = m.index + m[0].length, chunk = t.slice(0, end);
      if (ABBR.test(chunk.replace(/["')\]]+$/, ""))) continue;
      out = chunk; count++; from = end;
    }
    out = (out || t).trim();
    return out.length > 400 ? out.slice(0, 397).replace(/\s+\S*$/, "") + "…" : out;
  }
  function clipTlForm(b) {
    var card = b.closest("[data-id]"); if ($(".cl-tlbox", card)) return;
    var f = clipFields(card), y = yearIn(f.date_label);
    var box = document.createElement("div"); box.className = "notice info cl-tlbox";
    box.innerHTML = "<b>Add to the timeline</b><p class=\"small\">Check each field. The full transcription stays on the clipping; this is the short finished-history version.</p>" +
      '<div class="grid2"><div class="field"><label>Year (required)</label><input type="text" inputmode="numeric" data-tl="year" value="' + esc(y) + '"></div><div class="field"><label>Date as shown</label><input type="text" data-tl="date_label" value="' + esc(f.date_label || y) + '"></div></div>' +
      '<div class="field"><label>Title</label><input type="text" data-tl="title" value="' + esc(f.headline || "") + '"></div>' +
      '<div class="field"><label>Short summary</label><textarea data-tl="body" rows="3">' + esc(summaryOf(null, f)) + "</textarea></div>" +
      '<div class="field"><label>Source</label><input type="text" data-tl="source" value="' + esc([f.paper_name, f.date_label].filter(Boolean).join(", ")) + '"></div>' +
      '<div class="btns"><button class="btn sm" data-tt="cl-tlgo">Approve and add to timeline</button></div>';
    b.parentNode.parentNode.insertBefore(box, b.parentNode.nextSibling);
  }
  function loadCl(out, all) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("clip-queue", all ? { all: true } : {}).then(function (r) {
      out.innerHTML = r.clippings.length ? "<h3>Archive review · clippings: " + r.clippings.length + (all ? " (including approved)" : " waiting") + "</h3>" + r.clippings.map(function (c) {
        var pi = c.proposed_item, y = yearIn(c.date_label);
        var state = c.moderation === "approved" ? (c.item_id ? "On timeline" : "Approved · archive only") : c.moderation === "declined" ? "Rejected" : "Waiting";
        return '<div class="qitem" data-id="' + esc(c.id) + '"><div class="top"><h3>' + esc(c.headline || [c.paper_name, c.date_label].filter(Boolean).join(", ") || "Clipping") + '</h3><span class="pill new">' + esc(c.town) + '</span><span class="pill">Section: Archive (clipping)</span><span class="pill cl-state">' + esc(state) + "</span></div>" +
          '<a class="tta-zoom tta-doc" href="' + esc(c.image_url) + '" target="_blank" rel="noopener" data-tta-zoom="' + esc(c.image_url) + '" title="Click to see it full size"><img src="' + esc(c.image_url) + '" alt="Clipping image"><span class="tta-zoom-hint">🔍 Click to enlarge</span></a>' +
          '<div class="btns"><button class="btn sm alt" data-tt="cl-tx">Transcribe image</button></div><p class="cl-txnote small" role="status"></p>' +
          '<dl class="kv"><dt>From</dt><dd>' + esc(c.submitter_name || "Anonymous") + (c.submitter_email ? " · " + esc(c.submitter_email) : " · no email") + "</dd></dl>" +
          inp("Headline", "headline", c.headline) +
          '<div class="grid2">' + inp("Newspaper", "paper_name", c.paper_name) + inp("Date", "date_label", c.date_label) + "</div>" + inp("Description", "description", c.description, 1) + inp("Transcription (verbatim)", "transcription", c.transcription, 2) +
          '<p class="small muted">A transcription from <b>Transcribe image</b> is a draft. The public sees it as "AI transcription — not yet verified" until you approve the clipping.</p>' +
          '<div class="btns"><button class="btn sm alt" data-tt="cl-save">Save</button></div>' +
          '<div class="btns cl-decide"><button class="btn sm" data-tt="cl-approve">Approve</button>' +
          (c.item_id ? '<span class="pill ok">On timeline</span>' : '<button class="btn sm" data-tt="cl-tlform"' + (y ? "" : " disabled") + '>Approve + add to timeline</button><span class="small muted cl-tlneed"' + (y ? " hidden" : "") + ">needs a year first (type it in the Date field)</span>") +
          '<button class="btn sm alt" data-tt="cl-reject">Reject</button></div>' +
          (pi && c.proposed_item_status === "pending" ? '<div class="notice info"><b>Suggested entry (' + esc(c.proposed_item_status) + ")</b><p><b>" + esc(pi.title || "") + "</b> " + esc(pi.date_label || pi.year || "") + "</p><p>" + esc(pi.body || "") + '</p><p class="small">Source: ' + esc(pi.source || "") + '</p><div class="btns"><button class="btn sm" data-tt="cl-item-yes">Add to archive</button><button class="btn sm alt" data-tt="cl-item-no">Decline</button></div></div>' : "") +
          '<p class="tt-msg" role="status"></p></div>';
      }).join("") : '<div class="empty">No clippings ' + (all ? "yet." : "waiting.") + "</div>";
      $$('[data-f="date_label"]', out).forEach(function (el) { el.addEventListener("input", function () { tlGate(el.closest("[data-id]")); }); });
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function loadContacts(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("contacts").then(function (r) {
      var by = {}, order = [];
      (r.contacts || []).forEach(function (c) { if (!by[c.town]) { by[c.town] = []; order.push(c.town); } by[c.town].push(c); });
      out.innerHTML = order.length ? "<h3>Contacts by town: " + (r.contacts.length) + " in " + order.length + " towns</h3>" +
        '<p class="small muted">Everyone who left an email with something they sent in. Private: never shown on the site.</p>' +
        order.map(function (t) {
          return '<details class="qitem"><summary><b>' + esc(t) + "</b> · " + by[t].length + "</summary>" +
            '<div class="tt-ct"><table><thead><tr><th>Name</th><th>Email</th><th>What they sent</th><th>Date</th></tr></thead><tbody>' +
            by[t].map(function (c) { return "<tr><td>" + esc(c.name || "—") + '</td><td><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a></td><td>" + esc(c.what) + "</td><td>" + esc(String(c.at || "").slice(0, 10)) + "</td></tr>"; }).join("") +
            "</tbody></table></div></details>";
        }).join("") : '<div class="empty">No contacts yet.</div>';
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }

  /* ---------- Book waitlist: who asked for which town's book (table book_interest) ---------- */
  function bn(action, payload) {
    var body = { action: action }; for (var k in payload) body[k] = payload[k];
    return fetch(SB + "/functions/v1/book-notify", { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": adminKey() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed"); return j; }); });
  }
  function bkPanel(box, out) {
    box.innerHTML = '<p class="muted">Loading books…</p>';
    bn("list").then(function (r) {
      var w = r.waiting || {}, books = r.books || [];
      box.innerHTML = '<h3>Finished books and "it\'s ready" emails</h3>' +
        (r.mail_ready ? "" : '<div class="notice warn"><p>Email sending is not switched on yet (no Resend key). You can still mark books ready; the emails send once the key is added.</p></div>') +
        '<p class="small muted">When a book is finished, mark it ready below. Then send a test to yourself, then email everyone on that town\'s list. Each person is emailed once, with a link to the book page and an unsubscribe link.</p>' +
        '<div class="formbox" style="max-width:820px"><div class="grid2"><div class="field"><label for="bk-slug">Town address (e.g. moosomin-sk)</label><input id="bk-slug" type="text"></div><div class="field"><label for="bk-pg">Pages in the printed book</label><input id="bk-pg" type="number" min="24" max="800"></div></div><button class="btn sm" data-tt="bk-ready">Mark book ready</button></div>' +
        (books.length ? books.map(function (b) {
          var x = w[b.slug] || { total: 0, toEmail: 0, emailed: 0 };
          return '<div class="qitem" style="margin-top:10px"><p><b>' + esc(b.slug) + "</b> · Revision " + esc(b.revision || 1) + " · " + esc(b.pages) + " pages · " + x.toEmail + " to email · " + x.emailed + " already emailed</p>" +
            '<div class="btns"><button class="btn sm alt" data-tt="bk-changes" data-slug="' + esc(b.slug) + '">Check for changes</button><button class="btn sm alt" data-tt="bk-revise" data-slug="' + esc(b.slug) + '">New revision</button><button class="btn sm alt" data-tt="bk-test" data-slug="' + esc(b.slug) + '">Send a test to me</button>' +
            (x.toEmail ? '<button class="btn sm" data-tt="bk-send" data-slug="' + esc(b.slug) + '" data-n="' + x.toEmail + '">Email ' + x.toEmail + (x.toEmail === 1 ? " person" : " people") + "</button>" : "") +
            '<button class="btn sm alt" data-tt="bk-unready" data-slug="' + esc(b.slug) + '">Take off the shelf</button></div></div>';
        }).join("") : '<p class="small muted">No finished books marked yet.</p>');
    }).catch(function (e) { box.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function bkReady(b, out) {
    var slug = ($("#bk-slug") || {}).value, pg = ($("#bk-pg") || {}).value;
    if (!slug || !pg) return window.alert("Enter the town address and the page count.");
    b.disabled = true;
    bn("ready", { slug: slug.trim(), pages: Number(pg) }).then(function () { loadWaitlist(out); }, function (e) { b.disabled = false; window.alert(e.message); });
  }
  function bkChanges(b) {
    b.disabled = true;
    bn("changes", { slug: b.getAttribute("data-slug") }).then(function (r) {
      b.disabled = false;
      var d = r.diff || {}, n = r.newItems || [];
      var msg = "Revision " + r.revision + " (built " + String(r.revised_at || "").slice(0, 10) + ").\n\n" + (r.changed ? "The town's page has changed since:\n" : "Nothing has changed since this revision.\n") +
        (r.changed ? "  Timeline entries: " + (d.timeline >= 0 ? "+" : "") + d.timeline + "\n  Archive items: " + (d.items >= 0 ? "+" : "") + d.items + "\n  People remembered: " + (d.people >= 0 ? "+" : "") + d.people + "\n" : "") +
        (n.length ? "\nNew since then:\n" + n.slice(0, 15).map(function (x) { return "  - " + (x.title || "(untitled)"); }).join("\n") : "");
      window.alert(msg);
    }, function (e) { b.disabled = false; window.alert(e.message); });
  }
  function bkRevise(b, out) {
    var note = window.prompt("The book was rebuilt with new history. What changed? (optional, one line)");
    if (note === null) return;
    if (!window.confirm("Make this Revision +1? Only do this after the updated book is built.")) return;
    bn("revise", { slug: b.getAttribute("data-slug"), note: note }).then(function () { loadWaitlist(out); }, function (e) { window.alert(e.message); });
  }
  function bkTest(b, out) {
    var to = window.prompt("Send a sample email to which address?"); if (!to) return;
    b.disabled = true;
    bn("test", { slug: b.getAttribute("data-slug"), to: to }).then(function () { b.disabled = false; window.alert("Sent. Check that inbox (and spam)."); }, function (e) { b.disabled = false; window.alert(e.message); });
  }
  function bkSend(b, out) {
    var n = b.getAttribute("data-n");
    if (!window.confirm("Email " + n + " people that the book is ready? Each person only ever gets this once. This can't be undone.")) return;
    b.disabled = true; b.textContent = "Sending…";
    bn("send", { slug: b.getAttribute("data-slug") }).then(function (r) {
      window.alert("Sent " + r.sent + "." + (r.failed && r.failed.length ? "\n\nFailed:\n" + r.failed.join("\n") : "") + (r.remaining ? "\n\n" + r.remaining + " left. Click the button again to send the next batch." : ""));
      loadWaitlist(out);
    }, function (e) { b.disabled = false; window.alert(e.message); loadWaitlist(out); });
  }
  function bkUnready(b, out) {
    if (!window.confirm("Take this book off the shelf? The page goes back to a request page. Emails already sent stay sent.")) return;
    bn("unready", { slug: b.getAttribute("data-slug") }).then(function () { loadWaitlist(out); }, function (e) { window.alert(e.message); });
  }
  function loadWaitlist(out) {
    out.innerHTML = '<div id="bk-ctl"></div><div id="bk-wl"></div>';
    bkPanel($("#bk-ctl", out), out);
    loadWaitlistRows($("#bk-wl", out));
  }
  function loadWaitlistRows(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("waitlist").then(function (r) {
      var rows = r.waitlist || [], by = {}, order = [];
      rows.forEach(function (w) { var t = w.town || "(no town)"; if (!by[t]) { by[t] = []; order.push(t); } by[t].push(w); });
      order.sort(function (x, y) { return by[y].length - by[x].length || x.localeCompare(y); });
      out.innerHTML = order.length ? "<h3>Book waitlist: " + rows.length + " " + (rows.length === 1 ? "person" : "people") + " in " + order.length + (order.length === 1 ? " town" : " towns") + "</h3>" +
        '<p class="small muted">People who asked for their town\'s book. You get an email alert when a town reaches 10. Private: never shown on the site.</p>' +
        order.map(function (t) {
          var list = by[t], copies = list.reduce(function (s, w) { return s + (Number(w.copies) || 1); }, 0), emails = list.map(function (w) { return w.email; }).filter(Boolean).join(", ");
          return '<details class="qitem"' + (order.length === 1 ? " open" : "") + "><summary><b>" + esc(t) + "</b> · " + list.length + (list.length === 1 ? " person" : " people") + " · " + copies + (copies === 1 ? " copy" : " copies") + (list.length >= 10 ? ' <span class="pill ok">10+</span>' : " · " + (10 - list.length) + " to go") + "</summary>" +
            '<div class="btns"><button class="btn sm alt" data-tt="wl-copy" data-emails="' + esc(emails) + '">Copy all emails</button></div>' +
            '<div class="tt-ct"><table><thead><tr><th>Name</th><th>Email</th><th>Format</th><th>Copies</th><th>Date</th><th></th></tr></thead><tbody>' +
            list.map(function (w) { return "<tr><td>" + esc(w.name || "—") + '</td><td><a href="mailto:' + esc(w.email) + '">' + esc(w.email) + "</a></td><td>" + esc(w.format || "") + "</td><td>" + esc(w.copies || 1) + "</td><td>" + esc(String(w.created_at || "").slice(0, 10)) + '</td><td><button class="btn sm alt" data-tt="wl-del" data-id="' + esc(w.id) + '">Remove</button></td></tr>'; }).join("") +
            "</tbody></table></div></details>";
        }).join("") : '<div class="empty">Nobody on the book waitlist yet.</div>';
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function wlCopy(b) {
    var t = b.getAttribute("data-emails") || "";
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { window.prompt("Copy these emails:", t); });
  }
  function wlDel(b, out) {
    if (!window.confirm("Remove this person from the waitlist? Use this for test entries.")) return;
    b.disabled = true;
    api("waitlist-remove", { id: b.getAttribute("data-id") }).then(function () { loadWaitlist(out); }, function (e) { b.disabled = false; window.alert(e.message); });
  }

  /* ---------- 6b: Honour Pages admin queue ---------- */
  function money(o) { return o && o.amount_cents != null ? "$" + (o.amount_cents / 100).toFixed(2) + " " + String(o.currency || "").toUpperCase() : ""; }
  function loadHn(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("honour-queue", { all: true }).then(function (r) {
      var rows = r.honour || [];
      if (!rows.length) { out.innerHTML = '<div class="empty">No Honour Pages waiting.</div>'; return; }
      out.innerHTML = '<h3>Honour Pages (' + rows.length + ')</h3><p class="small muted">"Paid" ones are ready for you. "Waiting for payment" means they filled the form but haven\'t paid (yet).</p>' + rows.map(function (h) {
        var m = h.memorial || {}, o = h.order || {}, paid = h.status === "paid", pub = h.status === "published", pe = h.pending || null;
        if (pe) h = Object.assign({}, h, { story: pe.story, placed_by: pe.placed_by, photos: pe.photos || [] });
        var tierName = { basic: "Basic $9.99", standard: "Standard $19.99", full: "Full $29", bundle: "Full + video $49" }[h.tier] || "Full $29";
        var under = o.amount_cents != null && o.expected_cents != null && o.amount_cents < o.expected_cents;
        var vid = (h.video_state === "paid" || h.video_state === "ready") ?
          '<div class="field"><label>Video <span class="hint">(paid' + (o.video_amount_cents != null ? " $" + (o.video_amount_cents / 100).toFixed(2) : "") + ')</span></label>' +
          (o.video_link ? '<p class="small">Family\'s link: <a href="' + esc(o.video_link) + '" target="_blank" rel="noopener">' + esc(o.video_link) + '</a></p>' : '<p class="small muted">No video link given yet. Email the family.</p>') +
          '<input type="text" data-hf="video_uid" maxlength="40" value="' + esc(h.video_uid || "") + '" placeholder="Cloudflare Stream video id (32 characters). Leave empty until uploaded."></div>' : "";
        var photos = (h.photos || []).map(function (p, i) { return '<label class="hn-adm-pic"><img alt="" src="' + esc(p.url) + '"><span><input type="checkbox" data-keep="' + i + '" checked> Keep</span><input type="text" data-capx="' + i + '" value="' + esc(p.caption || "") + '" placeholder="Caption"><input type="hidden" data-urlx="' + i + '" value="' + esc(p.url) + '"></label>'; }).join("");
        return '<div class="formbox stack" data-id="' + esc(h.id) + '" style="gap:10px">' +
          '<p><b>' + (pub ? '<span class="rm-pill rm-ver">Published</span>' : paid ? '<span class="rm-pill rm-ver">Paid ' + esc(money(o)) + '</span>' : '<span class="rm-pill rm-mem">Waiting for payment</span>') + '</b> <span class="hn-badge">' + esc(tierName) + '</span>' + (pe ? ' <span class="rm-pill rm-mem">EDIT WAITING: the family changed this page, shown below</span>' : '') + (under ? ' <span class="rm-pill rm-mem">UNDERPAID: paid ' + esc(money(o)) + ', should be $' + (o.expected_cents / 100).toFixed(2) + '</span>' : '') + ' ' +
          '<a href="/' + esc(m.town || h.town) + '/remembrance/' + encodeURIComponent(h.memorial_id) + '" target="_blank" rel="noopener"><b>' + esc(m.name || h.memorial_id) + '</b></a> ' + esc(dates(m)) + (m.status !== "published" ? ' <span class="rm-pill rm-mem">record not published yet</span>' : '') + '</p>' +
          '<p class="small">From <b>' + esc(o.purchaser_name || "") + '</b>' + (o.relationship ? " (" + esc(o.relationship) + ")" : "") + ' · <a href="mailto:' + esc(o.purchaser_email || "") + '">' + esc(o.purchaser_email || "") + '</a> · ' + esc(new Date(h.created_at).toLocaleString("en-CA")) + '</p>' +
          '<div class="field"><label>Placed by</label><input type="text" data-hf="placed_by" value="' + esc(h.placed_by || "") + '"></div>' +
          '<div class="field"><label>Story</label><textarea data-hf="story" rows="8">' + esc(h.story || "") + '</textarea></div>' +
          (photos ? '<div class="hn-adm-pics">' + photos + '</div>' : '<p class="small muted">No photos.</p>') + vid +
          '<div class="btns">' + (pe ? '<button class="btn sm" data-tt="hn-approve-edit">Approve edit</button><button class="btn sm alt" data-tt="hn-reject-edit">Reject edit</button>' : '') + (pub ? '' : paid ? '<button class="btn sm" data-tt="hn-publish">Publish</button>' : '<button class="btn sm alt" data-tt="hn-mark-paid">Mark paid (paid another way)</button>') +
          (pub ? '' : '<button class="btn sm alt" data-tt="hn-comp">Publish free</button>') + '<button class="btn sm alt" data-tt="hn-save">Save edits</button>' + (pub ? '' : '<button class="btn sm alt" data-tt="hn-decline">Decline</button>') + '</div>' +
          '<p class="tt-msg" role="status"></p></div>';
      }).join("");
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function hnAct(b, a) {
    var card = b.closest("[data-id]"), msg = $(".tt-msg", card), act = a.slice(3);
    if (act === "decline" && !confirm("Decline this Honour Page? If they paid, refund them in Stripe.")) return;
    var patch = { story: $('[data-hf="story"]', card).value, placed_by: $('[data-hf="placed_by"]', card).value, photos: [] };
    $$("[data-keep]", card).forEach(function (k) { var i = k.getAttribute("data-keep"); if (k.checked) patch.photos.push({ url: $('[data-urlx="' + i + '"]', card).value, caption: $('[data-capx="' + i + '"]', card).value }); });
    var vu = $('[data-hf="video_uid"]', card); if (vu) patch.video_uid = vu.value;
    var final = false;
    b.disabled = true;
    api("honour-moderate", { id: card.getAttribute("data-id"), action: act, patch: patch }).then(function (r) {
      if (r.edit) { msg.className = "tt-msg ok"; msg.textContent = r.edit === "approved" ? "Edit approved. It shows on their page within about 10 minutes, and the family has been emailed." : "Edit rejected."; $$("button", card).forEach(function (x) { x.disabled = true; }); final = true; return; }
      msg.className = "tt-msg ok"; final = r.status === "published" || r.status === "declined";
      msg.textContent = r.status === "published" ? "Published. It shows on their page within about 10 minutes, and the family has been emailed." : r.status === "declined" ? "Declined." : r.status === "paid" ? "Marked paid. You can publish it now." : "Saved.";
      if (final) $$("button", card).forEach(function (x) { x.disabled = true; });
      if (r.status === "paid" && act === "mark-paid") loadHn($("#tt-adm-out"));
    }).catch(function (e) { msg.className = "tt-msg err"; msg.textContent = e.message; }).then(function () { if (!final) b.disabled = false; });
  }

  /* ---------- 7: homepage "Recently remembered" carousel ---------- */
  var recentP = null;
  function loadRecent() {
    if (recentP) return recentP;
    recentP = Promise.all([
      get("honour_pages?status=eq.published&select=memorial_id,photos,placed_by,published_at&order=published_at.desc&limit=6"),
      get("memorials?status=eq.published&select=id,town,name,maiden_name,birth_date_label,death_date_label,created_at&order=created_at.desc&limit=80"),
    ]).then(function (r) {
      var hon = r[0], mems = r[1], byId = {}, picked = [], perTown = {};
      mems.forEach(function (m) { byId[m.id] = m; });
      var hid = hon.map(function (h) { return h.memorial_id; }).filter(function (id) { return !byId[id]; });
      return (hid.length ? get("memorials?status=eq.published&id=in.(" + hid.map(encodeURIComponent).join(",") + ")&select=id,town,name,maiden_name,birth_date_label,death_date_label,created_at") : Promise.resolve([])).then(function (extra) {
        extra.forEach(function (m) { byId[m.id] = m; });
        hon.forEach(function (h) { var m = byId[h.memorial_id]; if (m) { m.honour = h; picked.push(m); } });
        var seen = {}; picked.forEach(function (m) { seen[m.id] = 1; });
        mems.forEach(function (m) {
          if (picked.length >= 14 || seen[m.id]) return;
          perTown[m.town] = (perTown[m.town] || 0) + 1;
          if (perTown[m.town] > 3) return; // one cemetery upload shouldn't fill the whole row
          seen[m.id] = 1; picked.push(m);
        });
        var towns = picked.map(function (m) { return m.town; }).filter(function (t, i, a) { return a.indexOf(t) === i; });
        return (towns.length ? get("towns?slug=in.(" + towns.map(encodeURIComponent).join(",") + ")&select=slug,name,prov") : Promise.resolve([])).then(function (ts) {
          var tn = {}; ts.forEach(function (t) { tn[t.slug] = t.name + ", " + t.prov; });
          picked.forEach(function (m) { m.townLabel = tn[m.town] || ""; });
          return picked;
        });
      });
    }).catch(function () { recentP = null; return []; });
    return recentP;
  }
  function homeBooksBlock() {
    var view = $("#view"), grow = view && $("#grow", view);
    if (!grow || $("#tt-homebooks", view)) return;
    var sec = document.createElement("section");
    sec.id = "tt-homebooks"; sec.className = "wrap";
    sec.innerHTML = '<div class="grow" style="max-width:none"><p class="eyebrow">TownTales books</p><h2>Buy a town history book</h2>' +
      "<p>Each town's page becomes a printed or digital history book, with every source. <b>The more history is added to a town's page, the better its book will be.</b> Printed to order, free shipping in Canada.</p>" +
      '<div class="btns"><a class="btn" href="/books">See the books</a><a class="btn alt" href="#upload">Add to your town\'s page</a></div></div>';
    grow.parentNode.insertBefore(sec, grow);
  }
  function recentBlock() {
    var view = $("#view"), grow = view && $("#grow", view);
    if (!grow || $("#tt-recent", view)) return;
    var sec = document.createElement("section");
    sec.id = "tt-recent"; sec.className = "wrap stack rc"; sec.hidden = true;
    grow.parentNode.insertBefore(sec, grow);
    loadRecent().then(function (list) {
      if (list.length < 3 || !sec.isConnected) return; // not enough to make a row yet
      var cards = list.map(function (m) {
        var href = "/" + encodeURIComponent(m.town) + "/remembrance/" + encodeURIComponent(m.id);
        var ph = m.honour && (m.honour.photos || [])[0];
        var d = dates(m);
        return '<li class="rc-card' + (m.honour ? " rc-hon" : "") + '"><a href="' + href + '">' +
          (ph ? '<img src="' + esc(ph.url) + '" alt="" loading="lazy">' : '<span class="rc-mark" aria-hidden="true">❦</span>') +
          '<span class="rc-body"><span class="rc-name">' + esc(m.name) + (m.maiden_name ? ' <span class="rc-nee">(née ' + esc(m.maiden_name) + ")</span>" : "") + "</span>" +
          (d ? '<span class="rc-dates">' + esc(d) + "</span>" : "") +
          (m.townLabel ? '<span class="rc-town">' + esc(m.townLabel) + "</span>" : "") +
          (m.honour ? '<span class="hn-badge">Honour Page</span>' : "") + "</span></a></li>";
      }).join("");
      sec.innerHTML = '<div class="rc-head"><div><p class="eyebrow">Cemetery &amp; Remembrance</p><h2>Recently remembered</h2><p class="small muted">People just added to their town\'s pages by families and volunteers.</p></div>' +
        '<div class="rc-nav"><button type="button" class="btn sm alt" data-rc="-1" aria-label="Scroll back">←</button><button type="button" class="btn sm alt" data-rc="1" aria-label="Scroll forward">→</button></div></div>' +
        '<ul class="rc-track" tabindex="0" aria-label="Recently remembered people">' + cards +
        '<li class="rc-card rc-add"><a href="#towns"><span class="rc-body"><span class="rc-name">Add someone you remember</span><span class="rc-town">Find their town, then open Cemetery &amp; Remembrance. It\'s free.</span></span></a></li></ul>';
      sec.hidden = false;
      var tr = $(".rc-track", sec);
      sec.addEventListener("click", function (e) {
        var b = e.target.closest("[data-rc]"); if (!b) return;
        tr.scrollBy({ left: +b.getAttribute("data-rc") * Math.max(240, tr.clientWidth * 0.8), behavior: "smooth" });
      });
    });
  }

  /* ---------- 8: whole-book upload (/share-a-book) ---------- */
  function bookOrder(files) {
    var list = Array.prototype.slice.call(files);
    // Camera names (IMG_1234, PXL_20261121_…) sort in the order they were taken; otherwise keep the order picked.
    var numbered = list.length > 1 && list.every(function (f) { return /\d{3,}/.test(f.name); });
    if (numbered) list.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }); });
    return list;
  }
  function wireBookUpload(f) {
    if (f.getAttribute("data-wired")) return; f.setAttribute("data-wired", "1");
    var fi = $("#bk-files", f), count = $("#bk-count", f);
    fi.addEventListener("change", function () {
      var n = fi.files.length, mb = 0; for (var i = 0; i < n; i++) mb += fi.files[i].size / 1048576;
      count.textContent = n ? n + (n === 1 ? " file" : " pages") + " chosen" + (mb >= 1 ? " (" + Math.round(mb) + " MB)" : "") : "";
    });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
      var err = $("#bk-err", f), btn = f.querySelector('button[type="submit"]'), prog = $("#bk-prog", f), bar = $("#bk-bar", f), st = $("#bk-status", f);
      var files = bookOrder(fi.files);
      err.textContent = "";
      if (!v("town")) return (err.textContent = "Please choose the town.");
      if (!v("title")) return (err.textContent = "Please enter the book's title.");
      if (!files.length) return (err.textContent = "Please choose the photos of the pages.");
      if (files.length > 2000) return (err.textContent = "That's more than 2,000 files. Please email us and we'll help.");
      if (!v("name")) return (err.textContent = "Please enter your name.");
      if (!okEmail(v("email"))) return (err.textContent = "Please enter a working email address. It's never shown.");
      var perm = (f.querySelector('input[name="perm"]:checked') || {}).value || "unsure";
      btn.disabled = true; btn.textContent = "Sending…"; prog.hidden = false; st.textContent = "Getting ready…";
      $$("input,select,textarea", f).forEach(function (x) { x.disabled = true; });
      var id, done = 0, failed = [];
      function sendOne(file, i, tries) {
        return shrink(file).then(function (blob) {
          var ext = /pdf$/.test(blob.type) ? "pdf" : blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : /hei[cf]$/.test(blob.type) ? "heic" : "jpg";
          var nm = ("000" + (i + 1)).slice(-4) + "-" + String(file.name || "page").replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40) + "." + ext;
          return fetch(SB + "/storage/v1/object/book-pages/" + id + "/" + nm, { method: "POST", headers: H({ "Content-Type": blob.type || "image/jpeg", "x-upsert": "false" }), body: blob });
        }).then(function (r) {
          if (r.ok || r.status === 409) return; // 409 = already there (a retry after a dropped reply)
          throw new Error("upload " + r.status);
        }).catch(function (e) {
          if (tries >= 4) { failed.push(i + 1); return; }
          return new Promise(function (res) { setTimeout(res, 1500 * (tries + 1)); }).then(function () {
            return navigator.onLine === false ? new Promise(function (res) { window.addEventListener("online", res, { once: true }); }) : null;
          }).then(function () { return sendOne(file, i, tries + 1); });
        });
      }
      rpc("start_book_upload", { p_town: v("town"), p_title: v("title"), p_year: v("year"), p_permission: perm, p_notes: v("notes"), p_name: v("name"), p_email: v("email") })
        .then(function (r) {
          if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't start the upload."), { user: 1 });
          id = r.id;
          // Three at a time: quick on good signal, gentle on rural cell.
          var next = 0;
          function worker() {
            if (next >= files.length) return Promise.resolve();
            var i = next++;
            return sendOne(files[i], i, 0).then(function () {
              done++; bar.value = Math.round(done / files.length * 100);
              st.textContent = "Sent " + done + " of " + files.length + (files.length === 1 ? "" : " pages") + "…";
              return worker();
            });
          }
          return Promise.all([worker(), worker(), worker()]);
        })
        .then(function () { return rpc("finish_book_upload", { p_id: id, p_pages: files.length - failed.length }); })
        .then(function (r) {
          if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || "Couldn't finish the upload."), { user: 1 });
          f.hidden = true;
          $("#bk-done").innerHTML = '<div class="rm-ok"><h3>Thank you! We got ' + (files.length - failed.length) + ' pages of ' + esc(v("title")) + '.</h3>' +
            (failed.length ? '<p><b>' + failed.length + ' page' + (failed.length === 1 ? "" : "s") + ' didn\'t go through</b> (number' + (failed.length === 1 ? " " : "s ") + failed.slice(0, 20).join(", ") + (failed.length > 20 ? "…" : "") + '). Reply to our email and we\'ll sort it out.</p>' : "") +
            '<p>We\'ll check the pages and email you at ' + esc(v("email")) + '. Your photos stay private until we\'ve sorted out who owns the book.</p><p><a href="/share-a-book">Send another book</a></p></div>';
          window.scrollTo(0, 0);
        })
        .catch(function (e) {
          err.textContent = e && e.user ? e.message : "Something went wrong sending the pages. Please check your signal and try again, or email towntalesinfo@gmail.com.";
          btn.disabled = false; btn.textContent = "Try again";
          $$("input,select,textarea", f).forEach(function (x) { x.disabled = false; });
        });
    });
  }

  /* ---------- 8b: Book uploads admin queue ---------- */
  var BK_LABEL = { uploading: "Still uploading", received: "New", processing: "Working on it", done: "Done", declined: "Declined" };
  function loadBk(out, all) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    api("book-queue", { all: !!all }).then(function (r) {
      var rows = r.books || [];
      if (!rows.length) { out.innerHTML = '<div class="empty">No book uploads waiting.</div><p><a href="" data-tt="bk-all">Show finished ones too</a></p>'; return; }
      out.innerHTML = '<h3>Book uploads (' + rows.length + ')</h3>' + (all ? "" : '<p class="small"><a href="" data-tt="bk-all">Show finished and declined too</a></p>') + rows.map(function (b) {
        var t = b.town_row || {};
        return '<div class="formbox stack" data-bk="' + esc(b.id) + '" style="gap:8px">' +
          '<p><span class="rm-pill ' + (b.status === "received" ? "rm-ver" : "rm-mem") + '">' + esc(BK_LABEL[b.status] || b.status) + '</span> <b>' + esc(b.title) + '</b>' + (b.published_year ? " (" + esc(b.published_year) + ")" : "") + ' · ' + esc(t.name ? t.name + ", " + t.prov : b.town) + ' · <b>' + esc(b.page_count) + ' pages</b></p>' +
          '<p class="small">From <b>' + esc(b.uploader_name) + '</b> · <a href="mailto:' + esc(b.uploader_email) + '?subject=' + encodeURIComponent("Your " + b.title + " pages") + '">' + esc(b.uploader_email) + '</a> · ' + esc(new Date(b.created_at).toLocaleString("en-CA")) +
          ' · Owner: ' + esc({ owner: "uploader holds rights", committee: "town/committee", unsure: "not sure" }[b.permission] || b.permission) + '</p>' +
          (b.notes ? '<p class="small">“' + esc(b.notes) + '”</p>' : "") +
          (b.status === "uploading" ? '<p class="small muted">Started but not finished (they may still be sending, or gave up).</p>' : "") +
          '<div class="field"><label>Your note</label><input type="text" data-bknote value="' + esc(b.admin_note || "") + '" placeholder="e.g. sent to Muse; asked committee for permission"></div>' +
          '<div class="btns"><button class="btn sm" data-tt="bk-pages">See the pages</button><button class="btn sm alt" data-tt="bk-set" data-s="processing">Working on it</button><button class="btn sm alt" data-tt="bk-set" data-s="done">Done</button><button class="btn sm alt" data-tt="bk-set" data-s="declined">Decline</button></div>' +
          '<p class="tt-msg" role="status"></p><div class="bk-pages"></div></div>';
      }).join("");
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
  }
  function bkAct(b, a) {
    var card = b.closest("[data-bk]"), id = card.getAttribute("data-bk"), msg = $(".tt-msg", card);
    if (a === "bk-pages") {
      var box = $(".bk-pages", card); box.innerHTML = '<p class="muted">Loading pages…</p>';
      return api("book-queue", { id: id }).then(function (r) {
        var pages = r.pages || [];
        box.innerHTML = pages.length ? '<p class="small">' + pages.length + ' files. Links work for 1 hour. Tap a page to open it full size.</p><div class="bk-grid">' + pages.map(function (p, i) {
          return /\.pdf$/i.test(p.name) ? '<a class="bk-pdf" href="' + esc(p.url) + '" target="_blank" rel="noopener">PDF ' + (i + 1) + '</a>' :
            '<a href="' + esc(p.url) + '" target="_blank" rel="noopener" title="' + esc(p.name) + '"><img src="' + esc(p.url) + '" alt="Page ' + (i + 1) + '" loading="lazy"><span>' + (i + 1) + '</span></a>';
        }).join("") + '</div>' : '<p class="muted">No pages arrived for this one.</p>';
      }).catch(function (e) { box.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
    }
    b.disabled = true;
    api("book-moderate", { id: id, status: b.getAttribute("data-s"), admin_note: $("[data-bknote]", card).value })
      .then(function (r) { msg.className = "tt-msg ok"; msg.textContent = "Marked: " + (BK_LABEL[r.status] || r.status) + "."; })
      .catch(function (e) { msg.className = "tt-msg err"; msg.textContent = e.message; })
      .then(function () { b.disabled = false; });
  }

  /* ---------- 9: where the train starts ---------- */
  // 1) Signed in with a home town saved (Family trees → Your home town): "Welcome home".
  // 2) Otherwise the stop matching the town Vercel sees for their connection (/api/near): "The closest stop to you".
  // Looked up once per visit; nothing is stored on our side.
  function signedInHomeTown() {
    try {
      var raw = localStorage.getItem("sb-zpqwrzsgpwwjrlbnfynn-auth-token");
      var u = raw && JSON.parse(raw).user;
      var ht = u && u.user_metadata && u.user_metadata.home_town;
      return /^[a-z0-9-]+$/.test(ht || "") ? ht : null;
    } catch (e) { return null; }
  }
  function landTrain(slug, why) {
    window.ttHomeSlug = slug; window.ttHomeWhy = why; window.ttHomeHold = true;
    if (window.ttRideToSlug) window.ttRideToSlug(slug); // only moves the train when the homepage line is showing
  }
  function trainStart() {
    var home = signedInHomeTown();
    if (home) return landTrain(home, "Welcome home");
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem("tt-near") || "null"); } catch (e) {}
    if (cached) { if (cached.slug) landTrain(cached.slug, "The closest stop to you"); return; }
    fetch("/api/near", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (j) {
      try { sessionStorage.setItem("tt-near", JSON.stringify({ slug: j.slug || null })); } catch (e) {}
      if (j && j.slug && !signedInHomeTown()) landTrain(j.slug, "The closest stop to you");
    }).catch(function () {});
  }
  window.ttHomeTownChanged = function (slug) { try { sessionStorage.removeItem("tt-near"); } catch (e) {} if (slug) { window.ttHomeSlug = slug; window.ttHomeWhy = "Welcome home"; window.ttHomeHold = true; } };

  /* ---------- hook into the app ---------- */
  function onView() {
    try {
      var nb = $("#tt-notice"); if (nb) { try { if (localStorage.getItem("tt-notice-1")) nb.remove(); } catch (e) {} }
      var h = (location.hash || "").slice(1);
      if (h === "admin" || h.indexOf("admin/") === 0) return adminBlock();
      var t = currentTown(); if (!t) { homeBooksBlock(); return recentBlock(); }
      if (t.archive) clipBlock(t); else { rmLink(t); rmBlock(t); teamsBlock(t); bookBlock(t); }
    } catch (e) { if (window.console) console.error("towntales-extra", e); }
  }
  function boot() {
    try { wireIndexFilter(); } catch (e) {}
    $$("[data-tt-memform]").forEach(function (f) { try { wireMemForm(f); } catch (e) {} });
    $$("[data-tt-contact]").forEach(function (f) { try { wireContact(f); } catch (e) {} });
    $$("[data-tt-memphoto]").forEach(function (f) { try { wireMemPhoto(f); } catch (e) {} });
    $$("[data-tt-bookform]").forEach(function (f) { try { wireBookForm(f); } catch (e) {} });
    try { watchUploadRm(); } catch (e) {}
    $$("[data-tt-rmhist]").forEach(function (f) { try { wireRmHist(f); } catch (e) {} });
    $$("[data-tt-mapform]").forEach(function (f) { try { wireMapForm(f); } catch (e) {} });
    try { wireRmNames(); } catch (e) {}
    try { wireFoFind(); } catch (e) {}
    $$("[data-tt-honourform]").forEach(function (f) { try { wireHonourForm(f); } catch (e) {} });
    $$("[data-tt-videoform]").forEach(function (f) { try { wireVideoForm(f); } catch (e) {} });
    $$("[data-tt-treeform]").forEach(function (f) { try { wireTreeForm(f); } catch (e) {} });
    $$("[data-tt-edithonour]").forEach(function (b) { try { wireEditHonour(b); } catch (e) {} });
    $$("[data-tt-linkform]").forEach(function (f) { try { wireLinkForm(f); } catch (e) {} });
    $$("[data-tt-bookupload]").forEach(function (f) { try { wireBookUpload(f); } catch (e) {} });
    $$("[data-copy]").forEach(function (b) { b.addEventListener("click", function () { copyText(b.getAttribute("data-copy")); }); });
    // Memorial pages: "Copy address" next to the page link (for corrections).
    $$("[data-copy-url]").forEach(function (b) {
      if (b.getAttribute("data-wired")) return; b.setAttribute("data-wired", "1");
      b.addEventListener("click", function () {
        var t = b.getAttribute("data-copy-url"), m = b.closest(".rm-fix") && $(".rm-copied", b.closest(".rm-fix"));
        var done = function (ok) {
          b.textContent = ok ? "Copied!" : "Copy address";
          if (m) m.textContent = ok ? "Copied. Paste it into your message." : "Couldn't copy. Press and hold the address to copy it.";
          setTimeout(function () { b.textContent = "Copy address"; }, 2500);
        };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(fallback(t)); });
        else done(fallback(t));
      });
    });
    if (window.ttRideToSlug) { try { trainStart(); } catch (e) {} } // main app page only
    var v = $("#view");
    if (v && !$(".rm", v)) {
      new MutationObserver(function () { onView(); }).observe(v, { childList: true });
      onView();
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
