/* Family history form (/family-history and family pages). Photos go to the public "uploads" bucket (JPEG only),
   each page becomes a pending item with a family name, and waits in the #admin review queue. */
(function () {
  "use strict";
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU"; // public key; row-level security limits what it can do
  var MAX = 12, opened = Date.now();
  var f = document.querySelector("[data-tt-famhistory]"); if (!f) return;
  var $ = function (s) { return f.querySelector(s); };
  var H = function (extra) { var h = { apikey: KEY, Authorization: "Bearer " + KEY }; for (var k in extra) h[k] = extra[k]; return h; };
  var val = function (n) { return String(f.elements[n].value || "").trim(); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  /* town search box */
  var q = $("#fh-town-q"), list = $(".fh-list"), chosen = $(".fh-chosen"), find = $(".fh-find"), timer, seq = 0;
  q.addEventListener("input", function () {
    clearTimeout(timer);
    var term = q.value.replace(/[*%_\\]/g, "").trim(), n = ++seq;
    if (term.length < 2) { list.hidden = true; return; }
    timer = setTimeout(function () {
      fetch(SB + "/rest/v1/towns?hidden=eq.false&name=ilike." + encodeURIComponent(term + "*") + "&select=slug,name,prov&order=name,slug&limit=12", { headers: H() })
        .then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (rows) {
          if (n !== seq) return;
          list.innerHTML = rows.length ? rows.map(function (t) { return '<li><button type="button" data-slug="' + esc(t.slug) + '">' + esc(t.name + ", " + t.prov) + "</button></li>"; }).join("") : '<li><button type="button" disabled>No town by that name yet</button></li>';
          list.hidden = false;
        }).catch(function () { list.innerHTML = '<li><button type="button" disabled>Couldn\'t search. Check your signal and type again.</button></li>'; list.hidden = false; });
    }, 250);
  });
  q.addEventListener("keydown", function (ev) { if (ev.key === "Enter") ev.preventDefault(); });
  list.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-slug]"); if (!b) return;
    f.elements.town.value = b.getAttribute("data-slug"); chosen.querySelector("b").textContent = b.textContent;
    chosen.hidden = false; find.hidden = true; list.hidden = true;
  });
  $("[data-fh-change]").addEventListener("click", function () { f.elements.town.value = ""; chosen.hidden = true; find.hidden = false; q.value = ""; q.focus(); });

  var fi = $("#fh-files"), count = $(".fh-count");
  fi.addEventListener("change", function () { var n = fi.files.length; count.textContent = n ? n + (n === 1 ? " photo chosen" : " photos chosen") : ""; });

  function toJpeg(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 2600 / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        var g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b && b.size <= 6 * 1048576 ? resolve(b) : reject(new Error("big")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("unreadable")); };
      img.src = url;
    });
  }
  function upload(blob) {
    var path = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
    return fetch(SB + "/storage/v1/object/uploads/" + path, { method: "POST", headers: H({ "Content-Type": "image/jpeg" }), body: blob })
      .then(function (r) { if (!r.ok) throw new Error("upload " + r.status); return SB + "/storage/v1/object/public/uploads/" + path; });
  }
  function newCode() {
    var a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", r = new Uint8Array(8); crypto.getRandomValues(r);
    return Array.prototype.map.call(r, function (x) { return a[x % a.length]; }).join("");
  }

  var code = "", urls = [], busy = false;
  fi.addEventListener("change", function () { urls = []; });
  f.addEventListener("submit", function (ev) {
    ev.preventDefault(); if (busy) return;
    if (f.elements.hp_site.value && Date.now() - opened < 3000) return;
    var err = $(".err"), btn = $('button[type="submit"]'), files = Array.prototype.slice.call(fi.files);
    var fam = val("family").replace(/\s+/g, " ").replace(/^the /i, "").replace(/ family$/i, "").trim();
    var text = val("text"), email = val("email");
    var fail = function (m) { err.textContent = m; err.scrollIntoView({ block: "center" }); };
    err.textContent = "";
    if (!val("town")) return fail("Please pick your town: type its name, then tap it in the list.");
    if (fam.length < 2) return fail("Please enter the family name.");
    if (!files.length && text.length < 20) return fail("Add photos of the pages, or type a few lines.");
    if (files.length > MAX) return fail("Please choose up to " + MAX + " photos at a time. You can send more after.");
    if (!val("name")) return fail("Please enter your name.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right. You can leave it blank.");
    if (!f.elements.rights.checked) return fail("Please tick the box to confirm it's OK to share.");
    busy = true; btn.disabled = true; code = code || newCode();
    var chain = Promise.resolve();
    files.forEach(function (file, i) {
      chain = chain.then(function () {
        if (urls[i]) return;
        btn.textContent = "Sending photo " + (i + 1) + " of " + files.length + "…";
        return toJpeg(file).then(upload).then(function (u) { urls[i] = u; }, function (e) { e.photo = i + 1; throw e; });
      });
    });
    chain.then(function () {
      btn.textContent = "Saving…";
      var base = "The " + fam + " family";
      var rows = (files.length ? urls.slice(0, files.length) : [""]).map(function (u, i) {
        return {
          town: val("town"), family: fam, kind: u ? "document" : "story",
          title: files.length > 1 ? base + ", page " + (i + 1) : base,
          body: i === 0 ? text : "", image_url: u, source: val("source"), contributor: val("name"), contact_email: email,
          source_type: "family", add_to_timeline: false, batch_code: code
        };
      });
      // One request, so either every page is saved or none is.
      return fetch(SB + "/rest/v1/items", { method: "POST", headers: H({ "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify(rows) })
        .then(function (r) { if (!r.ok) throw new Error("save " + r.status); });
    }).then(function () {
      var link = location.origin + "/" + val("town") + "/family-history/" + encodeURIComponent(fam);
      f.hidden = true;
      var d = document.querySelector(".fh-done");
      d.innerHTML = '<div class="notice ok"><h3>Got it. Thank you.</h3><p>We take a quick look, then it goes on the ' + esc(fam) + " family page. Your code is <b>" + code + '</b>: <a href="/#status-' + code + '">see where it stands</a>.</p>' +
        '<p>Send this link to your relatives so they can add what they know:<br><a href="' + esc(link) + '">' + esc(link) + "</a></p></div>";
      d.scrollIntoView({ block: "center" });
    }).catch(function (e) {
      busy = false; btn.disabled = false; btn.textContent = "Send it to TownTales";
      fail(e && e.photo ? "Photo " + e.photo + " didn't go through. Press Send to try again. If it keeps failing, that photo may be a type your browser can't open: take a screenshot of it and choose that instead." : "Couldn't send just now. Please check your signal and try again.");
    });
  });
})();
