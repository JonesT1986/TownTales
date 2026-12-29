/* Admin add-on (Dec 8 2026): Today, Orders, People, Review copies and Family trees tabs. Only acts on #admin. */
(function () {
  "use strict";
  var T = window.TTapp; if (!T || !T.P || !T.P.admin) return;
  var A = T.A, P = T.P, route = T.route, esc = T.esc, LIVE = T.LIVE;
  var HUB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co/functions/v1/admin-hub";
  function get(s, k) { try { return s.getItem(k) || ""; } catch (e) { return ""; } }
  function key() { return get(sessionStorage, "tt-admin") || get(localStorage, "tt-admin-saved"); }
  function api(action, extra) {
    if (action === "photos" || action === "photo-decide") return post(HUB.replace("admin-hub", "found-photos"), action === "photos" ? "list" : "decide", extra);
    return post(HUB, action, extra);
  }
  function post(url, action, extra) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-admin-key": key() }, body: JSON.stringify(Object.assign({ action: action }, extra || {})) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "That didn't work."); return j; }); });
  }

  var data = {}, errs = {}, busy = {};
  function load(name) {
    if (busy[name]) return; busy[name] = 1; errs[name] = "";
    api(name).then(function (j) { busy[name] = 0; data[name] = j; route(); }, function (e) { busy[name] = 0; errs[name] = e.message; route(); });
  }
  function need(name) {
    if (!LIVE) return '<p class="muted">This shows on the live site.</p>';
    if (!key()) return '<div class="notice info"><p>Log in with your admin key above.</p></div>';
    if (errs[name]) return '<div class="notice warn"><p>' + esc(errs[name]) + ' <button class="btn sm alt" data-hub="retry" data-n="' + name + '">Try again</button></p></div>';
    if (!data[name]) { load(name); return '<p class="muted">Loading…</p>'; }
    return "";
  }

  var TABS = [["today", "Today"], ["orders", "Orders"], ["people", "People"], ["review", "Review copies"], ["trees", "Family trees"]];
  var started = false;
  var before = P.admin;
  P.admin = function () {
    if (!started) { started = true; if (!window.ttAdmFocus) T.at = "today"; }
    var html = before();
    var tabs = TABS.map(function (t) { return '<button role="tab" aria-selected="' + (T.at === t[0]) + '" data-act="tab" data-t="' + t[0] + '">' + t[1] + "</button>"; });
    html = html.replace('<div class="tabs" role="tablist">', '<div class="tabs" role="tablist">' + tabs[0]);
    html = html.replace(/(<button role="tab"[^>]*data-t="towns")/, tabs.slice(1).join("") + "$1");
    return html;
  };
  // A new login starts the lists over.
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest('[data-act="setkey"]')) { data = {}; errs = {}; } }, true);

  var REPLIES = [
    ["How to share", "Hi, thanks for writing! To share a photo or story, go to towntales.ca, tap Share history, pick your town and send it. No account needed."],
    ["When is the book ready?", "Hi, thanks for asking! Your town's book gets built once enough history has been gathered. You're on the list and will get an email when it's ready. Photos and family stories get it there faster."],
    ["Mistake fixed", "Hi, thanks for catching that. It's been fixed."],
    ["Remove something", "Hi, thanks for letting us know. We've taken it down."],
    ["Printed book timing", "Hi, printed books are made after you order and take 4 to 6 weeks to arrive. If yours arrives damaged or misprinted, email us photos within 14 days of delivery and we'll arrange a replacement copy."],
  ];
  // Can it go in the book? (Dec 29 2026) Visitors' photos and documents already on the site, under the review queue.
  var OWNS = { own: "Theirs or their family's", permission: "The owner said yes", found: "Found online or in a book", unsure: "Not sure" };
  var queueBefore = A.queue;
  A.queue = function () {
    var html = queueBefore();
    if (!LIVE || !key()) return html;
    var head = '<section id="tt-rights" class="stack" style="margin-top:28px"><h2>Already on the site: can it go in the book?</h2><p class="small muted">Photos and documents people sent. Print only the ones marked OK. Change one when the owner answers you.</p>';
    var n = need("book-rights"); if (n) return html + head + n + "</section>";
    var list = data["book-rights"].items;
    return html + head + (list.length ? list.map(function (i) {
      var id = esc(i.id);
      return '<div class="qitem"><div class="top"><h3>' + esc(i.title) + "</h3><span>" + (i.book_ok ? '<span class="pill doc">OK for the book</span>' : '<span class="pill tta-ask">Ask first</span>') + "</span></div>" +
        '<p class="small">' + esc(i.town_name) + " · from " + esc(i.contributor || "Anonymous") + (i.contact_email ? " · " + esc(i.contact_email) : "") + "<br>Whose: " + (OWNS[i.owner_rights] || "Not asked") + (i.source ? " · " + esc(i.source) : "") +
        (/^https?:/i.test(i.source_url || "") ? ' · <a href="' + esc(i.source_url) + '" target="_blank" rel="noopener noreferrer">link they gave</a>' : "") + (/^https:/i.test(i.image_url || "") ? ' · <a href="' + esc(i.image_url) + '" target="_blank" rel="noopener noreferrer">see it</a>' : "") + "</p>" +
        '<div class="btns"><button class="btn sm alt" data-hub="br-set" data-id="' + id + '" data-v="' + (i.book_ok ? 0 : 1) + '">' + (i.book_ok ? "Change to ask first" : "The owner said yes") + "</button></div></div>";
    }).join("") : '<div class="empty">Nothing yet.</div>') + "</section>";
  };
  // Photos Muse found (Dec 28 2026): nothing here is public until Approve is pressed.
  function foundPhotos() {
    var n = need("photos"), head = '<section id="tt-found" class="stack"><h2>Photos to approve' + (data.photos && data.photos.total ? " (" + data.photos.total + ")" : "") + "</h2>"; if (n) return head + n + "</section>";
    if (!data.photos.photos.length) return "";
    var list = data.photos.photos, more = data.photos.total - list.length;
    return head + '<p class="small muted">Nobody else can see these. Check who owns each photo before you approve it.</p>' + list.map(function (p) {
      var it = p.item || {}, id = esc(p.id), ok = function (u) { return /^https?:\/\//i.test(u || ""); };
      return '<div class="qitem" data-found="' + id + '"><div class="top"><h3>' + esc(it.title || "(item)") + '</h3><span class="pill new">' + esc(p.town_name) + "</span></div>" +
        '<a href="' + esc(p.image_url) + '" target="_blank" rel="noopener noreferrer"><img src="' + esc(p.image_url) + '" alt="Photo waiting for approval" referrerpolicy="no-referrer" loading="lazy" style="max-width:100%;max-height:420px"></a>' +
        '<p class="small">' + esc([it.date_label, it.source].filter(Boolean).join(" · ")) + (ok(it.source_url) ? ' · <a href="' + esc(it.source_url) + '" target="_blank" rel="noopener noreferrer">Where it was found</a>' : "") + "</p>" +
        (it.image_url ? '<p class="small"><b>This item already has a photo.</b> Approving replaces it.</p>' : "") +
        '<div class="field"><label for="fc-' + id + '">Credit (shown under the photo)</label><input type="text" id="fc-' + id + '" maxlength="300" value="' + esc(p.credit) + '" placeholder="Missing. Who took it, or who holds it?"></div>' +
        '<div class="field"><label for="fl-' + id + '">License</label><input type="text" id="fl-' + id + '" maxlength="200" value="' + esc(p.license) + '" placeholder="Missing. For example: public domain"></div>' +
        '<label class="check"><input type="checkbox" id="fm-' + id + '"> <span><b>Main Street photo:</b> use it as the town\'s book cover' + (p.has_main ? ". This replaces the cover photo it has now." : ".") + "</span></label>" +
        '<p class="err" id="fe-' + id + '" role="alert"></p><div class="btns"><button class="btn sm" data-hub="f-ok" data-id="' + id + '">Approve</button><button class="btn sm alt" data-hub="f-no" data-id="' + id + '">Decline</button></div></div>';
    }).join("") + (more > 0 ? '<p class="small muted">' + more + " more after these.</p>" : "") + "</section>";
  }
  A.today = function () {
    var n = need("today"); if (n) return n;
    var FIRST = ["urgent", "orders", "honour", "uploads", "memphotos", "pages", "memorials", "reports"], GO = window.ttAdminGo || {}; // paid work and private-info reports come first
    var rank = function (r) { var i = FIRST.indexOf(r.key); return i < 0 ? 99 : i; };
    var rows = data.today.rows.filter(function (r) { return r.n; }).sort(function (a, b) { return rank(a) - rank(b); });
    var list = rows.length ? rows.map(function (r) {
      return '<div class="qitem"><div class="top"><h3>' + r.n + " · " + esc(r.label) + "</h3>" + (r.tab ? '<button class="btn sm" data-act="tab" data-t="' + r.tab + '">Open</button>' : GO[r.key] ? '<button class="btn sm" data-ttgo="' + esc(r.key) + '">Open</button>' : "") + "</div>" +
        (r.tab || GO[r.key] ? "" : '<p class="small muted">Look further down this page.</p>') + "</div>";
    }).join("") : '<div class="empty">Nothing new. You\'re caught up.</div>';
    var failed = data.today.rows.some(function (r) { return r.n === null; }) ? '<p class="small muted">Some counts couldn\'t load.</p>' : "";
    return '<p><button class="btn sm alt" data-hub="retry" data-n="today">Refresh</button></p><div class="stack">' + list + "</div>" + failed + foundPhotos() +
      "<details><summary><b>Ready replies</b> (tap to copy)</summary>" + REPLIES.map(function (r, i) {
        return '<p><b>' + esc(r[0]) + "</b><br>" + esc(r[1]) + '<br><button class="btn sm alt" data-hub="copy" data-i="' + i + '">Copy</button></p>';
      }).join("") + "</details>";
  };


  var ROW = "border-bottom:1px solid var(--rule);padding:7px 2px;overflow-wrap:anywhere";
  var MINI = "border:0;background:none;padding:6px 8px;font:700 .85rem var(--body);cursor:pointer;text-decoration:underline;color:";
  // Orders (Dec 14 2026): every paid book order, recorded by the book-orders function. Nothing here prints or emails anything.
  var EDN = { paperback: "Paperback", hardcover: "Hardcover", digital: "Digital (PDF)", photos: "50 more family photos" };
  function when(t) { try { return new Date(t).toLocaleString("en-CA", { timeZone: "America/Regina", dateStyle: "medium", timeStyle: "short" }); } catch (e) { return String(t).slice(0, 16); } }
  function money(c, cur) { return c == null ? "" : "$" + (c / 100).toFixed(2) + " " + String(cur || "cad").toUpperCase(); }
  function addonLines(a) {
    var out = [];
    if (!a) return out;
    if (a.tree) out.push("Family tree: " + (a.tree_title || "(tree no longer found)"));
    if (a.history) out.push("Family history: the " + a.history + " family");
    var r = a.remembrance;
    if (r) {
      var how = r.all ? "all the names" : [(r.surnames && r.surnames.length ? "surnames " + r.surnames.join(", ") : ""), (r.ids && r.ids.length ? r.ids.length + " picked one by one" : "")].filter(Boolean).join("; ");
      out.push("Remembrance pages: " + (r.count || 0).toLocaleString("en-CA") + " names (" + how + ")");
    }
    if (a.colour) out.push("COLOUR INTERIOR: choose colour printing at Lulu and build the colour PDF (no greyscale)");
    if (a.notes_pages) out.push("Notes and Memories pages: " + a.notes_pages + " lined pages added to reach the 24-page minimum (print " + a.notes_pages + " blank lined pages at the end)");
    return out;
  }
  function addressText(o) {
    var s = o.ship; if (!s) return "";
    return [s.name, s.line1, s.line2, [s.city, s.province, s.postal].filter(Boolean).join(" "), s.country, o.phone ? "Phone " + o.phone : ""].filter(Boolean).join("\n");
  }
  function orderCard(o) {
    var done = !!o.done_at, ad = addonLines(o.addons), digital = o.edition === "digital", pack = o.edition === "photos";
    var send = digital ? "<p class=\"small\"><b>Email the PDF to (" + (o.send_to ? o.send_to.length : 1) + "):</b><br>" + esc((o.send_to && o.send_to.length ? o.send_to : [o.email]).join("\n")).replace(/\n/g, "<br>") + "</p>" : "";
    var ship = pack ? "" : !digital && o.ship ? "<p class=\"small\"><b>Ship to:</b><br>" + esc(addressText(o)).replace(/\n/g, "<br>") + '</p><button class="btn sm alt" data-hub="o-copy" data-id="' + o.id + '">Copy address</button>' : (!digital ? '<p class="small muted">No shipping address was saved. Check the payment in Stripe.</p>' : "");
    return '<div class="qitem"><div class="top"><h3>' + (pack ? "" : esc(o.town || "(town?)") + " · ") + esc(EDN[o.edition] || o.edition || "?") + (o.copies > 1 ? " × " + o.copies : "") + "</h3><span>" +
      (done ? '<span class="pill doc">Done ' + esc(when(o.done_at)) + "</span>" : '<span class="pill new">To do</span>') + "</span></div>" +
      '<p class="small">Paid ' + esc(when(o.paid_at)) + " · " + esc(money(o.amount_cents, o.currency)) + (o.pages ? " · " + o.pages + " pages when ordered" : "") + "<br>" +
      (o.confirm_sent_at ? '<span class="muted">Confirmation email sent to the buyer.</span><br>' : '<span class="muted">No confirmation email was sent. Write to them yourself if needed.</span><br>') +
      "<b>" + esc(o.buyer_name || "(no name)") + "</b> · " + esc(o.email || "") + (o.phone && digital ? " · " + esc(o.phone) : "") + "</p>" +
      (ad.length ? "<ul>" + ad.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : '<p class="small muted">No add-ons.</p>') +
      send + ship +
      '<div class="field"><label for="on-' + o.id + '">Your note (only you see it)</label><input type="text" id="on-' + o.id + '" value="' + esc(o.note || "") + '"></div>' +
      '<div class="btns"><button class="btn sm" data-hub="o-done" data-id="' + o.id + '" data-v="' + (done ? "0" : "1") + '">' + (done ? "Move back to To do" : "Mark as done") + '</button><button class="btn sm alt" data-hub="o-note" data-id="' + o.id + '">Save note</button><button type="button" style="' + MINI + 'var(--bad)" data-hub="del" data-what="order-del" data-n="orders" data-id="' + o.id + '" data-ask="Delete this order record? It does not refund the buyer. Refunds are done in Stripe.">Delete</button></div></div>';
  }
  A.orders = function () {
    var n = need("orders"); if (n) return n;
    var all = data.orders.orders, open = all.filter(function (o) { return !o.done_at; }), fin = all.filter(function (o) { return o.done_at; });
    return '<p><button class="btn sm alt" data-hub="retry" data-n="orders">Refresh</button></p>' +
      '<p class="small muted">Every paid book order lands here. Print it or email the PDF yourself, then press Mark as done. Nothing here prints or emails by itself.</p>' +
      "<h3>To do (" + open.length + ")</h3><div class=\"stack\">" + (open.length ? open.map(orderCard).join("") : '<div class="empty">No orders waiting.</div>') + "</div>" +
      (fin.length ? "<h3>Done (latest " + fin.length + ")</h3><div class=\"stack\">" + fin.map(orderCard).join("") + "</div>" : "");
  };

  var pf = { q: "", kind: "", yes: false, open: "", gone: [] };
  // One compact row per person (Dec 14 2026). Delete hides the row for good: the sync never un-hides it.
  function personCard(p) {
    var open = pf.open === p.id;
    var flags = (p.do_not_contact ? ' <span class="pill new">Do not contact</span>' : "") + (p.ok_marketing_at ? ' <span class="pill doc">Said yes</span>' : "") + (p.replied ? ' <span class="pill doc">Replied</span>' : "");
    var who = esc(p.name || p.email);
    return '<div data-person="' + p.id + '" style="' + ROW + '"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
      '<div style="min-width:0;font-size:.85rem;line-height:1.35"><b style="font-size:.95rem">' + who + "</b>" + flags + "<br>" +
      (p.name ? esc(p.email) + " · " : "") + '<span class="muted">' + esc([p.sources.join(", "), p.towns.join(", "), p.contacted_at ? "emailed " + p.contacted_at : ""].filter(Boolean).join(" · ")) + "</span></div>" +
      '<div style="flex:none;white-space:nowrap"><button type="button" style="' + MINI + 'var(--denim)" data-hub="p-open" data-id="' + (open ? "" : p.id) + '" aria-label="' + (open ? "Close " : "Edit ") + who + '">' + (open ? "Close" : "Edit") + "</button>" +
      '<button type="button" style="' + MINI + 'var(--bad)" data-hub="p-del" data-id="' + p.id + '" aria-label="Delete ' + who + '">Delete</button></div></div>' +
      (open ? '<div class="stack" style="gap:10px;padding:10px 0">' + personForm(p) + "</div>" : "") + "</div>";
  }
  function field(id, label, val, type) { return '<div class="field"><label for="' + id + '">' + label + '</label><input type="' + (type || "text") + '" id="' + id + '" value="' + esc(val || "") + '"></div>'; }
  function tick(id, label, on) { return '<label class="check"><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + "> <span>" + label + "</span></label>"; }
  function personForm(p) {
    return (p.id ? "" : field("pe-email", "Email", "", "email")) + field("pe-name", "Name", p.name) +
      '<div class="field"><label for="pe-kind">Type</label><select id="pe-kind"><option value="resident">Resident</option><option value="org"' + (p.kind === "org" ? " selected" : "") + ">Organization</option></select></div>" +
      field("pe-towns", "Towns (like wapella-sk, with commas)", (p.towns || []).join(", ")) + field("pe-date", "Date you emailed them", p.contacted_at, "date") +
      tick("pe-replied", "Replied", p.replied) + tick("pe-dnc", "Do not contact", p.do_not_contact) + field("pe-note", "Note", p.note) +
      '<p class="tt-msg" id="pe-msg" role="status"></p><div class="btns"><button class="btn sm" data-hub="p-save" data-id="' + (p.id || "") + '">Save</button><button class="btn sm alt" data-hub="p-open" data-id="">Close</button></div>';
  }
  function shownPeople() {
    var q = pf.q.toLowerCase();
    return data.people.people.filter(function (p) {
      return (!pf.kind || p.kind === pf.kind) && (!pf.yes || (p.ok_marketing_at && !p.do_not_contact)) &&
        (!q || (p.name + " " + p.email + " " + p.towns.join(" ")).toLowerCase().indexOf(q) >= 0);
    });
  }
  function peopleList() {
    var s = shownPeople();
    var gone = pf.gone.map(function (g) { return '<p class="small" role="status">Deleted ' + esc(g.name || g.email) + '. <button type="button" class="btn sm alt" data-hub="p-undo" data-id="' + g.id + '">Undo</button></p>'; }).join("");
    return gone + '<p class="small muted">' + s.length + " of " + data.people.people.length + (s.length > 100 ? ". Showing the first 100; search to narrow." : "") + "</p>" +
      "<div>" + s.slice(0, 100).map(personCard).join("") + "</div>";
  }
  A.people = function () {
    var n = need("people"); if (n) return n;
    return '<div class="field"><label for="pp-q">Search name, email or town</label><input type="text" id="pp-q" value="' + esc(pf.q) + '"></div>' +
      '<div class="btns">' + [["", "Everyone"], ["resident", "Residents"], ["org", "Organizations"]].map(function (k) { return '<button class="btn sm' + (pf.kind === k[0] ? "" : " alt") + '" data-hub="p-kind" data-k="' + k[0] + '">' + k[1] + "</button>"; }).join("") + "</div>" +
      tick("pp-yes", "Only people who said yes to emails", pf.yes) +
      '<p class="small muted">Sales emails go only to people who said yes.</p>' +
      (pf.open === "new" ? '<div class="qitem">' + personForm({}) + "</div>" : '<p><button class="btn sm" data-hub="p-open" data-id="new">Add a person or organization</button></p>') +
      '<div id="pp-list">' + peopleList() + "</div>";
  };

  function link(t) { return location.origin + "/review/" + t; }
  var rv = { open: "" };
  function shortDate(t) { return t ? String(t).slice(0, 10) : ""; }
  function delBtn(what, id, ask, label, n) { return '<button type="button" style="' + MINI + 'var(--bad)" data-hub="del" data-what="' + what + '" data-n="' + n + '" data-id="' + id + '" data-ask="' + esc(ask) + '" aria-label="' + esc(label) + '">Delete</button>'; }
  A.review = function () {
    var n = need("books"); if (n) return n;
    var books = data.books.books.map(function (b) {
      var ls = b.review_links || [], open = rv.open === b.id;
      var waiting = ls.reduce(function (k, l) { return k + (l.review_notes || []).filter(function (x) { return !x.done; }).length; }, 0);
      var head = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="min-width:0;font-size:.85rem;line-height:1.35"><b style="font-size:.95rem">' + esc(b.title) + "</b>" +
        (waiting ? ' <span class="pill new">' + waiting + " to fix</span>" : "") + '<br><span class="muted">' + ls.length + (ls.length === 1 ? " link" : " links") + " · added " + esc(shortDate(b.created_at)) + "</span></div>" +
        '<div style="flex:none;white-space:nowrap"><button type="button" style="' + MINI + 'var(--denim)" data-hub="rv-open" data-id="' + (open ? "" : b.id) + '">' + (open ? "Close" : "Links") + "</button>" +
        delBtn("book-del", b.id, "Delete the review copy “" + b.title + "” and all its links? People with a link can no longer open it.", "Delete " + b.title, "books") + "</div></div>";
      if (!open) return '<div style="' + ROW + '">' + head + "</div>";
      var links = ls.map(function (l) {
        var ended = l.off || new Date(l.expires_at) < new Date();
        var state = l.approved_at ? "Looks good" : l.opened_at ? "Opened" : "Not opened yet";
        var notes = (l.review_notes || []).map(function (x) {
          return "<li>" + (x.page ? "Page " + esc(x.page) + ": " : "") + esc(x.note) + (x.done ? " <i>(done)</i>" : ' <button class="btn sm alt" data-hub="n-done" data-id="' + x.id + '">Done</button>') + "</li>";
        }).join("");
        return '<div style="padding:6px 0 6px 12px;font-size:.85rem;border-top:1px dashed var(--rule)"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>' + esc(l.name) + "</b> · " + (ended ? "Ended" : state + " · ends " + esc(shortDate(l.expires_at))) + "</span>" +
          '<span style="flex:none;white-space:nowrap">' + (ended ? "" : '<button type="button" style="' + MINI + 'var(--denim)" data-hub="l-copy" data-t="' + l.token + '">Copy link</button><button type="button" style="' + MINI + 'var(--ink)" data-hub="l-off" data-id="' + l.id + '">Turn off</button>') +
          delBtn("link-del", l.id, "Delete " + l.name + "'s link and their notes?", "Delete link for " + l.name, "books") + "</span></div>" + (notes ? '<ul style="margin:4px 0">' + notes + "</ul>" : "") + "</div>";
      }).join("");
      return '<div style="' + ROW + '">' + head + links + '<div style="display:flex;gap:6px;align-items:flex-end;padding:8px 0 4px 12px"><div class="field" style="flex:1;margin:0"><label for="rl-' + b.id + '" class="small">New link for</label><input type="text" id="rl-' + b.id + '" placeholder="Their name"></div><button class="btn sm" data-hub="l-add" data-id="' + b.id + '">Make link</button></div></div>';
    }).join("");
    return '<p class="small muted">Each person gets their own link with their name stamped on every page. It works for 14 days. You send the link yourself.</p>' +
      '<details class="formbox" style="padding:10px 14px"><summary><b>Add a book</b></summary>' + field("rb-title", "Book name") + '<div class="field"><label for="rb-file">Review PDF (under 20 MB)</label><input type="file" id="rb-file" accept="application/pdf"></div><p class="tt-msg" id="rb-msg" role="status"></p><button class="btn sm" data-hub="b-add">Upload</button></details>' +
      (books ? "<div>" + books + "</div>" : '<div class="empty">No review copies.</div>');
  };

  // Family trees (Dec 14 2026): every tree anyone has started, one small row each.
  A.trees = function () {
    var n = need("trees"); if (n) return n;
    var wk = Date.now() - 7 * 864e5, list = data.trees.trees;
    var rows = list.map(function (t) {
      var fresh = new Date(t.created_at).getTime() > wk;
      return '<div style="' + ROW + '"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="min-width:0;font-size:.85rem;line-height:1.35"><b style="font-size:.95rem">' + esc(t.title) + "</b>" +
        (fresh ? ' <span class="pill new">New</span>' : "") + (t.status !== "published" ? ' <span class="pill st">' + esc(t.status === "draft" ? "Draft" : "Hidden") + "</span>" : "") + "<br>" +
        '<span class="muted">' + esc([t.owner_name || "", t.email, t.people + (t.people === 1 ? " person" : " people"), "started " + shortDate(t.created_at), t.updated_at && shortDate(t.updated_at) !== shortDate(t.created_at) ? "changed " + shortDate(t.updated_at) : ""].filter(Boolean).join(" · ")) + "</span></div>" +
        '<div style="flex:none;white-space:nowrap"><a style="' + MINI + 'var(--denim)" href="/#fam-' + esc(t.slug) + '" target="_blank" rel="noopener">View</a>' +
        delBtn("tree-del", t.id, "Delete the family tree “" + t.title + "” and everyone in it? This can't be undone.", "Delete " + t.title, "trees") + "</div></div></div>";
    }).join("");
    return '<p><button class="btn sm alt" data-hub="retry" data-n="trees">Refresh</button></p><p class="small muted">' + list.length + (list.length === 1 ? " family tree" : " family trees") + ". New ones this week also show on Today. Draft trees are only visible to the person who made them, so View may show nothing for those.</p>" +
      (rows ? "<div>" + rows + "</div>" : '<div class="empty">No one has started a family tree yet.</div>');
  };

  // Redraw only the list, so the page doesn't jump while you clean it up.
  function drawPeople() { var l = document.getElementById("pp-list"); if (l) l.innerHTML = peopleList(); else route(); }
  function say(id, t, ok) { var m = document.getElementById(id); if (m) { m.textContent = t; m.className = "tt-msg " + (ok ? "ok" : "err"); } }
  function val(id) { var e = document.getElementById(id); return e ? e.value.trim() : ""; }
  function on(id) { var e = document.getElementById(id); return !!(e && e.checked); }
  function copy(text, b) {
    var done = function () { b.textContent = "Copied"; };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this:", text); });
    else prompt("Copy this:", text);
  }
  document.addEventListener("input", function (e) {
    if (e.target.id === "pp-q") { pf.q = e.target.value; var l = document.getElementById("pp-list"); if (l) l.innerHTML = peopleList(); }
  });
  document.addEventListener("change", function (e) { if (e.target.id === "pp-yes") { pf.yes = e.target.checked; route(); } });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-hub]"); if (!b) return;
    var a = b.getAttribute("data-hub"), id = b.getAttribute("data-id");
    var reload = function () { delete data.books; route(); };
    var fail = function (x) { b.disabled = false; alert(x.message); };
    if (a === "retry") { var n = b.getAttribute("data-n"); delete data[n]; if (n === "today") delete data.photos; errs[n] = ""; return route(); }
    if (a === "copy") return copy(REPLIES[+b.getAttribute("data-i")][1] + "\n\nFollow TownTales on Facebook: https://www.facebook.com/TownTalesCA/", b);
    if (a === "o-copy") { var oc = data.orders && data.orders.orders.filter(function (x) { return x.id === id; })[0]; return oc && copy(addressText(oc), b); }
    if (a === "o-done" || a === "o-note") {
      var body = { id: id }; if (a === "o-done") body.done = b.getAttribute("data-v") === "1"; else body.note = val("on-" + id);
      b.disabled = true;
      return api("order-done", body).then(function (r) {
        var list = data.orders.orders, i = list.findIndex(function (x) { return x.id === id; });
        if (i >= 0) { var keep = list[i].addons; list[i] = r.order; list[i].addons = keep; }
        delete data.today; route();
      }, fail);
    }
    if (a === "f-ok" || a === "f-no") {
      var yes = a === "f-ok"; say("fe-" + id, "");
      if (yes && !val("fc-" + id)) return say("fe-" + id, "Add who the photo is from first.");
      b.disabled = true; b.textContent = yes ? "Approving…" : "Declining…";
      return api("photo-decide", { id: id, ok: yes, credit: val("fc-" + id), license: val("fl-" + id), main_street: on("fm-" + id) }).then(function (r) {
        // Take out just this card, so anything typed on the others stays.
        var card = document.querySelector('[data-found="' + id + '"]'), list = data.photos.photos, i = list.findIndex(function (p) { return p.id === id; });
        if (i >= 0) list.splice(i, 1);
        data.photos.total--; var h = document.querySelector("#tt-found h2"); if (h) h.textContent = "Photos to approve" + (data.photos.total ? " (" + data.photos.total + ")" : "");
        if (card) card.outerHTML = '<p class="small" role="status"><b>' + (yes ? "Approved." : "Declined.") + "</b>" + (yes && !r.copied ? " We couldn't keep our own copy, so it loads from the original site and could disappear later." : "") + "</p>";
      }, function (x) { b.disabled = false; b.textContent = yes ? "Approve" : "Decline"; say("fe-" + id, x.message); });
    }
    if (a === "br-set") {
      var yesBook = b.getAttribute("data-v") === "1";
      if (yesBook && !confirm("Did the owner say it can be printed in a book that is sold?")) return;
      b.disabled = true;
      return api("book-rights-set", { id: id, ok: yesBook }).then(function (r) {
        var l2 = data["book-rights"].items, k = l2.findIndex(function (x) { return x.id === id; });
        if (k >= 0) Object.assign(l2[k], r.item); route();
      }, fail);
    }
    if (a === "l-copy") return copy(link(b.getAttribute("data-t")), b);
    if (a === "rv-open") { rv.open = id; return route(); }
    if (a === "del") {
      if (!confirm(b.getAttribute("data-ask"))) return;
      b.disabled = true;
      var what = b.getAttribute("data-n");
      return api(b.getAttribute("data-what"), { id: id }).then(function () { delete data[what]; delete data.today; route(); }, fail);
    }
    if (a === "p-kind") { pf.kind = b.getAttribute("data-k"); return route(); }
    if (a === "p-open") { pf.open = id; return route(); }
    if (a === "p-del") {
      b.disabled = true;
      return api("person-save", { id: id, hidden: true }).then(function () {
        var list = data.people.people, i = list.findIndex(function (p) { return p.id === id; });
        if (i >= 0) { var g = list.splice(i, 1)[0]; g.at = i; pf.gone.push(g); }
        if (pf.open === id) pf.open = "";
        drawPeople();
      }, fail);
    }
    if (a === "p-undo") {
      b.disabled = true;
      return api("person-save", { id: id, hidden: false }).then(function (r) {
        var j = pf.gone.findIndex(function (g) { return g.id === id; }), g = j >= 0 ? pf.gone.splice(j, 1)[0] : null;
        data.people.people.splice(g ? g.at : 0, 0, r.person);
        drawPeople();
      }, fail);
    }
    if (a === "p-save") {
      var row = { name: val("pe-name"), kind: val("pe-kind"), towns: val("pe-towns").split(",").map(function (s) { return s.trim(); }).filter(Boolean), contacted_at: val("pe-date") || null, replied: on("pe-replied"), do_not_contact: on("pe-dnc"), note: val("pe-note") };
      if (id) row.id = id; else row.email = val("pe-email");
      b.disabled = true;
      return api("person-save", row).then(function (r) {
        var list = data.people.people, i = list.findIndex(function (p) { return p.id === r.person.id; });
        if (i < 0) list.unshift(r.person); else list[i] = r.person;
        pf.open = ""; route();
      }, function (x) { b.disabled = false; say("pe-msg", x.message); });
    }
    if (a === "b-add") {
      var f = document.getElementById("rb-file").files[0], title = val("rb-title");
      if (!title || !f) return say("rb-msg", "Give the book a name and choose the PDF.");
      if (f.size > 20 * 1024 * 1024) return say("rb-msg", "That file is over 20 MB. Ask Claude for a smaller review copy.");
      b.disabled = true; say("rb-msg", "Uploading. Keep this page open…", true);
      return api("upload-url").then(function (u) {
        return fetch(u.url, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: f }).then(function (r) {
          if (!r.ok) throw new Error("The upload didn't finish. Try again.");
          return api("book-add", { title: title, path: u.path });
        });
      }).then(reload, function (x) { b.disabled = false; say("rb-msg", x.message); });
    }
    if (a === "l-add") { b.disabled = true; return api("link-add", { book_id: id, name: val("rl-" + id) }).then(reload, fail); }
    if (a === "l-off") { if (!confirm("Turn this link off?")) return; return api("link-off", { id: id }).then(reload, fail); }
    if (a === "n-done") { b.disabled = true; return api("note-done", { id: id }).then(reload, fail); }
  });
  if (/^#admin/.test(location.hash)) route();
})();
