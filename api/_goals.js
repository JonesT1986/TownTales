'use strict';
// Book goals, two levels (Dec 8 2026: hardcover is offered from 64 pages) and "Accept the timeline" (Dec 10 2026, replaced the Dec 4 vote). The numbers come from the database function
// book_progress() (db/2026-12-04-book-goals.sql); this file only draws them.
const { SB, KEY, PROV, esc, page, send } = require('./_shell');

async function rpc(fn, args) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(fn + ' ' + r.status);
  return r.json();
}
const progressFor = async (slug) => {
  const p = await rpc('book_progress', { p_town: slug }).then((x) => (x && x.levels ? x : null)).catch(() => null);
  if (p) p.addons = await rpc('book_addons', { p_town: slug }).catch(() => null); // what this town already has to print (trees, family histories, remembrance names)
  return p;
};

// Made-up numbers so the vote can be looked at before any town qualifies. Never shown on the live site.
const DEMOS = { vote: { pages: 68, photos: 22, chapters: 6, yes: 2 }, lastcall: { pages: 71, photos: 24, chapters: 6, yes: 5 }, big: { pages: 124, photos: 63, chapters: 8, yes: 5 } };
function demo(p, key) {
  const d = DEMOS[key];
  if (!d || process.env.VERCEL_ENV === 'production') return null;
  const levels = p.levels.map((l) => ({ ...l, have: d.pages, met: d.pages >= l.pages && d.chapters >= l.chapters && d.photos >= l.photos }));
  return { ...p, demo: true, photos: d.photos, chaptersDone: d.chapters, chapters: p.chapters.map((c, i) => ({ ...c, done: i < d.chapters })), mainStreet: 'https://example.invalid/x.jpg', levels,
    level: [...levels].reverse().find((l) => l.met).key, votingOpen: true, yes: d.yes, more: 1, lastCallEnds: d.yes >= 5 ? new Date(Date.now() + 23 * 86400000).toISOString() : null };
}

const nextLevel = (p) => p.levels.find((l) => !l.met) || p.levels[p.levels.length - 1];
const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / b) * 100)));
const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso) - Date.now()) / 86400000));

const CSS = `<style>
.gl{background:var(--card);border:3px solid var(--ink);box-shadow:6px 6px 0 var(--wheat);padding:22px;display:flex;flex-direction:column;gap:14px;max-width:820px}
.gl-bar{height:26px;background:var(--sunk);border:2px solid var(--ink);position:relative;overflow:hidden}
.gl-bar i{display:block;height:100%;background:repeating-linear-gradient(90deg,var(--red) 0 14px,var(--red-2) 14px 17px)}
.gl-big{font:900 clamp(1.6rem,5vw,2.4rem)/1.05 var(--display);text-transform:uppercase}
.gl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.gl-list li{display:flex;gap:10px}.gl-list li::before{content:"○";color:var(--red);font-weight:700}.gl-list li.ok::before{content:"✓";color:var(--ok)}
.gl-lv{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.gl-lv div{border:2px solid var(--rule);padding:12px}.gl-lv div.ok{border-color:var(--ok);background:#EEF3EA}.gl-lv b{display:block;font:900 1.35rem/1.1 var(--display);text-transform:uppercase}
.gl-sum{border-collapse:collapse;max-width:420px;font-size:1.1rem}.gl-sum td{padding:6px 10px;border-bottom:1px solid var(--rule)}.gl-sum td:last-child{text-align:right}.gl-ed{font-size:1.1rem}.gl-step4{font-size:1.25rem}.gl-pnote{border:2px solid #B00020;background:#FDECEC;padding:10px 12px;font-size:1.1rem;margin:0}
.gl-early>summary{cursor:pointer;font-weight:700;font-size:1.1rem;color:var(--denim);padding:10px 0}.gl-early[open]>summary{margin-bottom:8px}
.gl-now{font-size:2rem;color:var(--red)}.gl-steps{margin:0;padding-left:1.4em;font-size:1.1rem}.gl-steps li{margin:4px 0}.gl-go{font-size:1.2rem;padding:14px 28px}#gl-buy .btn{font-size:1.15rem}
.gl-vote{border-top:3px dashed var(--ink);padding-top:14px;scroll-margin-top:16px;display:flex;flex-direction:column;gap:12px}
.gl-addons{border:2px solid var(--ink);padding:12px 14px;display:flex;flex-direction:column;gap:10px}.gl-addons legend{font-weight:700;padding:0 6px}.gl-off{opacity:.55}.gl-off select,.gl-off input{cursor:not-allowed}.gl-lock{margin:0}.gl-rem-list{list-style:none;padding:0;margin:4px 0;max-height:260px;overflow:auto}.gl-rem-list li{margin:3px 0}.gl-x{margin-left:6px;font-size:.85em;padding:1px 8px;cursor:pointer}
.gl-warn{border:3px solid #B00020;background:#FDECEC;color:#B00020;padding:14px 16px}.gl-warn ul{margin:6px 0 0;padding-left:20px}.gl-warn li{margin:4px 0}.gl-warn-check{color:#B00020;font-weight:700}
</style>`;

