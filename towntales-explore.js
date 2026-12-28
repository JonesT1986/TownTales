/* Town pages (Dec 8 2026): last-name search, "Do you remember?" questions and "Keep going" links. */
(function () {
  "use strict";
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co", KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU";
  var H = { apikey: KEY, Authorization: "Bearer " + KEY };
  var QUESTIONS = [
    "Who ran the general store?", "Where did people skate or play hockey?", "Which teacher do you still remember?", "What happened at the community hall?",
    "Where did the school kids hang out?", "Who delivered the mail?", "What was the busiest day of the year in town?", "Which business do you miss most?",
    "Do you remember a big fire, flood or blizzard?", "Who was known for helping everyone out?", "What was at the corner of Main Street?", "What did people do on a Saturday night?",
  ];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function get(path) { return fetch(SB + "/rest/v1/" + path, { headers: H }).then(function (r) { if (!r.ok) throw new Error("get"); return r.json(); }); }
  var enc = encodeURIComponent;

  function search(slug, name, out) {
    var q = name.replace(/[^A-Za-zÀ-ÿ' -]/g, "").trim().slice(0, 40);
    if (q.length < 2) { out.innerHTML = "<p>Type at least two letters of a last name.</p>"; return; }
    out.innerHTML = "<p>Looking…</p>";
    var star = '"*' + q + '*"';
    Promise.all([
      get("memorials?town=eq." + enc(slug) + "&status=eq.published&or=" + enc("(name.ilike." + star + ",maiden_name.ilike." + star + ")") + "&select=id,name,maiden_name,birth_date_label,death_date_label&order=name&limit=200"),
      get("items?town=eq." + enc(slug) + "&status=eq.published&or=" + enc("(title.ilike." + star + ",body.ilike." + star + ",contributor.ilike." + star + ")") + "&select=id,kind,title,body,contributor,date_label&limit=200"),
    ]).then(function (r) {
      // Whole words only, so "Lee" doesn't bring up "Leeson".
      var word = new RegExp("(^|[^A-Za-zÀ-ÿ])" + q + "($|[^A-Za-zÀ-ÿ]|s\\b)", "i");
      var people = r[0].filter(function (m) { return word.test(m.name || "") || word.test(m.maiden_name || ""); });
      var items = r[1].filter(function (i) { return word.test((i.title || "") + " " + (i.body || "") + " " + (i.contributor || "")); });
      if (!people.length && !items.length) {
        out.innerHTML = "<p>Nothing for <b>" + esc(q) + '</b> here yet. <a href="#door-' + esc(slug) + '">Share a photo or story</a> or <a href="/' + esc(slug) + '/remembrance/add">add a family member</a>.</p>'; return;
      }
      var list = function (title, rows) {
        if (!rows.length) return "";
        return "<h3>" + title + " (" + rows.length + ')</h3><ul class="tx-list">' + rows.slice(0, 8).join("") + "</ul>" +
          (rows.length > 8 ? '<details><summary>Show ' + (rows.length - 8) + ' more</summary><ul class="tx-list">' + rows.slice(8).join("") + "</ul></details>" : "");
      };
      out.innerHTML = list("Remembered here", people.map(function (m) {
        var d = [m.birth_date_label, m.death_date_label].filter(Boolean).join(" – ");
        return '<li><a href="/' + esc(slug) + "/remembrance/" + enc(m.id) + '">' + esc(m.name) + "</a>" + (d ? " <span>" + esc(d) + "</span>" : "") + ' <a class="tx-add" href="#fam-new~' + esc(slug) + "~" + enc(m.id) + '">Add to my tree</a></li>';
      })) + (people.length ? '<p><b>Is this your family?</b> Start a tree with them. It\'s free, and you don\'t need an account to begin.</p>' : "") + list("Photos and stories", items.map(function (i) {
        return '<li><a href="/' + esc(slug) + "#i-" + esc(i.id) + '">' + esc(i.title || i.kind) + "</a>" + (i.date_label ? " <span>" + esc(i.date_label) + "</span>" : "") + "</li>";
      }));
    }).catch(function () { out.innerHTML = "<p>Couldn't search just now. Please try again.</p>"; });
  }

  function searchBox(slug, name) {
    var s = document.createElement("section"); s.className = "wrap tx tx-search";
    s.innerHTML = '<form class="formbox" novalidate><h2>Is your family from ' + esc(name) + '?</h2><label for="tx-q">Search your last name to find people and stories</label><div class="tx-row"><input type="text" id="tx-q" autocomplete="family-name" placeholder="Last name"><button class="btn" type="submit">Search</button></div><div class="tx-out" role="status"></div><div class="btns" style="margin-top:12px"><a class="btn alt" href="#fam-new~' + esc(slug) + '">Start your family tree</a><a class="btn alt" href="/' + esc(slug) + '/family-history">Family histories</a></div></form>';
    s.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); search(slug, s.querySelector("input").value, s.querySelector(".tx-out")); });
    return s;
  }

  function askBox(slug) {
    var at = Math.floor(Math.random() * QUESTIONS.length);
    var s = document.createElement("section"); s.className = "wrap tx tx-ask";
    s.innerHTML = '<form class="formbox" novalidate><p class="eyebrow">Do you remember?</p><h2 class="tx-question"></h2><p><button type="button" class="btn sm alt tx-next">Ask me another</button></p>' +
      '<div class="field"><label for="tx-a">Your memory</label><textarea id="tx-a" name="body" maxlength="4000" rows="3"></textarea></div><div class="tx-more" hidden>' +
      '<div class="field"><label for="tx-n">Your name</label><input type="text" id="tx-n" name="name" maxlength="120" autocomplete="name"><span class="hint">Shown as "Shared by". Leave blank to stay anonymous.</span></div>' +
      '<div class="field"><label for="tx-e">Your email</label><input type="email" id="tx-e" name="email" autocomplete="email"><span class="hint">So we can send your receipt. Never shown.</span></div>' +
      '<label class="check"><input type="checkbox" name="mkt"> <span>Email me about my town\'s book and new TownTales products.</span></label>' +
      '<label class="check"><input type="checkbox" name="rights"> <span><b>Tick this box:</b> it\'s OK for TownTales to show this on the town\'s page.</span></label></div>' +
      '<input type="text" name="hp_site" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
      '<p class="err" role="alert"></p><button class="btn" type="submit">Send my memory</button></form>';
    var opened = Date.now(), f = s.querySelector("form"), h = s.querySelector(".tx-question"), more = s.querySelector(".tx-more"), err = s.querySelector(".err");
    var show = function () { h.textContent = QUESTIONS[at]; };
    show();
    s.querySelector(".tx-next").addEventListener("click", function () { at = (at + 1) % QUESTIONS.length; show(); });
    f.elements.body.addEventListener("focus", function () { more.hidden = false; });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault(); err.textContent = "";
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      more.hidden = false;
      if (v("hp_site") && Date.now() - opened < 3000) return; // browsers autofill hidden boxes: only an instant send is a bot
      if (v("body").length < 10) return (err.textContent = "Tell us a little more.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) return (err.textContent = "Please add your email so we can send your receipt. It's never shown.");
      if (!f.elements.rights.checked) return (err.textContent = "Please tick the box so we can show it.");
      var btn = f.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "Sending…";
      var row = { town: slug, kind: "story", title: QUESTIONS[at], body: v("body"), year: null, date_label: "", image_url: "", source: "", source_url: "", contributor: v("name"), contact_email: v("email"), source_type: "other", add_to_timeline: false };
      fetch(SB + "/rest/v1/items", { method: "POST", headers: Object.assign({ "Content-Type": "application/json", Prefer: "return=minimal" }, H), body: JSON.stringify(row) })
        .then(function (r) {
          if (!r.ok) throw new Error("save");
          if (window.ttConsent) window.ttConsent(f, "memory question", slug);
          f.elements.body.value = ""; at = (at + 1) % QUESTIONS.length; show();
          err.textContent = ""; btn.disabled = false; btn.textContent = "Send my memory";
          if (!f.querySelector(".tx-thanks")) btn.insertAdjacentHTML("afterend", '<p class="tx-thanks" role="status"><b>Thank you.</b> We\'ll look it over, then it goes on the page. Here\'s another question if you have time.</p>');
        })
        .catch(function () { err.textContent = "That didn't send. Please try again or email towntalesinfo@gmail.com."; btn.disabled = false; btn.textContent = "Send my memory"; });
    });
    return s;
  }

  // "Have an old photo?" (Dec 28 2026): one button, straight to the photo form with this town and "A photo" already picked.
  function photoBox(slug, name, small) {
    var s = document.createElement("section"); s.className = "wrap tt-ask" + (small ? " tt-ask-sm" : "");
    s.innerHTML = '<div class="tt-ask-in"><div><h2>' + (small ? "Got a photo of " + esc(name) + " at home?" : "Have an old photo of " + esc(name) + "? Add it here") + "</h2>" +
      (small ? "<p>A phone picture of it works fine.</p>" : '<p>Take a picture of it with your phone. No account needed.</p><p data-tt-mainst hidden><b>We\'re looking for an old Main Street photo of ' + esc(name) + " for its history book.</b></p>") +
      '</div><a class="btn" href="#upload" data-act="door" data-kind="photo" data-town="' + esc(slug) + '">Add a photo</a></div>';
    return s;
  }
  // Called here and by the book goal box (towntales-extra.js), whichever is ready last. ttNoMain[slug] = this town has no Main Street photo.
  window.ttMainStreet = function () {
    var a = document.querySelector(".tt-ask:not(.tt-ask-sm) a[data-town]"), p = a && document.querySelector("[data-tt-mainst]");
    if (p) p.hidden = !(window.ttNoMain && window.ttNoMain[a.getAttribute("data-town")]);
  };

  function keepGoing(slug) {
    var s = document.createElement("section"), b = "/" + esc(slug); s.className = "wrap tx tx-next-up";
    s.innerHTML = '<h2>Keep going</h2><div class="btns"><a class="btn alt" href="' + b + '/remembrance">Cemetery &amp; Remembrance</a><a class="btn alt" href="' + b + '/family-history">Family histories</a><a class="btn alt" href="' + b + '/book">The town book</a></div>';
    return s;
  }

  function place() {
    var view = document.getElementById("view"); if (!view || view.querySelector(".tx-search")) return;
    var door = view.querySelector('section.feature a[href^="#door-"]'), history = view.querySelector("section#history");
    if (!door || !history) return;
    var slug = door.getAttribute("href").slice(6);
    var h1 = view.querySelector("h1"), name = h1 ? h1.textContent.split(",")[0].trim() : "this town";
    var top = door.closest("section"), goal = view.querySelector("#tt-goal");
    top.parentNode.insertBefore(searchBox(slug, name), goal || top.nextSibling); // family first, right under the town's name
    top.parentNode.insertBefore(photoBox(slug, name), view.querySelector(".tx-search").nextSibling);
    window.ttMainStreet();
    var ask = askBox(slug), again = photoBox(slug, name, true);
    history.parentNode.insertBefore(again, history.nextSibling);
    again.parentNode.insertBefore(ask, again.nextSibling);
    ask.parentNode.insertBefore(keepGoing(slug), ask.nextSibling);
  }

  var css = document.createElement("style");
  css.textContent = ".tx{margin-top:18px;margin-bottom:18px}.tx-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.tx-row input{flex:1 1 200px}.tx-list{padding-left:18px;line-height:1.9}.tx-list span{opacity:.7;font-size:.92em}.tx-add{white-space:nowrap;font-size:.92em;font-weight:700;margin-left:6px}.tx-search h2{margin:0 0 8px}";
  document.head.appendChild(css);
  var view = document.getElementById("view");
  if (view && window.MutationObserver) new MutationObserver(place).observe(view, { childList: true, subtree: true });
  place();
})();
