/* TownTales add-ons, Nov 26 2026. Loaded after the app on every app page. Nothing here can break the app:
   every step is wrapped, and the app never depends on it.
   1. Place markers: provincial/territorial capitals get a legislature-building marker, other cities a small
      city marker, towns keep the normal look. Driven by towns.place_kind (capital | city | town).
   2. Timeline: a year shows at most 5 entries; "More" opens the rest of that year, "Show less" closes it.
   3. "New" tag for a set number of days after something goes live (admin setting new_tag_days, counted
      from new_tag_since), and "Shared by a community member" where a public contribution isn't credited.
   4. Timeline entries that come from a newspaper clipping: "Read the full clipping" lands on the clipping
      itself (image + full transcription), shown on the entry's archive page. */
(function () {
  "use strict";
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU"; // public key; RLS limits it
  var CAP_PER_YEAR = 5;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $$(sel, r) { return Array.prototype.slice.call((r || document).querySelectorAll(sel)); }
  function getJSON(path, opt) {
    return fetch(SB + path, Object.assign({ headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" } }, opt || {}))
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  // The app runs in its own closure and hands its state out on window.TTapp (see fix-patches.json).
  function appState() { try { return window.TTapp ? window.TTapp.S : null; } catch (e) { return null; } }

  /* ---------- markers ---------- */
  // Original drawings in the site's line style (ink outline, heritage colours). Silhouettes so they read small.
  var CAP_SVG = '<svg class="tt-mk-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="#B4512C" stroke="#1E2930" stroke-width="1.5" stroke-linejoin="round">' +
    '<path d="M12 2v2.2"/><path d="M7.5 9.5a4.5 4.5 0 0 1 9 0z"/><rect x="9" y="9.5" width="6" height="1.8"/><path d="M3 12.5L12 11l9 1.5z"/></g>' +
    '<g fill="#FFFCF3" stroke="#1E2930" stroke-width="1.5"><rect x="4" y="12.5" width="16" height="7.5"/></g>' +
    '<path d="M7 13.5v5.5M10.3 13.5v5.5M13.7 13.5v5.5M17 13.5v5.5" stroke="#1E2930" stroke-width="1.4"/>' +
    '<rect x="2.5" y="20" width="19" height="2" fill="#1E2930"/></svg>';
  var CITY_SVG = '<svg class="tt-mk-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="#2B5C80" stroke="#1E2930" stroke-width="1.5" stroke-linejoin="round">' +
    '<rect x="3" y="11" width="6" height="10"/><rect x="9" y="5" width="6" height="16"/><rect x="15" y="9" width="6" height="12"/></g>' +
    '<path d="M11 8h2M11 11h2M11 14h2M5 14h2M17 12h2M17 15h2" stroke="#FFFCF3" stroke-width="1.3"/></svg>';
  var KIND_LABEL = { capital: "Provincial or territorial capital", city: "City" };
  function mark(kind) {
    if (kind !== "capital" && kind !== "city") return "";
    return '<span class="tt-mk tt-mk-' + kind + '" title="' + KIND_LABEL[kind] + '" role="img" aria-label="' + KIND_LABEL[kind] + '">' + (kind === "capital" ? CAP_SVG : CITY_SVG) + "</span>";
  }
  var KIND = {}; // slug -> capital | city (towns are absent)
  function kindOf(slug) {
    if (KIND[slug]) return KIND[slug];
    var st = appState(), t = st && st.towns && st.towns.find(function (x) { return x.slug === slug; });
    return t && t.place_kind && t.place_kind !== "town" ? t.place_kind : "";
  }
  function capProv(slug) {
    var st = appState(), t = st && st.towns && st.towns.find(function (x) { return x.slug === slug; });
    return t ? (/^(YT|NT|NU)$/.test(t.prov) ? "Territorial capital" : "Provincial capital") : "Capital";
  }

  function markPlaces(view) {
    // Homepage train line: station signs.
    var stops = null; try { stops = window.TTapp && window.TTapp.lineStops ? window.TTapp.lineStops() : null; } catch (e) { stops = null; }
    if (stops) $$("button.station[data-i]", view).forEach(function (b) {
      if (b.querySelector(".tt-mk")) return;
      var s = stops[+b.getAttribute("data-i")]; if (!s || s.ghost || !s.town) return;
      var k = kindOf(s.town.slug); if (!k) return;
      b.classList.add("tt-kind-" + k);
      var nb = b.querySelector(".nb"); if (nb) nb.insertAdjacentHTML("afterbegin", mark(k));
    });
    // Town cards (homepage, Towns page).
    $$('a.towncard[href^="#t-"]', view).forEach(function (a) {
      if (a.querySelector(".tt-mk")) return;
      var k = kindOf(a.getAttribute("href").slice(3).split("/")[0]); if (!k) return;
      a.classList.add("tt-kind-" + k);
      var b = a.querySelector("b"); if (b) b.insertAdjacentHTML("afterbegin", mark(k));
    });
    // Town search results (share form picker and similar).
    $$("button[data-slug]", view).forEach(function (btn) {
      if (btn.querySelector(".tt-mk")) return;
      var k = kindOf(btn.getAttribute("data-slug")); if (k) btn.insertAdjacentHTML("afterbegin", mark(k));
    });
    // Town page: the "Welcome to" sign and the heading.
    var feat = view.querySelector("section.feature"), hook = feat && feat.querySelector("[data-act=settown][data-town]");
    if (hook && !feat.querySelector(".tt-mk")) {
      var slug = hook.getAttribute("data-town"), k = kindOf(slug);
      if (k) {
        var board = feat.querySelector(".board b"); if (board) board.insertAdjacentHTML("beforebegin", mark(k));
        var h1 = feat.querySelector("h1");
        if (h1) h1.insertAdjacentHTML("afterend", '<p class="tt-mk-line">' + mark(k) + " " + (k === "capital" ? capProv(slug) : "City") + "</p>");
      }
    }
  }

  /* ---------- New / community tags ---------- */
  var NEW_DAYS = 30, NEW_SINCE = "2026-11-26";
  function isNew(created) {
    if (!created || !(NEW_DAYS > 0)) return false;
    var t = Date.parse(created); if (isNaN(t)) return false;
    var since = Date.parse(NEW_SINCE + "T00:00:00-06:00");
    return t >= (isNaN(since) ? 0 : since) && Date.now() - t < NEW_DAYS * 864e5;
  }
  var NEW_PILL = '<span class="pill tt-new">New</span>';
  var COMM_PILL = '<span class="pill tt-comm">Shared by a community member</span>';
  function itemById(id) { var st = appState(); return st && st.items ? st.items.find(function (i) { return i.id === id; }) : null; }

  /* ---------- timeline: 5 per year ---------- */
  var OPEN = {}; // "town|year" -> true when expanded
  function creditLine(i) { return "Photo: " + i.image_credit + (i.image_license ? " · " + i.image_license : ""); }
  function townSlug(view) { var h = view.querySelector("section.feature [data-act=settown][data-town]"); return h ? h.getAttribute("data-town") : ""; }

  function timeline(view) {
    var list = view.querySelector("#tl-list"); if (!list) return;
    var slug = townSlug(view);
    var ticks = $$("article.tick[data-year]", list);
    // Tags + clipping links on each card (once).
    ticks.forEach(function (t) {
      var ids = String(t.getAttribute("data-items") || "").split(",").filter(Boolean);
      var src = ids.map(itemById).filter(Boolean);
      if (!t.getAttribute("data-tag")) {
        t.setAttribute("data-tag", "1");
        var btns = t.querySelector("summary .btns"), pills = "";
        if (src.some(function (i) { return isNew(i.created_at); })) pills += NEW_PILL;
        if (src.some(function (i) { return i.origin === "community"; })) pills += COMM_PILL;
        if (pills && btns) btns.insertAdjacentHTML("afterbegin", pills);
      }
      // An approved found photo, with its credit underneath (Dec 28 2026).
      var pic = src.filter(function (i) { return i.image_url && i.image_credit; })[0], into = t.querySelector(".inner");
      if (pic && into && !into.querySelector(".tt-photo")) into.insertAdjacentHTML("afterbegin", '<figure class="tt-photo"><img src="' + esc(pic.image_url) + '" alt="' + esc(pic.title) + '" loading="lazy"><figcaption>' + esc(creditLine(pic)) + "</figcaption></figure>");
      var clip = src.map(function (i) { return CLIP_BY_ITEM[i.id]; }).filter(Boolean)[0];
      var rf = t.querySelector(".readfull a");
      if (clip && rf && !rf.getAttribute("data-clip")) { rf.textContent = "Read the full clipping →"; rf.setAttribute("data-clip", clip.id); }
      // A clipping's picture lives on the clipping, so its item can look "text only": still offer the link (not on its own page).
      var inner = t.querySelector(".inner"), selfPage = /^#?i-/.test(location.hash.replace(/^#/, ""));
      if (clip && !rf && !selfPage && inner && !inner.querySelector(".readfull")) {
        var p = document.createElement("p"); p.className = "readfull";
        p.innerHTML = '<a href="/#i-' + esc(src.filter(function (i) { return CLIP_BY_ITEM[i.id]; })[0].id) + '" data-clip="' + esc(clip.id) + '">Read the full clipping →</a>';
        var first = inner.querySelector("p"); if (first) first.insertAdjacentElement("afterend", p);
      }
    });
    // "Add to this" on every entry (Dec 7 2026).
    var end = list.querySelector("[data-act=settown][data-town]"), here = (end && end.getAttribute("data-town")) || slug;
    ticks.forEach(function (t) {
      var inner = t.querySelector(".inner"); if (!here || !inner || inner.querySelector(".tt-addto")) return;
      var p = document.createElement("p"); p.className = "tt-addto";
      p.innerHTML = '<b>Know more about this?</b> <a class="btn sm" href="#upload" data-town="' + esc(here) + '">Add to it</a>';
      inner.appendChild(p);
      var h = t.querySelector("h3"), w = t.querySelector(".stub span"), r = document.createElement("div"); r.className = "tt-r-row";
      var about = "Timeline: " + (w ? w.textContent.trim() + ", " : "") + (h ? h.textContent.trim() : "");
      r.innerHTML = '<button type="button" class="tt-r-link" data-tt-report="' + esc(about) + '" data-tt-town="' + esc(here) + '" data-tt-link="https://www.towntales.ca/' + esc(here) + '">Something wrong?</button>';
      inner.appendChild(r);
    });
    // Group by year within each decade section.
    var groups = {};
    ticks.forEach(function (t) {
      var key = (t.parentNode && (t.parentNode.id || "")) + "|" + t.getAttribute("data-year");
      (groups[key] = groups[key] || []).push(t);
    });
    Object.keys(groups).forEach(function (key) {
      var g = groups[key], year = key.split("|")[1], okey = slug + "|" + year;
      var last = g[g.length - 1], btn = last.nextElementSibling;
      if (!(btn && btn.classList.contains("tt-yr-more"))) btn = null;
      if (g.length <= CAP_PER_YEAR) { if (btn) btn.remove(); g.forEach(function (t) { t.hidden = false; }); return; }
      var open = !!OPEN[okey];
      g.forEach(function (t, n) { t.hidden = !open && n >= CAP_PER_YEAR; });
      if (!btn) {
        btn = document.createElement("button"); btn.type = "button"; btn.className = "btn sm alt tt-yr-more";
        btn.setAttribute("data-yr", okey); last.parentNode.insertBefore(btn, last.nextSibling);
      }
      var extra = g.length - CAP_PER_YEAR;
      var label = open ? "Show less (" + year + ")" : "More from " + year + " (" + extra + " more)";
      if (btn.textContent !== label) btn.textContent = label; // only when it changes (the observer watches the page)
      if (btn.getAttribute("aria-expanded") !== String(open)) btn.setAttribute("aria-expanded", String(open));
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".tt-yr-more"); if (!b) return;
    var k = b.getAttribute("data-yr"); OPEN[k] = !OPEN[k];
    var view = document.getElementById("view"); if (view) timeline(view);
    if (!OPEN[k]) { var y = k.split("|")[1], first = document.querySelector('#tl-list article.tick[data-year="' + y + '"]'); if (first && first.scrollIntoView) first.scrollIntoView({ block: "nearest" }); }
  });

  /* ---------- "Add to this": open the share form with the town and event filled in ---------- */
  var ADD = null;
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".tt-addto a"); if (!a) return;
    var tick = a.closest("article.tick"), h = tick.querySelector("h3"), when = tick.querySelector(".stub span");
    var label = when ? when.textContent.trim() : "";
    if (!/\b(1[6-9]\d\d|20\d\d)\b/.test(label)) label = tick.getAttribute("data-year") || label;
    ADD = { title: h ? h.textContent.trim() : "", when: label, at: Date.now() };
    try { prefill = { town: a.getAttribute("data-town"), kind: "story" }; } catch (err) {} // app.html's form prefill
  }, true);
  // Leaving the share page or pressing send ends it.
  window.addEventListener("hashchange", function () { if (location.hash !== "#upload") ADD = null; });
  document.addEventListener("submit", function () { ADD = null; }, true);
  // The share page can draw itself twice, so keep filling for a few seconds, never over something already typed.
  function addToFill(view) {
    if (!ADD) return;
    if (Date.now() - ADD.at > 8000) { ADD = null; return; }
    var f = view.querySelector('[data-form="upload"]'); if (!f || f.querySelector(".tt-adding")) return;
    var title = f.querySelector('[name="title1"]'), when = f.querySelector('[name="when1"]'), step = f.querySelector("#u-tpick");
    if (!title || !step) return;
    var a = ADD;
    if (!title.value) title.value = "More about: " + a.title;
    if (when && !when.value) when.value = a.when;
    var n = document.createElement("div"); n.className = "notice info tt-adding";
    n.innerHTML = "<b>You're adding to: " + esc(a.when + ", " + a.title) + "</b><p>Type what you know in the story box. Photos are welcome too. The town and date are already filled in.</p>";
    step.parentNode.insertBefore(n, step);
    var story = f.querySelector('input[name="kind1"][value="story"]');
    if (story) { story.checked = true; story.dispatchEvent(new Event("change", { bubbles: true })); }
    n.scrollIntoView({ block: "start" });
  }

  /* ---------- archive cards, item pages, clipping cards ---------- */
  function archive(view) {
    $$("#a-list a.acard[href^='#i-']", view).forEach(function (a) {
      if (a.getAttribute("data-tag")) return; a.setAttribute("data-tag", "1");
      var i = itemById(a.getAttribute("href").slice(3)); if (!i) return;
      var pills = (isNew(i.created_at) ? NEW_PILL : "") + (i.origin === "community" && !i.contributor ? COMM_PILL : "");
      var k = a.querySelector(".txt .k"); if (pills && k) k.insertAdjacentHTML("afterend", '<span class="tt-tags">' + pills + "</span>");
    });
    $$("#tt-cl-list .cl-card", view).forEach(function (c) {
      if (c.getAttribute("data-tag")) return; c.setAttribute("data-tag", "1");
      if (isNew(c.getAttribute("data-created"))) { var m = c.querySelector(".cl-meta"); if (m) m.insertAdjacentHTML("beforebegin", '<span class="tt-tags">' + NEW_PILL + "</span>"); }
    });
  }
  /* ---------- "Contact the person who shared this" (Dec 8 2026) ---------- */
  // Shows only when the sharer ticked the box. Their address is never sent to the browser: the message goes through the item-contact function.
  var CONTACT_URL = "https://zpqwrzsgpwwjrlbnfynn.supabase.co/functions/v1/item-contact";
  function contactBox(sec, i) {
    if (i.origin !== "community" || sec.querySelector(".tt-contact")) return;
    getJSON("/rest/v1/items?id=eq." + encodeURIComponent(i.id) + "&select=contact_ok").then(function (rows) {
      if (!rows || !rows[0] || rows[0].contact_ok !== true || sec.querySelector(".tt-contact")) return;
      var who = i.contributor ? esc(i.contributor) : "the person who shared this";
      var box = document.createElement("div"); box.className = "tt-contact";
      box.innerHTML = '<h2>Know this person or place?</h2><p>Related to someone here, or have more to add? Send ' + who + ' a message. TownTales passes it on by email. Your address is only shared if they reply.</p>' +
        '<div class="btns"><button type="button" class="btn" data-ttc="open">Contact ' + (i.contributor ? esc(String(i.contributor).split(/\s+/)[0]) : "them") + '</button></div>' +
        '<form class="tt-contact-form" hidden novalidate><div class="field"><label for="ttc-name">Your name</label><input id="ttc-name" name="name" autocomplete="name" maxlength="80"></div>' +
        '<div class="field"><label for="ttc-email">Your email</label><input id="ttc-email" name="email" type="email" autocomplete="email" maxlength="200"><span class="hint">Used only so they can reply to you.</span></div>' +
        '<div class="field"><label for="ttc-msg">Your message</label><textarea id="ttc-msg" name="message" rows="5" maxlength="1500" placeholder="For example: George Hartman was my grandfather too. I have more photos."></textarea></div>' +
        '<input type="text" name="hp_site" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
        '<p class="err" role="alert"></p><div class="btns"><button type="submit" class="btn">Send message</button></div></form><p class="tt-contact-ok" hidden role="status"></p>';
      var anchor = sec.querySelector(":scope > .btns"); anchor ? anchor.parentNode.insertBefore(box, anchor) : sec.appendChild(box);
      var opened = Date.now(), form = box.querySelector("form"), err = form.querySelector(".err");
      box.querySelector('[data-ttc="open"]').addEventListener("click", function () { form.hidden = false; opened = Date.now(); form.querySelector("input").focus(); });
      form.addEventListener("submit", function (ev) {
        ev.preventDefault(); err.textContent = "";
        var f = form.elements, name = f.name.value.trim(), email = f.email.value.trim(), msg = f.message.value.trim();
        if (name.length < 2) { err.textContent = "Please add your name."; return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "That email doesn't look right."; return; }
        if (msg.length < 5) { err.textContent = "Write a short message first."; return; }
        var go = form.querySelector('button[type="submit"]'); go.disabled = true; go.textContent = "Sending…";
        fetch(CONTACT_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: i.id, name: name, email: email, message: msg, hp: f.hp_site.value, secs: Math.round((Date.now() - opened) / 1000) }) })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "That didn't send. Please try again or email towntalesinfo@gmail.com."); }); })
          .then(function () { form.hidden = true; box.querySelector(".btns").hidden = true; var ok = box.querySelector(".tt-contact-ok"); ok.hidden = false; ok.textContent = "Sent. If they reply, it will come to " + email + "."; },
            function (e) { go.disabled = false; go.textContent = "Send message"; err.textContent = e.name === "TypeError" || e.name === "AbortError" ? "That didn't send. Please try again or email towntalesinfo@gmail.com." : e.message; });
      });
    }).catch(function () {});
  }
  // Dec 29 2026: a visitor's photo or document says whether it may be printed in the town's book.
  function printLine(sec, i) {
    var dl = sec.querySelector("dl.kv");
    if (!dl || i.origin !== "community" || !(i.kind === "photo" || i.kind === "document" || i.image_url) || dl.querySelector("[data-print]")) return;
    getJSON("/rest/v1/items?id=eq." + encodeURIComponent(i.id) + "&select=book_ok").then(function (rows) {
      if (!rows || !rows[0] || dl.querySelector("[data-print]")) return;
      dl.insertAdjacentHTML("beforeend", "<dt>Printing</dt><dd data-print>" + (rows[0].book_ok === true ? "Approved for the town's history book." :
        '<b>Not approved for printing.</b> You can see it here, but we can\'t print it in the town\'s history book unless we know we\'re allowed to. Is it yours? <a href="/contact">Let us know</a>.') + "</dd>");
    }).catch(function () {});
  }
  function itemPage(view) {
    var sec = view.querySelector("section.item"); if (!sec || sec.getAttribute("data-tag")) return;
    var m = /^#i-([0-9a-f-]{36})/.exec(location.hash); if (!m) return;
    sec.setAttribute("data-tag", "1");
    var i = itemById(m[1]); if (!i) return;
    var eb = sec.querySelector(".eyebrow");
    var pills = (isNew(i.created_at) ? NEW_PILL : "") + (i.origin === "community" && !i.contributor ? COMM_PILL : "");
    if (pills && eb) eb.insertAdjacentHTML("afterend", '<p class="tt-tags">' + pills + "</p>");
    printLine(sec, i);
    contactBox(sec, i);
    var ph = sec.querySelector(".photo");
    if (ph && i.image_credit) ph.insertAdjacentHTML("beforeend", '<p class="tt-photo-by">' + esc(creditLine(i)) + "</p>");
    loadClips(i.town).then(function () {
      var c = CLIP_BY_ITEM[i.id]; if (!c || sec.querySelector(".cl-on-item")) return;
      var full = window.ttClip && window.ttClip.full ? window.ttClip.full(c) : "";
      if (!full) return;
      var box = document.createElement("div"); box.className = "cl-on-item"; box.id = "clipping";
      var tw = null; try { tw = window.TTapp && window.TTapp.town ? window.TTapp.town(i.town) : null; } catch (e) {}
      box.innerHTML = '<p class="small"><b>From the newspaper clipping</b> in the ' + esc(tw && tw.name ? tw.name : i.town) + " archive:</p>" + full;
      var h1 = sec.querySelector("h1"); if (h1) h1.parentNode.insertBefore(box, h1.nextSibling);
      var ph = sec.querySelector(".photo"); if (ph) ph.hidden = true; // the clipping image is shown in full above
      if (/clipping/.test(location.search + location.hash) && box.scrollIntoView) box.scrollIntoView();
    });
  }

  /* ---------- clippings linked to timeline items ---------- */
  var CLIP_BY_ITEM = {}, CLIP_TOWNS = {};
  function loadClips(slug) {
    if (!slug) return Promise.resolve();
    if (CLIP_TOWNS[slug]) return CLIP_TOWNS[slug];
    CLIP_TOWNS[slug] = getJSON("/rest/v1/clippings?town=eq." + encodeURIComponent(slug) + "&item_id=not.is.null&select=id,item_id,image_url,paper_name,date_label,headline,submitter_name,description,transcription,transcription_status,created_at")
      .then(function (rows) {
        (rows || []).forEach(function (c) { CLIP_BY_ITEM[c.item_id] = c; if (window.ttClip && window.ttClip.cache) window.ttClip.cache[c.id] = c; });
        soon();
      });
    return CLIP_TOWNS[slug];
  }

  /* ---------- run ---------- */
  function decorate() {
    var view = document.getElementById("view"); if (!view) return;
    var slug = townSlug(view); if (slug && !CLIP_TOWNS[slug]) loadClips(slug);
    try { markPlaces(view); } catch (e) {}
    try { timeline(view); } catch (e) {}
    try { archive(view); } catch (e) {}
    try { itemPage(view); } catch (e) {}
    try { addToFill(view); } catch (e) {}
  }
  var queued = false;
  function soon() { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(function () { queued = false; try { decorate(); } catch (e) {} }); }

  var CSS =
    ".tt-mk{display:inline-flex;vertical-align:-0.12em;margin-right:.3em;line-height:0}" +
    ".tt-mk-svg{width:1em;height:1em;display:block}" +
    ".tt-mk-capital .tt-mk-svg{width:1.15em;height:1.15em}" +
    ".tt-mk-city .tt-mk-svg{width:.8em;height:.8em}" +
    ".station .nb .tt-mk{margin-right:.35em}" +
    ".towncard.tt-kind-capital::before{content:'CAPITAL';background:#B4512C}" +
    ".towncard.tt-kind-city::before{content:'CITY';background:#2B5C80}" +
    ".sign .board .tt-mk{display:block;margin:0 auto 4px;width:max-content}.sign .board .tt-mk-svg{width:30px;height:30px}.sign .board .tt-mk-city .tt-mk-svg{width:20px;height:20px}" +
    ".tt-mk-line{margin:-4px 0 0;font:700 .9rem/1.2 var(--hand,inherit);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2,#46525A)}" +
    ".pill.tt-new{background:#F6E7B8;color:#6E4C08;border-color:#D9B65A}" +
    ".pill.tt-comm{background:#E4EEE0;color:#2F4F2A;border-color:#9DB894}" +
    ".tt-tags{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}" +
    ".tt-yr-more{align-self:flex-start;margin:2px 0 6px}" +
    ".tick .readfull a{display:inline-block;border:2px solid var(--denim,#2B5C80);border-radius:2px;padding:6px 12px;text-decoration:none;background:#fff}" +
    ".tick .readfull a:hover{background:var(--denim,#2B5C80);color:#fff}" +
    ".tick .readfull{margin:4px 0 2px}" +
    ".tt-contact{margin:26px 0 8px;padding:16px;border:2px solid #2E251D;background:#FBF4E4}.tt-contact h2{margin:0 0 6px}.tt-contact-form{margin-top:14px}.tt-contact-ok{font-weight:bold;margin:10px 0 0}" +
    ".tt-addto{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:12px 0 2px}" +
    ".tick .inner .tt-addto a{color:#fff;text-decoration:none}";

  // Clicking a link inside an open card must never fold the card or hit another click handler; the browser still follows the link.
  document.addEventListener("click", function (e) { var a = e.target && e.target.closest && e.target.closest(".tick .inner a"); if (a) e.stopPropagation(); }, true);
  function boot() {
    try { var s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s); } catch (e) {}
    var ready = Promise.all([
      getJSON("/rest/v1/rpc/public_settings", { method: "POST", body: "{}" }).then(function (r) {
        if (r && typeof r.new_tag_days === "number") NEW_DAYS = r.new_tag_days;
        if (r && typeof r.new_tag_since === "string") NEW_SINCE = r.new_tag_since;
      }),
      getJSON("/rest/v1/towns?hidden=eq.false&place_kind=neq.town&select=slug,place_kind").then(function (rows) {
        (rows || []).forEach(function (t) { KIND[t.slug] = t.place_kind; });
      }),
    ]);
    soon();
    var v = document.getElementById("view");
    if (v && window.MutationObserver) new MutationObserver(soon).observe(v, { childList: true, subtree: true });
    window.addEventListener("hashchange", soon);
    if (v && window.MutationObserver) new MutationObserver(wireUploadLink).observe(v, { childList: true, subtree: true });
    ready.then(soon, soon);
  }

  /* ---------- 5: After an admin uploads on the share form, link straight to where it landed ----------
     Only when an admin key is saved in this browser. Finds the newest pending upload for that town and links
     to its review card (#admin/item-<id>), next to the existing "See <town>'s archive" link. */
  function adminKeyNow() { try { return sessionStorage.getItem("tt-admin") || localStorage.getItem("tt-admin-saved") || ""; } catch (e) { return ""; } }
  function wireUploadLink() {
    var done = document.getElementById("u-done");
    if (!done || done.getAttribute("data-tt-link") || !done.querySelector(".notice.ok")) return;
    var key = adminKeyNow(); if (!key) return;
    var a = done.querySelector('a[href^="#t-"][href$="/archive"]'); if (!a) return;
    done.setAttribute("data-tt-link", "1");
    var slug = a.getAttribute("href").replace(/^#t-/, "").replace(/\/archive$/, ""), tries = 0;
    function look() {
      tries++;
      fetch(SB + "/functions/v1/api/queue", { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": key, apikey: KEY }, body: "{}" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (r) {
          var rows = ((r && r.items) || []).filter(function (i) { return i.town === slug; });
          rows.sort(function (x, y) { return String(y.created_at || "").localeCompare(String(x.created_at || "")); });
          var it = rows[0];
          if (!it) { if (tries < 3) setTimeout(look, 1500); return; }
          var btns = done.querySelector(".btns"); if (!btns || btns.querySelector(".tt-adm-link")) return;
          var l = document.createElement("a"); l.className = "btn alt tt-adm-link"; l.href = "#admin/item-" + it.id;
          l.textContent = "Open it in admin to check it"; btns.appendChild(l);
        }).catch(function () { if (tries < 3) setTimeout(look, 1500); });
    }
    look();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
