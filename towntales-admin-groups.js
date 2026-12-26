/* Admin layout (Dec 22 2026): five groups instead of ten tabs with every section stacked underneath.
   Only moves and hides what the other admin files draw; it loads nothing and changes no data. Loaded last. Only acts on #admin. */
(function () {
  "use strict";
  var T = window.TTapp; if (!T || !T.P || !T.P.admin) return;
  var GROUPS = [["today", "Today", ["today", "queue", "reports"]], ["sales", "Sales", ["orders"]], ["families", "Families", ["trees"]], ["towns", "Towns and books", ["towns", "review"]], ["tools", "Tools", ["people", "rms", "api"]]];
  var NOTE = { sales: "Book orders, Honour Pages, donations and books people sell here.", families: "Family trees, and people, photos and stories sent in for remembrance pages.", towns: "Towns, who is waiting for a book, books sent in and review copies.", tools: "Contacts, RMs and the AI helpers." };
  // What each kind of waiting work on Today opens: [group, button to press there]
  var GO = {
    memorials: ["families", "[data-tt=rm-load]"], pages: ["families", "[data-tt=pg-load]"], memphotos: ["families", "[data-tt=mp-load]"], matches: ["families", "[data-tt=mm-load]"],
    honour: ["sales", "[data-tt=hn-load]"], books: ["towns", "[data-tt=bk-load]"], community: ["sales", "#tt-cbooks-adm [data-load]"],
  };
  function groupOf(tab) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][2].indexOf(tab) >= 0) return GROUPS[i]; return GROUPS[4]; }
  function on() { return /^#admin(\/|$)/.test(location.hash); }
  function show(el, yes) { if (el && el.hidden === yes) el.hidden = !yes; }
  function hasKey() { try { return !!(sessionStorage.getItem("tt-admin") || localStorage.getItem("tt-admin-saved")); } catch (e) { return false; } }

  function apply() {
    if (!on()) return;
    var view = document.getElementById("view"), tabs = view && view.querySelector('.tabs[role="tablist"]'); if (!tabs) return;
    var g = groupOf(T.at), id = g[0];
    // the five groups
    if (!view.querySelector("#ttg-bar")) {
      var bar = document.createElement("div"); bar.id = "ttg-bar"; bar.setAttribute("role", "navigation"); bar.setAttribute("aria-label", "Admin sections");
      bar.innerHTML = GROUPS.map(function (x) { return '<button type="button" class="btn' + (x[0] === id ? "" : " alt") + '" data-ttg="' + x[0] + '"' + (x[0] === id ? ' aria-current="page"' : "") + ">" + x[1] + "</button>"; }).join("") + (NOTE[id] ? '<p class="small muted">' + NOTE[id] + "</p>" : "");
      tabs.parentNode.insertBefore(bar, tabs);
    }
    // only this group's tabs; none at all when there is just one
    [].forEach.call(tabs.querySelectorAll("[data-t]"), function (b) { show(b, g[2].indexOf(b.getAttribute("data-t")) >= 0); });
    show(tabs, g[2].length > 1);
    // the log-in box folds away once a key is saved
    var key = view.querySelector("#adm-key"), box = key && key.closest(".formbox");
    if (box && hasKey() && !box.closest("details")) {
      var d = document.createElement("details"); d.id = "ttg-login"; d.innerHTML = "<summary class=\"small\">Logged in. Tap to change or remove the admin key</summary>";
      box.parentNode.insertBefore(d, box); d.appendChild(box);
    }
    var bad = [].some.call(view.querySelectorAll(".notice.warn"), function (n) { return /admin key|bad key|not allowed/i.test(n.textContent); }), log = view.querySelector("#ttg-login");
    if (bad && log && !log.open) { log.open = true; log.firstChild.textContent = "Please check the admin key"; }
    // the sections underneath
    var adm = view.querySelector("#tt-adm");
    if (adm) {
      show(adm.querySelector("#tt-wait"), id === "towns");
      [].forEach.call(adm.children, function (c) { if (c.tagName === "H2" || (c.tagName === "P" && /until you approve/.test(c.textContent))) show(c, false); });
      var home = { "cl-load": "today", "rm-load": "families", "bk-load": "towns" };
      var honour = adm.querySelector('[data-tt="hn-load"]');
      if (honour && !adm.querySelector("#ttg-honour")) {
        var q = document.createElement("div"); q.className = "tt-qg"; q.id = "ttg-honour";
        q.innerHTML = "<h3>Honour Pages</h3><p class=\"small muted\">Paid pages waiting for you, and the ones already up.</p><div class=\"btns\"></div>";
        honour.className = "btn sm"; honour.textContent = "Open Honour Pages"; q.lastChild.appendChild(honour); adm.querySelector(".tt-qgroups").appendChild(q);
      }
      [].forEach.call(adm.querySelectorAll(".tt-qg"), function (c) {
        var where = c.id === "ttg-honour" ? "sales" : "tools";
        for (var k in home) if (c.querySelector('[data-tt="' + k + '"]')) where = home[k];
        show(c, where === id);
      });
    }
    show(view.querySelector("#tt-links"), id === "tools");
    show(view.querySelector("#tt-donors-adm"), id === "sales");
    show(view.querySelector("#tt-cbooks-adm"), id === "sales");
  }

  function openGroup(id) { for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][0] === id) T.at = GROUPS[i][2][0]; T.route(); }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-ttg]"), go = e.target.closest && e.target.closest("[data-ttgo]");
    if (b) return openGroup(b.getAttribute("data-ttg"));
    if (!go) return;
    var to = GO[go.getAttribute("data-ttgo")]; if (!to) return;
    openGroup(to[0]);
    var tries = 0, tm = setInterval(function () { // the sections are drawn a moment after the page
      var x = document.querySelector(to[1]);
      if (x) { clearInterval(tm); apply(); x.click(); x.scrollIntoView({ block: "start" }); } else if (++tries > 40) clearInterval(tm);
    }, 50);
  });
  var css = document.createElement("style");
  css.textContent = "#ttg-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}#ttg-bar p{flex:1 1 100%;margin:4px 0 0}#ttg-login summary{cursor:pointer;margin-bottom:8px}@media(max-width:640px){#ttg-bar .btn{flex:1 1 40%}}[hidden]{display:none!important}";
  document.head.appendChild(css);
  var view = document.getElementById("view"), queued = false;
  if (view && window.MutationObserver) new MutationObserver(function () { if (queued) return; queued = true; Promise.resolve().then(function () { queued = false; apply(); }); }).observe(view, { childList: true, subtree: true });
  apply();
  window.ttAdminGo = GO; // the Today list uses this to know which rows can be opened
})();
