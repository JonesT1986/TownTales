/* "Something wrong?" (Dec 8 2026): a short report form on timeline entries and memorial pages.
   Dec 16 2026: a "Fix this page" button on every page opens the same form with tap-to-pick options.
   Saves to the existing public.reports table (insert only), so reports show in #admin > Problem reports
   and the morning email. Nothing is ever hidden automatically. Private-information reports are marked URGENT.
   Any element with data-tt-report="<what it is about>" (and data-tt-town="<slug>") opens the form below it. */
(function () {
  "use strict";
  if (window.__ttReport) return; window.__ttReport = 1;
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpwcXdyenNncHd3anJsYm5meW5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNDI4MzQsImV4cCI6MjEwNzkxODgzNH0.0SuQ5vpg21azn5g6wzqE7o-mGbH9TCl8LyyR2zXUqIA";
  // The first four are read by supabase/functions/api/fix.ts: keep the wording the same in both.
  var REASONS = ["A link doesn't work", "A picture is missing or wrong", "Spelling or typo", "A name, date or fact is wrong", "Something should be removed", "Something else"];
  var n = 0;

  function form(btn) {
    var i = ++n, box = document.createElement("form");
    box.className = "tt-report"; box.noValidate = true;
    box.innerHTML =
      '<fieldset><legend>What is wrong?</legend>' + REASONS.map(function (r, k) {
        return '<label><input type="radio" name="why' + i + '" value="' + r + '"' + "> <span>" + r + "</span></label>";
      }).join("") + "</fieldset>" +
      '<label class="tt-r-f">What should it say, or how do you know? <small>(optional)</small><textarea name="more" maxlength="2000" rows="3"></textarea></label>' +
      '<label class="tt-r-f">Your email <small>(optional, if you want a reply)</small><input type="email" name="email" maxlength="200" autocomplete="email"></label>' +
      '<input type="text" name="hp_site" tabindex="-1" autocomplete="off" aria-hidden="true" class="tt-r-hp">' +
      '<p class="tt-r-msg" role="alert"></p>' +
      '<div class="tt-r-btns"><button type="submit" class="btn sm">Send</button><button type="button" class="btn sm alt" data-tt-report-cancel>Cancel</button></div>';
    var opened = Date.now();

    box.addEventListener("submit", function (ev) {
      ev.preventDefault(); ev.stopPropagation(); // the app has its own page-wide submit handler
      var msg = box.querySelector(".tt-r-msg"), send = box.querySelector('[type="submit"]');
      var picked = box.querySelector('input[type="radio"]:checked');
      var more = box.elements.more.value.trim(), email = box.elements.email.value.trim();
      if (!picked) { msg.textContent = "Pick what is wrong."; return; }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "That email doesn't look right. Fix it or leave it blank."; return; }
      var done = function () {
        var p = document.createElement("p"); p.className = "tt-r-ok"; p.setAttribute("role", "status");
        p.textContent = "Thank you. We'll check it." + (email ? " We'll write if we have a question." : "");
        box.replaceWith(p); btn.hidden = true;
      };
      if (box.elements.hp_site.value && Date.now() - opened < 3000) { done(); return; }
      var urgent = picked.value === "Something should be removed";
      var link = btn.getAttribute("data-tt-link") || pageLink();
      var row = {
        what: ((urgent ? "URGENT: " : "") + (btn.getAttribute("data-tt-report") || document.title)).slice(0, 300),
        text: picked.value + (more ? "\n\n" + more : "") + "\n\nPage: " + link,
        name: "", email: email, town: btn.getAttribute("data-tt-town") || null
      };
      send.disabled = true; msg.textContent = "Sending…";
      fetch(SB + "/rest/v1/reports", {
        method: "POST",
        headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(row)
      }).then(function (r) { if (!r.ok) throw new Error(r.status); done(); })
        .catch(function () { send.disabled = false; msg.textContent = "That didn't send. Please try again or email towntalesinfo@gmail.com."; });
    });
    return box;
  }

  // The page address without anything private: no query string, no sign-in or review tokens.
  function pageLink() {
    var path = location.pathname.replace(/^\/review\/.*/, "/review");
    var hash = /^#[A-Za-z0-9\/_-]*$/.test(location.hash) ? location.hash : "";
    return location.origin + path + hash;
  }
  function pageTown() {
    var m = (location.pathname + location.hash).match(/(?:\/|#(?:t|door)-)([a-z0-9-]+-(?:sk|mb|ab|bc|on|qc|nb|ns|pe|nl|yt|nt|nu))(?=$|[\/#])/);
    return m ? m[1] : "";
  }
  function addPageButton() {
    var b = document.createElement("button");
    b.type = "button"; b.className = "tt-fix-btn"; b.textContent = "Fix this page"; b.setAttribute("aria-expanded", "false");
    var panel = document.createElement("div");
    panel.className = "tt-fix-panel"; panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Fix this page");
    var close = function () { panel.hidden = true; panel.textContent = ""; b.hidden = false; b.setAttribute("aria-expanded", "false"); };
    b.addEventListener("click", function () {
      var holder = document.createElement("div"), stand = document.createElement("button"); // the form reads its details off a button
      stand.setAttribute("data-tt-report", "Page: " + document.title);
      stand.setAttribute("data-tt-town", pageTown());
      holder.appendChild(form(stand));
      panel.textContent = ""; panel.appendChild(holder);
      var x = document.createElement("button"); x.type = "button"; x.className = "btn sm alt"; x.textContent = "Close";
      x.addEventListener("click", function (e) { e.stopPropagation(); close(); });
      panel.appendChild(x);
      panel.hidden = false; b.hidden = true; b.setAttribute("aria-expanded", "true");
      var first = panel.querySelector("input[type=radio]"); if (first) first.focus();
    });
    panel.addEventListener("click", function (e) { if (e.target.closest("[data-tt-report-cancel]")) { e.stopPropagation(); close(); } }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) close(); });
    var show = function () { if (/^#admin/.test(location.hash)) { close(); b.hidden = true; } else if (panel.hidden) b.hidden = false; };
    window.addEventListener("hashchange", function () { close(); show(); });
    document.body.appendChild(b); document.body.appendChild(panel); show();
  }

  // Capture phase: the timeline cards stop clicks from travelling further.
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var cancel = t.closest("[data-tt-report-cancel]");
    if (cancel) { if (cancel.closest(".tt-fix-panel")) return; var f = cancel.closest("form"); if (f) f.remove(); return; }
    var btn = t.closest("[data-tt-report]");
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    var holder = btn.closest(".tt-r-row") || btn.parentNode;
    var open = holder.nextElementSibling;
    if (open && open.classList.contains("tt-report")) { open.remove(); return; }
    holder.insertAdjacentElement("afterend", form(btn));
  }, true);

  var css = document.createElement("style");
  css.textContent =
    ".tt-r-link{background:none;border:0;padding:6px 0;font:inherit;font-size:.9rem;text-decoration:underline;color:inherit;opacity:.8;cursor:pointer}" +
    ".tt-report{margin:10px 0;padding:14px;border:2px solid #2E251D;background:#FBF4E4;color:#2E251D;display:flex;flex-direction:column;gap:12px;text-align:left}" +
    ".tt-report fieldset{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:4px}.tt-report legend{font-weight:bold;margin-bottom:6px}" +
    ".tt-report fieldset label{display:flex;gap:10px;align-items:center;padding:6px 0}.tt-report input[type=radio]{width:20px;height:20px;flex:0 0 auto}" +
    ".tt-report .tt-r-f{display:flex;flex-direction:column;gap:4px}.tt-report textarea,.tt-report input[type=email]{width:100%;box-sizing:border-box;font:inherit;padding:8px;border:1px solid #8A7B66;background:#fff;color:#2E251D}" +
    ".tt-r-hp{position:absolute;left:-9999px;width:1px;height:1px}.tt-r-msg{margin:0;color:#8A2D14}.tt-r-msg:empty{display:none}" +
    ".tt-r-btns{display:flex;gap:10px;flex-wrap:wrap}.tt-r-ok{font-weight:bold;margin:10px 0}" +
    ".tt-fix-btn{position:fixed;left:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:900;font:inherit;font-size:.85rem;font-weight:bold;padding:9px 14px;border:2px solid #2E251D;border-radius:999px;background:#FBF4E4;color:#2E251D;box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer}" +
    "@media(max-width:760px){.tt-fix-btn{position:static;display:block;margin:14px auto 18px}}" + // on phones it sits at the bottom of the page instead of covering text
    ".tt-fix-panel{position:fixed;left:10px;right:10px;bottom:10px;z-index:9000;max-width:420px;max-height:85vh;overflow:auto;background:#FBF4E4;color:#2E251D;padding:0 0 12px;box-shadow:0 6px 30px rgba(0,0,0,.4)}" +
    ".tt-fix-panel .tt-report{margin:0 0 8px}.tt-fix-panel>.btn{margin-left:14px;color:#2E251D}.tt-fix-panel .tt-r-ok{padding:14px}" +
    ".tt-fix-btn[hidden],.tt-fix-panel[hidden]{display:none}@media print{.tt-fix-btn,.tt-fix-panel{display:none}}";
  document.head.appendChild(css);
  addPageButton();

  // Marketing tick box (name="mkt"): saves who said yes, and when. Never ticked for them.
  window.ttConsent = function (f, source, town) {
    try {
      var box = f.elements.mkt, mail = f.elements.email && String(f.elements.email.value || "").trim().toLowerCase();
      if (!box || !box.checked || !mail) return;
      fetch(SB + "/rest/v1/marketing_consent", { method: "POST", keepalive: true, headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ email: mail.slice(0, 200), town: String(town || location.pathname.split("/")[1] || "").slice(0, 120), source: source, wording: "Email me about my town's book and new TownTales products." }) }).catch(function () {});
    } catch (e) {}
  };
})();
