/* TownTales — Family Trees
   Anyone can view published trees. Building one needs a free account (Supabase Auth).
   Hooks into the main single-page app: adds a "Family trees" nav link, its own #fam routes,
   and a "Family trees" block on every town page for trees connected to that town. */
(function () {
  "use strict";
  const SB_URL = "https://zpqwrzsgpwwjrlbnfynn.supabase.co";
  const SB_KEY = "sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU";
  const SB_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
  const THIS_YEAR = new Date().getFullYear();

  const FINE_TOWNS = "Connecting a town lists this tree on that town's TownTales page (for example, Wapella's page) as well as in the Family Trees section, so anyone browsing that town can find and open it. People marked as living are always hidden from the public: visitors see a first name only, with no dates, places, photos or stories. You can disconnect a town at any time.";
  const FINE_GENERAL = "Published trees can be viewed by anyone, without an account. Only you can edit your tree. Please don't add private details about living people (addresses, phone numbers, health), and only upload photos and stories you have the right to share.";

  /* ---------- helpers ---------- */
  const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const yearOf = (s) => { const m = String(s || "").match(/\b(1[0-9]{3}|20[0-9]{2})\b/); return m ? parseInt(m[1], 10) : null; };
  const fullName = (p) => p.living && p.surname === undefined ? p.given : [p.given, p.surname].filter(Boolean).join(" ");
  const lifeSpan = (p) => {
    if (p.living) return p.surname === undefined ? "Living · private" : "Living";
    const b = p.born_label || (p.born_year || ""), d = p.died_label || (p.died_year || "");
    if (!b && !d) return "";
    return (b ? "b. " + b : "") + (b && d ? " – " : "") + (d ? "d. " + d : "");
  };

  let sb = null, sbLoading = null, user = null, townsCache = null;
  function loadSB() {
    if (sb) return Promise.resolve(sb);
    if (sbLoading) return sbLoading;
    sbLoading = new Promise((res, rej) => {
      const go = () => {
        try {
          sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
          sb.auth.onAuthStateChange((ev, session) => {
            user = session ? session.user : null;
            if (ev === "SIGNED_IN" || ev === "SIGNED_OUT") window.dispatchEvent(new Event("tt-auth"));
            if (ev === "PASSWORD_RECOVERY") { location.hash = "fam-reset"; }
            if (ev === "SIGNED_IN" && /[?&]code=/.test(location.search)) {
              try { history.replaceState(null, "", location.pathname + (draftHas(getDraft()) ? "#fam-new" : "#families")); } catch (e) {}
              render();
            }
          });
          sb.auth.getSession().then(({ data }) => { user = data.session ? data.session.user : null; res(sb); }, () => res(sb));
        } catch (e) { rej(e); }
      };
      if (window.supabase && window.supabase.createClient) return go();
      const s = document.createElement("script");
      s.src = SB_JS; s.async = true; s.onload = go; s.onerror = () => rej(new Error("Could not load the sign-in library. Check your connection and refresh."));
      document.head.appendChild(s);
    });
    return sbLoading;
  }
  async function towns() {
    if (townsCache) return townsCache;
    await loadSB();
    // Page through every town: the API returns at most 1000 rows per call.
    const all = [];
    for (let from = 0, step = 1000; ; from += step) {
      const { data, error } = await sb.from("towns").select("slug,name,prov").eq("hidden", false).order("name").order("slug").range(from, from + step - 1);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < step) break;
    }
    townsCache = all;
    return townsCache;
  }
  const errMsg = (e) => (e && (e.message || e.error_description)) || String(e);

  /* ---------- styles ---------- */
  const css = `
.fam-hero{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-end;justify-content:space-between}
.fam-home-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.fam-home-row select{flex:1 1 240px;width:auto}
.fam-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:16px}
.fam-card{background:var(--card);border:2px solid var(--ink);border-radius:2px;padding:18px;display:flex;flex-direction:column;gap:8px;text-decoration:none;color:var(--ink);box-shadow:4px 4px 0 var(--wheat)}
.fam-card:hover{color:var(--ink);box-shadow:4px 4px 0 var(--red)}
.fam-card h3{font-size:1.35rem}
.fam-towns{display:flex;flex-wrap:wrap;gap:6px}
.fam-fine{font-size:.86rem;line-height:1.5;color:var(--ink-2);border-left:3px solid var(--wheat);padding:8px 12px;background:var(--sunk);border-radius:2px;max-width:70ch}
.fam-fine b{color:var(--ink)}
.fam-chart{overflow:auto;max-height:82vh;background:linear-gradient(#cfe6f2,#fbf6ea 85%);border:2px solid var(--ink);border-radius:2px;-webkit-overflow-scrolling:touch;text-align:center}
.ft-svg{display:inline-block;vertical-align:bottom;max-width:none;text-align:left}
.ft-svg [data-pid],.ft-svg [data-slot]{cursor:pointer}
.ft-svg [data-pid]:hover rect,.ft-svg [data-pid]:focus rect,.ft-svg [data-slot]:hover rect,.ft-svg [data-slot]:focus rect{stroke:var(--red);stroke-width:4}
.ft-svg .ft-slot.locked:hover rect{stroke:#7a5a3c;stroke-width:1.8}
.ft-svg [data-pid].on rect{stroke:var(--red);stroke-width:4}
.ft-svg .ft-slot.start rect{animation:ft-pulse 1.6s ease-in-out infinite}
@keyframes ft-pulse{50%{stroke-width:7}}
@media (prefers-reduced-motion:reduce){.ft-svg .ft-slot.start rect{animation:none}}
.ft-work{display:flex;gap:8px;align-items:flex-start}
.ft-start{display:grid;gap:18px;align-items:start}@media(min-width:900px){.ft-start{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.ft-start>div:last-child{position:sticky;top:12px}}.ft-seat legend{padding:0 6px}.ft-seat .grid2{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}.ft-seat .fam-check{margin-top:4px}@media(max-width:899px){.ft-start>div:last-child{order:-1}#fs-pic svg{max-height:300px}}.ft-seat[hidden]{display:none}
.ft-work>.fam-chart{flex:1;min-width:0}
.ft-tools{display:flex;flex-direction:column;gap:6px;width:78px;flex:none;position:sticky;top:8px}
.ft-tools button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:46px;padding:4px 2px;border:2px solid var(--ink);border-radius:4px;background:var(--paper);color:var(--ink);font-family:inherit;font-weight:700;font-size:12px;line-height:1.15;cursor:pointer}
.ft-tools button b{font-size:19px;line-height:1}
.ft-tools button[aria-pressed=true]{background:var(--ink);color:var(--paper)}
.ft-svg .ft-hit{pointer-events:none}
.fam-chart[data-tool=erase] .ft-hit{pointer-events:stroke;cursor:pointer}
.fam-chart[data-tool=erase] .ft-hit:hover{stroke:rgba(200,40,20,.45)}
.fam-chart[data-tool=move] .ft-svg{touch-action:none;cursor:grab}
.fam-chart[data-tool=move] .ft-box{cursor:move}
.fam-chart[data-tool=arrow] .ft-box,.fam-chart[data-tool=partner] .ft-box{cursor:crosshair;touch-action:none}
.ft-box.snap .ft-plate{stroke:#2f7d32;stroke-width:6}
.ft-svg .ft-box.dragging{opacity:.9}
.ft-note button{pointer-events:auto}
@media (max-width:600px){.ft-tools{width:54px}.ft-tools button{font-size:10px}.ft-work{gap:6px}}
.ft-tags{display:flex;flex-wrap:wrap;gap:8px;align-items:center;border:2px dashed var(--rule);border-radius:2px;padding:10px 12px}
.ft-note{position:fixed;left:8px;right:8px;top:8px;pointer-events:none;z-index:1200;background:var(--ink);color:var(--paper);border-radius:4px;padding:12px 14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;font-weight:700}
.ft-modal:not(:empty){position:fixed;inset:0;z-index:1100;background:rgba(20,26,30,.6);overflow:auto;padding:16px 12px 40px;-webkit-overflow-scrolling:touch}
.ft-modal>*{max-width:760px;margin:0 auto!important}
.fm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.fm-grid .btn{width:100%;text-align:left;justify-content:flex-start}
.fp-more>summary{cursor:pointer;padding:8px 0}
#ft-print{display:none}
@media print{body.ft-printing>*:not(#ft-print){display:none!important}body.ft-printing #ft-print{display:block}#ft-print svg{display:block;width:100%;height:auto;max-height:10.4in;page-break-after:always;break-after:page}#ft-print svg:last-child{page-break-after:auto;break-after:auto}@page{size:letter portrait;margin:.25in}}
.fam-detail{background:var(--card);border:2px solid var(--ink);border-radius:2px;padding:20px;display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.fam-detail img{max-width:260px;border:2px solid var(--ink)}
.fam-cover button{position:relative;display:block;padding:0;border:2px solid var(--ink);background:var(--sunk);cursor:pointer;max-width:100%}
.fam-cover img{display:block;width:260px;max-width:100%;height:260px;object-fit:cover;border:0}
.fam-cover span{position:absolute;left:0;right:0;bottom:0;padding:10px;background:rgba(20,16,12,.78);color:#FFF8EC;font:700 1rem var(--body)}
.fam-prow .who .fs-what b{display:inline}
.fam-gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:14px}
.fam-gal figure{margin:0}
.fam-gal img{width:100%;height:170px;object-fit:cover;display:block;border:2px solid var(--ink);max-width:none}
.fam-gal figcaption{font-size:.9rem;margin-top:6px;line-height:1.4}
.fam-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.fam-tags .fam-chip{font-size:.78rem;padding:2px 7px}
.fam-tagpick{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px 14px}
.fam-tagpick label{display:flex;gap:6px;align-items:center;font-weight:400}
.fam-rel{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.fam-chip{border:1.5px solid var(--rule);background:#FFFEFA;border-radius:2px;padding:4px 10px;font:600 .9rem var(--body);cursor:pointer;color:var(--denim)}
.fam-chip:hover{border-color:var(--red);color:var(--red)}
.fam-x{border:0;background:none;color:var(--bad);cursor:pointer;font-weight:700;padding:0 4px}
.fam-plist{display:flex;flex-direction:column;gap:10px}
.fam-prow{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:var(--card);border:1.5px solid var(--rule);border-radius:2px;padding:10px 14px}
.fam-prow .who b{display:block}
.fam-err{color:var(--bad);font-weight:700}
.fam-ok{color:var(--ok);font-weight:700}
.fam-check{display:flex;gap:10px;align-items:flex-start;font-weight:400}
.fam-check input{width:22px;height:22px;margin-top:3px;flex:none}
.fam-tabs{display:flex;gap:8px;flex-wrap:wrap}
.fam-town-block{margin-top:36px;margin-bottom:36px}
@media (max-width:600px){.formbox{padding:18px}}
`;
  function addStyle() { if ($("#fam-css")) return; const s = document.createElement("style"); s.id = "fam-css"; s.textContent = css; document.head.appendChild(s); }

  /* ---------- nav ---------- */
  function addNav() {
    const nav = $("nav.main");
    if (nav && !nav.querySelector('a[href="#families"]')) {
      const a = document.createElement("a"); a.href = "#families"; a.textContent = "Family trees";
      const after = nav.querySelector('a[href="#towns"]');
      after ? after.after(a) : nav.prepend(a);
    }
    const ul = $$("footer ul")[0];
    if (ul && !ul.querySelector('a[href="#families"]')) {
      const li = document.createElement("li"); li.innerHTML = '<a href="#families">Build a family tree</a>'; ul.appendChild(li);
    }
  }
  function markNav(on) {
    $$("nav.main a").forEach((a) => {
      if (a.getAttribute("href") === "#families") { on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); }
      else if (on) a.removeAttribute("aria-current");
    });
  }

  /* ---------- routing ---------- */
  function famRoute() { const h = (location.hash || "").slice(1); return h === "families" || h.startsWith("fam-") ? h : ""; }
  function townSlugFromPage() {
    const h = (location.hash || "").slice(1);
    let m = h.match(/^t[l]?-([a-z0-9-]+)/);
    if (m) return m[1].split("/")[0];
    if (h && h !== "") return "";
    m = location.pathname.match(/^\/([a-z0-9-]+-(?:sk|mb|ab|bc|on|qc|nb|ns|pe|nl|yt|nt|nu))(\/archive)?\/?$/);
    return m ? m[1] : "";
  }

  let busy = false, renderSeq = 0, lastFam = "";
  const view = () => $("#view");
  function paint(html) { busy = true; const v = view(); if (v) v.innerHTML = `<div data-fam-page>${html}</div>`; busy = false; }
  const loading = (t) => `<section class="wrap stack" style="padding:40px 16px"><p class="muted">${esc(t || "Loading…")}</p></section>`;

  async function render() {
    const r = famRoute();
    const v = view(); if (!v) return;
    if (!r) { markNav(false); lastFam = ""; return townBlock(); }
    markNav(true);
    const seq = ++renderSeq;
    if (r.split("~")[0] !== lastFam.split("~")[0]) window.scrollTo(0, 0);
    lastFam = r;
    paint(loading());
    try {
      await loadSB();
      if (seq !== renderSeq) return;
      if (r === "families") await pageList(seq);
      else if (r === "fam-login") pageCode();
      else if (r === "fam-reset") pageReset();
      else if (r.startsWith("fam-join-")) await pageJoin(seq, r.slice(9));
      else if (r.startsWith("fam-number-")) await pageNumber(seq, r.slice(11));
      else if (r.startsWith("fam-new")) await pageStart(seq, r.split("~")[1] || "", decodeURIComponent(r.split("~")[2] || ""));
      else if (r.startsWith("fam-edit-")) await pageEdit(seq, r.slice(9));
      else await pageTree(seq, r.slice(4));
    } catch (e) {
      if (seq === renderSeq) paint(`<section class="wrap stack" style="padding:40px 16px"><h1>Something went wrong</h1><p class="muted">${esc(errMsg(e))}</p><p><a href="#families">Back to family trees</a></p></section>`);
    }
  }

  /* ---------- list page ---------- */
  function treeCard(t) {
    const tw = (t.towns || []).map((w) => `<span class="pill st">${esc(w.name)}, ${esc(w.prov)}</span>`).join("");
    return `<a class="fam-card" href="#fam-${esc(t.slug)}"><span class="eyebrow">${esc(t.people)} ${t.people == 1 ? "person" : "people"}</span><h3>${esc(t.title)}</h3>${t.intro ? `<p class="small muted">${esc(t.intro)}${t.intro.length >= 280 ? "…" : ""}</p>` : ""}${tw ? `<div class="fam-towns">${tw}</div>` : ""}${t.owner_name ? `<p class="small muted">Built by ${esc(t.owner_name)}</p>` : ""}</a>`;
  }
  // Helper stops helping: removes only their own access. Two taps, on-page (browser pop-ups can be blocked).
  function leaveTree(slug, btn, done) {
    if (!btn.dataset.sure) { btn.dataset.sure = "1"; btn.textContent = "Tap again to stop helping"; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = "Stop helping"; } }, 6000); return; }
    btn.disabled = true; btn.textContent = "Removing…";
    sb.rpc("family_helper_leave", { p_slug: slug }).then((r) => {
      if (r.error || !r.data || !r.data.ok) { btn.disabled = false; delete btn.dataset.sure; btn.textContent = "Couldn't remove. Try again"; return; }
      done();
    }, () => { btn.disabled = false; delete btn.dataset.sure; btn.textContent = "Couldn't remove. Try again"; });
  }
  async function pageList(seq) {
    document.title = "Family trees · TownTales";
    const [{ data, error }, mine, helping] = await Promise.all([
      sb.rpc("family_list", { p_town: null, p_q: null }),
      user ? sb.rpc("family_mine") : Promise.resolve({ data: [] }),
      user ? sb.rpc("family_helping").then((r) => r, () => ({ data: [] })) : Promise.resolve({ data: [] }),
    ]);
    const helps = (helping && Array.isArray(helping.data) && helping.data) || [];
    if (error) throw error;
    if (seq !== renderSeq) return;
    const my = (mine && mine.data) || [];
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:24px">
      <div class="fam-hero"><div class="stack" style="gap:10px"><p class="eyebrow">Family trees</p><h1>The families who built these towns</h1><p class="lede">Browse family trees from small towns across Canada, or build your own. Free to view, free to build.</p></div>
      <div class="btns">${user ? `<a class="btn" href="#fam-new">Build a family tree</a><button class="btn alt sm" id="fam-out" type="button">Sign out</button>` : `<a class="btn" href="#fam-new">Start your family tree</a>`}</div></div>
      ${user ? `<div class="fam-home formbox" style="max-width:620px;gap:10px"><h2 style="font-size:1.3rem">Your home town</h2><p class="small">Pick your home town and the train on the front page will stop there whenever you visit while signed in.</p><div class="fam-home-row"><select id="fam-home" aria-label="Your home town"><option value="">Loading towns…</option></select><button class="btn sm" id="fam-home-save" type="button">Save</button></div><p class="small" id="fam-home-msg" role="status"></p></div>` : ""}
      ${my.length ? `<div class="stack" style="gap:10px"><h2>Your trees</h2><div class="fam-plist">${my.map((t) => `<div class="fam-prow"><div class="who"><b>${esc(t.title)}</b><span class="small muted">${t.status === "published" ? "Published" : t.status === "draft" ? "Draft, only you can see it" : "Hidden by TownTales"}</span></div><div class="btns"><a class="btn alt sm" href="#fam-${esc(t.slug)}">View</a><a class="btn sm" href="#fam-edit-${esc(t.slug)}">Edit</a></div></div>`).join("")}</div></div>` : ""}
      ${helps.length ? `<div class="stack" style="gap:10px"><h2>Trees you help with</h2><div class="fam-plist">${helps.map((h) => `<div class="fam-prow"><div class="who"><b>${esc(h.title)}</b><span class="small muted">Built by ${esc(h.owner_name || "a family member")}. Your changes are sent to them to accept.</span></div><div class="btns"><a class="btn alt sm" href="#fam-${esc(h.slug)}">Open</a><button class="btn alt sm" type="button" data-leave="${esc(h.slug)}">Stop helping</button></div></div>`).join("")}</div></div>` : ""}
      ${my.length || !TT() ? "" : `<div class="stack" style="gap:10px"><h2>Your tree starts at the bottom</h2><p class="small muted">Fill in yourself, then your parents, and watch it grow. No account needed to start.</p><div class="fam-chart"><a href="#fam-new" aria-label="Start your family tree" id="ft-teaser">${TT().screen({ people: [], unions: [] }, { edit: true }).svg.replace(/(<svg [^>]*?) width='[0-9.]+' height='[0-9.]+'/, "$1").replace(/ (tabindex='0'|role='button'|data-slot='[01]*'|aria-label='[^']*')/g, "").replace("class='ft-svg'", "class='ft-svg' style='width:100%;max-width:720px;height:auto'")}</a></div></div>`}
      <div class="stack" style="gap:12px"><h2>All family trees</h2>
      <div class="field" style="max-width:480px"><label for="fam-q">Search by family name or tree</label><input type="text" id="fam-q" placeholder="e.g. Henderson"></div>
      <div class="fam-cards" id="fam-all">${(data || []).length ? data.map(treeCard).join("") : `<p class="muted">No family trees yet. Be the first to start one.</p>`}</div></div>
      <p class="fam-fine">${esc(FINE_GENERAL)} <b>Towns:</b> a tree connected to a town also shows on that town's page.</p>
    </section>`);
    $$("[data-leave]", view()).forEach((b) => (b.onclick = () => leaveTree(b.dataset.leave, b, () => render())));
    const out = $("#fam-out"); if (out) out.onclick = async () => { await sb.auth.signOut(); user = null; render(); };
    const hs = $("#fam-home");
    if (hs && user) {
      const cur = (user.user_metadata && user.user_metadata.home_town) || "";
      towns().then((ts) => {
        hs.innerHTML = `<option value="">Choose your home town…</option>` + ts.map((t) => `<option value="${esc(t.slug)}"${t.slug === cur ? " selected" : ""}>${esc(t.name)}, ${esc(t.prov)}</option>`).join("");
      }).catch(() => { hs.innerHTML = `<option value="">Couldn't load towns</option>`; });
      $("#fam-home-save").onclick = async () => {
        const msg = $("#fam-home-msg"), slug = hs.value;
        msg.textContent = "Saving…";
        const { data, error } = await sb.auth.updateUser({ data: { home_town: slug || null } });
        if (error) { msg.textContent = "Couldn't save that. Please try again."; return; }
        user = data.user || user;
        if (window.ttHomeTownChanged) window.ttHomeTownChanged(slug);
        msg.textContent = slug ? "Saved. The train will stop at " + hs.options[hs.selectedIndex].text + " when you visit." : "Cleared.";
      };
    }
    let tm; const q = $("#fam-q");
    if (q) q.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(async () => {
      const { data: d } = await sb.rpc("family_list", { p_town: null, p_q: q.value.trim() || null });
      const box = $("#fam-all"); if (box) box.innerHTML = (d || []).length ? d.map(treeCard).join("") : `<p class="muted">No trees match “${esc(q.value)}”.</p>`;
    }, 250); });
  }

  /* ---------- log in with an emailed code (Dec 22 2026): no password, works in any browser ---------- */
  // Draws an email box, then a code box, inside `box`. Calls done() once the person is logged in.
  function codeLogin(box, label, done) {
    const step1 = (email) => {
      box.innerHTML = `<form class="stack" novalidate style="gap:12px"><p><b>Step 1 of 2.</b> Type your email, then press the button. We'll send you a 6-digit code.</p><div class="field"><label for="fc-email">Your email</label><input type="email" id="fc-email" autocomplete="email" inputmode="email" value="${esc(email || "")}"><span class="hint">No password needed. Your email is never shown on the site.</span></div>
        <p class="fam-err" id="fc-err" role="alert" hidden></p><div class="btns"><button class="btn" type="submit">${esc(label)}</button></div></form>`;
      $("form", box).onsubmit = (e) => { e.preventDefault(); send($("#fc-email").value.trim()); };
    };
    const fail = (m) => { const p = $("#fc-err"); if (p) { p.textContent = m; p.hidden = false; } };
    const send = async (email) => {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Please enter a valid email address.");
      const b = $("button[type=submit]", box); const again = $("#fc-again"); if (again) { again.disabled = true; again.textContent = "Sending…"; } if (b) { b.disabled = true; b.textContent = "Sending your code…"; }
      let out = {};
      try { out = await (await fetch(SB_URL + "/functions/v1/login-code", { method: "POST", headers: { "Content-Type": "application/json", apikey: SB_KEY }, body: JSON.stringify({ email }) })).json(); } catch (x) { out = { error: "Couldn't reach TownTales. Check your connection and try again." }; }
      if (!out.ok) { if (again) { again.disabled = false; again.textContent = "Send a new code"; } if (b) { b.disabled = false; b.textContent = $("#fc-code") ? "Continue" : label; } return fail(out.error || "That didn't send. Please try again or email towntalesinfo@gmail.com."); }
      step2(email, !!again);
    };
    const step2 = (email, resent) => {
      box.innerHTML = `<form class="stack" novalidate style="gap:12px"><p role="status"><b>Step 2 of 2. ${resent ? "We sent a new code." : "Check your email."}</b> We sent a 6-digit code to <b style="overflow-wrap:anywhere">${esc(email)}</b>. ${resent ? "Use the newest email. Older codes no longer work." : "Open your email, find the message from TownTales, then come back to this page."}</p>
        <div class="field"><label for="fc-code">Type the 6 numbers here</label><input type="text" id="fc-code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" style="font-size:1.6rem;letter-spacing:.2em;max-width:260px"></div>
        <p class="fam-err" id="fc-err" role="alert" hidden></p><div class="btns"><button class="btn" type="submit">Continue</button></div>
        <div class="notice info" id="fc-help"><p><b>No code after 2 minutes?</b></p><ol style="margin:6px 0 10px;padding-left:1.3em"><li>Look in your <b>Junk</b> or <b>Spam</b> folder for a message from books@towntales.ca.</li><li>Check that the email address above is spelled right.</li><li>Press <b>Send a new code</b>.</li><li>Still nothing? Email <a href="mailto:towntalesinfo@gmail.com?subject=My%20code%20did%20not%20arrive">towntalesinfo@gmail.com</a> and we'll help.${$("#fs-g") ? " Your tree is kept on this device." : ""}</li></ol>
        <div class="btns"><button type="button" class="btn alt sm" id="fc-again">Send a new code</button><button type="button" class="btn alt sm" id="fc-back">Use a different email</button></div></div></form>`;
      const c = $("#fc-code"); c.focus();
      $("#fc-back").onclick = () => step1(email);
      $("#fc-again").onclick = () => send(email);
      $("form", box).onsubmit = async (e) => {
        e.preventDefault();
        const token = c.value.replace(/\D/g, ""), b = $("button[type=submit]", box);
        if (token.length < 6) return fail("Please type all 6 numbers from the email.");
        b.disabled = true; b.textContent = "One moment…";
        const { data, error } = await sb.auth.verifyOtp({ email, token, type: "email" });
        if (error || !data || !data.user) { b.disabled = false; b.textContent = "Continue"; return fail("That code didn't work. Check the 6 numbers in the newest email from TownTales, or press Send a new code."); }
        user = data.user; done();
      };
    };
    step1("");
  }
  function pageCode() {
    document.title = "Log in · TownTales";
    const next = sessionStorage.getItem("fam-next") || "#families";
    if (user) { location.hash = next.slice(1); return; }
    const m = sessionStorage.getItem("fam-msg") || (next.startsWith("#fam-edit-") ? "Log in with the email you used to save your tree. You'll come straight back to it." : ""); sessionStorage.removeItem("fam-msg");
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:20px"><h1>Log in or join</h1>
      <p class="lede">Type your email and we'll send you a code. New here? The same box makes your free account.</p>
      ${m ? `<div class="notice info">${esc(m)}</div>` : ""}<div class="formbox" id="fc-box" style="max-width:560px"></div>
      <p class="small"><button type="button" class="fam-chip" id="fc-pass">I'd rather use my password</button></p></section>`);
    codeLogin($("#fc-box"), "Email me a code", () => { sessionStorage.removeItem("fam-next"); const same = "#" + next.slice(1) === location.hash; location.hash = next.slice(1); if (same) render(); });
    $("#fc-pass").onclick = () => pageLogin("in");
  }

  /* ---------- start a tree without an account (Dec 22 2026) ---------- */
  // What's typed is kept on this device until it is saved. Keys: "" you, 0 dad, 1 mom, 00 01 dad's parents, 10 11 mom's parents.
  const DRAFT = "tt-tree-draft";
  const SEATS = [["", "You"], ["0", "Your dad"], ["1", "Your mom"], ["00", "Dad's dad"], ["01", "Dad's mom"], ["10", "Mom's dad"], ["11", "Mom's mom"]];
  let draftMem = null; // used when the browser won't let us store anything
  function getDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d && d.p) return d; } catch (e) {} return draftMem || { p: {}, town: "" }; }
  function setDraft(d) { draftMem = d; try { if (d) localStorage.setItem(DRAFT, JSON.stringify(d)); else localStorage.removeItem(DRAFT); } catch (e) {} }
  const draftHas = (d) => Object.values(d.p).some((x) => x && (x.given || "").trim());
  // People beside and below you: d.x = [{ r: "partner" | "child" | "sib", given, surname, gone }]
  const SIDE = { partner: ["Your husband, wife or partner", "+ Husband, wife or partner"], child: ["Your son or daughter", "+ Son or daughter"], sib: ["Your brother or sister", "+ Brother or sister"] };
  // "Smith, John" and "John Smith" both come from cemetery records.
  function memName(n) {
    n = String(n || "").trim(); const c = /^([^,]+),\s*(.+)$/.exec(n);
    if (c && !/^(jr|sr|ii|iii|iv)\.?$/i.test(c[2])) return { given: c[2].trim(), surname: c[1].trim() };
    const w = n.split(/\s+/); return w.length > 1 ? { surname: w.pop(), given: w.join(" ") } : { given: n, surname: "" };
  }
  // Dates that can't be right, in plain words. Only a warning: old records are often wrong, so people can save anyway.
  function dateTrouble(people, unions, only) {
    const P = {}; people.forEach((p) => (P[p.id] = p)); const out = [], nm = (p) => [p.given, p.surname].filter(Boolean).join(" "), say = (ids, s) => { if ((!only || ids.includes(only)) && !out.includes(s)) out.push(s); };
    const b = (p) => p.born_year || null, d = (p) => p.died_year || null, LONG = THIS_YEAR - 110;
    people.forEach((p) => {
      if (b(p) && d(p) && d(p) < b(p)) say([p.id], `${nm(p)} died (${d(p)}) before they were born (${b(p)}).`);
      else if (b(p) && d(p) && d(p) - b(p) > 115) say([p.id], `${nm(p)} would have lived to ${d(p) - b(p)}.`);
      if (p.living && b(p) && b(p) < THIS_YEAR - 115) say([p.id], `${nm(p)} is marked as living, but was born in ${b(p)}.`);
      [p.parent1, p.parent2].forEach((k) => {
        const q = P[k]; if (!q) return;
        if (b(p) && b(q) && b(p) - b(q) < 12) say([p.id, q.id], b(p) <= b(q) ? `${nm(q)} was born (${b(q)}) after their child ${nm(p)} (${b(p)}).` : `${nm(q)} would have been ${b(p) - b(q)} when their child ${nm(p)} was born.`);
        else if (b(p) && d(q) && b(p) > d(q) + 1) say([p.id, q.id], `${nm(q)} died (${d(q)}) before their child ${nm(p)} was born (${b(p)}).`);
        else if (p.living && !b(p) && d(q) && d(q) < LONG) say([p.id, q.id], `${nm(p)} is marked as living, but their parent ${nm(q)} died in ${d(q)}.`);
      });
    });
    (unions || []).forEach((u) => {
      const p = P[u.a], q = P[u.b]; if (!p || !q) return;
      const gone = d(p) && b(q) && d(p) < b(q) ? [p, q] : d(q) && b(p) && d(q) < b(p) ? [q, p] : null;
      if (gone) say([p.id, q.id], `${nm(gone[0])} died (${d(gone[0])}) before their partner ${nm(gone[1])} was born (${b(gone[1])}).`);
      else [[p, q], [q, p]].forEach(([x, y]) => { if (x.living && !b(x) && d(y) && d(y) < LONG) say([p.id, q.id], `${nm(x)} is marked as living, but their partner ${nm(y)} died in ${d(y)}.`); });
    });
    return out;
  }
  const troubleText = (w) => `Please check the dates. ${w.slice(0, 3).join(" ")} If that's right, press the button again to save anyway.`;
  // Rows for the picture and for saving, oldest first so a parent always exists before their child.
  function draftPeople(d) {
    const on = (k) => (!k || !d.down) && d.p[k] && (d.p[k].given || "").trim() && (!k || on(k.slice(0, -1)));
    const side = (r) => (d.down && r === "sib" ? [] : d.x || []).map((x, i) => ({ x, i })).filter((q) => q.x.r === r && (q.x.given || "").trim() && on(""));
    const beside = (q, p1, p2) => ({ id: "x" + q.i, given: q.x.given.trim().slice(0, 80), surname: (q.x.surname || "").trim().slice(0, 80), sex: "", living: !q.x.gone, parent1: p1 || null, parent2: p2 || null });
    const line = SEATS.map((s) => s[0]).filter(on).sort((a, b) => b.length - a.length).map((k) => {
      const x = d.p[k], row = { id: "s" + k, given: x.given.trim().slice(0, 80), surname: (x.surname || "").trim().slice(0, 80), sex: !k ? "" : k.slice(-1) === "0" ? "M" : "F", living: k || d.down ? !x.gone : true };
      row.parent1 = on(k + "0") ? "s" + k + "0" : on(k + "1") ? "s" + k + "1" : null;
      row.parent2 = on(k + "0") && on(k + "1") ? "s" + k + "1" : null;
      if (x.mem) { row.memorial_id = x.mem; row.town = x.memTown; if (x.maiden) row.maiden = x.maiden.slice(0, 80); row.born_label = (x.born || "").slice(0, 40); row.died_label = (x.died || "").slice(0, 40); row.born_year = yearOf(x.born); row.died_year = yearOf(x.died); }
      return row;
    });
    const me = line[line.length - 1], mate = side("partner")[0];
    if (me && (me.parent1 || me.parent2)) side("sib").forEach((q) => line.push(beside(q, me.parent1, me.parent2)));
    if (mate) line.push(beside(mate));
    side("child").forEach((q) => line.push(beside(q, "s", mate ? "x" + mate.i : null)));
    return line;
  }
  const draftUnions = (d) => draftPeople(d).filter((p) => p.id[0] === "x" && d.x[+p.id.slice(1)].r === "partner").map((p) => ({ a: "s", b: p.id }));
  // How the builder asked to be named: first name (unless they choose otherwise), full name, or nothing.
  function builtBy(d) {
    const you = d.p[""] || {}, g = (you.given || "").trim();
    if (d.down || d.by === "none") return "";
    return (d.by === "full" ? [g, (you.surname || "").trim()].filter(Boolean).join(" ") : g.split(/\s+/)[0]).slice(0, 80);
  }
  async function saveDraft(d) {
    const rows = draftPeople(d), you = d.p[""], last = (you.surname || "").trim();
    const title = (d.title || "").trim() || (last ? `The ${last} family` : `${you.given.trim()}'s family`);
    const { data: t, error } = await sb.from("family_trees").insert({ title: title.slice(0, 120), surname: last.slice(0, 80), owner_name: builtBy(d), intro: "", status: "published" }).select("id,slug").single();
    if (error) throw error;
    try {
      if (d.town) { const { error: e } = await sb.from("family_tree_towns").insert({ tree: t.id, town: d.town }); if (e) throw e; }
      const ids = {};
      for (const r of rows) { // one at a time: the database checks that each parent is already in the tree
        const row = Object.assign({}, r, { tree: t.id, parent1: ids[r.parent1] || null, parent2: ids[r.parent2] || null }); delete row.id;
        const { data, error: e } = await sb.from("family_people").insert(row).select("id").single(); if (e) throw e;
        ids[r.id] = data.id;
      }
      for (const u of draftUnions(d)) { const { error: e } = await sb.from("family_unions").insert({ tree: t.id, a: ids[u.a], b: ids[u.b], label: "" }); if (e) throw e; }
      await sb.from("family_trees").update({ root: ids.s }).eq("id", t.id);
    } catch (e) { await sb.from("family_trees").delete().eq("id", t.id); throw e; }
    return t;
  }
  async function pageStart(seq, preTown, memId) {
    document.title = "Start your family tree · TownTales";
    const d = getDraft(), all = await towns().catch(() => []);
    let mem = null;
    if (memId && !Object.values(d.p).some((x) => x && x.mem === memId)) {
      const r = await sb.from("memorials").select("id,town,name,maiden_name,birth_date_label,death_date_label").eq("status", "published").eq("id", memId).maybeSingle().then((x) => x, () => null);
      mem = r && r.data;
      if (mem) { const nm = memName(mem.name); mem.name = [nm.given, nm.surname].filter(Boolean).join(" "); }
    }
    // Someone who already has a tree is asked before starting a second one.
    const own = mem && user ? (await sb.rpc("family_mine").then((x) => x.data || [], () => [])).slice(0, 6) : [];
    if (seq !== renderSeq) return;
    if (preTown && all.some((w) => w.slug === preTown)) d.town = preTown;
    const tn = (all.find((w) => w.slug === d.town) || {}).name;
    if (mem) d.down = false; // came from "Who was this person to you?", which works up from you
    const seat = ([k, label]) => { const x = d.p[k] || {}; if (!k && d.down) label = "The oldest relative you know"; return `<fieldset class="field ft-seat" data-seat="${k}"${k.length === 2 ? " hidden" : ""} style="border:2px solid var(--rule);padding:12px 14px"><legend><b>${label}</b></legend>${!k && d.down ? `<p class="small muted">A great-grandparent, or the first of your family to come here.</p>` : ""}
      <div class="grid2"><div class="field"><label for="fs-g${k}">First name</label><input type="text" id="fs-g${k}" data-f="given" maxlength="80" autocomplete="off" value="${esc(x.given || "")}"></div>
      <div class="field"><label for="fs-s${k}">Last name</label><input type="text" id="fs-s${k}" data-f="surname" maxlength="80" autocomplete="off" value="${esc(x.surname || "")}"></div></div>
      ${k || d.down ? `<label class="fam-check"><input type="checkbox" data-f="gone"${x.gone ? " checked" : ""}><span>Has passed away</span></label>` : ""}</fieldset>`; };
    paint(`<section class="wrap stack" style="padding:28px 16px 56px;gap:18px">
      <p class="eyebrow"><a href="#families">Family trees</a></p><h1>Start your family tree</h1>
      <p class="lede">Type the names you know and watch it grow. It's free, and you don't need an account to start.${tn ? ` It will be connected to <b>${esc(tn)}</b>.` : ""}</p>
      ${own.length ? `<div class="notice info" id="fs-own"><p><b>Add ${esc(mem.name)} to a tree you already have?</b></p><div class="fam-rel">${own.map((t) => `<button type="button" class="fam-chip" data-own="${esc(t.slug)}">${esc(t.title)}</button>`).join("")}</div><p class="fam-err" role="alert" hidden></p><p class="small">Or start a new tree below.</p></div>` : ""}
      ${mem ? `<div class="notice info" id="fs-mem"><p><b>Who was ${esc(mem.name)} to you?</b></p><div class="fam-rel">${SEATS.slice(1).map(([k, l]) => `<button type="button" class="fam-chip" data-who="${k}">${esc(l.replace("Your d", "My d").replace("Your m", "My m"))}</button>`).join("")}<button type="button" class="fam-chip" data-who="down">Great-grandparent or further back</button><button type="button" class="fam-chip" data-who="no">Someone else</button></div></div>` : ""}
      ${mem ? "" : `<div class="stack" style="gap:8px"><b id="fs-way">Where do you want to start?</b><div class="btns" role="group" aria-labelledby="fs-way"><button type="button" class="btn${d.down ? " alt" : ""}" data-way="up" aria-pressed="${!d.down}">↑ Start with me and work up</button><button type="button" class="btn${d.down ? "" : " alt"}" data-way="down" aria-pressed="${!!d.down}">↓ Start with an ancestor and work down</button></div></div>`}
      <div class="ft-start"><div class="stack" style="gap:12px"><p class="notice info" id="fs-tip" role="status" hidden></p>${SEATS.map(seat).join("")}
        <div id="fs-side" class="stack" style="gap:12px"></div>
        <div class="stack" id="fs-adds" style="gap:8px" hidden><b>${d.down ? "Now add their family" : "Who else is in your family?"}</b><div class="btns"><button type="button" class="btn alt sm" id="fs-more" hidden>+ Grandparents</button>${Object.keys(SIDE).filter((r) => !d.down || r !== "sib").map((r) => `<button type="button" class="btn alt sm" data-side="${r}">${SIDE[r][1]}</button>`).join("")}</div>
        <p class="small muted">${d.down ? "Grandchildren and everyone after them: save your tree, then keep working down, one family at a time." : "Aunts, uncles, cousins, nieces, nephews and second marriages: save your tree, then tap anyone to add their family."}</p></div></div>
        <div><div class="fam-chart" id="fs-pic" aria-hidden="true" style="overflow:hidden"></div></div></div>
      <div class="formbox" id="fs-save" style="max-width:640px"><h2>Save your tree</h2><p>Saving is free. After that you can add photos, stories and more relatives, and share it with family.</p>${d.down ? "" : `<fieldset id="fs-by" style="border:0;padding:0;margin:0" class="stack"><legend style="padding:0"><b>How should we show who built this tree?</b> <span class="small muted">Everyone can see this.</span></legend>${[["first", "First name only"], ["full", "My full name"], ["none", "Don't show my name"]].map(([v, l]) => `<label class="fam-check"><input type="radio" name="fs-by" value="${v}"${(d.by || "first") === v ? " checked" : ""}><span>${l}</span></label>`).join("")}</fieldset>`}<div id="fs-savebox"></div><p class="fam-err" id="fs-err" role="alert" hidden></p></div>
      <p class="fam-fine">Saved trees can be seen by anyone. Living people show by first name only. ${d.down ? "" : "You can change how your own name shows any time in Tree settings. "}You can make your tree private, rename it or delete it any time.</p></section>`);
    const root = view(), form = $(".ft-start", root);
    $$("[data-way]", root).forEach((b) => (b.onclick = () => {
      const down = b.dataset.way === "down"; if (down === !!d.down) return;
      // Each way keeps its own names, so switching never mixes you up with your great-grandfather.
      const other = d.other || { p: {}, x: [] }; d.other = { p: d.p, x: d.x || [] }; d.p = other.p; d.x = other.x; d.down = down;
      if (down && !d.p[""]) d.p[""] = { gone: true };
      setDraft(d); render();
    }));
    const named = (k) => !!(d.p[k] && (d.p[k].given || "").trim());
    $("#fs-more").onclick = () => { d.more = true; setDraft(d); draw(); const f = $$("[data-seat]", form).find((x) => x.dataset.seat.length === 2 && !x.hidden); if (f) $("input", f).focus(); };
    const draw = () => {
      if ($("#fs-tip").dataset.k && named($("#fs-tip").dataset.k)) $("#fs-tip").hidden = true;
      const people = draftPeople(d);
      const pic = $("#fs-pic"); if (pic && TT()) pic.innerHTML = TT().screen({ people, unions: draftUnions(d), root: d.p[""] && (d.p[""].given || "").trim() ? "s" : undefined }, { edit: true }).svg.replace(/(<svg [^>]*?) width='[0-9.]+' height='[0-9.]+'/g, "$1").replace(/ tabindex='0'/g, "").replace(/class='ft-svg'/g, "class='ft-svg' style='width:100%;height:auto'");
      $$("[data-seat]", form).forEach((f) => { const k = f.dataset.seat; if (k.length === 2) f.hidden = !named(k) && !(d.more && named(k[0])); if (d.down && k) f.hidden = true; });
      $("#fs-more").hidden = d.down || !!d.more || !(named("0") || named("1"));
      $("#fs-adds").hidden = !named("");
      $$("[data-side]", form).forEach((b) => (b.hidden = b.dataset.side === "partner" ? (d.x || []).some((x) => x.r === "partner") : b.dataset.side === "sib" ? !(named("0") || named("1")) : false));
    };
    const drawSide = (focus) => {
      $("#fs-side").innerHTML = (d.x || []).map((x, i) => `<fieldset class="field ft-seat" data-x="${i}" style="border:2px solid var(--rule);padding:12px 14px"><legend><b>${d.down ? SIDE[x.r][0].replace("Your", "Their") : SIDE[x.r][0]}</b></legend>
        <div class="grid2"><div class="field"><label for="fx-g${i}">First name</label><input type="text" id="fx-g${i}" data-f="given" maxlength="80" autocomplete="off" value="${esc(x.given || "")}"></div>
        <div class="field"><label for="fx-s${i}">Last name</label><input type="text" id="fx-s${i}" data-f="surname" maxlength="80" autocomplete="off" value="${esc(x.surname || "")}"></div></div>
        <div class="fam-rel" style="justify-content:space-between"><label class="fam-check"><input type="checkbox" data-f="gone"${x.gone ? " checked" : ""}><span>Has passed away</span></label><button type="button" class="fam-chip" data-rmx="${i}">Remove</button></div></fieldset>`).join("");
      $$("[data-rmx]", form).forEach((b) => (b.onclick = () => { d.x.splice(+b.dataset.rmx, 1); setDraft(d); drawSide(); draw(); }));
      if (focus) $("#fx-g" + (d.x.length - 1)).focus();
    };
    $$("[data-side]", form).forEach((b) => (b.onclick = () => { (d.x = d.x || []).push(d.down && b.dataset.side === "child" ? { r: "child", surname: (d.p[""] || {}).surname || "" } : { r: b.dataset.side }); setDraft(d); drawSide(true); draw(); }));
    let tm; form.addEventListener("input", (e) => {
      const f = e.target.closest("[data-seat],[data-x]"), n = e.target.dataset.f; if (!f || !n) return;
      const k = f.dataset.seat, x = f.dataset.x ? d.x[+f.dataset.x] : d.p[k] || (d.p[k] = {}); x[n] = n === "gone" ? e.target.checked : e.target.value;
      if (x.mem && n === "given") { delete x.mem; } // a different person now
      setDraft(d); clearTimeout(tm); tm = setTimeout(draw, 150);
    });
    // Dads and dads' parents usually share the last name: fill it in when the box is empty, still easy to change.
    form.addEventListener("focusin", (e) => {
      const sx = e.target.closest("[data-x]"), kin = sx && d.x[+sx.dataset.x];
      if (kin && kin.r !== "partner" && e.target.dataset.f === "surname" && !e.target.value && (d.p[""] || {}).surname) { e.target.value = d.p[""].surname; e.target.dispatchEvent(new Event("input", { bubbles: true })); e.target.select(); return; }
      const f = e.target.closest("[data-seat]"), k = f && f.dataset.seat; if (!k || e.target.dataset.f !== "surname" || e.target.value || k.slice(-1) !== "0") return;
      const from = d.p[k.slice(0, -1)], s = from && from.surname; if (s) { e.target.value = s; e.target.dispatchEvent(new Event("input", { bubbles: true })); e.target.select(); }
    });
    $$("[data-who]", root).forEach((b) => (b.onclick = () => {
      const k = b.dataset.who, nm = memName(mem.name), w = [nm.given], last = nm.surname;
      const who = { given: nm.given, surname: last, maiden: mem.maiden_name || "", gone: true, mem: mem.id, memTown: mem.town, born: mem.birth_date_label || "", died: mem.death_date_label || "" };
      if (k === "down") { // too far back for the seats here: start with them and work down
        if (Object.values(d.p).some((x) => x && (x.given || "").trim())) d.other = { p: d.p, x: d.x || [] };
        d.p = { "": who }; d.x = []; d.down = true; setDraft(d);
        location.hash = "fam-new" + (d.town ? "~" + d.town : ""); return;
      }
      $("#fs-mem").remove();
      if (k === "no") return;
      const up = k.length === 2 && !((d.p[k[0]] || {}).given || "").trim();
      d.p[k] = who;
      setDraft(d);
      const f = $(`[data-seat="${k}"]`, form); $("[data-f=given]", f).value = w.join(" "); $("[data-f=surname]", f).value = last; $("[data-f=gone]", f).checked = true;
      draw(); if (up) { $("#fs-tip").hidden = false; $("#fs-tip").dataset.k = k[0]; $("#fs-tip").textContent = `Now add your ${k[0] === "0" ? "dad" : "mom"}'s name and ${mem.name} will join the tree.`; $("#fs-g" + k[0]).focus(); } else $("#fs-g").focus();
    }));
    // Adding a grave to a tree they already have: ask how this person is related, so they join the family and don't float beside it.
    $$("[data-own]", root).forEach((b) => (b.onclick = async () => {
      const box = $("#fs-own"), bs = $$("[data-own]", root), e = $(".fam-err", box), slug = b.dataset.own; bs.forEach((q) => (q.disabled = true)); e.hidden = true;
      const oops = (x, m) => { e.textContent = m || "That didn't save. Please try again."; e.hidden = false; $$("button", box).forEach((q) => (q.disabled = false)); };
      const open = (h, m) => { location.hash = "fam-edit-" + slug; if (window.ttConfirm) window.ttConfirm(h, m); };
      try {
        const { data: t, error } = await sb.rpc("family_get", { p_slug: slug }); if (error || !t || !t.id) throw error || new Error("no tree");
        if (t.people.some((p) => p.memorial && p.memorial.id === mem.id)) return open(`${mem.name} is already in this tree`, "Tap them to add their family.");
        const nm = memName(mem.name), born = (mem.birth_date_label || "").slice(0, 40), died = (mem.death_date_label || "").slice(0, 40), first = nm.given.split(/\s+/)[0] || mem.name;
        const row = { tree: t.id, given: nm.given.slice(0, 80), surname: nm.surname.slice(0, 80), maiden: (mem.maiden_name || "").slice(0, 80), living: false, memorial_id: mem.id, town: mem.town, born_label: born, died_label: died, born_year: yearOf(born), died_year: yearOf(died) };
        const list = t.people.slice().sort((x, y) => fullName(x).localeCompare(fullName(y))), P = {}; list.forEach((p) => (P[p.id] = p));
        const add = async (rel, of) => {
          const extra = rel === "child" ? { parent1: of.id } : rel === "sibling" ? { parent1: of.parent1, parent2: of.parent2 } : {};
          const { data: n, error: x } = await sb.from("family_people").insert(Object.assign({}, row, extra)).select("id").single(); if (x) throw x;
          let e2 = null;
          if (rel === "parent") e2 = (await sb.from("family_people").update({ [!of.parent1 ? "parent1" : "parent2"]: n.id }).eq("id", of.id)).error;
          if (rel === "partner") e2 = (await sb.from("family_unions").insert({ tree: t.id, a: of.id, b: n.id, label: "" })).error;
          if (rel && !e2) open(`${mem.name} is in your tree`, `Joined to ${fullName(of)}. Tap them to add more of their family.`);
          else open(`${mem.name} is in your tree`, `They aren't joined to anyone yet. When you know how they fit, tap them, then press "To their parent", "To their child" or "To their partner".`);
        };
        if (!list.length) return await add("");
        box.innerHTML = `<form class="stack" novalidate style="gap:12px"><p><b>How is ${esc(mem.name)} related to someone in ${esc(t.title)}?</b></p>
          <div class="grid2"><div class="field"><label for="fo-rel">${esc(first)} is the</label><select id="fo-rel"><option value="">Choose one</option><option value="parent">mother or father of</option><option value="child">son or daughter of</option><option value="partner">husband, wife or partner of</option><option value="sibling">brother or sister of</option></select></div>
          <div class="field"><label for="fo-who">This person</label><select id="fo-who"><option value="">Choose one</option>${list.map((p) => `<option value="${esc(p.id)}">${esc(fullName(p))}${p.born_year || p.died_year ? ` (${esc([p.born_year || "", p.died_year || ""].join(" to ").replace(/^ to /, "died ").replace(/^(\d+) to $/, "born $1"))})` : ""}</option>`).join("")}</select></div></div>
          <p class="fam-err" role="alert" hidden></p><div class="btns"><button class="btn" type="submit">Add ${esc(first)}</button><button class="btn alt" type="button" id="fo-skip">I'm not sure yet</button></div></form>`;
        const f = $("form", box), er = $(".fam-err", box); let warn = ""; $("#fo-rel").focus();
        const bad = (m) => { er.textContent = m; er.hidden = false; $$("button", box).forEach((q) => (q.disabled = false)); };
        const go = async (rel, of) => { $$("button", box).forEach((q) => (q.disabled = true)); er.hidden = true; try { await add(rel, of); } catch (x) { bad("That didn't save. Please try again."); } };
        $("#fo-skip").onclick = () => go("");
        f.onsubmit = (ev) => {
          ev.preventDefault(); const rel = $("#fo-rel").value, of = P[$("#fo-who").value]; er.hidden = true;
          if (!rel || !of) return bad("Please choose from both lists, or press “I'm not sure yet”.");
          if (rel === "parent" && of.parent1 && of.parent2) return bad(`${fullName(of)} already has two parents in this tree. Choose someone else.`);
          if (rel === "sibling" && !of.parent1 && !of.parent2) return bad(`Brothers and sisters are joined through their parents, and ${fullName(of)} has none in this tree yet. Choose someone else, or press “I'm not sure yet”.`);
          const me = Object.assign({ id: "new" }, row, rel === "child" ? { parent1: of.id } : rel === "sibling" ? { parent1: of.parent1, parent2: of.parent2 } : {});
          const ppl = list.map((p) => (p === of && rel === "parent" ? Object.assign({}, p, p.parent1 ? { parent2: "new" } : { parent1: "new" }) : p)).concat([me]);
          const w = dateTrouble(ppl, rel === "partner" ? [{ a: of.id, b: "new" }] : [], "new");
          if (w.length && warn !== w.join()) { warn = w.join(); return bad(troubleText(w)); }
          go(rel, of);
        };
      } catch (x) { oops(x); }
    }));
    const err = (m) => { const p = $("#fs-err"); p.textContent = m; p.hidden = !m; };
    const ready = () => { if (!((d.p[""] || {}).given || "").trim()) { err(d.down ? "Please type the oldest relative's first name first, at the top." : "Please type your own first name first, at the top."); $("#fs-g").focus(); return false; } if (!d.down && !named("0") && !named("1") && (d.x || []).some((x) => x.r === "sib" && (x.given || "").trim())) { err("Please add your dad's or mom's name, so your brother or sister can join the tree."); $("#fs-g0").focus(); return false; } err(""); return true; };
    let warned = "";
    const datesOk = () => { const w = dateTrouble(draftPeople(d), draftUnions(d)); if (!w.length || warned === w.join()) return true; warned = w.join(); err(troubleText(w)); return false; };
    const finish = async () => {
      const box = $("#fs-savebox"); box.innerHTML = `<p role="status">Saving your tree…</p>`;
      try {
        const t = await saveDraft(d); setDraft(null); if (d.down) sessionStorage.setItem("fam-down", "1");
        location.hash = "fam-edit-" + t.slug;
        if (window.ttConfirm) window.ttConfirm("Your tree is saved", d.down ? "Now keep working down: add their children, then their grandchildren." : "Tap anyone to add their family, a photo or a story.");
      } catch (x) { if (window.ttSendError) window.ttSendError("save family tree", errMsg(x), d.town); saveUi(); err("Your tree didn't save, but nothing is lost: the names are still here. Please press Save my tree again, or email towntalesinfo@gmail.com."); }
    };
    $$("#fs-by input", root).forEach((r) => (r.onchange = () => { d.by = r.value; setDraft(d); }));
    const saveUi = () => {
      const box = $("#fs-savebox");
      if (user) { box.innerHTML = `<button type="button" class="btn" id="fs-go">Save my tree</button>`; $("#fs-go").onclick = () => ready() && datesOk() && finish(); return; }
      codeLogin(box, "Save my tree", finish);
      box.addEventListener("submit", (e) => { if (!ready() || !datesOk()) { e.preventDefault(); e.stopPropagation(); } }, true);
    };
    saveUi(); drawSide(); draw();
  }

  /* ---------- login ---------- */
  function pageLogin(mode) {
    document.title = "Sign in · Family trees · TownTales";
    mode = mode || "in";
    const next = sessionStorage.getItem("fam-next") || "#families";
    if (user) { location.hash = next.slice(1); return; }
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:20px">
      <p class="eyebrow"><a href="#families">Family trees</a></p><h1>${mode === "up" ? "Create your free account" : mode === "forgot" ? "Reset your password" : "Sign in to build a tree"}</h1>
      <p class="lede">You only need an account to build or edit a tree. Anyone can view published trees.</p>
      <form class="formbox" id="fam-auth" novalidate>
        <div class="fam-tabs"><button type="button" class="btn sm ${mode === "in" ? "" : "alt"}" data-m="in">Sign in</button><button type="button" class="btn sm ${mode === "up" ? "" : "alt"}" data-m="up">Create account</button></div>
        ${mode === "up" ? `<div class="field"><label for="fa-name">Your name <span class="muted small">(shown on your trees as “Built by”)</span></label><input type="text" id="fa-name" autocomplete="name" maxlength="80"></div>` : ""}
        <div class="field"><label for="fa-email">Email</label><input type="email" id="fa-email" autocomplete="email" required></div>
        ${mode !== "forgot" ? `<div class="field"><label for="fa-pass">Password ${mode === "up" ? `<span class="muted small">(8 characters or more)</span>` : ""}</label><input type="password" id="fa-pass" autocomplete="${mode === "up" ? "new-password" : "current-password"}" minlength="8" required></div>` : ""}
        <p class="fam-err" id="fa-err" hidden></p><p class="fam-ok" id="fa-ok" hidden></p>
        <div class="btns"><button class="btn" type="submit">${mode === "up" ? "Create account" : mode === "forgot" ? "Email me a reset link" : "Sign in"}</button>${mode === "in" ? `<button type="button" class="fam-chip" data-m="forgot">Forgot password?</button>` : ""}</div>
        <p class="fam-fine">We use your email only to sign you in. It is never shown on the site.</p>
      </form></section>`);
    $$("#fam-auth [data-m]").forEach((b) => (b.onclick = () => pageLogin(b.dataset.m)));
    $("#fam-auth").onsubmit = async (e) => {
      e.preventDefault();
      const err = $("#fa-err"), ok = $("#fa-ok"); err.hidden = ok.hidden = true;
      const email = $("#fa-email").value.trim(), pass = $("#fa-pass") ? $("#fa-pass").value : "";
      const btn = e.submitter || $("#fam-auth button[type=submit]"); btn.disabled = true;
      try {
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Please enter a valid email address.");
        if (mode === "forgot") {
          const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/" });
          if (error) throw error;
          ok.textContent = "If that email has an account, a reset link is on its way."; ok.hidden = false;
        } else if (mode === "up") {
          if (pass.length < 8) throw new Error("Please use a password of at least 8 characters.");
          const name = ($("#fa-name").value || "").trim();
          const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { name }, emailRedirectTo: location.origin + "/" } });
          if (error) throw error;
          if (data.session) { user = data.session.user; location.hash = next.slice(1); }
          else { ok.textContent = "Almost done. Check your email and click the link to confirm your account, then come back and sign in."; ok.hidden = false; }
        } else {
          const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
          if (error) throw error;
          user = data.user; sessionStorage.removeItem("fam-next"); location.hash = next.slice(1);
        }
      } catch (x) { err.textContent = errMsg(x); err.hidden = false; }
      btn.disabled = false;
    };
  }
  function pageReset() {
    document.title = "New password · TownTales";
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:20px"><h1>Choose a new password</h1>
      <form class="formbox" id="fam-rs"><div class="field"><label for="fr-pass">New password</label><input type="password" id="fr-pass" minlength="8" autocomplete="new-password" required></div>
      <p class="fam-err" id="fr-err" hidden></p><div class="btns"><button class="btn" type="submit">Save password</button></div></form></section>`);
    $("#fam-rs").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#fr-err"); err.hidden = true;
      const { error } = await sb.auth.updateUser({ password: $("#fr-pass").value });
      if (error) { err.textContent = errMsg(error); err.hidden = false; return; }
      location.hash = "families";
    };
  }
  function needLogin(next) { sessionStorage.setItem("fam-next", next); location.hash = "fam-login"; }

  /* ---------- tree picture (drawn by towntales-tree.js) ---------- */
  const TT = () => window.TTTree;
  let zoom = 0, lastScroll = null; // zoom 0 = pick a readable size for this screen
  function related(t) {
    const P = {}; t.people.forEach((p) => (P[p.id] = p));
    return { P, parentsOf: (p) => TT().parentsOf(P, p) };
  }
  // Where boxes have been dragged: from the database, or kept on this device until the database can store it.
  const posKey = (t) => "tt-tree-pos:" + t.id;
  function withPos(t) {
    if (t.pos === undefined) { try { t.pos = JSON.parse(localStorage.getItem(posKey(t)) || "{}"); } catch (e) { t.pos = {}; } t.posLocal = true; }
    else if (!t.pos) t.pos = {};
    return t;
  }
  async function savePos(t, id, xy) {
    if (xy) t.pos[id] = xy; else delete t.pos[id];
    if (t.posLocal) { try { localStorage.setItem(posKey(t), JSON.stringify(t.pos)); } catch (e) {} return; }
    const { error } = await sb.from("family_people").update({ pos_x: xy ? xy[0] : null, pos_y: xy ? xy[1] : null }).eq("id", id);
    if (error) note(errMsg(error));
  }
  const tool = (name, icon, label, toggle) => `<button type="button" data-${toggle ? "tool" : "do"}="${name}"${toggle ? ` aria-pressed="false"` : ""}><b aria-hidden="true">${icon}</b>${label}</button>`;
  let drawn = null; // the layout now on screen, used while dragging
  function chartHTML(t, edit) {
    if (t.helper && t.pos === undefined) t.pos = {};
    withPos(t);
    if (!edit && !t.people.length) return `<div class="fam-chart"><p class="muted" style="padding:22px">No one has been added to this tree yet.</p></div>`;
    const d = (drawn = TT().screen(t, { edit, plus: edit, split: true }));
    const tools = [
      t.helper ? tool("sgadd", "⊞", "Add a person") + `<button type="button" data-sgtip><b aria-hidden="true">✎</b>Change someone</button>` : "",
      edit && t.people.length ? `<button type="button" data-down><b aria-hidden="true">↓</b>Work down</button>` : "",
      edit ? tool("add", "⊞", "Add box") + tool("arrow", "↑", "Arrow", true) + tool("partner", "♥", "Partner", true) + tool("move", "✥", "Move", true) + tool("erase", "✕", "Erase arrow", true) + tool("tidy", "↺", "Tidy up") : "",
      `<button type="button" data-zoom="in" aria-label="Zoom in"><b>+</b>Zoom</button><button type="button" data-zoom="out" aria-label="Zoom out"><b>−</b>Zoom</button><button type="button" data-zoom="fit"><b aria-hidden="true">⤢</b>See all</button>`,
      t.people.length ? `<button type="button" data-print><b aria-hidden="true">⎙</b>Print</button>` : "",
    ].join("");
    return `<div class="ft-work"><div class="ft-tools" role="toolbar" aria-label="Tree tools">${tools}</div>
      <div class="fam-chart" id="fam-chart" data-w="${d.w}" data-h="${d.h}" data-tool="select">${d.svg}</div></div>`;
  }
  function setZoom(z, keepBottom) {
    const c = $("#fam-chart"), svg = c && $("svg.ft-svg", c); if (!svg) return;
    const w = +c.dataset.w, h = +c.dataset.h;
    zoom = Math.max(0.12, Math.min(1.6, z));
    $$("svg.ft-svg, .ft-bg", c).forEach((v) => { v.setAttribute("width", Math.round(w * zoom)); v.setAttribute("height", Math.round(h * zoom)); });
    if (keepBottom) {
      const start = $(".ft-slot.start", svg) || $(`[data-pid="${keepBottom}"]`, svg);
      c.scrollTop = c.scrollHeight;
      if (start) { const r = start.getBoundingClientRect(), b = c.getBoundingClientRect(); c.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2; if (r.top < b.top + 8) c.scrollTop += r.top + r.height / 2 - b.top - b.height / 2; }
    }
  }
  function printTree(t) {
    let box = $("#ft-print");
    if (!box) { box = document.createElement("div"); box.id = "ft-print"; document.body.appendChild(box); }
    box.innerHTML = TT().pages(withPos(t), { title: t.title }).join("");
    document.body.classList.add("ft-printing");
    window.addEventListener("afterprint", () => { document.body.classList.remove("ft-printing"); box.innerHTML = ""; }, { once: true });
    const imgs = $$("image", box).map((im) => new Promise((res) => { const i = new Image(); i.onload = i.onerror = res; i.src = im.getAttribute("href"); }));
    Promise.race([Promise.all(imgs), new Promise((res) => setTimeout(res, 3000))]).then(() => window.print());
  }
  function galleryHTML(t, only) {
    const list = (t.photos || []).filter((f) => !only || (f.people || []).includes(only));
    if (!list.length) return "";
    const nameOf = (pid) => { const q = t.people.find((x) => x.id === pid); return q ? fullName(q) : ""; };
    return `<div class="fam-gal">${list.map((f) => `<figure><a href="${esc(f.url)}" target="_blank" rel="noopener" data-gal-url="${esc(f.url)}"><img src="${esc(f.url)}" alt="${esc(f.caption || "Family photo")}" loading="lazy"></a><figcaption>${f.caption ? esc(f.caption) : ""}${f.year ? ` <span class="muted">(${esc(f.year)})</span>` : ""}${(f.people || []).length && !only ? `<span class="fam-tags">${f.people.map((pid) => nameOf(pid) ? `<button type="button" class="fam-chip" data-go="${esc(pid)}">${esc(nameOf(pid))}</button>` : "").join("")}</span>` : ""}</figcaption></figure>`).join("")}</div>`;
  }
  // Everything we have of one person: their own photo first (the cover), then every family photo they're tagged in.
  function photosOf(t, p) {
    const out = (t.photos || []).filter((f) => (f.people || []).includes(p.id) && f.url !== p.photo_url).map((f) => ({ url: f.url, cap: [f.caption, f.year ? `(${f.year})` : ""].filter(Boolean).join(" ") }));
    return p.photo_url ? [{ url: p.photo_url, cap: fullName(p) }].concat(out) : out;
  }
  const coverHTML = (t, p) => { const l = photosOf(t, p); return l.length ? `<div class="fam-cover"><button type="button" data-photos="${esc(p.id)}" aria-label="See ${l.length === 1 ? "the photo" : `all ${l.length} photos`} of ${esc(fullName(p))}"><img src="${esc(l[0].url)}" alt=""><span>${l.length === 1 ? "See photo" : `See all ${l.length} photos`}</span></button></div>` : ""; };
  const wireCover = (t, root) => $$("[data-photos]", root).forEach((b) => (b.onclick = () => { const p = t.people.find((q) => q.id === b.dataset.photos); if (p && window.ttPhotos) window.ttPhotos(photosOf(t, p), 0); }));
  function linksHTML(p) {
    const out = [];
    if (p.town && p.town_name) out.push(`<a class="fam-chip" href="/${esc(p.town)}">${esc(p.town_name)}</a>`);
    if (p.memorial) out.push(`<a class="fam-chip" href="/${esc(p.memorial.town)}/remembrance/${encodeURIComponent(p.memorial.id)}">Remembrance page</a>`);
    if (p.history_family && p.history_town) out.push(`<a class="fam-chip" href="/${esc(p.history_town)}/family-history/${encodeURIComponent(p.history_family)}">${esc(p.history_family)} family history</a>`);
    return out.length ? `<div class="fam-rel"><b>See also:</b>${out.join("")}</div>` : "";
  }
  // Families whose builders agreed someone is in both trees.
  function linkedHTML(t) {
    const P = related(t).P, by = {};
    (t.links || []).forEach((l) => { const p = P[l.person]; if (p) (by[l.slug] = by[l.slug] || { l, who: [] }).who.push(fullName(p)); });
    const v = Object.values(by); if (!v.length) return "";
    return `<div class="formbox" id="fam-linked" style="gap:8px"><h2 style="font-size:1.25rem">Linked families</h2>${v.map(({ l, who }) => `<p><a href="#fam-${esc(l.slug)}">${esc(l.title)}</a>${l.owner_name ? `, built by ${esc(l.owner_name)}` : ""}<br><span class="small muted">In both trees: ${esc(who.join(", "))}</span></p>`).join("")}</div>`;
  }
  function detailHTML(t, id, L) {
    const p = L.P[id]; if (!p) return "";
    const priv = p.living && p.surname === undefined;
    const chip = (q) => `<button type="button" class="fam-chip" data-go="${esc(q.id)}">${esc(fullName(q))}</button>`;
    const parents = L.parentsOf(p).map((x) => L.P[x]);
    const sp = t.unions.filter((u) => u.a === id || u.b === id).map((u) => ({ q: L.P[u.a === id ? u.b : u.a], label: u.label })).filter((x) => x.q);
    const kids = t.people.filter((q) => q.parent1 === id || q.parent2 === id);
    const facts = priv ? [] : [
      p.born_label || p.born_place ? `<b>Born:</b> ${esc([p.born_label, p.born_place].filter(Boolean).join(", "))}` : "",
      p.died_label || p.died_place ? `<b>Died:</b> ${esc([p.died_label, p.died_place].filter(Boolean).join(", "))}` : "",
    ].filter(Boolean);
    return `<div class="fam-detail" id="fam-detail">
      <div class="btns" style="justify-content:flex-end">${t.mine || !user ? `<a class="btn sm" data-own="${esc(id)}" href="#fam-edit-${esc(t.slug)}">${t.mine ? "Add family or edit" : "My tree: log in to edit"}</a>` : ""}${t.helper && t.room && t.room.paid ? `<button type="button" class="btn sm" data-hpadd="${esc(id)}">+ Add photos</button>` : ""}${t.helper ? `<button type="button" class="btn sm" data-sg="edit">Suggest a change</button><button type="button" class="btn alt sm" data-sg="remove">Suggest removing</button>` : ""}<button type="button" class="btn alt sm" data-close>Close</button></div>
      <div class="stack" style="gap:6px"><h2>${esc(fullName(p))}</h2>${p.maiden ? `<p class="muted">née ${esc(p.maiden)}</p>` : ""}${priv ? `<p class="muted">This person is marked as living, so their details are private.</p>` : facts.map((f) => `<p>${f}</p>`).join("")}</div>
      ${!priv ? coverHTML(t, p) : ""}
      ${!priv && p.bio ? `<p style="white-space:pre-wrap">${esc(p.bio)}</p>` : ""}
      ${!priv ? linksHTML(p) : ""}
      ${!priv && t.links && t.links.some((l) => l.person === id) ? `<div class="fam-rel"><b>Also in:</b>${t.links.filter((l) => l.person === id).map((l) => `<a class="fam-chip" href="#fam-${esc(l.slug)}">${esc(l.title)}</a>`).join("")}</div>` : ""}
      ${parents.length ? `<div class="fam-rel"><b>Parents:</b>${parents.map(chip).join("")}</div>` : ""}
      ${sp.length ? `<div class="fam-rel"><b>Spouse${sp.length > 1 ? "s" : ""}:</b>${sp.map((x) => chip(x.q) + (x.label ? `<span class="small muted">${esc(x.label)}</span>` : "")).join("")}</div>` : ""}
      ${kids.length ? `<div class="fam-rel"><b>Children:</b>${kids.map(chip).join("")}</div>` : ""}
    </div>`;
  }
  // Wires the picture: zoom, print, and tapping a box. onPick(personId) and onSlot(path) replace the story pop-up when editing.
  function wireChart(t, root, onPick, onSlot) {
    const L = related(t), bottom = TT().pickRoot(t);
    const close = () => { const s = $("#fam-detail-slot", root); if (s) s.innerHTML = ""; $$("[data-pid].on", root).forEach((n) => n.classList.remove("on")); };
    const pick = (id) => {
      $$("[data-pid]", root).forEach((n) => n.classList.toggle("on", n.getAttribute("data-pid") === id));
      if (onPick) return onPick(id);
      const slot = $("#fam-detail-slot", root); if (!slot) return;
      slot.innerHTML = detailHTML(t, id, L);
      slot.scrollTop = 0;
      slot.onclick = (e) => { if (e.target === slot || e.target.closest("[data-close]")) close(); };
      $$("[data-go]", slot).forEach((b) => (b.onclick = () => pick(b.dataset.go)));
      wireCover(t, slot);
      $$("[data-own]", slot).forEach((b) => (b.onclick = () => sessionStorage.setItem("fam-open", b.dataset.own))); // the edit page opens at this person
      $$("[data-hpadd]", slot).forEach((b) => (b.onclick = () => { close(); const f = $("#hp-form"); if (!f) return; $$(".fam-tagpick input", f).forEach((c) => (c.checked = c.value === b.dataset.hpadd)); f.scrollIntoView({ block: "start" }); }));
      $$("[data-sg]", slot).forEach((b) => (b.onclick = () => suggestForm(t, b.dataset.sg, id)));
    };
    const tap = (el) => {
      if (el.hasAttribute("data-pid")) return pick(el.getAttribute("data-pid"));
      if (onSlot) onSlot(el.getAttribute("data-slot"), el.classList.contains("locked"));
    };
    const area = $("#ft-area", root) || root;
    $$("[data-pid],[data-slot]", area).forEach((n) => {
      n.onclick = () => tap(n);
      if (n.namespaceURI === "http://www.w3.org/2000/svg") n.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(n); } };
    });
    const c = $("#fam-chart", root);
    if (c && c.dataset.w) {
      const fit = () => Math.min(1, (c.clientWidth - 4) / +c.dataset.w, (window.innerHeight * 0.78 - 4) / +c.dataset.h);
      const L2 = drawn.layout;
      if (lastScroll && lastScroll.slug === t.slug && zoom) { setZoom(zoom); c.scrollLeft = lastScroll.x + (L2.ax - lastScroll.ax) * zoom; c.scrollTop = lastScroll.y + (L2.ay - lastScroll.ay) * zoom; }
      else setZoom(Math.max(Math.min(1, (c.clientWidth - 4) / +c.dataset.w), 0.72), bottom || true);
      const keep = () => (lastScroll = { slug: t.slug, x: c.scrollLeft, y: c.scrollTop, ax: L2.ax, ay: L2.ay });
      c.onscroll = keep; keep();
      $$("[data-zoom]", root).forEach((b) => (b.onclick = () => (b.dataset.zoom === "fit" ? setZoom(fit()) : setZoom(zoom * (b.dataset.zoom === "in" ? 1.25 : 0.8)))));
      $$("[data-print]", root).forEach((b) => (b.onclick = () => printTree(t)));
    }
    return pick;
  }

  /* ---------- tree page ---------- */
  // Asks as someone who is not signed in, so the answer is exactly what a visitor gets.
  async function asVisitor(fn, args) {
    const r = await fetch(SB_URL + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    return r.ok ? { data: await r.json(), error: null } : { data: null, error: new Error("We couldn't load the visitor view. Please try again.") };
  }
  async function pageTree(seq, slug0) {
    const slug = slug0.split("~")[0], asV = slug0.split("~")[1] === "visitor", me = asV ? null : user, rpc = asV ? asVisitor : (fn, a) => sb.rpc(fn, a);
    const back = asV ? `<div class="notice info" id="fam-preview" role="note" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between"><span><b>This is what visitors see</b> when they aren't signed in.</span><a class="btn sm" href="#fam-edit-${esc(slug)}">Back to editing</a></div>` : "";
    const [{ data: t0, error }, { data: photos }, hv, lk] = await Promise.all([rpc("family_get", { p_slug: slug }), rpc("family_photos_get", { p_slug: slug }).then((r) => r, () => ({ data: [] })), me ? sb.rpc("family_helper_view", { p_slug: slug }).then((r) => r, () => ({ data: null })) : Promise.resolve({ data: null }), rpc("family_links_get", { p_slug: slug }).then((r) => r, () => ({ data: null }))]);
    if (error) throw error;
    const t = (hv && hv.data && hv.data.helper && hv.data) || t0; // helpers see the whole tree, including living people
    // The helper copy has no box positions or bottom box of its own: take them from the builder's tree so it looks the same as theirs.
    if (t && t.helper) { t.root = t0 ? t0.root : t.root; t.pos = t0 && t0.pos ? t0.pos : {}; if (t0) t.slug = t0.slug; } else if (t && !t.helper && t.pos === undefined) t.pos = {};
    if (t && t.helper) { const r = await sb.rpc("family_photo_room", { p_tree: t.id }).then((x) => x.data, () => null); t.room = r && r.limit ? r : null; } // paid trees: helpers can add photos too
    if (seq !== renderSeq) return;
    if (t) { t.photos = Array.isArray(photos) ? photos : []; t.links = lk && Array.isArray(lk.data) ? lk.data : []; }
    if (!t) { paint(`<section class="wrap stack" style="padding:40px 16px">${back}<h1>Tree not found</h1><p class="muted">It may have been removed or made private.</p><p><a href="#families">See all family trees</a></p></section>`); return; }
    document.title = t.title + " · Family trees · TownTales";
    const link = location.origin + "/#fam-" + t.slug;
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:22px">
      ${back}<p class="eyebrow"><a href="#families">Family trees</a>${t.towns.map((w) => ` · <a href="/${esc(w.slug)}">${esc(w.name)}</a>`).join("")}</p>
      <div class="fam-hero"><div class="stack" style="gap:8px"><h1>${esc(t.title)}</h1>${t.owner_name ? `<p class="hand">Built by ${esc(t.owner_name)}</p>` : ""}${t.status !== "published" ? `<p><span class="pill warn">${t.status === "draft" ? "Draft: only you can see this" : "Hidden by TownTales"}</span></p>` : ""}</div>
      <div class="btns">${t.mine ? `<a class="btn" href="#fam-edit-${esc(t.slug)}">Edit this tree</a>` : ""}<button class="btn alt sm" type="button" id="fam-share">Copy link</button></div></div>
      ${t.intro ? `<p class="lede" style="white-space:pre-wrap">${esc(t.intro)}</p>` : ""}
      ${t.towns.length ? `<div class="fam-rel"><b>Connected towns:</b>${t.towns.map((w) => `<a class="fam-chip" href="/${esc(w.slug)}">${esc(w.name)}, ${esc(w.prov)}</a>`).join("")}</div>` : ""}
      ${t.helper ? `<div class="formbox" style="gap:8px"><p><b>You're helping with this tree.</b> Tap anyone to suggest a change, or add someone new. ${esc(t.owner_name || "The tree's builder")} reviews every suggestion, and nothing changes until they accept.</p><p class="small muted">${esc(HELPER_WAIT)}</p><div class="btns"><button class="btn sm" type="button" id="fam-sg-add">Suggest adding a person</button><button class="btn alt sm" type="button" id="fam-leave">Stop helping with this tree</button></div><div id="fam-sg-box" class="stack" style="gap:8px"></div></div>` : ""}
      ${t.helper ? `<p class="formbox" id="fam-sgtip" hidden style="margin:0">To change someone, tap their box, then press <b>Suggest a change</b> or <b>Suggest removing</b>. To add someone, press <b>Add a person</b> on the left.</p>` : ""}
      ${!me ? `<div class="formbox" id="fam-own" style="gap:8px"><p><b>Is this your tree?</b> You're not logged in, so you can only look at it. Log in with the email you saved it with to add family, photos and stories.</p><div class="btns"><a class="btn" href="#fam-edit-${esc(t.slug)}">Log in to add to this tree</a></div></div>` : ""}
      <p class="small muted">Tap anyone in the tree to ${t.mine ? "add to their family, or to" : ""} ${t.helper ? "suggest a change or see their story" : "see their story"}.</p>
      <div id="ft-area" class="stack" style="gap:10px">${chartHTML(t)}</div>
      <div id="fam-detail-slot" class="ft-modal"></div>
      ${linkedHTML(t)}
      <div id="fam-contact"></div>
      ${t.photos.length || t.helper ? `<div class="stack" style="gap:10px" id="fam-photos"><h2>Family photos</h2>${galleryHTML(t)}${t.helper ? helperPhotosHTML(t) : ""}</div>` : ""}
      <p class="fam-fine">People marked as living show a first name only. See something wrong or private? <a href="#corrections">Ask for a correction or removal</a>.</p>
    </section>`);
    const root = view();
    const pick = wireChart(t, root);
    if (!t.mine) contactForm(t);
    const lv = $("#fam-leave", root); if (lv) lv.onclick = () => leaveTree(t.slug, lv, () => { location.hash = "#families"; });
    if (t.helper) wireHelperPhotos(t);
    const sgAdd = $("#fam-sg-add", root); if (sgAdd) { sgAdd.onclick = () => suggestForm(t, "add", ""); helperBox(t); }
    $$("[data-do=sgadd]", root).forEach((b) => (b.onclick = () => suggestForm(t, "add", "")));
    $$("[data-sgtip]", root).forEach((b) => (b.onclick = () => { const n = $("#fam-sgtip", root); if (n) { n.hidden = false; n.scrollIntoView({ block: "center", behavior: "smooth" }); } }));
    $$("#fam-photos [data-gal-url]", root).forEach((a, i) => (a.onclick = (e) => { if (!window.ttPhotos) return; e.preventDefault(); window.ttPhotos(t.photos.map((f) => ({ url: f.url, cap: [f.caption, f.year ? `(${f.year})` : ""].filter(Boolean).join(" ") })), i); }));
    $$("#fam-photos [data-go]", root).forEach((b) => (b.onclick = () => pick(b.dataset.go)));
    $("#fam-share").onclick = async () => { try { await navigator.clipboard.writeText(link); $("#fam-share").textContent = "Link copied"; } catch (e) { prompt("Copy this link:", link); } };
  }

  /* ---------- "Is this your family?": people in the tree who look like someone in Cemetery & Remembrance ---------- */
  // Only suggests. Nothing is joined until the builder says yes. If the database doesn't have this yet, nothing shows.
  const later = new Set(); // "Not sure": put away until the page is opened again
  async function matchBox(said) {
    const id = ED.t.id, r = await sb.rpc("family_matches", { p_tree: id }).then((x) => x, () => null), box = $("#fe-match");
    if (!box || !ED.t || ED.t.id !== id || !r || r.error || !Array.isArray(r.data)) return;
    const P = related(ED.t).P, all = r.data.flatMap((m) => (P[m.person] ? (m.records || []).map((x) => ({ p: P[m.person], x })) : [])).filter((m) => !later.has(m.p.id + m.x.id));
    const ok = said ? `<p class="fam-ok" role="status">${esc(said)}</p>` : "";
    if (!all.length) { box.innerHTML = ok; return; }
    const life = (b, d) => [b ? "born " + b : "", d ? "died " + d : ""].filter(Boolean).join(", ") || "no dates";
    box.innerHTML = `<div class="formbox" style="gap:14px"><h2 style="font-size:1.25rem">Is this your family?</h2><p>We found ${all.length === 1 ? "a name" : all.length + " names"} in our cemetery and remembrance records that could be ${all.length === 1 ? "someone" : "people"} in your tree. Lots of people share a name, so check the dates and town first.</p>${ok}
      ${all.slice(0, 5).map(({ p, x }, i) => `<div class="stack" data-mt="${i}" style="gap:8px;border-top:1.5px solid var(--ink);padding-top:12px"><p><b>In your tree:</b> ${esc(fullName(p))}, ${esc(life(p.born_label || p.born_year, p.died_label || p.died_year))}</p><p><b>We found:</b> ${esc(x.name)}, ${esc(life(x.born, x.died))}<br>${esc([x.cemetery, x.town_name].filter(Boolean).join(", "))}<br><a href="/${esc(x.town)}/remembrance/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">See their page</a></p>
        <p class="fam-err" role="alert" hidden></p><div class="btns"><button type="button" class="btn sm" data-mv="yes">Yes, same person</button><button type="button" class="btn alt sm" data-mv="no">No</button><button type="button" class="btn alt sm" data-mv="later">Not sure</button></div></div>`).join("")}
      ${all.length > 5 ? `<p class="small muted">${all.length - 5} more after these.</p>` : ""}</div>`;
    $$("[data-mv]", box).forEach((b) => (b.onclick = async () => {
      const card = b.closest("[data-mt]"), { p, x } = all[+card.dataset.mt], v = b.dataset.mv, err = $(".fam-err", card);
      if (v === "later") { later.add(p.id + x.id); return matchBox(); }
      $$("button", card).forEach((k) => (k.disabled = true)); err.hidden = true;
      const q = await sb.rpc("family_match_decide", { p_person: p.id, p_memorial: x.id, p_yes: v === "yes" }).then((k) => k, (e) => ({ error: e }));
      if (q.error || !q.data || !q.data.ok) { err.textContent = (q.data && q.data.error) || "That didn't save. Please try again."; err.hidden = false; $$("button", card).forEach((k) => (k.disabled = false)); return; }
      if (v === "no") return matchBox();
      await reloadTree(); matchBox(`${fullName(p)} is now connected to their remembrance page.`);
    }));
  }

  /* ---------- the same person in another family's tree ---------- */
  // One builder asks, the other answers. Only a yes from both links the trees, and nothing is copied between them.
  async function linkBox(said) {
    const id = ED.t.id, r = await sb.rpc("family_links_mine", { p_tree: id }).then((x) => x, () => null), box = $("#fe-links");
    if (!box || !ED.t || ED.t.id !== id || !r || r.error || !Array.isArray(r.data)) return;
    const P = related(ED.t).P, all = r.data.filter((m) => P[m.person] && m.other && !later.has(m.person + m.other.id)), of = (s) => all.filter((m) => m.state === s);
    const ok = said ? `<p class="fam-ok" role="status">${esc(said)}</p>` : "";
    if (!all.length) { box.innerHTML = ok; return; }
    const life = (b, d) => [b ? "born " + b : "", d ? "died " + d : ""].filter(Boolean).join(", ") || "no dates", by = (o) => o.owner_name || "The other family";
    const btn = (v, label, alt) => `<button type="button" class="btn${alt ? " alt" : ""} sm" data-lv="${v}">${label}</button>`;
    const card = (m) => { const p = P[m.person], o = m.other; return `<div class="stack" data-lk="${all.indexOf(m)}" style="gap:8px;border-top:1.5px solid var(--ink);padding-top:12px">
      ${m.state === "asked" ? `<p><b>${esc(by(o))} asked: is this the same person?</b></p>` : ""}<p><b>In your tree:</b> ${esc(fullName(p))}, ${esc(life(p.born_label || p.born_year, p.died_label || p.died_year))}</p>
      <p><b>In <a href="#fam-${esc(o.slug)}" target="_blank" rel="noopener">${esc(o.title)}</a>:</b> ${esc(o.name)}${o.maiden ? ` (née ${esc(o.maiden)})` : ""}, ${esc(life(o.born, o.died))}${o.born_place ? `, from ${esc(o.born_place)}` : ""}</p>
      <p class="fam-err" role="alert" hidden></p><div class="btns">${btn("yes", m.state === "asked" ? "Yes, link our trees" : "Yes, ask to link")}${btn("no", "No", 1)}${btn("later", "Not sure", 1)}</div></div>`; };
    const row = (m, text, label) => `<div data-lk="${all.indexOf(m)}" style="border-top:1.5px solid var(--ink);padding-top:12px"><p>${text}</p><p class="fam-err" role="alert" hidden></p><div class="btns">${btn("no", label, 1)}</div></div>`;
    const open = of("asked").concat(of("maybe"));
    box.innerHTML = `<div class="formbox" style="gap:14px"><h2 style="font-size:1.25rem">${open.length ? "Another family may share your relatives" : "Linked families"}</h2>
      ${open.length ? `<p>These people look like they're in both trees. If you both say yes, the trees link at that person. Each family keeps its own tree, and only you can change yours.</p>` : ""}${ok}${open.slice(0, 5).map(card).join("")}${open.length > 5 ? `<p class="small muted">${open.length - 5} more after these.</p>` : ""}
      ${of("waiting").map((m) => row(m, `<b>${esc(fullName(P[m.person]))}:</b> waiting for ${esc(m.other.owner_name || "the other family")} to answer.`, "Take it back")).join("")}
      ${of("linked").map((m) => row(m, `<b>${esc(fullName(P[m.person]))}</b> links to <a href="#fam-${esc(m.other.slug)}">${esc(m.other.title)}</a>${m.other.owner_name ? `, built by ${esc(m.other.owner_name)}` : ""}.`, "Unlink")).join("")}</div>`;
    $$("[data-lv]", box).forEach((b) => (b.onclick = async () => {
      const c = b.closest("[data-lk]"), m = all[+c.dataset.lk], v = b.dataset.lv, err = $(".fam-err", c);
      if (v === "later") { later.add(m.person + m.other.id); return linkBox(); }
      if (m.state === "linked" && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to unlink"; return; }
      $$("button", c).forEach((k) => (k.disabled = true)); err.hidden = true;
      const q = await sb.rpc("family_link_say", { p_person: m.person, p_other: m.other.id, p_yes: v === "yes" }).then((k) => k, (e) => ({ error: e }));
      if (q.error || !q.data || !q.data.ok) { err.textContent = (q.data && q.data.error) || "That didn't save. Please try again."; err.hidden = false; $$("button", c).forEach((k) => (k.disabled = false)); return; }
      linkBox(q.data.state === "linked" ? `Your tree is now linked to ${m.other.title}.` : q.data.state === "waiting" ? `We'll ask ${m.other.owner_name || "the other family"}. You'll get an email if they say yes.` : "");
    }));
  }

  /* ---------- relatives getting in touch ---------- */
  // The builder is asked, and nothing is on until they say yes. If the database doesn't have this yet, nothing shows.
  async function callContact(body) {
    const { data } = await sb.auth.getSession(), tok = data && data.session ? data.session.access_token : SB_KEY;
    let r; try { r = await fetch(SB_URL + "/functions/v1/family-contact", { method: "POST", headers: { "Content-Type": "application/json", apikey: SB_KEY, Authorization: "Bearer " + tok }, body: JSON.stringify(body) }); } catch (e) { throw new Error("That didn't send. Check your connection and try again."); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) { const e = new Error(j.error || "That didn't send. Please try again in a few minutes."); e.status = r.status; throw e; }
    return j;
  }
  async function contactAsk(change) {
    const id = ED.t.id, r = await sb.rpc("family_contact_mine", { p_tree: id }).then((x) => x, () => null);
    const box = $("#fe-contact"), c = r && !r.error && r.data && typeof r.data === "object" && "ok" in r.data ? r.data : null;
    if (!box || !c || !ED.t || ED.t.id !== id) return;
    if (c.asked && !change) {
      box.innerHTML = `<div class="formbox" style="gap:8px"><p><b>${c.ok ? "Relatives can message you." : "Messages from relatives are off."}</b> ${c.ok ? `Messages come to your email.${c.phone ? ` Your phone number (${esc(c.phone)}) stays private until you choose to send it to someone.` : ""}` : "Other relations could be looking for you. You can turn this on any time."}${c.ok && ED.t.status !== "published" ? " This starts once your tree is published." : ""}</p><div class="btns"><button type="button" class="btn alt sm" id="ct-change">${c.ok ? "Change this" : "Let relatives message me"}</button></div></div>`;
      $("#ct-change").onclick = () => contactAsk(true); return;
    }
    box.innerHTML = `<form class="formbox" id="ct-form" style="gap:12px" novalidate><h2 style="font-size:1.25rem">Can relatives get in touch with you?</h2>
      <p>Other relations could be looking for you. If you say yes, your tree gets a <b>Message this family</b> button, and their message comes to your email. Nobody sees your email address unless you reply.</p>
      <div class="field"><label for="ct-phone">Your phone number <span class="muted small">(optional)</span></label><input type="text" inputmode="tel" id="ct-phone" maxlength="30" autocomplete="tel" value="${esc(c.phone || "")}"><p class="fam-fine">It never shows on the site. When someone writes to you, you choose whether to send it to them. Please only put in your own number, not a relative's.</p></div>
      <p class="fam-err" id="ct-err" role="alert" hidden></p>
      <div class="btns"><button class="btn" type="submit">Yes, relatives can contact me</button><button class="btn alt" type="button" id="ct-no">${c.ok ? "Turn messages off" : "No thanks"}</button></div></form>`;
    const save = async (ok) => {
      const err = $("#ct-err"), bs = $$("#ct-form button"); err.hidden = true; bs.forEach((b) => (b.disabled = true));
      const x = await sb.rpc("family_contact_save", { p_tree: id, p_ok: ok, p_phone: ok ? $("#ct-phone").value : null }).then((q) => q, (e) => ({ error: e }));
      if (x.error || !x.data || !x.data.ok) { err.textContent = (x.data && x.data.error) || "That didn't save. Please try again."; err.hidden = false; bs.forEach((b) => (b.disabled = false)); return; }
      contactAsk();
    };
    $("#ct-form").onsubmit = (e) => { e.preventDefault(); save(true); };
    $("#ct-no").onclick = () => save(false);
  }
  async function contactForm(t) {
    const r = await sb.rpc("family_contact_open", { p_slug: t.slug }).then((x) => x, () => null), box = $("#fam-contact");
    if (!box || !r || r.error || r.data !== true) return;
    const t0 = Date.now(), who = t.owner_name || "the person who built this tree";
    box.innerHTML = `<div class="formbox" style="gap:10px"><p><b>Are you related to this family?</b> ${esc(t.owner_name || "The person who built this tree")} is happy to hear from relatives.</p><div class="btns"><button type="button" class="btn" id="ms-open">Message this family</button></div>
      <form id="ms-form" class="stack" style="gap:12px" hidden novalidate>
        <div class="grid2"><div class="field"><label for="ms-name">Your name</label><input type="text" id="ms-name" maxlength="80" autocomplete="name"></div><div class="field"><label for="ms-email">Your email</label><input type="email" id="ms-email" maxlength="200" autocomplete="email"></div></div>
        <div class="field"><label for="ms-msg">Your message</label><textarea id="ms-msg" rows="5" maxlength="1500" placeholder="Tell them how you might be related"></textarea></div>
        <div style="position:absolute;left:-9999px" aria-hidden="true"><label>Leave this empty <input type="text" id="ms-hp" tabindex="-1" autocomplete="off"></label></div>
        <p class="fam-fine">We email this to ${esc(who)} with your name and email, so they can reply to you.</p>
        <p class="fam-err" id="ms-err" role="alert" hidden></p><div class="btns"><button class="btn" type="submit">Send message</button></div></form></div>`;
    $("#ms-open").onclick = () => { $("#ms-open").hidden = true; $("#ms-form").hidden = false; $("#ms-name").focus(); };
    $("#ms-form").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#ms-err"), b = $("#ms-form button[type=submit]"), v = (s) => $(s).value.trim(); err.hidden = true;
      const bad = v("#ms-name").length < 2 ? "Please add your name." : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("#ms-email")) ? "That email doesn't look right." : v("#ms-msg").length < 5 ? "Write a short message first." : "";
      if (bad) { err.textContent = bad; err.hidden = false; return; }
      b.disabled = true; b.textContent = "Sending…";
      try {
        await callContact({ action: "send", tree: t.slug, name: v("#ms-name"), email: v("#ms-email"), message: v("#ms-msg"), hp: $("#ms-hp").value, secs: (Date.now() - t0) / 1000 });
        // The form was tall and this is short: bring it into view, or the page is left at the bottom.
        box.innerHTML = `<div class="formbox" id="ms-done" tabindex="-1"><p role="status"><b>Your message is on its way.</b> If they'd like to talk, they'll reply to your email.</p></div>`;
        const done = $("#ms-done"); done.focus({ preventScroll: true }); done.scrollIntoView({ block: "center" });
      } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = "Send message"; }
    };
  }
  // Opened from the email: the builder sends their own number to one person. Needs their login.
  async function pageNumber(seq, id) {
    if (!user) return needLogin("#fam-number-" + id);
    const page = (h) => paint(`<section class="wrap stack" style="padding:40px 16px;gap:16px;max-width:640px">${h}</section>`);
    let d; try { d = await callContact({ action: "peek", id }); } catch (x) { if (seq === renderSeq) page(`<h1>We couldn't open that</h1><p class="muted">${esc(x.message)}</p><p><a href="#families">Family trees</a></p>`); return; }
    if (seq !== renderSeq) return;
    const back = `<p><a href="#fam-edit-${esc(d.slug)}">Back to my tree</a></p>`;
    if (d.sent) return page(`<h1>Already sent</h1><p>${esc(d.name)} has your phone number.</p>${back}`);
    if (!d.phone) return page(`<h1>No phone number saved</h1><p>Add your number on your tree first, or reply to ${esc(d.name)}'s email instead.</p>${back}`);
    page(`<h1>Send your phone number?</h1><p><b>${esc(d.name)}</b> wrote to you about ${esc(d.tree)}. If you press the button, we email them this number:</p><p style="font-size:1.5rem"><b>${esc(d.phone)}</b></p><p class="fam-fine">We can't check who people are. Once it's sent, it can't be taken back.</p><p class="fam-err" id="fn-err" role="alert" hidden></p><div class="btns"><button type="button" class="btn" id="fn-yes">Yes, send it to ${esc(d.name)}</button><a class="btn alt" href="#fam-edit-${esc(d.slug)}">No, don't send it</a></div>`);
    $("#fn-yes").onclick = async () => {
      const b = $("#fn-yes"), err = $("#fn-err"); b.disabled = true; err.hidden = true;
      try { await callContact({ action: "number", id }); page(`<h1>Sent</h1><p>${esc(d.name)} now has your phone number.</p>${back}`); }
      catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; }
    };
  }

  /* ---------- new tree ---------- */
  function townPicker(selected, all) {
    const sel = new Set(selected);
    return `<div class="field"><label for="ft-townsel">Connected towns</label>
      <div class="fam-rel" id="ft-chips">${all.filter((w) => sel.has(w.slug)).map((w) => `<span class="fam-chip" data-slug="${esc(w.slug)}">${esc(w.name)}, ${esc(w.prov)} <button type="button" class="fam-x" aria-label="Remove ${esc(w.name)}">×</button></span>`).join("") || `<span class="small muted">No towns connected yet.</span>`}</div>
      <select id="ft-townsel" aria-label="Choose a town to connect"><option value="">Choose a town to connect…</option>${all.map((w) => `<option value="${esc(w.slug)}">${esc(w.name)}, ${esc(w.prov)}</option>`).join("")}</select>
      <p class="fam-fine"><b>What connecting a town does:</b> ${esc(FINE_TOWNS)} Don't see your town? <a href="#addtown">Add it first</a>.</p></div>`;
  }
  function wireTownPicker(all, selected) {
    const sel = new Set(selected);
    const draw = () => {
      const chips = $("#ft-chips"); if (!chips) return;
      chips.innerHTML = all.filter((w) => sel.has(w.slug)).map((w) => `<span class="fam-chip" data-slug="${esc(w.slug)}">${esc(w.name)}, ${esc(w.prov)} <button type="button" class="fam-x" aria-label="Remove ${esc(w.name)}">×</button></span>`).join("") || `<span class="small muted">No towns connected yet.</span>`;
      $$(".fam-x", chips).forEach((b) => (b.onclick = () => { sel.delete(b.parentElement.dataset.slug); draw(); }));
    };
    const pickTown = $("#ft-townsel");
    pickTown.addEventListener("change", () => { if (pickTown.value) { sel.add(pickTown.value); pickTown.value = ""; draw(); } });
    draw();
    return () => [...sel];
  }
  /* ---------- builder ---------- */
  let ED = null; // { t, all }
  async function pageEdit(seq, slug) {
    if (!user) return needLogin("#fam-edit-" + slug);
    const [{ data: t, error }, all] = await Promise.all([sb.rpc("family_get", { p_slug: slug }), towns()]);
    if (error) throw error;
    if (seq !== renderSeq) return;
    if (!t || !t.mine) { paint(`<section class="wrap stack" style="padding:40px 16px"><h1>You can't edit this tree</h1><p class="muted">Only the person who built a tree can edit it.</p><p><a href="#fam-${esc(slug)}">View the tree</a></p></section>`); return; }
    ED = { t, all };
    await loadEdPhotos();
    document.title = "Editing " + t.title + " · TownTales";
    drawEditor();
    wireHelpers(); photoPaid();
    const go = sessionStorage.getItem("fam-open"); sessionStorage.removeItem("fam-open");
    if (go && t.people.some((p) => p.id === go)) { showPerson(go); familyMenu(go); }
    const dn = sessionStorage.getItem("fam-down"); sessionStorage.removeItem("fam-down");
    if (dn && t.root) downStep(t.root);
  }
  async function reloadTree(keepOpen) {
    const { data, error } = await sb.rpc("family_get", { p_slug: ED.t.slug });
    if (error) throw error;
    ED.t = data; await loadEdPhotos(); drawEditor(keepOpen); wireHelpers();
  }
  async function loadEdPhotos() {
    const { data } = await sb.rpc("family_photos_get", { p_slug: ED.t.slug });
    ED.t.photos = Array.isArray(data) ? data : [];
    // How many family photos fit. Before the database has the limit this gives an error, and nothing about it is shown.
    const r = await sb.rpc("family_photo_room", { p_tree: ED.t.id }).then((x) => x, () => null);
    ED.room = r && !r.error && r.data && r.data.limit ? r.data : null;
  }
  const spaces = () => (ED.room ? Math.max(0, ED.room.limit - ED.room.used) : 99);
  function roomHTML() {
    if (!ED.room) return "";
    const { used, limit } = ED.room, left = spaces(), free = limit <= 10;
    const buy = `<a class="btn${left ? " alt" : ""}" id="fph-buy" href="/family-photos/checkout?tree=${encodeURIComponent(ED.t.id)}">Add 50 more photos for $29.99</a>`;
    return `<div class="formbox" id="fph-room" style="gap:8px;margin-top:16px"><p><b>${used} of ${limit} ${free ? "free " : ""}family photos used.</b> ${left ? "" : "Everything you've added stays. "}Each person's own photo is free and doesn't count.</p>
      <div role="img" aria-label="${used} of ${limit} used" style="height:10px;border:1.5px solid var(--ink);background:#fff"><div style="height:100%;width:${Math.min(100, Math.round((used / limit) * 100))}%;background:var(--red)"></div></div>
      ${left <= 3 ? `<p>Got more weddings, farm pictures and reunions? 50 more photos, for anyone in your tree. Family you invite can add photos too, and you accept each one. Pay once, no subscription.</p><div class="btns">${buy}</div>` : `<p class="small muted">Need more later? 50 more photos are $29.99, paid once, for anyone in your tree.</p>`}</div>`;
  }
  // Back from paying: Stripe tells our database a moment later, so look a few times before saying anything is slow.
  async function photoPaid() {
    const m = /[?&]photos=(paid|unavailable)/.exec(location.search); if (!m) return;
    history.replaceState(null, "", location.pathname + location.hash);
    const d = $("#fe-photos"); if (d) { d.open = true; d.scrollIntoView({ block: "start" }); }
    if (m[1] === "unavailable") return note("The payment page isn't working just now. You haven't been charged. Please try again later.", true);
    const clearLater = () => setTimeout(() => { const n = $("#ft-note"); if (n) n.innerHTML = ""; }, 12000);
    const was = ED.t.id, before = ED.room ? ED.room.limit : 0;
    note("Thank you! Adding your photo spaces…", true);
    for (let i = 0; i < 10; i++) {
      const r = await sb.rpc("family_photo_room", { p_tree: was }).then((x) => x.data, () => null);
      if (!ED.t || ED.t.id !== was) return;
      if (r && r.limit > 10 && (r.limit > before || i > 2)) { ED.room = r; drawEditor(); wireHelpers(); const d2 = $("#fe-photos"); if (d2) { d2.open = true; d2.scrollIntoView({ block: "start" }); } clearLater(); return note(`Thank you! You can now add ${spaces()} more family photos.`, true); }
      await new Promise((ok) => setTimeout(ok, 2000));
    }
    note("Thank you! Your payment is still going through. Your new photo spaces will show here soon. If they don't, email towntalesinfo@gmail.com.", true); clearLater();
  }
  function drawEditor(openPid) {
    const t = ED.t;
    const people = t.people.slice().sort((a, b) => (a.born_year || 3000) - (b.born_year || 3000) || fullName(a).localeCompare(fullName(b)));
    paint(`<section class="wrap stack" style="padding:36px 16px 56px;gap:22px">
      <p class="eyebrow"><a href="#families">Family trees</a> · Editing</p>
      <div class="fam-hero"><div class="stack" style="gap:6px"><h1>${esc(t.title)}</h1><p class="muted">${t.people.length} ${t.people.length === 1 ? "person" : "people"} · ${t.status === "published" ? "Published, anyone can view it" : t.status === "draft" ? "Draft, only you can see it" : "Hidden by TownTales"}</p></div>
      <div class="btns"><a class="btn alt sm" href="#fam-${esc(t.slug)}~visitor">View as visitors see it</a><button type="button" class="btn alt sm" id="fe-del-top" style="border-color:var(--bad);color:var(--bad)">Delete tree</button></div></div>
      <div id="fe-del-ask" hidden class="formbox" style="border-color:var(--bad)"><p><b>Delete “${esc(t.title)}” and everyone in it?</b> This can't be undone. Any photos and stories in this tree are deleted too.</p>
        <p class="fam-err" id="fe-del-err" hidden></p>
        <div class="btns"><button type="button" class="btn" id="fe-del-yes" style="background:var(--bad);border-color:var(--bad)">Yes, delete it</button><button type="button" class="btn alt" id="fe-del-no">Keep it</button></div></div>
      <div id="fe-form-slot" class="ft-modal"></div>
      <div class="stack" style="gap:10px"><p class="fam-fine">${t.people.length ? `<b>Tap anyone</b> to add their parents, partner, children, brothers or sisters, or to change their details, photo and story. Every person can grow in every direction.` : `<b>Tap the glowing box</b> and add yourself. Then tap your own box to add parents, a partner, children, brothers and sisters.`} The tools on the side can also draw arrows and move boxes around.</p>
      <div id="ft-area" class="stack" style="gap:10px">${chartHTML(t, true)}</div><div id="ft-note"></div></div>
      <div id="fe-match"></div>
      <div id="fe-links"></div>
      <div id="fe-contact"></div>
      ${t.people.length ? `<details class="formbox"><summary><b>Everyone in this tree, as a list</b></summary><div class="fam-plist" style="margin-top:14px">${people.map((p) => `<div class="fam-prow"><div class="who"><b>${esc(fullName(p))}${p.living ? ` <span class="pill st">Living</span>` : ""}</b><span class="small muted">${esc(lifeSpan(p) || "No dates yet")}</span></div><div class="btns"><button class="btn alt sm" data-edit="${esc(p.id)}" type="button">Edit</button></div></div>`).join("")}</div></details>` : ""}
      <details class="formbox" id="fe-photos"${t.photos && t.photos.length ? "" : ""}><summary><b>Family photos (${(t.photos || []).length})</b> <span class="small muted">Group photos, weddings, the farm, reunions. Tag who's in each one.</span></summary>
        ${roomHTML()}
        <form id="fe-pf" class="stack" style="gap:14px;margin-top:16px" novalidate${spaces() ? "" : " hidden"}>
          <div class="field"><label for="fph-file">Photos <span class="muted small">(JPG, PNG or WebP. You can add several at once.)</span></label><input type="file" id="fph-file" accept="image/jpeg,image/png,image/webp" multiple data-cam-max="12"></div>
          <div class="grid2"><div class="field"><label for="fph-cap">Caption</label><input type="text" id="fph-cap" maxlength="200" placeholder="e.g. Wedding of John and Mary"></div>
          <div class="field"><label for="fph-year">Year <span class="muted small">(optional)</span></label><input type="text" id="fph-year" maxlength="30" placeholder="e.g. 1948 or about 1920"></div></div>
          ${t.people.length ? `<fieldset class="field"><legend>Who's in this photo?</legend><div class="fam-tagpick">${people.map((p) => `<label><input type="checkbox" value="${esc(p.id)}"> ${esc(fullName(p))}${p.living ? ' <span class="muted small">(living)</span>' : ""}</label>`).join("")}</div><p class="fam-fine">A photo that shows anyone marked living is only visible to you, never to visitors.</p></fieldset>` : ""}
          <p class="fam-err" id="fph-err" hidden></p>
          <div class="btns"><button class="btn" type="submit">Add photo</button></div>
        </form>
        ${(t.photos || []).length ? `<div class="fam-gal fam-gal-edit" style="margin-top:16px">${t.photos.map((f) => `<figure><img src="${esc(f.url)}" alt="" loading="lazy"><figcaption>${esc(f.caption || "")}${f.year ? ` (${esc(f.year)})` : ""}<br><button type="button" class="btn sm alt" data-delphoto="${esc(f.id)}">Remove</button></figcaption></figure>`).join("")}</div>` : ""}
      </details>
      <details class="formbox" id="fe-helpers"><summary><b>Helpers and suggested changes</b> <span class="small muted" id="fe-helpers-count"></span></summary><div id="fe-helpers-body" class="stack" style="gap:14px;margin-top:16px"><p class="muted small">Loading…</p></div></details>
      <details class="formbox" id="fe-settings"><summary><b>Tree settings: name, about, towns, privacy</b></summary>
        <form id="fe-tf" class="stack" style="gap:16px;margin-top:16px" novalidate>
          <div class="field"><label for="ft-title">Tree name</label><input type="text" id="ft-title" maxlength="120" value="${esc(t.title)}"></div>
          <div class="grid2"><div class="field"><label for="ft-surname">Main family name</label><input type="text" id="ft-surname" maxlength="80" value="${esc(t.surname)}"></div>
          <div class="field"><label for="ft-owner">Your name, shown as “Built by”</label><input type="text" id="ft-owner" maxlength="80" value="${esc(t.owner_name)}"><p class="fam-fine">Type it however you want it shown: first name, full name or a nickname. Leave it blank to show no name. Everyone can see this, here and on linked trees and remembrance pages.</p></div></div>
          <div class="field"><label for="ft-intro">About this family</label><textarea id="ft-intro" maxlength="8000">${esc(t.intro)}</textarea></div>
          ${townPicker(t.towns.map((w) => w.slug), ED.all)}
          ${t.status === "hidden" ? `<p class="fam-fine">TownTales has hidden this tree. <a href="#corrections">Contact us</a> if you think that's a mistake.</p>` : `<div class="field"><label for="ft-status">Who can see this tree</label><select id="ft-status"><option value="published"${t.status === "published" ? " selected" : ""}>Published: anyone can view it</option><option value="draft"${t.status === "draft" ? " selected" : ""}>Draft: only me</option></select></div>`}
          <p class="fam-err" id="ft-err" hidden></p><p class="fam-ok" id="ft-ok" hidden></p>
          <div class="btns"><button class="btn" type="submit">Save settings</button><button class="btn alt sm" type="button" id="fe-del" style="border-color:var(--bad);color:var(--bad)">Delete this tree</button></div>
        </form></details>
      <p class="fam-fine">${esc(FINE_GENERAL)} <b>Living people:</b> anyone marked “living” shows to visitors as a first name only, with no dates, places, photos or story. Only you see their full details here.</p>
    </section>`);
    const root = view();
    contactAsk(); matchBox(); linkBox();
    const pickTool = (name) => {
      ED.tool = name; ED.connect = null;
      const c = $("#fam-chart"); if (c) c.dataset.tool = name;
      $$("[data-tool]", root).forEach((b) => b.tagName === "BUTTON" && b.setAttribute("aria-pressed", String(b.dataset.tool === name)));
      const n = $("#ft-note"); if (n) n.innerHTML = "";
      const tip = { arrow: "Press a box and drag the arrow onto its parent. Let go when the other box lights up. (Or tap one box, then the other.)", partner: "Press a box and drag onto its partner. Let go when the other box lights up. (Or tap the two boxes.)", erase: "Tap an arrow or heart line to remove it.", move: "Drag a box where you want it, or tap it to edit. Drag the background to look around." }[name];
      if (tip) note(tip, name !== "move");
    };
    wireChart(t, root, (id) => {
      if (ED.connect) return finishArrow(id);
      if (ED.tool === "arrow" || ED.tool === "partner") {
        ED.connect = { from: id, kind: ED.tool === "arrow" ? "childOf" : "partner" };
        const p = t.people.find((q) => q.id === id);
        return note(`Now tap the ${ED.tool === "arrow" ? "parent" : "partner"} of ${fullName(p)}.`, true);
      }
      if (ED.tool === "erase") return;
      familyMenu(id); // Move tool too: a drag moves the box, a tap opens it
    }, (path, locked) => {
      if (ED.connect) return note("Tap a person who is already on the tree, or press Cancel.", true);
      if (ED.tool === "arrow" || ED.tool === "partner" || ED.tool === "erase") return note("That box is empty, so there is nothing to connect yet. Press Add box (or switch the tool off and tap it to fill it in).", false);
      if (!path) return personForm(null, { rel: "root" });
      if (locked) return note("Fill the box underneath first. The tree grows from the bottom up.");
      // walk up from the bottom box to the person this empty box is a parent of
      let id = TT().pickRoot(t); const P = related(t).P;
      for (const step of path.slice(0, -1)) id = TT().slotsFor(P, P[id])[+step];
      personForm(null, { rel: "parent", of: id, side: +path.slice(-1) });
    });
    $$("[data-edit]").forEach((b) => (b.onclick = () => personForm(b.dataset.edit)));
    ED.connect = null;
    $$("[data-down]", root).forEach((b) => (b.onclick = () => { pickTool("select"); downFrom(); }));
    $$("button[data-tool]", root).forEach((b) => (b.onclick = () => pickTool(ED.tool === b.dataset.tool ? "select" : b.dataset.tool)));
    $$("[data-do]", root).forEach((b) => (b.onclick = () => (b.dataset.do === "add" ? addBox() : tidy())));
    $$("[data-link]", root).forEach((el) => (el.onclick = () => eraseLink(el.getAttribute("data-link"))));
    wireDrag(t);
    if (ED.tool && ED.tool !== "select") pickTool(ED.tool);
    $("#fe-pf").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#fph-err"), btn = $("#fe-pf button[type=submit]"); err.hidden = true;
      const files = [...$("#fph-file").files];
      if (!files.length) { err.textContent = "Please choose a photo."; err.hidden = false; return; }
      const todo = files.filter((f) => !f.ttSaved).length;
      if (todo > spaces()) { err.textContent = `You chose ${todo} photos and there ${spaces() === 1 ? "is 1 space" : `are ${spaces()} spaces`} left. Choose fewer, or add 50 more photos for $29.99.`; err.hidden = false; return; }
      btn.disabled = true;
      try {
        const tags = $$(".fam-tagpick input:checked").map((c) => c.value);
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.ttSaved) continue; // saved on an earlier try
          btn.textContent = files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : "Uploading…";
          const url = await uploadPhoto(file);
          const { data: ph, error } = await sb.from("family_photos").insert({ tree: t.id, url, caption: $("#fph-cap").value.trim() || null, year_label: $("#fph-year").value.trim() || null }).select("id").single();
          if (error) throw error;
          file.ttSaved = true; if (ED.room) ED.room.used++;
          if (tags.length) { const { error: e2 } = await sb.from("family_photo_people").insert(tags.map((person) => ({ photo: ph.id, person }))); if (e2) throw e2; }
        }
        await reloadTree(); const d = $("#fe-photos"); if (d) d.open = true;
      } catch (x) { err.textContent = (x && x.message) || "Couldn't add that photo."; err.hidden = false; btn.disabled = false; btn.textContent = "Add photo"; }
    };
    $$("[data-delphoto]").forEach((b) => (b.onclick = async () => {
      if (!confirm("Remove this photo from the tree?")) return;
      const { error } = await sb.from("family_photos").delete().eq("id", b.dataset.delphoto);
      if (error) return alert(error.message);
      await reloadTree(); const d = $("#fe-photos"); if (d) d.open = true;
    }));
    const getTowns = wireTownPicker(ED.all, t.towns.map((w) => w.slug));
    $("#fe-tf").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#ft-err"), ok = $("#ft-ok"); err.hidden = ok.hidden = true;
      try {
        const patch = { title: $("#ft-title").value.trim(), surname: $("#ft-surname").value.trim(), owner_name: $("#ft-owner").value.trim(), intro: $("#ft-intro").value.trim() };
        if ($("#ft-status")) patch.status = $("#ft-status").value;
        if (patch.title.length < 2) throw new Error("Please give the tree a name.");
        const { error } = await sb.from("family_trees").update(patch).eq("id", t.id); if (error) throw error;
        const want = new Set(getTowns()), have = new Set(t.towns.map((w) => w.slug));
        const add = [...want].filter((s) => !have.has(s)), del = [...have].filter((s) => !want.has(s));
        if (del.length) { const { error: e2 } = await sb.from("family_tree_towns").delete().eq("tree", t.id).in("town", del); if (e2) throw e2; }
        if (add.length) { const { error: e3 } = await sb.from("family_tree_towns").insert(add.map((town) => ({ tree: t.id, town }))); if (e3) throw e3; }
        await reloadTree();
        const o = $("#ft-ok"); if (o) { $("#fe-settings").open = true; o.textContent = "Saved."; o.hidden = false; }
      } catch (x) { err.textContent = errMsg(x); err.hidden = false; }
    };
    // Asked on the page itself, not in a browser pop-up: Chrome can silently block pop-ups, and then nothing happened.
    const ask = () => { const a = $("#fe-del-ask"); a.hidden = false; a.scrollIntoView({ block: "center", behavior: "smooth" }); };
    $("#fe-del").onclick = ask; $("#fe-del-top").onclick = ask;
    $("#fe-del-no").onclick = () => ($("#fe-del-ask").hidden = true);
    $("#fe-del-yes").onclick = async () => {
      const b = $("#fe-del-yes"), e = $("#fe-del-err"); b.disabled = true; b.textContent = "Deleting…"; e.hidden = true;
      // The picture files go too, not just the list of them. Best effort: a file that won't delete never blocks the tree.
      const mine = "/object/public/family/" + user.id + "/", files = ED.t.photos.map((f) => f.url).concat(ED.t.people.map((p) => p.photo_url)).filter((u) => u && u.includes(mine)).map((u) => user.id + "/" + u.split(mine)[1].split("?")[0]);
      const { data, error } = await sb.from("family_trees").delete().eq("id", t.id).select("id");
      if (error || !data || !data.length) {
        e.textContent = error ? errMsg(error) : "This tree could not be deleted. Only the person who built it can delete it. Make sure you're signed in with that account.";
        e.hidden = false; b.disabled = false; b.textContent = "Yes, delete it"; return;
      }
      if (files.length) await sb.storage.from("family").remove([...new Set(files)]).catch(() => {});
      location.hash = "families";
    };
    if (openPid) personForm(openPid);
  }

  /* ---------- toolbar actions ---------- */
  async function addBox() {
    const t = ED.t, c = $("#fam-chart"), L = drawn.layout;
    const { data, error } = await sb.from("family_people").insert({ tree: t.id, given: TT().BLANK, living: true }).select("id").single();
    if (error) return note(errMsg(error));
    // drop it in the middle of what is on screen, a little offset each time so two never hide each other
    const k = (ED.added = (ED.added || 0) + 1) % 5;
    const x = (c.scrollLeft + c.clientWidth / 2) / zoom + k * 26, y = (c.scrollTop + c.clientHeight / 2) / zoom + k * 26;
    await savePos(t, data.id, [Math.round(x - L.ax), Math.round(y - L.ay)]);
    await reloadTree();
    note("Box added. Drag it where you want it, or tap it to put a name in.");
  }
  async function tidy() {
    const t = ED.t, ids = Object.keys(t.pos || {});
    if (!ids.length) return note("Everything is already in its place.");
    if (!confirm("Put every box back where the tree would place it?")) return;
    for (const id of ids) await savePos(t, id, null);
    lastScroll = null; zoom = 0; await reloadTree();
  }
  async function eraseLink(key) {
    const t = ED.t, [kind, a, b] = key.split(":"), P = related(t).P;
    if (kind === "k") { // the one arrow from a child up to both parents
      if (!P[a]) return;
      if (!confirm(`Remove the arrow from ${fullName(P[a])} to their parents?`)) return;
      const { error } = await sb.from("family_people").update({ parent1: null, parent2: null }).eq("id", a);
      if (error) return note(errMsg(error));
      return reloadTree();
    }
    if (!P[a] || !P[b]) return;
    if (!confirm(kind === "u" ? `Remove the partner line between ${fullName(P[a])} and ${fullName(P[b])}?` : `Remove the arrow from ${fullName(P[a])} to ${fullName(P[b])}?`)) return;
    let error;
    if (kind === "u") {
      const u = t.unions.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
      ({ error } = await sb.from("family_unions").delete().eq("id", u.id));
    } else {
      const patch = {}; if (P[a].parent1 === b) patch.parent1 = null; if (P[a].parent2 === b) patch.parent2 = null;
      ({ error } = await sb.from("family_people").update(patch).eq("id", a));
    }
    if (error) return note(errMsg(error));
    await reloadTree();
  }
  // Drag a box. A mouse can drag any time; on a touch screen the Move tool is on, so swiping still scrolls otherwise.
  function wireDrag(t) {
    const c = $("#fam-chart"), svg = c && $("svg.ft-svg", c); if (!svg) return;
    let d = null, dragged = false;
    svg.addEventListener("pointerdown", (e) => {
      dragged = false;
      if (e.button || ED.connect || ED.tool === "erase") return;
      const g = e.target.closest("[data-pid]");
      if ((ED.tool === "arrow" || ED.tool === "partner") && g) { // pull an arrow out of the box
        const node = drawn.layout.placed[g.getAttribute("data-pid")]; if (!node) return;
        d = { rub: true, g, node, on: false, x: e.clientX, y: e.clientY, kind: ED.tool === "arrow" ? "childOf" : "partner", over: null };
        return;
      }
      if (e.pointerType === "touch" && ED.tool !== "move") return;
      if (!g && ED.tool !== "move") return;
      const node = g && drawn.layout.placed[g.getAttribute("data-pid")];
      d = { g, node, x: e.clientX, y: e.clientY, cx: node && node.cx, cy: node && node.cy, sl: c.scrollLeft, st: c.scrollTop, on: false };
    });
    svg.addEventListener("pointermove", (e) => {
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) { if (Math.hypot(dx, dy) < 6) return; d.on = true; try { svg.setPointerCapture(e.pointerId); } catch (x) {} if (d.g && !d.rub) d.g.classList.add("dragging"); }
      if (d.rub) { rubber(svg, d, e); return; }
      if (!d.g) { c.scrollLeft = d.sl - dx; c.scrollTop = d.st - dy; return; }
      d.node.cx = d.cx + dx / zoom; d.node.cy = d.cy + dy / zoom;
      d.g.setAttribute("transform", `translate(${dx / zoom} ${dy / zoom})`);
      if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; $(".ft-links", svg).innerHTML = TT().links(t, drawn.layout, drawn.options); $(".ft-hearts", svg).innerHTML = TT().hearts(t, drawn.layout, drawn.options); });
    });
    const end = async () => {
      const was = d; d = null;
      if (!was || !was.on) return;
      dragged = true;
      if (was.rub) {
        const to = was.over; rubberOff(svg, was);
        if (!to) return note("Drop the arrow on top of another box.");
        ED.connect = { from: was.node.id, kind: was.kind };
        return finishArrow(to);
      }
      if (!was.g) return;
      const L = drawn.layout;
      await savePos(t, was.node.id, [Math.round(was.node.cx - L.ax), Math.round(was.node.cy - L.ay)]);
      drawEditor();
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    // a drag must not also count as a tap
    svg.addEventListener("click", (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  }

  // The arrow you pull out of a box while the Arrow or Partner tool is on. It sticks to the nearest box within reach, which lights up.
  function rubber(svg, d, e) {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = svg.getScreenCTM(); if (!m) return;
    const p = pt.matrixTransform(m.inverse()), L = drawn.layout, reach = 70;
    let best = null, bd = 1e9;
    L.nodes.forEach((n) => {
      if (!n.id || n.id === d.node.id) return;
      const ex = Math.max(Math.abs(p.x - n.cx) - L.bw / 2, 0), ey = Math.max(Math.abs(p.y - n.cy) - 66, 0), dist = Math.hypot(ex, ey);
      if (dist < reach && dist < bd) { bd = dist; best = n; }
    });
    if (d.over !== (best && best.id)) {
      if (d.over) { const o = svg.querySelector(`[data-pid="${d.over}"]`); if (o) o.classList.remove("snap"); }
      d.over = best ? best.id : null;
      if (best) { const o = svg.querySelector(`[data-pid="${best.id}"]`); if (o) o.classList.add("snap"); }
    }
    const ex = best ? best.cx : p.x, ey = best ? (d.kind === "childOf" ? best.cy + 66 : best.cy) : p.y;
    const sx = d.node.cx, sy = d.kind === "childOf" ? d.node.cy - 66 : d.node.cy;
    let r = svg.querySelector(".ft-rub");
    if (!r) { r = document.createElementNS("http://www.w3.org/2000/svg", "g"); r.setAttribute("class", "ft-rub"); r.setAttribute("pointer-events", "none"); svg.appendChild(r); }
    const my = (sy + ey) / 2, ang = Math.atan2(ey - sy, ex - sx), hx = 16, a1 = ang + 2.6, a2 = ang - 2.6;
    r.innerHTML = `<path d="M${sx} ${sy} C${sx} ${sy - 70} ${ex} ${ey + 70} ${ex} ${ey}" fill="none" stroke="${best ? "#2f7d32" : "#b5532a"}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${best ? "" : "2 12"}"/>
      <path d="M${ex} ${ey} L${ex + Math.cos(a1) * hx * 1.6} ${ey + Math.sin(a1) * hx * 1.6} L${ex + Math.cos(a2) * hx * 1.6} ${ey + Math.sin(a2) * hx * 1.6} Z" fill="${best ? "#2f7d32" : "#b5532a"}"/><circle cx="${sx}" cy="${sy}" r="9" fill="#b5532a"/>`;
  }
  function rubberOff(svg, d) {
    const r = svg.querySelector(".ft-rub"); if (r) r.remove();
    const o = d.over && svg.querySelector(`[data-pid="${d.over}"]`); if (o) o.classList.remove("snap");
  }

  let noteTimer;
  function note(msg, keep) {
    const n = $("#ft-note"); if (!n) return;
    clearTimeout(noteTimer);
    n.innerHTML = `<div class="ft-note" role="status"><span>${esc(msg)}</span>${ED.connect ? `<button type="button" class="btn sm alt" id="ft-cancel">Cancel</button>` : ""}</div>`;
    const c = $("#ft-cancel"); if (c) c.onclick = () => { ED.connect = null; n.innerHTML = ""; };
    if (!keep) noteTimer = setTimeout(() => (n.innerHTML = ""), 4500);
  }
  // Bring someone just added into view and light them up for a moment.
  function showPerson(id) {
    const c = $("#fam-chart"), g = c && $(`[data-pid="${id}"]`, c); if (!g) return;
    const r = g.getBoundingClientRect(), b = c.getBoundingClientRect();
    c.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2; c.scrollTop += r.top + r.height / 2 - b.top - b.height / 2;
    g.classList.add("on"); setTimeout(() => g.classList.remove("on"), 2500);
  }
  function startArrow(from, kind) {
    const p = ED.t.people.find((q) => q.id === from);
    ED.connect = { from, kind };
    $("#fe-form-slot").innerHTML = "";
    note(`Now tap the ${kind === "parentOf" ? "child of" : kind === "childOf" ? "parent of" : "partner of"} ${fullName(p)}.`, true);
  }
  async function finishArrow(to) {
    const { from, kind } = ED.connect, t = ED.t, P = related(t).P;
    if (to === from) return note("That's the same person. Tap someone else.", true);
    ED.connect = null; $("#ft-note").innerHTML = "";
    if (kind === "partner") {
      if (t.unions.some((u) => (u.a === from && u.b === to) || (u.a === to && u.b === from))) return note("They're already joined as partners.");
      const { error } = await sb.from("family_unions").insert({ tree: t.id, a: from, b: to, label: "" });
      if (error) return note(errMsg(error));
      // put them side by side: the box that was placed by hand goes next to its partner
      const pos = t.pos || {}, mover = pos[to] ? to : pos[from] ? from : null;
      if (mover) await savePos(t, mover, null);
    } else {
      const parent = kind === "parentOf" ? P[from] : P[to], child = kind === "parentOf" ? P[to] : P[from];
      if (child.parent1 === parent.id || child.parent2 === parent.id) return note("That arrow is already there.");
      if (TT().isAncestor(t.people, child.id, parent.id)) return note(`${fullName(child)} is already below ${fullName(parent)} in the other direction, so that arrow would go in a circle.`);
      const key = !child.parent1 ? "parent1" : !child.parent2 ? "parent2" : null;
      if (!key) return note(`${fullName(child)} already has two parents. Tap them to change one.`);
      const { error } = await sb.from("family_people").update({ [key]: parent.id }).eq("id", child.id);
      if (error) return note(errMsg(error));
      if ((t.pos || {})[child.id]) await savePos(t, child.id, null); // the child goes under its parents
    }
    const had = dateTrouble(t.people, t.unions);
    await reloadTree();
    const w = dateTrouble(ED.t.people, ED.t.unions).filter((x) => !had.includes(x));
    if (w.length) note(`Joined, but please check the dates. ${w[0]}`, true);
  }

  /* ---------- links to a town, a remembrance page and a family history ---------- */
  // Only offered once the database has the new columns (family_get then returns "root").
  const hasLinks = () => "root" in ED.t;
  function linksFields(v) {
    if (!hasLinks()) return "";
    return `<fieldset class="field stack" style="gap:10px"><legend>Connect this person (optional)</legend>
      <div class="field"><label for="fp-townq">Town</label><input type="text" id="fp-townq" placeholder="Type to search towns" autocomplete="off"><select id="fp-town" aria-label="Town"></select></div>
      <div class="field"><label for="fp-memq">Remembrance page</label><input type="text" id="fp-memq" placeholder="Type their name to search" autocomplete="off"><select id="fp-mem" aria-label="Remembrance page">${v.memorial_waiting ? `<option value="__wait" selected>Waiting for approval</option>` : ""}${v.memorial ? `<option value="${esc(v.memorial.id)}">${esc(v.memorial.name)}</option>` : ""}<option value=""${v.memorial || v.memorial_waiting ? "" : " selected"}>None</option></select>${v.memorial_waiting ? `<span class="hint">Their remembrance page is waiting to be checked. It links here by itself once it's approved.</span>` : ""}</div>
      ${(v.id ? "memorial_waiting" in v : ED.t.people.every((q) => "memorial_waiting" in q)) ? `<div class="field stack" id="fp-rembox" style="gap:10px" hidden>
        <label class="fam-check"><input type="checkbox" id="fp-remadd"><span><b id="fp-remlabel">Not listed? Add them to a town's remembrance pages</b><br><span class="small muted">Free. We check it first, then they get their own page linked to this tree, where family can add a photo and their story.</span></span></label>
        <div class="stack" id="fp-remmore" style="gap:12px" hidden>
          <p class="small" id="fp-remtown"></p>
          <div class="field"><label for="fp-remsrc">How do you know about them?</label><input type="text" id="fp-remsrc" maxlength="300" placeholder="e.g. My grandmother; family Bible; the headstone"><span class="hint">Shown on their page as the source, with your name${ED.t.owner_name ? ` (${esc(ED.t.owner_name)})` : ""}.</span></div>
          <div class="field"><label for="fp-remcem">Cemetery <span class="muted small">(if you know it)</span></label><input type="text" id="fp-remcem" maxlength="120"></div>
        </div></div>` : ""}
      <div class="field"><label for="fp-hist">Family history</label><select id="fp-hist"><option value="">Loading…</option></select></div>
      <p class="small muted">These show to visitors only for people who are not marked living.</p></fieldset>`;
  }
  function wireLinks(v) {
    if (!hasLinks()) return;
    const town = $("#fp-town"), tq = $("#fp-townq");
    let chosen = v.town || "";
    const drawTowns = () => {
      const q = tq.value.trim().toLowerCase();
      const list = ED.all.filter((w) => w.slug === chosen || !q || (w.name + ", " + w.prov).toLowerCase().includes(q)).slice(0, q ? 60 : 4000);
      town.innerHTML = `<option value="">None</option>` + list.map((w) => `<option value="${esc(w.slug)}"${w.slug === chosen ? " selected" : ""}>${esc(w.name)}, ${esc(w.prov)}</option>`).join("");
    };
    drawTowns(); tq.oninput = drawTowns;
    // "Add them to the remembrance pages": only for someone who has died and isn't linked to a page yet
    const drawRem = () => {
      const box = $("#fp-rembox"); if (!box) return;
      box.hidden = $("#fp-living").checked || !!$("#fp-mem").value;
      const w = ED.all.find((x) => x.slug === remTown());
      $("#fp-remlabel").textContent = w ? `Not listed? Add them to ${w.name}'s remembrance page` : "Not listed? Add them to a town's remembrance pages";
      $("#fp-remmore").hidden = !$("#fp-remadd").checked;
      $("#fp-remtown").innerHTML = w ? `They'll be added under <b>${esc(w.name)}, ${esc(w.prov)}</b>. Different town? Choose it above.` : "<b>Choose their town above first.</b>";
    };
    ED.drawRem = drawRem;
    town.onchange = () => { chosen = town.value; drawRem(); };
    $("#fp-mem").addEventListener("change", drawRem);
    if ($("#fp-remadd")) $("#fp-remadd").onchange = drawRem;
    ["#fp-living", "#fp-born", "#fp-died", "#fp-dplace"].forEach((s) => $(s).addEventListener("input", () => setTimeout(drawRem)));
    setTimeout(drawRem);
    const mq = $("#fp-memq"), mem = $("#fp-mem");
    let timer, seq = 0;
    mq.oninput = () => { clearTimeout(timer); timer = setTimeout(async () => {
      const q = mq.value.trim().replace(/[%_]/g, ""); if (q.length < 2) return;
      const mine = ++seq;
      const { data } = await sb.from("memorials").select("id,town,name,birth_date_label,death_date_label").eq("status", "published").ilike("name", "%" + q.split(/\s+/).join("%") + "%").order("name").limit(40);
      if (mine !== seq) return;
      const at = (s) => (ED.all.find((w) => w.slug === s) || {}).name || s;
      mem.innerHTML = (v.memorial_waiting ? `<option value="__wait">Keep the page that's waiting for approval</option>` : "") + `<option value="">${data && data.length ? "Choose a name (" + data.length + " found)" : "No one found by that name"}</option>` + (data || []).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}, ${esc(at(m.town))}${m.death_date_label ? " (d. " + esc(m.death_date_label) + ")" : ""}</option>`).join("");
      drawRem();
    }, 300); };
    sb.from("items").select("town,family").not("family", "is", null).eq("status", "published").order("family").limit(1000).then(({ data }) => {
      const h = $("#fp-hist"); if (!h) return;
      const cur = v.history_family ? v.history_town + "|" + v.history_family : "";
      const keys = [...new Set((data || []).map((r) => r.town + "|" + r.family).concat(cur ? [cur] : []))];
      h.disabled = !keys.length;
      h.innerHTML = `<option value="">${keys.length ? "None" : "No family histories published yet"}</option>` + keys.map((k) => { const [s, fam] = k.split("|"); return `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(fam)} family, ${esc((ED.all.find((w) => w.slug === s) || {}).name || s)}</option>`; }).join("");
    });
  }
  // The town a new remembrance page goes under: the one chosen for this person, or the tree's own town when it has just one.
  function remTown() { const c = $("#fp-town"), own = ED.t.towns || []; return (c && c.value) || (own.length === 1 ? own[0].slug : ""); }
  function remWanted() { const b = $("#fp-rembox"); return !!b && !b.hidden && $("#fp-remadd").checked; }
  async function remSend(id) {
    const { data, error } = await sb.rpc("family_add_memorial", { p_person: id, p_town: ED.rem.town, p_source: ED.rem.src, p_relationship: null, p_cemetery: ED.rem.cem || null });
    if (error || !data || !data.ok) return `They're saved on your tree, but we couldn't send them to the remembrance pages. ${(data && data.error) || "Please try again in a minute."}`;
    return "Sent. We'll check it, and their remembrance page will link here by itself once it's approved.";
  }
  function linksRow() {
    if (!hasLinks() || !$("#fp-town")) return {};
    const h = $("#fp-hist"), [ht, hf] = (h.value || "|").split("|");
    const row = { town: $("#fp-town").value || null, memorial_id: $("#fp-mem").value || null };
    if (row.memorial_id === "__wait") delete row.memorial_id;
    if (h.options.length && h.options[0].textContent !== "Loading…") Object.assign(row, { history_town: ht || null, history_family: hf || null });
    return row;
  }

  // everyone this person has been married to or partnered with, first marriage first
  function partnersOf(p) {
    const t = ED.t;
    return t.unions.filter((u) => u.a === p.id || u.b === p.id).map((u) => t.people.find((q) => q.id === (u.a === p.id ? u.b : u.a))).filter(Boolean);
  }
  // Partners, plus anyone they share a child with (a mom and dad may never have been joined with a heart).
  function matesOf(p) {
    const t = ED.t, out = partnersOf(p);
    t.people.forEach((k) => { const o = k.parent1 === p.id ? k.parent2 : k.parent2 === p.id ? k.parent1 : null, q = o && t.people.find((x) => x.id === o); if (q && !out.includes(q)) out.push(q); });
    return out;
  }
  // Tapping a box: what do you want to do? Every direction is offered, for every person.
  function familyMenu(pid) {
    const t = ED.t, P = related(t).P, p = P[pid]; if (!p) return;
    if (p.given === TT().BLANK) return personForm(pid);
    const slot = $("#fe-form-slot"), [dad, mom] = TT().slotsFor(P, p), mates = matesOf(p), full = related(t).parentsOf(p).length > 1, first = p.given.split(" ")[0];
    const b = (rel, label, extra) => `<button type="button" class="btn alt" data-add="${rel}"${extra || ""}>+ ${label}</button>`;
    slot.innerHTML = `<div class="formbox" id="fm" role="dialog" aria-label="${esc(fullName(p))}" style="max-width:520px">
      <div class="btns" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><h2>${esc(fullName(p))}</h2><button type="button" class="btn alt sm" id="fm-close">Close</button></div>
      ${coverHTML(t, p)}
      <button type="button" class="btn" id="fm-edit">Change details, ${p.photo_url ? "cover photo" : "photo"} or story</button>
      ${!p.living && !p.memorial && "memorial_waiting" in p ? (p.memorial_waiting ? `<p class="small muted">Remembrance page: waiting for approval.</p>` : `<button type="button" class="btn alt" id="fm-rem">+ Add ${esc(first)} to a remembrance page (free)</button>`) : ""}
      <button type="button" class="btn alt" id="fm-photos">+ Add photos of ${esc(first)} (wedding, farm, family)</button>
      <b>Add to ${esc(first)}'s family</b>
      <div class="fm-grid">${!full && !dad ? b("parent", "Father", ' data-side="0"') : ""}${!full && !mom ? b("parent", "Mother", ' data-side="1"') : ""}${b("sibling", "Brother or sister")}${b("spouse", mates.length ? "Another partner" : "Husband, wife or partner")}${mates.length ? mates.map((q) => b("child", "Child with " + esc(q.given.split(" ")[0]), ` data-with="${esc(q.id)}"`)).join("") + b("child", "Child with someone else", ' data-with="none"') : b("child", "Son or daughter")}</div>
      <button type="button" class="btn" id="fm-down">↓ Work down from ${esc(first)}</button>
      <p class="fam-fine">Half-brother or half-sister? Tap the parent you share and add a child there.</p></div>`;
    slot.scrollTop = 0;
    const shut = () => { slot.innerHTML = ""; $$("[data-pid].on").forEach((n) => n.classList.remove("on")); };
    $("#fm-close").onclick = shut; slot.onclick = (e) => { if (e.target === slot && $("#fm")) shut(); };
    $("#fm-edit").onclick = () => personForm(pid);
    $("#fm-down").onclick = () => downStep(pid);
    if ($("#fm-rem")) $("#fm-rem").onclick = () => { personForm(pid); const c = $("#fp-remadd"); if (!c) return; c.checked = true; if (ED.drawRem) ED.drawRem(); $("#fp-memq").value = fullName(p); $("#fp-memq").oninput(); setTimeout(() => $("#fp-memq").scrollIntoView({ block: "center" }), 60); };
    wireCover(t, slot);
    $("#fm-photos").onclick = () => { // the family photo form, with this person already ticked
      shut(); const d = $("#fe-photos"); d.open = true;
      $$(".fam-tagpick input").forEach((c) => (c.checked = c.value === pid));
      d.scrollIntoView({ block: "start" }); if (spaces()) note(`Choose the photos. ${first} is already ticked under “Who's in this photo?”`);
    };
    $$("[data-add]", slot).forEach((x) => (x.onclick = () => {
      const rel = x.dataset.add;
      if (rel === "sibling" && !related(t).parentsOf(p).length) return personForm(null, { rel: "parent", of: pid, side: 0, why: `First add a parent of ${fullName(p)}. That's how the tree knows who is a brother or sister. Then tap ${first} again.` });
      personForm(null, { rel, of: pid, side: x.dataset.side ? +x.dataset.side : undefined, with: x.dataset.with });
    }));
  }
  /* ---------- working down (Dec 28 2026): one family at a time, from an ancestor to their children, then theirs ---------- */
  const kidsOf = (id) => ED.t.people.filter((k) => k.parent1 === id || k.parent2 === id).sort((a, b) => (a.born_year || 9999) - (b.born_year || 9999));
  const real = (p) => p.given !== TT().BLANK;
  // Who to start from: the people at the top of the tree first.
  function downFrom() {
    const t = ED.t, P = related(t).P, ppl = t.people.filter(real); if (!ppl.length) return note("Add someone to the tree first.");
    if (ppl.length === 1) return downStep(ppl[0].id);
    const top = ppl.filter((p) => !related(t).parentsOf(p).length && !matesOf(p).some((q) => related(t).parentsOf(q).length)), rest = ppl.filter((p) => !top.includes(p));
    const row = (p) => `<button type="button" class="btn alt" data-from="${esc(p.id)}">${esc(fullName(p))}${p.born_year ? ` (${p.born_year})` : ""}</button>`;
    const by = (a, b) => (a.born_year || 9999) - (b.born_year || 9999) || fullName(a).localeCompare(fullName(b));
    downBox("Work down from who?", `<p>Pick someone. You'll add their children, then their grandchildren, one family at a time.</p>
      <b>At the top of your tree</b><div class="fm-grid">${top.sort(by).map(row).join("")}</div>
      ${rest.length ? `<details><summary><b>Someone else</b></summary><div class="fm-grid" style="margin-top:10px">${rest.sort(by).map(row).join("")}</div></details>` : ""}`);
    $$("[data-from]", $("#fd")).forEach((b) => (b.onclick = () => downStep(b.dataset.from)));
  }
  function downBox(title, inner) {
    const slot = $("#fe-form-slot");
    slot.innerHTML = `<div class="formbox" id="fd" role="dialog" aria-label="${esc(title)}" style="max-width:520px"><div class="btns" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><h2>${esc(title)}</h2><button type="button" class="btn alt sm" id="fd-close">Close</button></div>${inner}</div>`;
    slot.scrollTop = 0; slot.onclick = null;
    $("#fd-close").onclick = () => { slot.innerHTML = ""; $$("[data-pid].on").forEach((n) => n.classList.remove("on")); };
  }
  function downStep(pid) {
    const t = ED.t, P = related(t).P, p = P[pid]; if (!p) return;
    const first = p.given.split(" ")[0], mates = matesOf(p).filter(real), kids = kidsOf(pid).filter(real), up = related(t).parentsOf(p).map((x) => (typeof x === "string" ? P[x] : x)).filter((x) => x && real(x))[0];
    const add = (rel, label, w) => `<button type="button" class="btn${rel === "child" ? "" : " alt"}" data-dadd="${rel}"${w ? ` data-with="${esc(w)}"` : ""}>+ ${label}</button>`;
    downBox(`${fullName(p)}'s family`, `${mates.length ? `<p>With ${mates.map((q) => esc(fullName(q))).join(" and ")}</p>` : ""}
      ${kids.length ? `<b>Go down to one of their children</b><div class="fm-grid">${kids.map((k) => { const n = kidsOf(k.id).filter(real).length; return `<button type="button" class="btn alt" data-to="${esc(k.id)}">↓ ${esc(fullName(k))}${n ? ` (${n} ${n === 1 ? "child" : "children"})` : ""}</button>`; }).join("")}</div>` : `<p>No children added yet.</p>`}
      <b>Add to this family</b><div class="fm-grid">${mates.length > 1 ? mates.map((q) => add("child", "Child with " + esc(q.given.split(" ")[0]), q.id)).join("") : add("child", "Son or daughter")}${mates.length ? "" : add("spouse", "Husband, wife or partner")}</div>
      <div class="btns">${up ? `<button type="button" class="btn alt sm" data-to="${esc(up.id)}">↑ Back to ${esc(up.given.split(" ")[0])}</button>` : ""}<button type="button" class="btn alt sm" id="fd-done">I'm done</button></div>`);
    showPerson(pid);
    $$("[data-to]", $("#fd")).forEach((b) => (b.onclick = () => downStep(b.dataset.to)));
    $$("[data-dadd]", $("#fd")).forEach((b) => (b.onclick = () => personForm(null, { rel: b.dataset.dadd, of: pid, with: b.dataset.with, down: true })));
    $("#fd-done").onclick = $("#fd-close").onclick;
  }
  function personForm(pid, ctx) {
    const t = ED.t, P = {}; t.people.forEach((p) => (P[p.id] = p));
    const p = pid ? P[pid] : null;
    const of = ctx && P[ctx.of];
    const pre = { given: "", surname: "", maiden: "", sex: "", born_label: "", born_place: "", died_label: "", died_place: "", living: true, bio: "", photo_url: "", parent1: null, parent2: null };
    if (ctx && of) {
      if (ctx.rel === "child") {
        pre.parent1 = of.id;
        const sp = matesOf(of).map((q) => q.id);
        if (ctx.with) { if (ctx.with !== "none") pre.parent2 = ctx.with; } else if (sp.length === 1) pre.parent2 = sp[0];
        const o2 = P[pre.parent2]; pre.surname = of.sex === "F" && o2 ? o2.surname || of.surname || "" : of.surname || "";
      }
      if (ctx.rel === "parent") {
        // father's side keeps the family name; a mother's maiden name is usually different, so leave hers blank
        if (ctx.side === 1) pre.sex = "F"; else { pre.surname = of.maiden || of.surname || ""; if (ctx.side === 0) pre.sex = "M"; }
      }
      if (ctx.rel === "sibling") Object.assign(pre, { parent1: of.parent1, parent2: of.parent2, surname: of.surname || "" });
    }
    const v = Object.assign({}, pre, p || {});
    const others = t.people.filter((q) => !p || q.id !== p.id).sort((a, b) => fullName(a).localeCompare(fullName(b)));
    const opt = (sel) => `<option value="">Not in this tree / unknown</option>` + others.map((q) => `<option value="${esc(q.id)}"${sel === q.id ? " selected" : ""}>${esc(fullName(q))}${q.born_year ? " (" + q.born_year + ")" : ""}</option>`).join("");
    const myUnions = p ? t.unions.filter((u) => u.a === p.id || u.b === p.id) : [];
    if (p && p.given === TT().BLANK) v.given = "";
    const word = { parent: "parent", child: "child", spouse: "partner", sibling: "brother or sister" };
    const title = p ? fullName(p) : ctx && ctx.rel === "root" ? "Start here: add yourself (or the youngest person)" : ctx && of ? `Add ${ctx.rel === "parent" && ctx.side === 0 ? "the father" : ctx.rel === "parent" && ctx.side === 1 ? "the mother" : "a " + word[ctx.rel]} of ${fullName(of)}${ctx.with && P[ctx.with] ? " and " + fullName(P[ctx.with]) : ""}` : "Add a new tag";
    const more = p ? `<div class="stack" style="gap:8px"><div class="fam-rel"><b>Add:</b>${[["parent", "Parent", related(t).parentsOf(p).length < 2], ["child", "Child", matesOf(p).length < 2], ["spouse", "Partner", true], ["sibling", "Brother or sister", related(t).parentsOf(p).length > 0]].filter((x) => x[2]).map((x) => `<button type="button" class="fam-chip" data-add="${x[0]}">+ ${x[1]}</button>`).join("")}${matesOf(p).length > 1 ? matesOf(p).map((q) => `<button type="button" class="fam-chip" data-add="child" data-with="${esc(q.id)}">+ Child with ${esc(q.given)}</button>`).join("") : ""}</div>
      <div class="fam-rel"><b>Draw an arrow:</b><button type="button" class="fam-chip" data-arrow="childOf">To their parent</button><button type="button" class="fam-chip" data-arrow="parentOf">To their child</button><button type="button" class="fam-chip" data-arrow="partner">To their partner</button></div>
      ${hasLinks() && TT().pickRoot(t) !== p.id ? `<div class="fam-rel"><button type="button" class="fam-chip" id="fp-root">Start the tree from this person (bottom box)</button></div>` : ""}</div>` : "";
    const again = !p && ctx && of && (ctx.rel === "child" || ctx.rel === "sibling"); // big families: straight on to the next one
    const slot = $("#fe-form-slot");
    slot.innerHTML = `<form class="formbox" id="fp" novalidate style="max-width:none">
      <div class="btns" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><h2>${esc(title)}</h2><button type="button" class="btn alt sm" id="fp-close">Close</button></div>${more}${ctx && ctx.why ? `<p class="notice info">${esc(ctx.why)}</p>` : ""}
      <div class="grid2"><div class="field"><label for="fp-given">First and middle names</label><input type="text" id="fp-given" maxlength="80" value="${esc(v.given)}" required></div>
      <div class="field"><label for="fp-surname">Last name</label><input type="text" id="fp-surname" maxlength="80" value="${esc(v.surname)}"></div>
      <div class="field"><label for="fp-maiden">Maiden name <span class="muted small">(if different)</span></label><input type="text" id="fp-maiden" maxlength="80" value="${esc(v.maiden)}"></div>
      <div class="field"><label for="fp-sex">Sex</label><select id="fp-sex"><option value="">Not stated</option><option value="F"${v.sex === "F" ? " selected" : ""}>Female</option><option value="M"${v.sex === "M" ? " selected" : ""}>Male</option><option value="X"${v.sex === "X" ? " selected" : ""}>Other</option></select></div></div>
      <div class="grid2"><div class="field"><label for="fp-born">Born <span class="muted small">(e.g. 1882, Spring 1882, about 1880)</span></label><input type="text" id="fp-born" maxlength="40" value="${esc(v.born_label)}"></div>
      <div class="field"><label for="fp-bplace">Birthplace</label><input type="text" id="fp-bplace" maxlength="120" value="${esc(v.born_place)}"></div>
      <div class="field"><label for="fp-died">Died</label><input type="text" id="fp-died" maxlength="40" value="${esc(v.died_label)}"></div>
      <div class="field"><label for="fp-dplace">Place of death or burial</label><input type="text" id="fp-dplace" maxlength="120" value="${esc(v.died_place)}"></div></div>
      <label class="fam-check"><input type="checkbox" id="fp-living"${v.living ? " checked" : ""}><span><b>This person is living</b><br><span class="small muted">Visitors will see a first name only: no dates, places, photo or story. We tick this automatically for anyone without a death date who was born in the last 100 years.</span></span></label>
      ${p ? "" : `<details class="fp-more"><summary><b>Photo, story and links</b> <span class="small muted">(optional, you can add these later)</span></summary><div class="stack" style="gap:16px;margin-top:12px">`}<div class="field"><label for="fp-bio">A few words about them <span class="muted small">(optional, shows only when someone taps their box)</span></label><textarea id="fp-bio" maxlength="8000" placeholder="Where they farmed, what they did, memories, how they came to town…">${esc(v.bio)}</textarea></div>
      <div class="field"><label for="fp-photo">Cover photo <span class="muted small">(optional. The one that shows on the tree.)</span></label>${v.photo_url ? `<div class="fam-rel" id="fp-curphoto"><img src="${esc(v.photo_url)}" alt="" style="width:72px;height:72px;object-fit:cover;border:2px solid var(--ink)"><button type="button" class="fam-chip" id="fp-rmphoto">Remove photo</button></div>` : ""}<input type="file" id="fp-photo" accept="image/jpeg,image/png,image/webp"></div>
      ${linksFields(v)}${p ? "" : `</div></details>`}
      <div class="grid2"><div class="field"><label for="fp-p1">Parent</label><select id="fp-p1">${opt(v.parent1)}</select></div>
      <div class="field"><label for="fp-p2">Other parent</label><select id="fp-p2">${opt(v.parent2)}</select></div></div>
      ${ctx && ctx.rel === "parent" ? `<p class="small muted">After saving, this person will be set as a parent of ${esc(fullName(of))}.</p>` : ""}
      ${ctx && ctx.rel === "spouse" ? `<div class="field"><label for="fp-ulabel">Marriage <span class="muted small">(optional, e.g. m. 1912, Wapella)</span></label><input type="text" id="fp-ulabel" maxlength="120"></div>` : ""}
      ${p ? `<div class="field"><span class="lbl">Spouses and partners</span><div class="stack" style="gap:6px" id="fp-unions">${myUnions.length ? myUnions.map((u) => { const q = P[u.a === p.id ? u.b : u.a]; return `<div class="fam-rel"><span>${esc(q ? fullName(q) : "?")}</span>${u.label ? `<span class="small muted">${esc(u.label)}</span>` : ""}<button type="button" class="fam-x" data-unlink="${esc(u.id)}">Remove link</button></div>`; }).join("") : `<span class="small muted">None yet.</span>`}</div>
        <div class="grid2"><select id="fp-newsp"><option value="">Link a spouse already in this tree…</option>${others.filter((q) => !myUnions.some((u) => u.a === q.id || u.b === q.id)).map((q) => `<option value="${esc(q.id)}">${esc(fullName(q))}</option>`).join("")}</select><input type="text" id="fp-newsplabel" maxlength="120" placeholder="Marriage, e.g. m. 1912, Wapella"></div></div>` : ""}
      <p class="fam-err" id="fp-err" hidden></p>
      <div class="btns"><button class="btn" type="submit">${p ? "Save changes" : "Add to tree"}</button>${again ? `<button class="btn alt" type="submit" id="fp-again">Add, then add another</button>` : ""}<button type="button" class="btn alt sm" id="fp-cancel">Cancel</button>${p ? `<button type="button" class="btn alt sm" id="fp-del" style="border-color:var(--bad);color:var(--bad)">Remove from tree</button>` : ""}</div>
    </form>`;
    slot.scrollTop = 0;
    if (!p) setTimeout(() => { const g = $("#fp-given"); if (g) g.focus({ preventScroll: true }); }, 250);
    wireLinks(v);
    const shut = () => { slot.innerHTML = ""; $$("[data-pid].on").forEach((n) => n.classList.remove("on")); };
    $("#fp-close").onclick = shut;
    $$("[data-add]", slot).forEach((b) => (b.onclick = () => personForm(null, { rel: b.dataset.add, of: p.id, with: b.dataset.with })));
    $$("[data-arrow]", slot).forEach((b) => (b.onclick = () => startArrow(p.id, b.dataset.arrow)));
    if ($("#fp-root")) $("#fp-root").onclick = async () => {
      const { error } = await sb.from("family_trees").update({ root: p.id }).eq("id", t.id);
      if (error) return alert(errMsg(error));
      zoom = 0; lastScroll = null; await reloadTree();
    };
    // living auto-tick until the user touches it
    let livingTouched = !!p;
    const autoLiving = () => {
      if (livingTouched) return;
      const by = yearOf($("#fp-born").value), dl = $("#fp-died").value.trim() || $("#fp-dplace").value.trim();
      $("#fp-living").checked = !dl && (!by || by > THIS_YEAR - 100);
    };
    ["#fp-born", "#fp-died", "#fp-dplace"].forEach((s) => $(s).addEventListener("input", autoLiving));
    $("#fp-living").addEventListener("change", () => (livingTouched = true));
    let removePhoto = false;
    if ($("#fp-rmphoto")) $("#fp-rmphoto").onclick = () => { removePhoto = true; $("#fp-curphoto").remove(); };
    $("#fp-cancel").onclick = ctx && ctx.down && of ? () => downStep(of.id) : shut;
    $$("[data-unlink]", slot).forEach((b) => (b.onclick = async () => {
      const { error } = await sb.from("family_unions").delete().eq("id", b.dataset.unlink);
      if (error) return alert(errMsg(error));
      await reloadTree(p.id);
    }));
    if ($("#fp-del")) $("#fp-del").onclick = async () => {
      if (!confirm(`Remove ${fullName(p)} from this tree? Their links to parents, spouses and children will be removed too.`)) return;
      const { error } = await sb.from("family_people").delete().eq("id", p.id);
      if (error) return alert(errMsg(error));
      await reloadTree();
    };
    let warned = "";
    $("#fp").onsubmit = async (e) => {
      e.preventDefault(); const err = $("#fp-err"); err.hidden = true; const more1 = !!(e.submitter && e.submitter.id === "fp-again");
      const btn = $("#fp button[type=submit]"); btn.disabled = true; btn.textContent = "Saving…";
      try {
        const given = $("#fp-given").value.trim(); if (!given) throw new Error("Please enter at least a first name.");
        const p1 = $("#fp-p1").value || null, p2 = $("#fp-p2").value || null;
        if (p1 && p1 === p2) throw new Error("The two parents can't be the same person.");
        if (p && [p1, p2].some((x) => x && TT().isAncestor(t.people, p.id, x))) throw new Error("That parent is this person, or one of their own children or grandchildren. Choose someone else.");
        const row = {
          tree: t.id, given, surname: $("#fp-surname").value.trim(), maiden: $("#fp-maiden").value.trim(), sex: $("#fp-sex").value,
          born_label: $("#fp-born").value.trim(), born_year: yearOf($("#fp-born").value), born_place: $("#fp-bplace").value.trim(),
          died_label: $("#fp-died").value.trim(), died_year: yearOf($("#fp-died").value), died_place: $("#fp-dplace").value.trim(),
          living: $("#fp-living").checked, bio: $("#fp-bio").value.trim(), parent1: p1, parent2: p2,
        };
        ED.rem = null;
        if (remWanted()) {
          ED.rem = { town: remTown(), src: $("#fp-remsrc").value.trim(), cem: $("#fp-remcem").value.trim() };
          if (!ED.rem.town) throw new Error("Choose their town, so we know whose remembrance page to add them to.");
          if (!ED.rem.src) throw new Error("Please tell us how you know about them. It's shown as the source on their page.");
        }
        const me = Object.assign({}, p || {}, row, { id: p ? p.id : "new" }), ppl = t.people.filter((q) => q.id !== me.id).concat([me]), un = t.unions.slice();
        if (!p && ctx && of && ctx.rel === "parent") ppl.splice(ppl.findIndex((q) => q.id === of.id), 1, Object.assign({}, of, !of.parent1 ? { parent1: "new" } : { parent2: "new" }));
        if (!p && ctx && of && ctx.rel === "spouse") un.push({ a: of.id, b: "new" });
        if (p && $("#fp-newsp") && $("#fp-newsp").value) un.push({ a: p.id, b: $("#fp-newsp").value });
        const was = p ? dateTrouble(t.people, t.unions, p.id) : [], w = dateTrouble(ppl, un, me.id).filter((s) => !was.includes(s));
        if (w.length && warned !== w.join()) { warned = w.join(); throw new Error(troubleText(w)); }
        Object.assign(row, linksRow());
        const file = $("#fp-photo").files[0];
        if (file) row.photo_url = await uploadPhoto(file);
        else if (removePhoto) row.photo_url = "";
        let id = p && p.id;
        if (p) { const { error } = await sb.from("family_people").update(row).eq("id", p.id); if (error) throw error; }
        else { const { data, error } = await sb.from("family_people").insert(row).select("id").single(); if (error) throw error; id = data.id; }
        if (!p && ctx && of && ctx.rel === "parent") {
          const slotKey = !of.parent1 ? "parent1" : !of.parent2 ? "parent2" : null;
          if (slotKey) { const { error } = await sb.from("family_people").update({ [slotKey]: id }).eq("id", of.id); if (error) throw error; }
          else alert(`${fullName(of)} already has two parents. ${given} was added, but not linked as a parent.`);
        }
        // remember the bottom box, so adding children or cousins later never moves it
        const bottom = !p && ctx && ctx.rel === "root" ? id : !t.root ? TT().pickRoot(t) : null;
        if (hasLinks() && bottom && !t.root) await sb.from("family_trees").update({ root: bottom }).eq("id", t.id);
        if (!p && ctx && of && ctx.rel === "spouse") {
          const { error } = await sb.from("family_unions").insert({ tree: t.id, a: of.id, b: id, label: ($("#fp-ulabel").value || "").trim() }); if (error) throw error;
        }
        if (p && $("#fp-newsp") && $("#fp-newsp").value) {
          const { error } = await sb.from("family_unions").insert({ tree: t.id, a: p.id, b: $("#fp-newsp").value, label: $("#fp-newsplabel").value.trim() }); if (error) throw error;
        }
        const sent = ED.rem ? await remSend(id) : ""; ED.rem = null;
        await reloadTree();
        if (!p) showPerson(id);
        if (more1) { personForm(null, ctx); note(`${given} is on the tree. ${sent}`.trim(), !!sent); }
        else { if (ctx && ctx.down) downStep(of.id); if (sent) note(sent, true); }
      } catch (x) { err.textContent = errMsg(x); err.hidden = false; btn.disabled = false; btn.textContent = p ? "Save changes" : "Add to tree"; }
    };
  }

  async function shrink(file) {
    if (file.size < 1.5e6 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", 0.85));
    } catch (e) { return file; }
  }
  async function uploadPhoto(file) {
    const f = await shrink(file);
    const type = f.type || "image/jpeg";
    if (!/^image\/(jpeg|png|webp)$/.test(type)) throw new Error("Please choose a JPG, PNG or WebP photo.");
    if (f.size > 6e6) throw new Error("That photo is too large. Please choose one under 6 MB.");
    const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
    const path = `${user.id}/${(crypto.randomUUID && crypto.randomUUID()) || Date.now()}.${ext}`;
    const { error } = await sb.storage.from("family").upload(path, f, { contentType: type, upsert: false });
    if (error) throw error;
    return sb.storage.from("family").getPublicUrl(path).data.publicUrl;
  }

  /* ---------- town page block ---------- */
  let townSeq = 0;
  async function townBlock() {
    const slug = townSlugFromPage(); const v = view();
    if (!slug || !v || v.querySelector(".fam-town-block")) return;
    const seq = ++townSeq;
    try {
      await loadSB();
      const { data, error } = await sb.rpc("family_list", { p_town: slug, p_q: null });
      if (error || seq !== townSeq || townSlugFromPage() !== slug || famRoute()) return;
      const all = await towns().catch(() => []);
      const tn = (all.find((w) => w.slug === slug) || {}).name || "this town";
      if (v.querySelector(".fam-town-block") || !(data && data.length)) return; // with no trees yet, the family box at the top does the asking
      const sec = document.createElement("section");
      sec.className = "wrap stack fam-town-block"; sec.style.gap = "14px";
      sec.innerHTML = `<p class="eyebrow">Family trees</p><h2>Families of ${esc(tn)}</h2>
        <div class="fam-cards">${data.map(treeCard).join("")}</div>
        <div class="btns"><a class="btn alt sm" href="#fam-new~${esc(slug)}">Build a family tree for ${esc(tn)}</a><a class="small" href="#families">See all family trees</a></div>
        <p class="fam-fine">Trees appear here because their builders connected them to ${esc(tn)}. Connecting a tree to a town lists it on that town's page and in the Family Trees section. Living people are shown by first name only.</p>`;
      busy = true; const top = v.querySelector(".tx-search"); if (top) top.after(sec); else v.appendChild(sec); busy = false;
    } catch (e) { /* family block is optional; never break the town page */ }
  }

  /* ---------- boot ---------- */
  /* ---------- helpers: invite relatives, they suggest, the builder accepts ---------- */
  const HELPER_WAIT = "Your suggestions stay with you until you press “I'm finished”. Then the builder gets one email about all of them. (If you forget, they're sent automatically after 24 hours.)";
  const FIELD_NAMES = { given: "First name", surname: "Last name", maiden: "Maiden name", sex: "Sex", born_label: "Born", born_place: "Birthplace", died_label: "Died", died_place: "Place of death", living: "Living", bio: "Story", parent1: "Parent", parent2: "Parent" };

  async function pageJoin(seq, token) {
    document.title = "Join a family tree · TownTales";
    if (!/^[0-9a-f-]{36}$/i.test(token)) { paint(`<section class="wrap stack" style="padding:40px 16px"><h1>This invitation link isn't right</h1><p class="muted">Please open the link from your email again.</p></section>`); return; }
    if (!user) return needLogin("#fam-join-" + token);
    const { data, error } = await sb.rpc("family_join", { p_token: token });
    if (error) throw error;
    if (seq !== renderSeq) return;
    if (!data || !data.ok) { paint(`<section class="wrap stack" style="padding:40px 16px;gap:12px"><h1>We couldn't open that invitation</h1><p class="muted">${esc((data && data.error) || "Please try again.")}</p><p><a href="#families">Back to family trees</a></p></section>`); return; }
    location.hash = "fam-" + data.slug;
  }

  function suggestForm(t, kind, pid) {
    const slot = $("#fam-detail-slot"); if (!slot) return;
    const me = kind === "add" ? null : t.people.find((q) => q.id === pid) || {};
    const others = t.people.filter((q) => q.id !== pid);
    const opt = (sel) => `<option value="">Not in this tree / unknown</option>` + others.map((q) => `<option value="${esc(q.id)}"${sel === q.id ? " selected" : ""}>${esc(fullName(q))}${q.born_year ? " (" + q.born_year + ")" : ""}</option>`).join("");
    const v = (k) => esc(me && me[k] != null ? me[k] : "");
    const heading = kind === "add" ? "Suggest adding a person" : kind === "remove" ? "Suggest removing " + fullName(me) : "Suggest a change to " + fullName(me);
    const body = kind === "remove" ? `<p>${esc(t.owner_name || "The builder")} will be asked whether to remove <b>${esc(fullName(me))}</b> from the tree.</p>` : `
      <div class="grid2"><div class="field"><label for="sg-given">First name</label><input id="sg-given" maxlength="80" value="${v("given")}"></div><div class="field"><label for="sg-surname">Last name</label><input id="sg-surname" maxlength="80" value="${v("surname")}"></div></div>
      <div class="grid2"><div class="field"><label for="sg-maiden">Maiden name</label><input id="sg-maiden" maxlength="80" value="${v("maiden")}"></div><div class="field"><label for="sg-sex">Sex</label><select id="sg-sex">${["", "F", "M", "X"].map((x) => `<option value="${x}"${(me && me.sex || "") === x ? " selected" : ""}>${x === "" ? "Not said" : x === "F" ? "Female" : x === "M" ? "Male" : "Another"}</option>`).join("")}</select></div></div>
      <div class="grid2"><div class="field"><label for="sg-born">Born</label><input id="sg-born" maxlength="40" placeholder="e.g. 12 March 1901" value="${v("born_label")}"></div><div class="field"><label for="sg-bplace">Birthplace</label><input id="sg-bplace" maxlength="120" value="${v("born_place")}"></div></div>
      <div class="grid2"><div class="field"><label for="sg-died">Died</label><input id="sg-died" maxlength="40" value="${v("died_label")}"></div><div class="field"><label for="sg-dplace">Place of death</label><input id="sg-dplace" maxlength="120" value="${v("died_place")}"></div></div>
      <label class="bk-check"><input type="checkbox" id="sg-living"${me && me.living ? " checked" : ""}> This person is living <span class="small muted">(their details stay private on the public tree)</span></label>
      <div class="grid2"><div class="field"><label for="sg-p1">Parent</label><select id="sg-p1">${opt(me && me.parent1)}</select></div><div class="field"><label for="sg-p2">Other parent</label><select id="sg-p2">${opt(me && me.parent2)}</select></div></div>
      <div class="field"><label for="sg-bio">Their story <span class="muted small">(please no addresses, phone numbers or health details about living people)</span></label><textarea id="sg-bio" rows="5" maxlength="2000">${v("bio")}</textarea></div>`;
    slot.innerHTML = `<form class="formbox stack" id="sg-form" style="gap:14px;background:var(--card,#fff)" novalidate><h2 style="font-size:1.3rem">${esc(heading)}</h2>${body}
      <p class="small muted">${esc((t.owner_name || "The builder") + " won't see this until you press “I'm finished” on the tree page. " + "Then they review it before anything changes.")}</p>
      <p class="fam-err" id="sg-err" hidden></p><div class="btns"><button class="btn" type="submit">Send suggestion</button><button class="btn alt" type="button" data-close>Cancel</button></div></form>`;
    slot.onclick = (e) => { if (e.target === slot || e.target.closest("[data-close]")) slot.innerHTML = ""; };
    $("#sg-form").onsubmit = async (e) => {
      e.preventDefault();
      const err = $("#sg-err"), btn = e.submitter || $("#sg-form button[type=submit]"); err.hidden = true;
      let data = {};
      if (kind !== "remove") {
        const g = (id) => $("#" + id).value.trim();
        const all = { given: g("sg-given"), surname: g("sg-surname"), maiden: g("sg-maiden"), sex: g("sg-sex"), born_label: g("sg-born"), born_year: yearOf(g("sg-born")), born_place: g("sg-bplace"),
          died_label: g("sg-died"), died_year: yearOf(g("sg-died")), died_place: g("sg-dplace"), living: $("#sg-living").checked, bio: g("sg-bio"), parent1: $("#sg-p1").value || null, parent2: $("#sg-p2").value || null };
        if (kind === "add") { if (!all.given) { err.textContent = "Please give a first name."; err.hidden = false; return; } data = all; }
        else for (const k of Object.keys(all)) { if (k === "born_year" || k === "died_year") continue; const old = me[k] == null ? (k === "living" ? false : "") : me[k]; if (String(all[k] == null ? "" : all[k]) !== String(old)) { data[k] = all[k]; if (k === "born_label") data.born_year = all.born_year; if (k === "died_label") data.died_year = all.died_year; } }
        if (kind === "edit" && !Object.keys(data).length) { err.textContent = "You haven't changed anything yet."; err.hidden = false; return; }
      }
      btn.disabled = true;
      const { data: r, error } = await sb.rpc("family_suggest", { p_tree: t.id, p_kind: kind, p_person: pid || null, p_data: data });
      btn.disabled = false;
      if (error || !r || !r.ok) { err.textContent = (r && r.error) || "Couldn't send that. Please try again."; err.hidden = false; return; }
      slot.innerHTML = `<div class="formbox stack" style="gap:12px;background:var(--card,#fff)"><h2 style="font-size:1.3rem">Saved. Thank you.</h2><p>Keep adding more if you like. When you're all done, press <b>I'm finished</b> on the tree page so ${esc(t.owner_name || "the builder")} gets your changes.</p><div class="btns"><button class="btn" type="button" data-close>Back to the tree</button></div></div>`;
      helperBox(t);
    };
  }

  // Helper side, paid trees: add family photos and ask to remove them. The builder accepts or declines each one.
  const helperSpaces = (t) => (t.room ? Math.max(0, t.room.limit - t.room.used - t.room.waiting) : 0);
  function helperPhotosHTML(t) {
    const who = esc(t.owner_name || "the builder");
    if (!t.room) return "";
    if (!t.room.paid) return `<p class="small muted">Want to add photos too? That opens up for everyone invited once ${who} gets the photo pack for this tree.</p>`;
    const left = helperSpaces(t), people = t.people.slice().sort((a, b) => fullName(a).localeCompare(fullName(b)));
    return `<div class="formbox" style="gap:12px"><h3>Add photos to this tree</h3>
      <p>Weddings, the farm, reunions. ${who} looks at each photo before it goes on the tree. <b>${left} ${left === 1 ? "space" : "spaces"} left.</b>${t.room.waiting ? ` <span class="muted">(${t.room.waiting} waiting for ${who})</span>` : ""}</p>
      ${left ? `<form id="hp-form" class="stack" style="gap:14px" novalidate>
        <div class="field"><label for="hp-file">Photos <span class="muted small">(you can pick several at once)</span></label><input type="file" id="hp-file" accept="image/jpeg,image/png,image/webp" multiple data-cam-max="${Math.min(12, left)}"></div>
        <div class="grid2"><div class="field"><label for="hp-cap">Caption</label><input type="text" id="hp-cap" maxlength="200" placeholder="e.g. Wedding of John and Mary"></div>
        <div class="field"><label for="hp-year">Year <span class="muted small">(optional)</span></label><input type="text" id="hp-year" maxlength="30" placeholder="e.g. 1948"></div></div>
        ${people.length ? `<fieldset class="field"><legend>Who's in this photo?</legend><div class="fam-tagpick">${people.map((p) => `<label><input type="checkbox" value="${esc(p.id)}"> ${esc(fullName(p))}</label>`).join("")}</div></fieldset>` : ""}
        <p class="fam-err" id="hp-err" role="alert" hidden></p><div class="btns"><button class="btn" type="submit">Add photo</button></div></form>` : `<p>The tree is full. Ask ${who} to remove a photo or add more spaces.</p>`}
      ${t.photos.length ? `<details><summary><b>Ask to remove a photo</b></summary><div class="fam-gal" style="margin-top:12px">${t.photos.map((f) => `<figure><img src="${esc(f.url)}" alt="${esc(f.caption || "Family photo")}" loading="lazy"><figcaption>${esc(f.caption || "")}<br><button type="button" class="btn sm alt" data-hprm="${esc(f.id)}">Ask to remove</button></figcaption></figure>`).join("")}</div><p class="fam-err" id="hp-rmerr" role="alert" hidden></p></details>` : ""}</div>`;
  }
  function wireHelperPhotos(t) {
    const say = (id, m) => { const e = $(id); if (e) { e.textContent = m; e.hidden = !m; } };
    const f = $("#hp-form"), who = t.owner_name || "The builder";
    const seen = () => { const b = $("#fam-sg-box"); helperBox(t).then(() => b && b.scrollIntoView({ block: "center" })); };
    if (f) f.onsubmit = async (e) => {
      e.preventDefault(); say("#hp-err", "");
      const files = [...$("#hp-file").files], todo = files.filter((x) => !x.ttSaved), btn = $("button[type=submit]", f), left = helperSpaces(t);
      if (!files.length) return say("#hp-err", "Please choose a photo.");
      if (todo.length > left) return say("#hp-err", `You chose ${todo.length} photos and there ${left === 1 ? "is 1 space" : `are ${left} spaces`} left. Choose fewer.`);
      btn.disabled = true;
      try {
        const people = $$(".fam-tagpick input:checked", f).map((c) => c.value);
        for (let i = 0; i < todo.length; i++) {
          btn.textContent = todo.length > 1 ? `Uploading ${i + 1} of ${todo.length}…` : "Uploading…";
          todo[i].ttUrl = todo[i].ttUrl || (await uploadPhoto(todo[i]));
          const { data: r, error } = await sb.rpc("family_suggest_photo", { p_tree: t.id, p_kind: "photo_add", p_data: { url: todo[i].ttUrl, caption: $("#hp-cap").value, year: $("#hp-year").value, people } });
          if (error || !r || !r.ok) throw new Error((r && r.error) || "Couldn't add that photo. Please try again.");
          todo[i].ttSaved = true; t.room.waiting++;
        }
        const n = todo.length, box = $("#fam-photos"), open = document.createElement("div"); f.reset();
        open.className = "notice ok"; open.innerHTML = `<p><b>${n === 1 ? "Photo" : n + " photos"} added to your list.</b> Add more if you like. When you're done, press <b>I'm finished</b> near the top of the page so ${esc(who)} gets them.</p>`;
        const old = $(".notice.ok", box); if (old) old.remove(); f.before(open); seen();
      } catch (x) { say("#hp-err", (x && x.message) || "Couldn't add that photo."); }
      btn.disabled = false; btn.textContent = "Add photo";
    };
    $$("[data-hprm]").forEach((b) => (b.onclick = async () => {
      b.disabled = true; say("#hp-rmerr", "");
      const { data: r, error } = await sb.rpc("family_suggest_photo", { p_tree: t.id, p_kind: "photo_remove", p_data: { photo: b.dataset.hprm } });
      if (error || !r || !r.ok) { b.disabled = false; return say("#hp-rmerr", (r && r.error) || "Couldn't send that. Please try again."); }
      b.textContent = "On your list"; helperBox(t);
    }));
  }

  // Helper side: what I've written but not sent, and the "I'm finished" button that sends it all to the builder in one go.
  async function helperBox(t) {
    const box = $("#fam-sg-box"); if (!box) return;
    const { data, error } = await sb.rpc("family_my_unsent", { p_tree: t.id });
    if (error || !$("#fam-sg-box")) return;
    const list = data || [], who = esc(t.owner_name || "the builder");
    const label = (x) => x.kind === "photo_add" ? `Add a photo${x.data.caption ? ": " + esc(x.data.caption) : ""}` : x.kind === "photo_remove" ? `Remove a photo${x.photo && x.photo.caption ? ": " + esc(x.photo.caption) : ""}` : x.kind === "add" ? "Add " + esc([x.data.given, x.data.surname].filter(Boolean).join(" ")) : x.kind === "remove" ? "Remove " + esc(x.person_name || "a person") : "Change " + esc(x.person_name || "a person") + " (" + esc(Object.keys(x.data).filter((k) => FIELD_NAMES[k] && !/_year$/.test(k)).map((k) => FIELD_NAMES[k].toLowerCase()).join(", ")) + ")";
    box.innerHTML = list.length ? `<p><b>Waiting to be sent (${list.length})</b></p><ul class="small" style="margin:0 0 0 18px">${list.map((x) => `<li>${label(x)} <button type="button" class="gl-x" data-wd="${esc(x.id)}">Take back</button></li>`).join("")}</ul><div class="btns"><button class="btn" type="button" id="fam-sg-done">I'm finished: send to ${who}</button></div><p class="small muted" id="fam-sg-msg" role="status"></p>` : "";
    $$("[data-wd]", box).forEach((b) => (b.onclick = async () => { const x = list.find((q) => q.id === b.dataset.wd); await sb.rpc("family_withdraw", { p_id: b.dataset.wd }); if (x && x.kind === "photo_add") { if (t.room) t.room.waiting--; const at = String(x.data.url).split("/object/public/family/")[1]; if (at) sb.storage.from("family").remove([at]).then(() => {}, () => {}); } helperBox(t); }));
    const d = $("#fam-sg-done"); if (d) d.onclick = async () => {
      d.disabled = true; const m = $("#fam-sg-msg");
      const { data: r, error: e2 } = await sb.rpc("family_submit", { p_tree: t.id });
      if (e2 || !r || !r.ok) { d.disabled = false; m.textContent = (r && r.error) || "Couldn't send that. Please try again."; return; }
      box.innerHTML = `<p><b>Thank you. All sent.</b> ${who} will get an email within a few minutes and will look at your changes. Nothing changes in the tree until they accept.</p>`;
    };
  }

  // Owner side: invite helpers and review what they suggested.
  async function wireHelpers() {
    const box = $("#fe-helpers-body"); if (!box || !ED || !ED.t || !ED.t.id) return;
    const tid = ED.t.id;
    const [h, s] = await Promise.all([sb.rpc("family_helpers_list", { p_tree: tid }), sb.rpc("family_suggestions_list", { p_tree: tid })]);
    if (h.error) { const d = $("#fe-helpers"); if (d) d.remove(); return; } // helper feature not switched on in the database yet
    const helpers = (h.data || []), sug = (s.data || []);
    if (!$("#fe-helpers-body")) return;
    const cnt = $("#fe-helpers-count"); if (cnt) cnt.textContent = sug.length ? `${sug.length} waiting for you` : helpers.length ? `${helpers.length} helper${helpers.length === 1 ? "" : "s"}` : "";
    if (sug.length) { const d = $("#fe-helpers"); if (d) d.open = true; }
    const what = (x) => {
      const d = x.data || {}, b = x.before || {};
      const pic = (u) => `<button type="button" data-sgpic="${esc(u)}" aria-label="See the photo bigger" style="display:block;padding:0;border:2px solid var(--ink);background:none;margin:8px 0;cursor:zoom-in"><img src="${esc(u)}" alt="" loading="lazy" style="display:block;width:160px;height:120px;object-fit:cover"></button>`;
      if (x.kind === "photo_add") { const inIt = (d.people || []).map((id) => ED.t.people.find((q) => q.id === id)).filter(Boolean).map(fullName); return `<b>${esc(x.by || "Someone")}</b> wants to add this photo${d.caption ? `: <b>${esc(d.caption)}</b>` : ""}${d.year ? ` (${esc(d.year)})` : ""}.${pic(d.url)}${inIt.length ? `<span class="small muted">In it: ${esc(inIt.join(", "))}</span>` : ""}`; }
      if (x.kind === "photo_remove") return `<b>${esc(x.by || "Someone")}</b> wants to <b>remove</b> this photo${x.photo && x.photo.caption ? `: ${esc(x.photo.caption)}` : ""}.${x.photo ? pic(x.photo.url) : ""}`;
      if (x.kind === "remove") return `<b>${esc(x.by || "Someone")}</b> suggests removing <b>${esc(x.person_name || "a person")}</b>.`;
      if (x.kind === "add") return `<b>${esc(x.by || "Someone")}</b> suggests adding <b>${esc([d.given, d.surname].filter(Boolean).join(" "))}</b>${d.born_label ? `, born ${esc(d.born_label)}` : ""}${d.bio ? `<br><span class="small muted">${esc(d.bio.slice(0, 200))}${d.bio.length > 200 ? "…" : ""}</span>` : ""}`;
      const rows = Object.keys(d).filter((k) => FIELD_NAMES[k] && !/_year$/.test(k)).map((k) => {
        const val = (o) => k === "living" ? (o ? "Yes" : "No") : (k === "parent1" || k === "parent2") ? (ED.t.people.find((q) => q.id === o) ? fullName(ED.t.people.find((q) => q.id === o)) : "(none)") : (o == null || o === "" ? "(empty)" : String(o));
        return `<li><span class="muted">${esc(FIELD_NAMES[k])}:</span> ${esc(val(b[k]).slice(0, 120))} &rarr; <b>${esc(val(d[k]).slice(0, 300))}</b></li>`; }).join("");
      return `<b>${esc(x.by || "Someone")}</b> suggests changing <b>${esc(x.person_name || "a person")}</b>:<ul class="small" style="margin:6px 0 0 18px">${rows}</ul>`;
    };
    const newPics = sug.filter((x) => x.kind === "photo_add");
    box.innerHTML = `
      <div class="stack" style="gap:10px"><b>Suggested changes${sug.length ? ` (${sug.length})` : ""}</b>
        ${newPics.length > 1 ? `<div class="btns"><button type="button" class="btn sm" id="fh-allpics">Accept all ${newPics.length} new photos</button></div>` : ""}
        ${sug.length ? sug.map((x) => `<div class="fam-prow" style="align-items:flex-start"><div class="who"><div class="fs-what">${what(x)}</div></div><div class="btns"><button class="btn sm" type="button" data-sd="${esc(x.id)}" data-a="1">Accept</button><button class="btn alt sm" type="button" data-sd="${esc(x.id)}" data-a="0">Decline</button></div></div>`).join("") : `<p class="small muted">Nothing waiting. When a helper finishes adding their changes, you'll get one email. Nothing changes in your tree until you accept.</p>`}
        <p class="fam-err" id="fh-err" hidden></p></div>
      <div class="stack" style="gap:10px"><b>Helpers</b>
        <p class="small muted">Relatives you invite can see the whole tree (including people marked as living) and suggest changes. ${ED.room && ED.room.paid ? "Because this tree has the photo pack, they can add and remove family photos too. " : ""}You accept or decline each one. Only you can delete the tree or change its settings.</p>
        ${helpers.length ? `<div class="fam-plist">${helpers.map((x) => `<div class="fam-prow"><div class="who"><b>${esc(x.email)}</b><span class="small muted">${x.joined ? "Joined" : "Invited, hasn't opened the link yet"}</span></div><div class="btns"><button class="btn alt sm" type="button" data-hr="${esc(x.id)}">Remove</button></div></div>`).join("")}</div>` : ""}
        <form id="fh-inv" class="grid2" novalidate><div class="field"><label for="fh-email">Invite a relative by email</label><input type="email" id="fh-email" maxlength="200" placeholder="cousin@example.com"></div><div class="btns" style="align-self:end"><button class="btn sm" type="submit">Send invitation</button></div></form>
        <p class="small muted" id="fh-msg" role="status"></p></div>`;
    const err = (m) => { const e = $("#fh-err"); if (e) { e.textContent = m; e.hidden = !m; } };
    $$("[data-sd]", box).forEach((b) => (b.onclick = async () => {
      b.disabled = true; err("");
      const { data, error } = await sb.rpc("family_suggestion_decide", { p_id: b.dataset.sd, p_accept: b.dataset.a === "1" });
      if (error || !data || !data.ok) { err((data && data.error) || "Couldn't save that. Please try again."); b.disabled = false; return; }
      if (b.dataset.a === "1") reloadTree(); else wireHelpers();
    }));
    $$("[data-sgpic]", box).forEach((b) => (b.onclick = () => window.ttPhotos && window.ttPhotos([{ url: b.dataset.sgpic }], 0)));
    if ($("#fh-allpics")) $("#fh-allpics").onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; let n = 0, bad = "";
      for (const x of newPics) {
        b.textContent = `Accepting ${n + 1} of ${newPics.length}…`;
        const { data, error } = await sb.rpc("family_suggestion_decide", { p_id: x.id, p_accept: true });
        if (error || !data || !data.ok) { bad = (data && data.error) || "Couldn't save that. Please try again."; break; }
        n++;
      }
      await reloadTree(); if (bad) setTimeout(() => err(`${n} of ${newPics.length} accepted. ${bad}`), 600);
    };
    $$("[data-hr]", box).forEach((b) => (b.onclick = async () => {
      if (!confirm("Remove this helper? Their suggestions still waiting will be declined.")) return;
      await sb.rpc("family_helper_remove", { p_id: b.dataset.hr }); wireHelpers();
    }));
    $("#fh-inv").onsubmit = async (e) => {
      e.preventDefault();
      const m = $("#fh-msg"), em = $("#fh-email").value.trim();
      if (!em) { m.textContent = "Please type an email address."; return; }
      m.textContent = "Sending…";
      const { data, error } = await sb.rpc("family_invite", { p_tree: tid, p_email: em });
      if (error || !data || !data.ok) { m.textContent = (data && data.error) || "Couldn't send that. Please try again."; return; }
      await wireHelpers(); const m2 = $("#fh-msg"); if (m2) m2.textContent = "Invitation saved. They'll get an email within about 5 minutes.";
    };
  }

  function boot() {
    addStyle(); addNav();
    const v = view(); if (!v) return;
    new MutationObserver(() => { if (busy) return; if (famRoute()) { if (!v.querySelector("[data-fam-page]")) render(); } else { markNav(false); townBlock(); } }).observe(v, { childList: true });
    window.addEventListener("hashchange", () => { if (famRoute()) render(); });
    // Sign-in links come back with ?code=…; load the client so it can finish signing in.
    if (/[?&]code=/.test(location.search)) loadSB().catch(() => {});
    if (famRoute()) render(); else townBlock();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
