/* TownTales Community Books (Dec 4 2026): the /sell-your-book form, the town page block and #admin approval.
   Nothing here can break the app. */
(function () {
  "use strict";
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function H(type) { return { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": type }; }

  /* ---------- listing form ---------- */
  // Phone photos are large: resize to a JPEG before sending.
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok(b); else no(new Error("cover")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error("cover")); };
      img.src = url;
    });
  }
  function wire(f) {
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = function (n) { return String(f.elements[n].value || "").trim(); };
      var err = f.querySelector("[data-err]"), btn = f.querySelector('button[type="submit"]');
      var price = Number(v("price").replace(/[$,\s]/g, "")), file = f.elements.cover.files[0], rights = f.querySelector('input[name="rights"]:checked');
      err.textContent = "";
      if (!v("title") || !v("author") || !v("description")) return (err.textContent = "Please fill in the title, author and what is in the book.");
      if (!(price >= 1 && price <= 1000)) return (err.textContent = "Please enter a price between $1 and $1,000.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) return (err.textContent = "Please enter a working email address.");
      if (!rights) return (err.textContent = "Please tell us whether you may sell this book.");
      if (!f.elements.terms.checked) return (err.textContent = "Please tick the box to agree to the terms.");
      var town = "", typed = v("town");
      Array.prototype.forEach.call(document.querySelectorAll("#cb-towns option"), function (o) { if (o.value.toLowerCase() === typed.toLowerCase()) town = o.getAttribute("data-slug"); });
      var desc = v("description");
      if (typed && !town) desc = (desc + "\n\nAbout: " + typed).slice(0, 2000);
      btn.disabled = true; btn.textContent = "Sending…";
      (file ? shrink(file) : Promise.resolve(null)).then(function (blob) {
        return fetch(SB + "/rest/v1/rpc/submit_community_book", { method: "POST", headers: H("application/json"), body: JSON.stringify({
          p_town: town, p_title: v("title"), p_author: v("author"), p_description: desc, p_year: v("year"), p_price: Math.round(price * 100),
          p_email: v("email"), p_phone: v("phone"), p_rights: rights.value, p_terms: true, p_cover_ext: blob ? "jpg" : "" }) })
          .then(function (r) { if (!r.ok) throw new Error("send"); return r.json(); })
          .then(function (r) {
            if (!r.ok) throw Object.assign(new Error(r.error), { user: 1 });
            if (!blob) return true;
            return fetch(SB + "/storage/v1/object/community-covers-pending/" + r.cover_path, { method: "POST", headers: H("image/jpeg"), body: blob })
              .then(function (u) { return u.ok; }, function () { return false; });
          });
      }).then(function (coverOk) {
        f.hidden = true;
        document.querySelector("[data-done]").innerHTML = '<div class="rm-ok"><h3>Thank you! We have your listing.</h3><p>We will check it and email you before it goes on the site.</p>' +
          (coverOk ? "" : "<p><b>The cover photo did not go through.</b> Please email it to towntalesinfo@gmail.com.</p>") + "</div>";
        window.scrollTo(0, 0);
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = "Send my book listing";
        err.textContent = e.user ? e.message : e.message === "cover" ? "We couldn't read that picture. Try a JPG photo, or leave it off and email it to us." : "That didn't send. Please try again or email towntalesinfo@gmail.com.";
      });
    });
  }

  /* ---------- town page block (only when the town has books) ---------- */
  var cache = {};
  function townBlock(view) {
    var hook = view.querySelector("section.feature [data-act=settown][data-town]");
    if (!hook || view.querySelector(".tt-cbooks")) return;
    var slug = hook.getAttribute("data-town");
    var sec = document.createElement("section");
    sec.className = "wrap stack tt-cbooks"; sec.hidden = true; view.appendChild(sec);
    cache[slug] = cache[slug] || fetch(SB + "/rest/v1/community_books?select=title,author_name,price_cents&status=eq.published&town=eq." + encodeURIComponent(slug) + "&order=created_at.desc&limit=6", { headers: H("application/json") })
      .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    cache[slug].then(function (rows) {
      if (!rows.length) return;
      sec.innerHTML = "<h2>Books by local people</h2><ul>" + rows.map(function (b) { return "<li><b>" + esc(b.title) + "</b> by " + esc(b.author_name) + " · $" + (b.price_cents / 100).toFixed(2) + "</li>"; }).join("") +
        '</ul><div class="btns"><a class="btn" href="/community-books">See community books</a> <a class="btn alt" href="/sell-your-book">Sell yours</a></div>';
      sec.hidden = false;
    });
  }

  /* ---------- admin ---------- */
  function adminKey() { try { return sessionStorage.getItem("tt-admin") || localStorage.getItem("tt-admin-saved") || ""; } catch (e) { return ""; } }
  function api(action, body) {
    return fetch(SB + "/functions/v1/community-books/" + action, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": adminKey() }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Something went wrong"); return j; }); });
  }
  var STATUS = { pending: "Waiting for approval", published: "Showing on the site", hidden: "Hidden" };
  function card(b) {
    var c = b.contact || {};
    function field(k, label, v) { return '<div class="field"><label>' + label + '</label><input type="text" data-f="' + k + '" value="' + esc(v || "") + '"></div>'; }
    return '<div class="formbox stack" data-id="' + esc(b.id) + '"><p><b>' + esc(STATUS[b.status]) + "</b> · by " + esc(b.author_name) + ' · <a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a> " + esc(c.phone || "") + " · " + (c.rights === "author" ? "holds rights" : "has permission") + " · " + esc(String(b.created_at).slice(0, 10)) + "</p>" +
      (b.preview ? '<p><a href="' + esc(b.preview) + '" target="_blank" rel="noopener"><img src="' + esc(b.preview) + '" alt="Cover" style="max-height:160px"></a></p>' : '<p class="small muted">No cover.</p>') +
      field("title", "Title", b.title) + '<div class="field"><label>Description</label><textarea data-f="description" rows="4">' + esc(b.description) + "</textarea></div>" +
      field("price", "Price ($)", (b.price_cents / 100).toFixed(2)) + field("town", "Town address (blank = none)", b.town) + field("buy_url", "Stripe payment link (blank = order by email)", b.buy_url) + field("admin_note", "Your private note (orders, payouts)", c.admin_note) +
      '<div class="btns"><button type="button" class="btn sm" data-s="published">Publish / save as showing</button> <button type="button" class="btn sm alt" data-s="hidden">Hide</button> <button type="button" class="btn sm alt" data-trash="1">Trash</button></div><p class="small" data-msg role="status"></p></div>';
  }
  function adminBlock(view) {
    if (view.querySelector("#tt-cbooks-adm") || !view.querySelector("#adm-key")) return;
    var sec = document.createElement("section");
    sec.className = "wrap stack"; sec.id = "tt-cbooks-adm";
    sec.innerHTML = '<h2>Community books</h2><div class="btns"><button type="button" class="btn alt" data-load>Load community books</button></div><p data-note role="status"></p><div class="stack" data-out></div>';
    view.appendChild(sec);
    var out = sec.querySelector("[data-out]"), note = sec.querySelector("[data-note]");
    function show() {
      out.innerHTML = "<p>Loading…</p>";
      api("list").then(function (r) {
        var rank = { pending: 0, published: 1, hidden: 2 };
        var rows = r.books.slice().sort(function (a, b) { return rank[a.status] - rank[b.status]; });
        out.innerHTML = "<p><b>" + rows.filter(function (b) { return b.status === "pending"; }).length + " waiting for approval</b>, " + rows.length + " in total.</p>" + rows.map(card).join("");
      }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + ". Check the admin key above.</p></div>"; });
    }
    sec.addEventListener("click", function (e) {
      if (e.target.closest("[data-load]")) { note.textContent = ""; show(); return; }
      var t = e.target.closest("[data-trash]");
      if (t) {
        var tc = t.closest("[data-id]"), tt = (tc.querySelector('[data-f="title"]') || {}).value || "this listing";
        if (!window.confirm('Are you sure you want to trash "' + tt + '"? This deletes the listing for good and can\'t be undone.')) return;
        t.disabled = true;
        api("trash", { id: tc.getAttribute("data-id") }).then(function () { cache = {}; note.textContent = "Trashed."; show(); })
          .catch(function (er) { t.disabled = false; tc.querySelector("[data-msg]").textContent = er.message; });
        return;
      }
      var b = e.target.closest("[data-s]"); if (!b) return;
      var c = b.closest("[data-id]"), body = { id: c.getAttribute("data-id"), status: b.getAttribute("data-s") };
      Array.prototype.forEach.call(c.querySelectorAll("[data-f]"), function (i) { body[i.getAttribute("data-f")] = i.value; });
      b.disabled = true;
      api("save", body).then(function (r) { cache = {}; note.textContent = "Saved: " + STATUS[r.status] + ". " + (r.warning || ""); show(); })
        .catch(function (er) { b.disabled = false; c.querySelector("[data-msg]").textContent = er.message; });
    });
  }

  function decorate() {
    var view = document.getElementById("view"); if (!view) return;
    var h = location.hash || "";
    if (h === "#admin" || h.indexOf("#admin/") === 0) return adminBlock(view);
    townBlock(view);
  }
  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; try { decorate(); } catch (e) { if (window.console) console.error("towntales-community", e); } }, 30); }
  function boot() {
    var form = document.querySelector("[data-tt-sellbook]");
    if (form) return wire(form);
    var v = document.getElementById("view");
    if (v && window.MutationObserver) new MutationObserver(soon).observe(v, { childList: true, subtree: true });
    window.addEventListener("hashchange", soon);
    soon();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