// One checkout (needs STRIPE_SECRET_KEY): pick the book, see every add-on and the total, pay once on Stripe.
// The page only shows the total; /books/checkout?a=<accept id> rebuilds the order and prices on the server.
const ONE = /^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(String(process.env.STRIPE_SECRET_KEY || '').trim());
const cents = (s) => { const m = String(s || '').replace(/,/g, '').match(/(\d+)(?:\.(\d{1,2}))?/); return m ? Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0')) : 0; };
// Plain notice about the printer's page minimums (Lulu: hardcover 24, paperback 32). Empty when every printed edition is offered.
function printNote(have, eds) {
  const has = (k) => eds.some((e) => e.key === k);
  if (has('paperback') && has('hardcover')) return '';
  const nt = eds.find((e) => e.key === 'hardcover-notes');
  if (nt) return `<b>A printed copy needs at least 24 pages.</b> This book has about <b>${have}</b>. To print it anyway, choose <b>${esc(nt.name)}</b>: we add ${nt.notes} lined Notes and Memories pages at the back, blank pages for your family's own writing, to reach 24. It costs the same as any hardcover (${esc(nt.price)}). The paperback needs 32 pages and is not available yet. The digital edition (a PDF we email to you) is also available.`;
  const short = (n) => `${n - have} more page${n - have === 1 ? '' : 's'}`;
  if (!has('hardcover')) return have >= 24 ? '' : `<b>A printed copy is not available yet.</b> The printer needs at least <b>24 pages</b> for a hardcover and <b>32 pages</b> for a paperback. This book has about <b>${have}</b>, so it is ${short(24)} short for a hardcover. The digital edition (a PDF we email to you) is available now.`;
  return have >= 32 ? '' : `<b>The paperback is not available yet.</b> The printer needs at least <b>32 pages</b> for a paperback. This book has about <b>${have}</b>, so it is ${short(32)} short. The hardcover and digital editions are available now.`;
}
function oneCheckout(eds, have) {
  return `<div id="gl-buy" class="stack gl-one" hidden><p class="gl-step4"><b>Last step: pick your book and pay once</b></p>
${printNote(have, eds) ? `<p class="gl-pnote">${printNote(have, eds)}</p>` : ''}
<div class="stack">${eds.map((e, i) => `<label class="bk-check gl-ed"><input type="radio" name="gl-ed" value="${esc(e.key)}" data-c="${cents(e.price)}" data-n="${esc(e.name)}"${i === 0 ? ' checked' : ''}> <b>${esc(e.name)}</b> · ${esc(e.price)}${e.notes ? `<span class="small muted"> (${have} history pages + ${e.notes} notes pages = 24 pages)</span>` : ''}</label>`).join('')}</div>
<label class="bk-check gl-col" id="gl-colw" data-c="${have >= 120 ? 2599 : 1799}"><input type="checkbox" id="gl-col"> <b>Print it in colour</b> · +$${have >= 120 ? '25.99' : '17.99'} <span class="small muted">Every page in full colour, not just the cover. Printed books only. Our oldest photos are black and white, so colour helps most with maps, newer photos and the family tree.</span></label>
<div id="gl-dig" class="stack gl-dig" hidden><label for="gl-dn"><b>How many digital copies?</b> Each person gets their own copy by email.</label>
<select id="gl-dn" style="max-width:120px">${[1,2,3,4,5,6,7,8,9,10].map((n) => `<option>${n}</option>`).join('')}</select>
<div id="gl-dmails" class="stack"></div></div>
<table class="gl-sum"><tbody id="gl-sum"></tbody></table>
<a class="btn gl-go" id="gl-pay" href="#">Pay now</a><p class="msg" id="gl-dmsg" role="status"></p>
<p class="small muted">You pay once, on a secure Stripe page. ${eds.some((e) => e.key !== 'digital') ? 'Printed books: allow 4 to 6 weeks. Free shipping anywhere in Canada.' : ''}</p></div>`;
}
const ONE_JS = `function glOne(id,ad){var box=document.getElementById("gl-buy");if(!box||!box.classList.contains("gl-one"))return false;
var P={tree:[999,"Family tree page"],history:[1499,"Family history pages"],both:[1999,"Family tree + history pages"],rem:[1299,"Remembrance pages"]};
var k=ad.tree&&ad.history?"both":ad.tree?"tree":ad.history?"history":"";var sum=document.getElementById("gl-sum"),pay=document.getElementById("gl-pay");
function m(c){return "$"+(c/100).toFixed(2)}
function row(a,b,bold){var tr=document.createElement("tr"),x=document.createElement("td"),y=document.createElement("td");x.textContent=a;y.textContent=b;if(bold){x.style.fontWeight=y.style.fontWeight="700"}tr.appendChild(x);tr.appendChild(y);sum.appendChild(tr)}
var cw=document.getElementById("gl-colw"),cb=document.getElementById("gl-col");if(cb)cb.addEventListener("change",function(){draw()});
var dig=document.getElementById("gl-dig"),dn=document.getElementById("gl-dn"),dm=document.getElementById("gl-dmails"),me=(document.getElementById("gl-email")||{}).value||"";
function mails(){var n=+dn.value,have=dm.querySelectorAll("input");for(var i=have.length;i<n;i++){var w=document.createElement("div");w.className="field";var l=document.createElement("label"),x=document.createElement("input");x.type="email";x.id="gl-dm"+i;l.setAttribute("for",x.id);l.textContent=i===0?"Email for copy 1 (you)":"Email for copy "+(i+1);if(i===0)x.value=me;w.appendChild(l);w.appendChild(x);dm.appendChild(w)}while(dm.children.length>n)dm.removeChild(dm.lastChild)}
dn.addEventListener("change",function(){mails();draw()});
function draw(){var r=box.querySelector("[name=gl-ed]:checked");if(!r)return;var dg=r.value==="digital",q=dg?+dn.value:1,t=+r.getAttribute("data-c")*q;dig.hidden=!dg;if(cw)cw.hidden=dg;var col=!dg&&cb&&cb.checked;if(dg)mails();function ap(x){return dg?(x==="both"?1000:500):P[x][0]}sum.innerHTML="";row(r.getAttribute("data-n")+(q>1?" × "+q:""),m(t));
if(k){row(P[k][1],m(ap(k)));t+=ap(k)}if(ad.remembrance){row(P.rem[1],m(ap("rem")));t+=ap("rem")}if(col){row("Colour interior",m(+cw.getAttribute("data-c")));t+=+cw.getAttribute("data-c")}if(dg&&(k||ad.remembrance))row("(Add-ons are $5 each with the digital edition)","");row("Total",m(t),1);
pay.textContent="Pay "+m(t)+" now";pay.href="/books/checkout?a="+encodeURIComponent(id)+"&edition="+encodeURIComponent(r.value)+(col?"&colour=1":"")}
pay.addEventListener("click",function(e){var r=box.querySelector("[name=gl-ed]:checked");if(!r||r.value!=="digital")return;e.preventDefault();var list=[].map.call(dm.querySelectorAll("input"),function(x){return x.value.trim()}),bad=list.filter(function(x){return !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(x)});var msg=document.getElementById("gl-dmsg");
if(bad.length){msg.textContent="Please fill in a real email for every copy.";return}msg.textContent="One moment…";var go=pay.href;
fetch("${SB}/rest/v1/rpc/accept_set_emails",{method:"POST",headers:{apikey:"${KEY}",Authorization:"Bearer ${KEY}","Content-Type":"application/json"},body:JSON.stringify({p_id:id,p_emails:list})}).then(function(x){return x.json()}).then(function(j){if(!j.ok){msg.textContent=j.error||"Couldn't save the emails.";return}location.href=go}).catch(function(){msg.textContent="Couldn't save the emails. Please try again."})});
box.querySelectorAll("[name=gl-ed]").forEach(function(r){r.addEventListener("change",draw)});draw();box.hidden=false;box.scrollIntoView({behavior:"smooth",block:"center"});return true}`;

// Dec 10 2026: "Accept the timeline" replaces the 5-vote. Anyone can order the book as it is today, after reading a
// red warning and ticking that they understand. Saved with accept_timeline() (table book_accepts), then the buy
// buttons appear. Each order's Stripe reference ends in _early so it's clear the buyer accepted today's timeline.
const LOCK_JS = `function glLock(f,on){var els=f.elements,i;for(i=0;i<els.length;i++){if(els[i].id==="gl-chg")continue;els[i].disabled=on}var go=f.querySelector(".gl-go"),chg=document.getElementById("gl-chg"),box=document.getElementById("gl-buy");if(go)go.hidden=on;if(chg)chg.hidden=!on;if(!on&&box)box.hidden=true;if(!on){var m=document.getElementById("gl-msg");if(m)m.textContent="Change what you need, then press Continue to payment again."}}
(function(){var c=document.getElementById("gl-chg"),f=document.getElementById("gl-acc");if(c&&f)c.addEventListener("click",function(){glLock(f,false)})})();`;
const ACCEPT_JS = `<script>${ONE_JS}${LOCK_JS}(function(){var f=document.getElementById("gl-acc");if(!f)return;f.addEventListener("submit",function(e){e.preventDefault();var m=document.getElementById("gl-msg");
if(f.getAttribute("data-demo")){m.textContent="This is an example only. Nothing was saved.";return}
if(!f.elements.ok.checked){m.textContent="Please tick the box to show you've read the warning.";return}
if(!f.elements.name.value.trim()||!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(f.elements.email.value.trim())){m.textContent="Please add your name and a real email.";return}
m.textContent="Saving…";var ad={};if(f.elements.tree&&f.elements.tree.value)ad.tree=f.elements.tree.value;if(f.elements.history&&f.elements.history.value)ad.history=f.elements.history.value;if(window.glRem){var rr=window.glRem();if(rr&&rr.err){m.textContent=rr.err;return}if(rr)ad.remembrance=rr.pick}
fetch("${SB}/rest/v1/rpc/accept_timeline_v2",{method:"POST",headers:{apikey:"${KEY}",Authorization:"Bearer ${KEY}","Content-Type":"application/json"},body:JSON.stringify({p_town:f.getAttribute("data-town"),p_name:f.elements.name.value,p_email:f.elements.email.value,p_addons:ad})})
.then(function(r){return r.json()}).then(function(j){if(!j.ok){m.textContent=j.error||"Couldn't save that. Please try again.";return}
if(j.id&&glOne(j.id,ad)){m.textContent="Done. Now pick your book below and pay. To change your add-ons, press Change my add-ons.";glLock(f,true);return}m.textContent="Done. Now press the button below to pay for your book. To change your add-ons, press Change my add-ons.";glLock(f,true);var ab=document.getElementById("gl-addbuy");if(ab){var k=ad.tree&&ad.history?"both":ad.tree?"tree":ad.history?"history":"";var all=ab.querySelectorAll("[data-k]");for(var i=0;i<all.length;i++)all[i].hidden=all[i].getAttribute("data-k")!==k&&!(ad.remembrance&&all[i].getAttribute("data-k")==="rem");ab.hidden=!(k||ad.remembrance)}var b=document.getElementById("gl-buy");b.hidden=false;b.scrollIntoView({behavior:"smooth",block:"center"})}).catch(function(){m.textContent="Couldn't send that just now. Please try again in a minute."})})})()</script>`;


// Remembrance picker: all names (towns up to 1,500) or pick by family name / person. 150 names ≈ 1 page. The database re-counts on submit.
const REM_PRICE = '$12.99';
const REM_LINK = process.env.REMEMBRANCE_LINK || 'https://buy.stripe.com/5kQ9AM2jk0NT0vhdu72oE0l';
const REM_JS = `<script>(function(){var w=document.getElementById("gl-rem");if(!w)return;var T=w.getAttribute("data-town"),N=+w.getAttribute("data-total"),S=[],I={},H={apikey:"${KEY}",Authorization:"Bearer ${KEY}","Content-Type":"application/json"};
var on=document.getElementById("gl-rem-on"),box=document.getElementById("gl-rem-box"),pk=document.getElementById("gl-rem-pick"),out=document.getElementById("gl-rem-n"),ch=document.getElementById("gl-rem-chips"),res=document.getElementById("gl-rem-res");
function rpc(f,b){return fetch("${SB}/rest/v1/rpc/"+f,{method:"POST",headers:H,body:JSON.stringify(b)}).then(function(r){return r.json()})}
function mode(){var r=w.querySelector('[name=remmode]:checked')||w.querySelector('[name=remmode]');return r?r.value:"pick"}
function pick(){return mode()==="all"?{all:true}:{surnames:S.slice(),ids:Object.keys(I)}}
function pages(n){return Math.max(1,Math.ceil(n/150))}
function show(n){w.setAttribute("data-n",n);out.style.color=n>1500?"#B00020":"";out.textContent=n?n.toLocaleString("en-CA")+" names picked, about "+pages(n)+" pages"+(n>1500?". That's over 1,500, please remove some.":" (max 1,500)."):"No names picked yet."}
function count(){if(mode()==="all"){show(N);return}if(!S.length&&!Object.keys(I).length){show(0);return}out.textContent="Counting…";rpc("remembrance_count",{p_town:T,p_pick:pick()}).then(show).catch(function(){out.textContent=""})}
function chips(){ch.innerHTML="";var any=false;S.forEach(function(s,i){any=true;chip("All "+s+" names",function(){S.splice(i,1)})});Object.keys(I).forEach(function(k){any=true;chip(I[k],function(){delete I[k]})});if(!any){var li=document.createElement("li");li.className="small muted";li.textContent="Nothing picked yet.";ch.appendChild(li)}count()}
function chip(t,rm){var li=document.createElement("li"),b=document.createElement("button");li.textContent=t+" ";b.type="button";b.className="gl-x";b.textContent="Remove";b.onclick=function(){rm();chips();find()};li.appendChild(b);ch.appendChild(li)}
on.addEventListener("change",function(){box.hidden=!on.checked;count()});
w.querySelectorAll("[name=remmode]").forEach(function(r){r.addEventListener("change",function(){pk.hidden=mode()==="all";count()})});
function add(){var i=document.getElementById("gl-rem-sur"),v=i.value.trim();if(v.length<2)return;if(S.map(function(x){return x.toLowerCase()}).indexOf(v.toLowerCase())<0)S.push(v);i.value="";chips()}
document.getElementById("gl-rem-add").onclick=add;document.getElementById("gl-rem-sur").addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();add()}});
var tm;function find(){var q=document.getElementById("gl-rem-q").value.trim();clearTimeout(tm);if(q.length<2){res.innerHTML="";return}tm=setTimeout(function(){rpc("remembrance_search",{p_town:T,p_q:q}).then(function(a){res.innerHTML="";if(!a.length){var li=document.createElement("li");li.className="small muted";li.textContent="No one by that name.";res.appendChild(li);return}
a.forEach(function(m){var li=document.createElement("li"),l=document.createElement("label"),c=document.createElement("input");c.type="checkbox";c.checked=!!I[m.id];var t=m.name+(m.born||m.died?" ("+(m.born||"?")+" – "+(m.died||"?")+")":"");c.onchange=function(){if(c.checked)I[m.id]=t;else delete I[m.id];chips()};l.className="bk-check";l.appendChild(c);l.appendChild(document.createTextNode(" "+t+(m.cemetery?", "+m.cemetery:"")));li.appendChild(l);res.appendChild(li)})})},300)}
document.getElementById("gl-rem-q").addEventListener("input",find);
window.glRem=function(){if(!on.checked)return null;var n=+(w.getAttribute("data-n")||0);if(!n)return{err:"Please pick some remembrance names, or untick that box."};if(n>1500)return{err:"Please pick 1,500 remembrance names or fewer."};return{pick:pick()}}})()</script>`;

// Family add-ons on the order form. Each one is locked until the town already has something to print, and the buyer
// must pick (connect) the exact tree or family history they want. The database re-checks every pick (accept_timeline_v2).
function addonsBlock(p) {
  const a = p.addons || {}, name = esc(p.name);
  const trees = Array.isArray(a.trees) ? a.trees : [], hist = Array.isArray(a.histories) ? a.histories : [], rem = Number(a.remembrance) || 0;
  const lock = (t) => `<p class="small muted gl-lock">${t}</p>`;
  const tree = trees.length
    ? `<div class="field"><label for="gl-tree">Family tree page</label><select id="gl-tree" name="tree"><option value="">Don't add one</option>${trees.map((t) => `<option value="${esc(t.id)}">${esc(t.title || 'Family tree')}</option>`).join('')}</select></div>`
    : `<div class="field gl-off"><label>Family tree page</label><select disabled><option>Not available yet</option></select>${lock(`No family tree has been built for ${name} yet. <a href="/#fam-new~${esc(p.town)}">Build one</a> and it unlocks here.`)}</div>`;
  const hs = hist.length
    ? `<div class="field"><label for="gl-hist">Family history pages</label><select id="gl-hist" name="history"><option value="">Don't add one</option>${hist.map((h) => `<option value="${esc(h)}">The ${esc(h)} family</option>`).join('')}</select></div>`
    : `<div class="field gl-off"><label>Family history pages</label><select disabled><option>Not available yet</option></select>${lock(`No family history has been sent in for ${name} yet. <a href="/${esc(p.town)}/family-history">Send one</a> and it unlocks here.`)}</div>`;
  const pg = (n) => Math.max(1, Math.ceil(n / 150));
  const rm = rem > 0
    ? `<div class="gl-rem" id="gl-rem" data-town="${esc(p.town)}" data-total="${rem}"><label class="bk-check"><input type="checkbox" name="remembrance" id="gl-rem-on"> Add remembrance pages: ${REM_PRICE} ($5 with the digital edition), up to 1,500 names</label>
<div id="gl-rem-box" class="stack" hidden>
${rem <= 1500
    ? `<label class="bk-check"><input type="radio" name="remmode" value="all" checked> All ${rem.toLocaleString('en-CA')} names from ${name} (about ${pg(rem)} pages)</label><label class="bk-check"><input type="radio" name="remmode" value="pick"> Only the names I pick</label>`
    : `<p class="small"><b>${name} has ${rem.toLocaleString('en-CA')} names</b>, too many to print them all. Pick up to 1,500.</p><input type="hidden" name="remmode" value="pick">`}
<div id="gl-rem-pick" class="stack"${rem <= 1500 ? ' hidden' : ''}>
<div class="field"><label for="gl-rem-sur">Add a whole family by last name</label><div class="btns"><input type="text" id="gl-rem-sur" placeholder="e.g. Nixon"><button type="button" class="btn alt" id="gl-rem-add">Add family</button></div></div>
<div class="field"><label for="gl-rem-q">Or find one person</label><input type="search" id="gl-rem-q" placeholder="Type a name"><ul class="gl-rem-list" id="gl-rem-res"></ul></div>
<div><b>Picked</b><ul class="gl-rem-list" id="gl-rem-chips"><li class="small muted">Nothing picked yet.</li></ul></div>
</div>
<p class="small" id="gl-rem-n" role="status"></p></div></div>${REM_JS}`
    : `<label class="bk-check gl-off"><input type="checkbox" disabled> Add remembrance pages</label>${lock(`No remembrance names are on file for ${name} yet.`)}`;
  return `<fieldset class="gl-addons"><legend>Add to your book (optional)</legend>
<p class="small muted">You can only add what already exists on the site. Pick the exact one you want in your book. Add-ons are added to your total. With the digital edition, every add-on is $5.</p>
${tree}${hs}${rm}</fieldset>`;
}

// A link to #accept (including coming back from Stripe) opens the folded box.
const EARLY_JS = '<script>(function(){var d=document.getElementById("accept");function o(){if(location.hash==="#accept"&&d&&!d.open){d.open=true;d.scrollIntoView()}}o();addEventListener("hashchange",o);document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(\'a[href="#accept"]\');if(a&&d)d.open=true})})()</script>';

function acceptBlock(p, eds) {
  eds = eds || [];
  const name = esc(p.name), have = (p.levels[0] && p.levels[0].have) || 0, full = (p.levels[0] && p.levels[0].pages) || 64;
  const prices = eds.map((e) => `${esc(e.name.toLowerCase())} ${esc(e.price || '')}`.trim()).join(', ');
  const buy = eds.length ? eds.map((e) => `<a class="btn" href="${esc(e.url)}" rel="noopener">Buy the ${esc(e.name.toLowerCase())}${e.price ? ' · ' + esc(e.price) : ''}</a>`).join('') : '';
  // Dec 22 2026 (Travis): under the full page count, waiting is the normal path. Buying early is still possible, folded away under "Can't wait?".
  const early = have < full;
  const top = early
    ? `<details class="gl-vote gl-early" id="accept"><summary>Can't wait? We can make you one as it is today</summary>
<p>We suggest waiting: at ${full} pages it will be a much better book. If you'd still like ${name}'s book now, here is how:</p>`
    : `<div class="gl-vote" id="accept"><h3 class="gl-now">Buy the ${name} book now</h3>
<p>${name}'s book has reached its ${full} pages. It only takes 3 steps to order yours:</p>`;
  return `${top}
<ol class="gl-steps"><li>Read the red box below.</li><li>Type your name and email, and tick the box.</li><li>Press <b>Continue to payment</b>, then pick your book and pay.</li></ol>
<div class="gl-warn"><p><b>Please read before you pay. This is what you are paying for:</b></p><ul>
<li>Only what is on ${name}'s timeline and archive <b>today</b> will be printed: about <b>${have} pages</b>${have < full ? `, not the full ${full}-page book` : ''}.</li>
<li>Anything added after you order will <b>not</b> be in your copy.</li>
<li>The book may be short, with gaps, and some chapters may be thin or missing.</li>
${prices ? `<li>You pay the regular price no matter how many pages it has: ${prices}.</li>` : ''}
<li>As more history comes in, you can come back and order an updated copy any time.</li>
${printNote(have, eds) ? `<li>${printNote(have, eds)}</li>` : ''}
</ul></div>
<form id="gl-acc" data-town="${esc(p.town)}"${p.demo ? ' data-demo="1"' : ''} class="stack" novalidate>
<div class="grid2"><div class="field"><label for="gl-name">Your name</label><input type="text" id="gl-name" name="name" autocomplete="name"></div>
<div class="field"><label for="gl-email">Your email</label><input type="email" id="gl-email" name="email" autocomplete="email"><span class="hint">Never shown. Use the same email when you pay.</span></div></div>
${addonsBlock(p)}
<label class="bk-check gl-warn-check"><input type="checkbox" name="ok"> I understand I'm buying the ${name} book exactly as it is today, about ${have} pages, and that history added later won't be in my copy.</label>
<div class="btns"><button class="btn gl-go" type="submit">Continue to payment</button><button class="btn alt" type="button" id="gl-chg" hidden>Change my add-ons</button><a class="btn alt" href="/#door-${esc(p.town)}">Add more history first</a></div>
<p class="msg" id="gl-msg" role="status"></p></form>
${ONE && eds.length ? oneCheckout(eds, have) : `<div id="gl-buy" class="stack" hidden><div class="btns">${buy || '<p>Ordering isn\'t switched on yet. Email towntalesinfo@gmail.com and we\'ll sort it out.</p>'}</div><div id="gl-addbuy" class="stack" hidden><p><b>Your add-ons</b></p><div class="btns">
<a class="btn alt" data-k="tree" hidden href="https://buy.stripe.com/8x23cocXY9kp91Neyb2oE0i" rel="noopener">Pay for the family tree page · $9.99</a>
<a class="btn alt" data-k="history" hidden href="https://buy.stripe.com/8x29AMaPQgMRem7ahV2oE0j" rel="noopener">Pay for the family history pages · $14.99</a>
<a class="btn alt" data-k="both" hidden href="https://buy.stripe.com/bJe14gaPQ68d5PBgGj2oE0k" rel="noopener">Pay for the tree and history together · $19.99</a></div>
${REM_LINK ? `<a class="btn alt" data-k="rem" hidden href="${esc(REM_LINK)}" rel="noopener">Pay for the remembrance pages · ${REM_PRICE}</a>` : `<p class="small muted" data-k="rem" hidden>Remembrance pages (${REM_PRICE}): we'll email you a payment link.</p>`}
<p class="small muted">At checkout, type your town and the family name exactly as you picked it.</p></div>
${eds.some((e) => !/digital/i.test(e.name)) ? '<p class="small muted">Printed when you order. Allow 4 to 6 weeks for delivery. Shipping anywhere in Canada is included.</p>' : ''}</div>`}
${ACCEPT_JS}${early ? EARLY_JS + '</details>' : '</div>'}`;
}

function progressSection(p, eds) {
  if (!p) return '';
  const n = nextLevel(p), name = esc(p.name);
  const need = (ok, text) => `<li class="${ok ? 'ok' : ''}"><span>${text}</span></li>`;
  const missing = p.chapters.filter((c) => !c.done).map((c) => c.label);
  const all = p.levels.every((l) => l.met);
  return `<section class="wrap stack" id="goals">${p.demo ? '<p class="notice warn"><b>Example only.</b> These numbers are made up to show how this looks.</p>' : ''}
<h2>${name}'s book: how close are we?</h2>
<div class="gl"><p class="gl-big">${all ? 'Big Book reached' : `${n.have} of ${n.pages} pages toward the ${esc(n.label)}`}</p>
<div class="gl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n.pages}" aria-valuenow="${Math.min(n.have, n.pages)}" aria-label="Pages gathered"><i style="width:${pct(n.have, n.pages)}%"></i></div>
<ul class="gl-list">
${need(!!p.mainStreet, p.mainStreet ? 'Old Main Street photo: found' : `<b>Wanted: an old photo of ${name}'s Main Street</b> for the cover. <a href="/#door-${esc(p.town)}">Send one</a> · <a href="/${esc(p.town)}/book/wanted">Print the poster</a>`)}
${need(n.have >= n.pages, `${n.pages} pages (${Math.max(0, n.pages - n.have)} to go)`)}
${need(p.photos >= n.photos, `${n.photos} photos from people (${p.photos} so far)`)}
${need(p.chaptersDone >= n.chapters, `${n.chapters} of 8 chapters with real history (${p.chaptersDone} so far)${p.chaptersDone < n.chapters && missing.length ? '. Still thin: ' + esc(missing.join(', ')) : ''}`)}
</ul>
<div class="gl-lv">${p.levels.map((l) => `<div class="${l.met ? 'ok' : ''}"><b>${esc(l.label)}</b><span class="small">${l.pages} pages · ${l.chapters} chapters · ${l.photos} photos<br>${{ book: 'Paperback or hardcover', big: 'Family pages, a “Built by” page, Main Street then and now' }[l.key]}</span></div>`).join('')}</div>
<p class="small muted">Everything shared counts: photos, stories, documents and names. History gathered automatically can fill up to 40% of a book; the rest comes from people. Every 2 photos or documents add about a page. <b>We can only print photos and documents we're allowed to</b>, so please tell us whose they are when you send them.</p>
<div class="btns"><a class="btn" href="/#door-${esc(p.town)}">Add to ${name}'s book</a><a class="btn alt" href="#request">Join the free waiting list</a></div>
${acceptBlock(p, eds)}</div>${CSS}</section>`;
}

async function closestSection(limit = 6) {
  let list = [];
  try { list = await rpc('books_closest', { p_limit: limit }); } catch (e) { return ''; }
  list = (Array.isArray(list) ? list : []).filter((p) => p && p.levels);
  if (!list.length) return '';
  return `<section class="wrap stack" id="closest"><h2>Books people are building</h2>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:16px">${list.map((p) => { const n = nextLevel(p); return `<a class="gl" style="text-decoration:none;color:inherit;padding:16px;gap:8px" href="/${esc(p.town)}/book#goals"><b class="gl-big" style="font-size:1.5rem">${esc(p.name)}</b><span class="gl-bar"><i style="width:${pct(n.have, n.pages)}%"></i></span><span class="small">${n.have} of ${n.pages} pages · ${p.mainStreet ? 'Main Street photo found' : 'Main Street photo wanted'}</span></a>`; }).join('')}</div>
<p class="small muted">A town needs 64 pages for a book and 120 for a Big Book, plus an old Main Street photo.</p>${CSS}</section>`;
}

function wantedPage(res, town) {
  const name = esc(town.name);
  const main = `<section class="wrap stack" style="padding-top:22px;text-align:center;align-items:center">
<div class="gl" style="align-items:center;max-width:640px;border-width:6px">
<p class="gl-big" style="font-size:clamp(3rem,13vw,6rem);color:var(--red)">Wanted</p>
<p class="gl-big">An old photo of Main Street<br>${name}, ${esc(PROV[town.prov] || town.prov)}</p>
<p>It could be on the cover of ${name}'s history book. Check the albums, the shoeboxes and the museum drawer.</p>
<p>A clear phone photo of the picture is a fine first step. We can only print it if we're allowed to, so tell us whose it is.</p>
<p style="font-weight:700;font-size:1.25rem">towntales.ca/${esc(town.slug)}</p></div>
<div class="btns noprint"><button class="btn" onclick="print()">Print this poster</button><a class="btn alt" href="/#upload">Send a photo</a></div>
<style>@media print{header,footer,.noprint{display:none!important}}</style>${CSS}</section>`;
  send(res, 200, page({ title: `Wanted: old ${town.name} Main Street photo | TownTales`, desc: `Help find an old photo of ${town.name}'s Main Street for the town's history book.`, main, noindex: true }), 'public, s-maxage=3600');
}

module.exports = { progressFor, progressSection, closestSection, wantedPage, demo, nextLevel };
