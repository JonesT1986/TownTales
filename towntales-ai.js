/* AI reader panel on #admin (Nov 27 2026). Talks to the ai-reader edge function with the admin key.
   - What the AI has read (photos, clippings, gravestones, book pages), spend this month, retry failed.
   - Whole-book uploads: download all the pages' text in one file.
   - Book update drafts: read, edit, Approve (revision +1) or Reject.
   - (Dec 10 2026) AI models: pick the OpenRouter model for each job, keep a short list, find models with prices, test one. */
(function () {
  "use strict";
  function key() { try { return sessionStorage.getItem("tt-admin") || localStorage.getItem("tt-admin-saved") || ""; } catch (e) { return ""; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function call(action, payload) {
    var body = { action: action }; for (var k in payload || {}) body[k] = payload[k];
    return fetch(base() + "/functions/v1/ai-reader", { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": key() }, body: JSON.stringify(body) })
      .then(function (r) {
        if (r.status === 404) throw new Error("The AI reader isn't set up yet. It needs its Supabase function deployed and the OpenRouter key added.");
        if (r.status === 401 || r.status === 403) throw new Error("The admin key was not accepted");
        return r.json().then(function (j) { if (!r.ok || j.error) throw new Error(j.error || "Request failed"); return j; });
      }, function () { throw new Error("The AI reader isn't set up yet. It needs its Supabase function deployed and the OpenRouter key added."); });
  }
  var BASE = "";
  function base() { return BASE; }
  var KIND = { photo: "Shared photos", clipping: "Newspaper clippings", memorial_photo: "Gravestone photos", book_page: "Book pages" };
  var STATUS = { queued: "waiting", running: "reading now", done: "read", failed: "failed", skipped: "can't read" };

  function mount() {
    var grp = document.querySelector("#tt-adm .tt-qgroups");
    if (!grp || document.getElementById("tt-ai-grp")) return;
    var d = document.createElement("div"); d.className = "tt-qg"; d.id = "tt-ai-grp";
    d.innerHTML = '<h3>AI reader</h3><p class="small muted">Reads photos, clippings, gravestones and book pages, translates other languages into English, and drafts book updates for you to approve.</p>' +
      '<div class="btns"><button class="btn sm" data-ai="drafts">Book update drafts</button><button class="btn sm alt" data-ai="status">What the AI read</button><button class="btn sm alt" data-ai="models">AI models</button></div>';
    grp.appendChild(d);
    inlinePick(d);
    var out = document.createElement("div"); out.id = "tt-ai-out"; out.className = "stack";
    grp.parentNode.insertBefore(out, grp.nextSibling);
    document.getElementById("tt-adm").addEventListener("click", onClick);
  }

  function onClick(e) {
    var b = e.target.closest("[data-ai]"); if (!b) return;
    if (b.tagName === "A") e.preventDefault();
    var a = b.getAttribute("data-ai"), out = document.getElementById("tt-ai-out");
    if (a === "status") return status(out);
    if (a === "list") return list(out, b.getAttribute("data-kind"), b.getAttribute("data-status"));
    if (a === "retry-all") return act(b, call("retry", { all: true }), function (r) { b.textContent = r.queued + " queued again"; });
    if (a === "retry") return act(b, call("read-now", { id: b.getAttribute("data-id") }), function (r) { b.textContent = r.ok ? "Read ✓" : "Failed: " + (r.error || ""); });
    if (a === "book-text") return bookText(b);
    if (a === "drafts") return drafts(out);
    if (a === "draft-now") { var slug = window.prompt("Town address to check now (e.g. wapella-sk), or leave empty for every book:", ""); if (slug === null) return; return act(b, call("draft-now", { slug: slug.trim() }), function (r) { b.disabled = false; window.alert((r.books || []).map(function (x) { return x.slug + ": " + (x.error || x.skipped || (x.entries + " new entries drafted")); }).join("\n") || (r.paused || "Done")); drafts(out); }); }
    if (a === "approve" || a === "reject") {
      var card = b.closest("[data-draft]"), id = card.getAttribute("data-draft");
      if (a === "approve" && !window.confirm("Approve this draft? The book's revision number goes up by one.")) return;
      var ta = card.querySelector("textarea"), note = (card.querySelector("[data-note]") || {}).value || "";
      return act(b, call(a === "approve" ? "draft-approve" : "draft-reject", { id: id, draft: ta ? ta.value : undefined, note: note }), function (r) {
        card.querySelector(".tt-msg").textContent = r.status === "approved" ? "Approved. The book is now revision " + r.revision + ". Use this text in the rebuild." : "Rejected. These entries won't be drafted again.";
        card.querySelector(".tt-msg").className = "tt-msg ok";
        card.querySelectorAll("button[data-ai=approve],button[data-ai=reject]").forEach(function (x) { x.remove(); });
      });
    }
    if (a === "models") return models(out);
    if (a === "m-save") return mSave(b);
    if (a === "m-reset") { var r0 = b.closest("[data-job]"); r0.querySelector("select").value = ""; return mSave(b, true); }
    if (a === "m-test") return mTest(b);
    if (a === "m-find") return mFind(b);
    if (a === "m-add") return mList(b, b.getAttribute("data-id"), true);
    if (a === "m-del") return mList(b, b.getAttribute("data-id"), false);
    if (a === "copy") { var t = b.closest("[data-draft]").querySelector("textarea"); t.select(); try { navigator.clipboard.writeText(t.value); } catch (er) { document.execCommand("copy"); } b.textContent = "Copied"; }
  }
  function act(b, p, ok) { b.disabled = true; return p.then(ok, function (e) { b.disabled = false; window.alert(e.message); }); }

  function status(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    call("status").then(function (r) {
      var rows = Object.keys(KIND).map(function (k) {
        var c = r.counts[k] || {}, n = 0; for (var s in c) n += c[s];
        return "<tr><td>" + KIND[k] + "</td>" + ["done", "queued", "failed", "skipped"].map(function (s) {
          return "<td>" + (c[s] ? '<a href="#" data-ai="list" data-kind="' + k + '" data-status="' + s + '">' + c[s] + "</a>" : "0") + "</td>";
        }).join("") + "<td>" + (n ? '<a href="#" data-ai="list" data-kind="' + k + '">all</a>' : "") + "</td></tr>";
      }).join("");
      out.innerHTML = "<h3>What the AI has read</h3>" +
        (r.key ? "" : '<div class="notice warn"><p><b>Not switched on yet:</b> add the OPENROUTER_API_KEY secret in Supabase (Edge Functions → Secrets). Pictures are queued and will be read once it\'s there.</p></div>') +
        '<p class="small muted">Spent this month: <b>$' + Number(r.spent || 0).toFixed(2) + "</b> of the $" + r.cap + " monthly limit · reading with " + esc(r.read_model) + " · drafting with " + esc(r.text_model) + "</p>" +
        '<div class="tt-ct"><table><thead><tr><th></th><th>Read</th><th>Waiting</th><th>Failed</th><th>Can\'t read</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        '<div class="btns"><button class="btn sm alt" data-ai="retry-all">Try the failed ones again</button></div><div id="tt-ai-list" class="stack"></div>';
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + "</p></div>"; });
  }
  function list(out, kind, st) {
    var box = document.getElementById("tt-ai-list") || out;
    box.innerHTML = '<p class="muted">Loading…</p>';
    call("list", { kind: kind, status: st || "" }).then(function (r) {
      var uploads = {};
      box.innerHTML = "<h3>" + esc(KIND[kind] || "") + (st ? " · " + esc(STATUS[st] || st) : "") + " (latest 60)</h3>" + (r.rows.length ? r.rows.map(function (x) {
        if (x.kind === "book_page") { var u = String(x.ref_id).split("/")[0]; if (uploads[u]) return ""; uploads[u] = 1; return '<div class="qitem"><p><b>' + esc(x.town) + '</b> · book upload ' + esc(u.slice(0, 8)) + '</p><button class="btn sm" data-ai="book-text" data-upload="' + esc(u) + '">Download all the pages\' text</button></div>'; }
        var names = x.fields && x.fields.names && x.fields.names.length ? "<p><b>Names:</b> " + x.fields.names.map(function (n) { return esc(n.name) + (n.born || n.died ? " (" + esc(n.born) + " – " + esc(n.died) + ")" : ""); }).join("; ") + "</p>" : "";
        return '<details class="qitem"><summary><b>' + esc(x.town || "") + "</b> · " + esc(STATUS[x.status] || x.status) + (x.lang ? " · " + esc(x.lang) : "") + (x.applied ? " · added to the entry" : "") + " · " + esc(String(x.created_at).slice(0, 10)) + "</summary>" +
          (x.error ? '<p class="tt-msg err">' + esc(x.error) + "</p>" : "") +
          (x.description_en ? "<p><b>Shows:</b> " + esc(x.description_en) + "</p>" : "") + names +
          (x.text_original ? '<p><b>Writing:</b></p><pre class="tt-ai-pre">' + esc(x.text_original) + "</pre>" : "") +
          (x.text_en && x.lang !== "en" ? '<p><b>English:</b></p><pre class="tt-ai-pre">' + esc(x.text_en) + "</pre>" : "") +
          (x.text_fr && x.lang !== "fr" ? '<p><b>Français :</b></p><pre class="tt-ai-pre">' + esc(x.text_fr) + "</pre>" : "") +
          (x.status !== "done" ? '<button class="btn sm alt" data-ai="retry" data-id="' + esc(x.id) + '">Read it now</button>' : "") + "</details>";
      }).join("") : '<div class="empty">Nothing here.</div>');
    }).catch(function (e) { box.innerHTML = '<p class="tt-msg err">' + esc(e.message) + "</p>"; });
  }
  function bookText(b) {
    act(b, call("book-text", { upload: b.getAttribute("data-upload") }), function (r) {
      b.disabled = false; b.textContent = "Downloaded (" + r.done + " of " + r.pages + " pages read)";
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([r.text], { type: "text/plain;charset=utf-8" }));
      a.download = "book-" + b.getAttribute("data-upload").slice(0, 8) + ".txt"; document.body.appendChild(a); a.click(); a.remove();
    });
  }
  function drafts(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    call("draft-list").then(function (r) {
      var ds = r.drafts || [];
      out.innerHTML = "<h3>Book update drafts</h3>" +
        '<p class="small muted">Every morning the AI checks each finished book for history added since its last revision and drafts the new paragraphs, following the TownTales book rules. Read it, fix anything, then Approve: the revision number goes up and this text goes into the rebuilt book. Nothing changes in a book until you approve.</p>' +
        '<div class="btns"><button class="btn sm alt" data-ai="draft-now">Check for new history now</button></div>' +
        (ds.length ? ds.map(function (d) {
          var pend = d.status === "pending";
          return '<div class="qitem" data-draft="' + esc(d.id) + '"><p><b>' + esc(d.town) + "</b> · for revision " + (Number(d.base_revision) + 1) + " · " + esc((d.item_ids || []).length) + " new entries · " + esc(String(d.created_at).slice(0, 10)) + " · <b>" + esc(d.status) + "</b></p>" +
            "<p>" + esc(d.summary || "") + "</p>" +
            '<textarea rows="' + (pend ? 14 : 6) + '" style="width:100%;font:15px/1.5 Georgia,serif"' + (pend ? "" : " readonly") + ">" + esc(d.draft) + "</textarea>" +
            (pend ? '<div class="field"><label>Note (optional)</label><input type="text" data-note></div><div class="btns"><button class="btn sm" data-ai="approve">Approve (revision +1)</button><button class="btn sm alt" data-ai="reject">Reject</button><button class="btn sm alt" data-ai="copy">Copy text</button></div>' : '<div class="btns"><button class="btn sm alt" data-ai="copy">Copy text</button></div>') +
            '<p class="tt-msg"></p></div>';
        }).join("") : '<div class="empty">No drafts yet. They appear the morning after new history is added to a town that has a finished book.</div>');
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + "</p></div>"; });
  }

  // ---------------------------------------------------------------- AI models (Dec 10 2026)
  var M = { shortlist: [], cat: null };
  function money(n) { n = Number(n || 0); return "$" + (n < 0.1 && n > 0 ? n.toFixed(3) : n.toFixed(2)); }
  function optLabel(m) { var c = M.cat && M.cat[m]; return esc(m) + (c ? " \u00b7 " + money(c.in) + " / " + money(c.out) : ""); }
  function opts(cur, def, needsImage) {
    var list = M.shortlist.slice(); if (cur && list.indexOf(cur) < 0) list.unshift(cur);
    var html = '<option value="">Default (' + esc(def) + ")</option>";
    html += (M.cat ? '<optgroup label="My list">' : "") + list.map(function (m) {
      return '<option value="' + esc(m) + '"' + (m === cur ? " selected" : "") + ">" + optLabel(m) + "</option>";
    }).join("") + (M.cat ? "</optgroup>" : "");
    if (M.cat) {
      var rest = Object.keys(M.cat).filter(function (k) { return list.indexOf(k) < 0 && (!needsImage || M.cat[k].image); }).sort();
      html += '<optgroup label="All OpenRouter models' + (needsImage ? " that can see pictures" : "") + " (" + rest.length + ')">' + rest.map(function (m) {
        return '<option value="' + esc(m) + '">' + optLabel(m) + "</option>";
      }).join("") + "</optgroup>";
    }
    return html;
  }
  function loadCat() {
    if (M.cat) return Promise.resolve();
    return call("models-catalog").then(function (r) { M.cat = {}; (r.models || []).forEach(function (m) { M.cat[m.id] = m; }); }, function () { /* dropdown falls back to My list */ });
  }
  function models(out) {
    out.innerHTML = '<p class="muted">Loading…</p>';
    Promise.all([call("models-get"), loadCat()]).then(function (rr) {
      var r = rr[0];
      M.shortlist = r.shortlist || []; M.jobs = r.jobs;
      var by = r.spent_by_model || {}, used = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
      out.innerHTML = "<h3>AI models</h3>" +
        (r.ready ? "" : '<div class="notice warn"><p><b>Not set up yet:</b> run <code>db/2026-12-10-ai-models.sql</code> in Supabase so your choices can be saved.</p></div>') +
        (r.key ? "" : '<div class="notice warn"><p><b>Not switched on yet:</b> add the OPENROUTER_API_KEY secret in Supabase. You can still pick models now.</p></div>') +
        '<p class="small muted">Pick the OpenRouter model for each job. Prices are US dollars per million tokens in / out. A change is used from the next picture or draft, no redeploy. Spent this month: <b>' + money(r.spent) + "</b> of the $" + r.cap + " limit (tests count too).</p>" +
        r.jobs.map(function (j) {
          return '<div class="qitem" data-job="' + esc(j.job) + '"><p><b>' + esc(j.label) + "</b>" + (j.needs_image ? ' <span class="small muted">(needs a model that can see pictures)</span>' : "") + "</p>" +
            '<div class="field"><select style="max-width:100%">' + opts(j.picked ? j.model : "", j.default, j.needs_image) + "</select></div>" +
            '<div class="field"><input type="text" style="width:100%" placeholder="Or type any OpenRouter model name, e.g. google/gemini-3.8-flash" data-other></div>' +
            (j.needs_image ? '<div class="field"><input type="url" style="width:100%" placeholder="Picture link to test with (optional; leave empty to use the latest one on the site)" data-img></div>' : "") +
            '<div class="btns"><button class="btn sm" data-ai="m-save">Save</button><button class="btn sm alt" data-ai="m-test">Test</button>' + (j.picked ? '<button class="btn sm alt" data-ai="m-reset">Back to default</button>' : "") + "</div>" +
            '<p class="tt-msg"></p><div data-result></div></div>';
        }).join("") +
        "<h3>My model list</h3><p class=\"small muted\">These show first in the dropdowns above. Every other OpenRouter model is listed below them in each dropdown.</p><div class=\"btns\" id=\"tt-ai-sl\">" +
        M.shortlist.map(function (m) { return '<button class="btn sm alt" data-ai="m-del" data-id="' + esc(m) + '" title="Remove from my list">' + esc(m) + " ✕</button>"; }).join("") + "</div>" +
        '<div class="field"><input type="search" style="width:100%" placeholder="Search OpenRouter models (gemini, claude, gpt, llama…)" id="tt-ai-q"></div><div class="btns"><button class="btn sm" data-ai="m-find">Find models</button></div><div id="tt-ai-cat" class="stack"></div>' +
        (used.length ? "<h3>Spent this month by model</h3><table><tbody>" + used.map(function (m) { return "<tr><td>" + esc(m) + "</td><td>" + money(by[m]) + "</td></tr>"; }).join("") + "</tbody></table>" : "") +
        '<p class="small muted">Writing timelines and the town history book still use Claude Sonnet 5.5 through your Anthropic key. They can be moved to this list later.</p>';
    }).catch(function (e) { out.innerHTML = '<div class="notice warn"><p>' + esc(e.message) + "</p></div>"; });
  }

  // Which AI, right in the AI reader box (Dec 11 2026): one dropdown for reading pictures, one for writing drafts. Saves when changed.
  var PIC = ["photo", "clipping", "memorial_photo", "book_page"];
  function inlinePick(d) {
    var box = document.createElement("div"); box.className = "stack"; box.innerHTML = '<p class="muted small">Loading AI choices…</p>'; d.appendChild(box);
    Promise.all([call("models-get"), loadCat()]).then(function (rr) {
      var r = rr[0]; M.shortlist = r.shortlist || [];
      var by = {}; r.jobs.forEach(function (j) { by[j.job] = j; });
      function sel(id, label, job, needsImage) {
        var j = by[job]; if (!j) return "";
        return '<div class="field"><label for="' + id + '"><b>' + label + '</b></label><select id="' + id + '" style="max-width:100%">' + opts(j.picked ? j.model : "", j.default, needsImage) + "</select></div>";
      }
      box.innerHTML = sel("tt-ai-pick-pic", "AI that reads pictures (photos, clippings, gravestones, book pages)", "photo", true) +
        sel("tt-ai-pick-txt", "AI that writes book update drafts", "drafts", false) +
        '<p class="tt-msg small" id="tt-ai-pick-msg"></p><p class="small muted">Prices are US dollars per million tokens in / out. Saves as soon as you pick. For different AIs per job, or to test one first, use AI models.</p>';
      function save(selEl, jobs) {
        var msg = document.getElementById("tt-ai-pick-msg"), model = selEl.value; selEl.disabled = true; msg.className = "tt-msg small"; msg.textContent = "Saving…";
        jobs.reduce(function (p, job) { return p.then(function () { return call("models-set", { job: job, model: model }); }); }, Promise.resolve())
          .then(function () { selEl.disabled = false; msg.className = "tt-msg ok small"; msg.textContent = model ? "Saved. Now using " + model + "." : "Back to the default."; },
            function (e) { selEl.disabled = false; msg.className = "tt-msg err small"; msg.textContent = e.message; });
      }
      var pic = document.getElementById("tt-ai-pick-pic"), txt = document.getElementById("tt-ai-pick-txt");
      if (pic) pic.addEventListener("change", function () { save(pic, PIC); });
      if (txt) txt.addEventListener("change", function () { save(txt, ["drafts"]); });
    }, function (e) { box.innerHTML = '<p class="small muted">' + esc(e.message) + "</p>"; });
  }
  function mPicked(row) { var o = row.querySelector("[data-other]").value.trim(); return o || row.querySelector("select").value; }
  function mSave(b, reset) {
    var row = b.closest("[data-job]"), msg = row.querySelector(".tt-msg"), model = reset ? "" : mPicked(row);
    act(b, call("models-set", { job: row.getAttribute("data-job"), model: model }), function (r) {
      b.disabled = false; msg.className = "tt-msg ok"; msg.textContent = (reset || !model ? "Back to the default: " : "Saved. Now using ") + r.model + (r.warn ? ". " + r.warn : "");
      if (model && M.shortlist.indexOf(model) < 0) { M.shortlist.push(model); call("shortlist-set", { models: M.shortlist }); }
    });
  }
  function mTest(b) {
    var row = b.closest("[data-job]"), box = row.querySelector("[data-result]"), img = row.querySelector("[data-img]");
    box.innerHTML = '<p class="muted">Testing… this can take up to a minute.</p>';
    b.disabled = true;
    call("models-test", { job: row.getAttribute("data-job"), model: mPicked(row), image_url: img ? img.value.trim() : "" }).then(function (r) {
      b.disabled = false;
      box.innerHTML = '<p class="small"><b>' + esc(r.model) + "</b> · cost " + money(r.cost) + (r.sample ? " · tested on " + esc(r.sample) : "") + '</p><pre class="tt-ai-pre">' + esc(typeof r.output === "string" ? r.output : JSON.stringify(r.output, null, 2)) + "</pre>";
    }, function (e) { b.disabled = false; box.innerHTML = '<p class="tt-msg err">' + esc(e.message) + "</p>"; });
  }
  function mFind(b) {
    var q = (document.getElementById("tt-ai-q").value || "").toLowerCase().trim(), box = document.getElementById("tt-ai-cat");
    function show() {
      var all = Object.keys(M.cat).map(function (k) { return M.cat[k]; }).filter(function (m) { return !q || (m.id + " " + m.name).toLowerCase().indexOf(q) >= 0; }).slice(0, 40);
      box.innerHTML = all.length ? "<table><thead><tr><th>Model</th><th>In / out</th><th>Pictures</th><th></th></tr></thead><tbody>" + all.map(function (m) {
        var have = M.shortlist.indexOf(m.id) >= 0;
        return "<tr><td><b>" + esc(m.name) + '</b><br><span class="small muted">' + esc(m.id) + "</span></td><td>" + money(m.in) + " / " + money(m.out) + "</td><td>" + (m.image ? "yes" : "no") + "</td><td>" +
          (have ? "on my list" : '<button class="btn sm alt" data-ai="m-add" data-id="' + esc(m.id) + '">Add</button>') + "</td></tr>";
      }).join("") + "</tbody></table>" : '<div class="empty">No models match.</div>';
    }
    if (M.cat) return show();
    box.innerHTML = '<p class="muted">Loading OpenRouter\'s list…</p>';
    act(b, call("models-catalog"), function (r) { b.disabled = false; M.cat = {}; (r.models || []).forEach(function (m) { M.cat[m.id] = m; }); show(); });
  }
  function mList(b, id, add) {
    var next = M.shortlist.filter(function (x) { return x !== id; }); if (add) next.push(id);
    act(b, call("shortlist-set", { models: next }), function () {
      M.shortlist = next;
      if (!add) return models(document.getElementById("tt-ai-out"));
      b.replaceWith(document.createTextNode("on my list"));
            var sl = document.getElementById("tt-ai-sl"); if (sl) sl.insertAdjacentHTML("beforeend", '<button class="btn sm alt" data-ai="m-del" data-id="' + esc(id) + '" title="Remove from my list">' + esc(id) + " ✕</button>");
    });
  }

  function start() {
    if (!/^#admin/.test(location.hash)) return;
    mount();
  }
  BASE = "https://zpqwrzsgpwwjrlbnfynn.supabase.co"; // same project as towntales-extra.js
  new MutationObserver(start).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("hashchange", start);
  start();
})();
