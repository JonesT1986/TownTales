/* "Something wrong?" (Dec 8 2026): a short report form on timeline entries and memorial pages.
   Saves to the existing public.reports table (insert only), so reports show in #admin > Problem reports
   and the morning email. Nothing is ever hidden automatically. Private-information reports are marked URGENT.
   Any element with data-tt-report="<what it is about>" (and data-tt-town="<slug>") opens the form below it. */
(function () {
  "use strict";
  if (window.__ttReport) return; window.__ttReport = 1;
  var SB = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpwcXdyenNncHd3anJsYm5meW5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNDI4MzQsImV4cCI6MjEwNzkxODgzNH0.0SuQ5vpg21azn5g6wzqE7o-mGbH9TCl8LyyR2zXUqIA";
  var REASONS = ["Wrong date", "Wrong name or spelling", "Not about this town", "Private, or shouldn't be here", "Something else"];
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
      var urgent = picked.value.indexOf("Private") === 0;
      var link = btn.getAttribute("data-tt-link") || location.href;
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
        .catch(function () { send.disabled = false; msg.textContent = "Couldn't send just now. Please try again."; });
    });
    return box;
  }

  // Capture phase: the timeline cards stop clicks from travelling further.
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var cancel = t.closest("[data-tt-report-cancel]");
    if (cancel) { var f = cancel.closest("form"); if (f) f.remove(); return; }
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
    ".tt-r-btns{display:flex;gap:10px;flex-wrap:wrap}.tt-r-ok{font-weight:bold;margin:10px 0}";
  document.head.appendChild(css);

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
