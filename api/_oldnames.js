// Old town names that now live on a merged town's page (old-names.json), e.g. Sackville -> Tantramar.
// The old addresses are sent on by "redirects" in vercel.json; test/old-names.cjs checks the two files agree.
// To give an old town its own page: add the town, move its entries, then delete it from old-names.json and vercel.json.
const OLD = require('../old-names.json');
const BY = {};
for (const slug of Object.keys(OLD)) (BY[OLD[slug].to] = BY[OLD[slug].to] || []).push(OLD[slug].name);

const oldNames = (slug) => BY[slug] || [];
const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
// "Tantramar (Sackville, Dorchester)" for page titles; the plain name for every other town.
const titleName = (slug, name) => (BY[slug] ? name + ' (' + BY[slug].join(', ') + ')' : name);

// Changes to the app itself, in the same form as patches.json.
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const TO = Object.fromEntries(Object.keys(OLD).map((s) => [s, OLD[s].to]));
const PATCHES = [
  { // helpers. fold(): "Cap Pele", "cap-pelé" and "Cap-Pelé" all match.
    find: 'const liveTowns=()=>',
    replace: 'const OLDN=' + js(BY) + ',OLDTO=' + js(TO) + ';\n' +
      'const fold=s=>String(s||"").normalize("NFD").toLowerCase().replace(/[^\\p{L}\\p{N}]/gu,"");\n' +
      'const oldStart=(t,v)=>(OLDN[t.slug]||[]).find(n=>fold(n).startsWith(v)),oldHit=(t,v)=>oldStart(t,v)||(OLDN[t.slug]||[]).find(n=>fold(n).includes(v));\n' +
      'const andList=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a[a.length-1];\n' +
      'const liveTowns=()=>',
  },
  { // town picker on the share form
    find: 'const draw=()=>{const v=norm(q.value);', replace: 'const draw=()=>{const v=fold(q.value);',
  },
  {
    find: 'const starts=all.filter(t=>norm(t.name).startsWith(v));const has=all.filter(t=>!norm(t.name).startsWith(v)&&norm(t.name).includes(v));',
    replace: 'const st=t=>fold(t.name).startsWith(v)||oldStart(t,v);const starts=all.filter(st);const has=all.filter(t=>!st(t)&&(fold(t.name).includes(v)||oldHit(t,v)));',
  },
  {
    find: '<li><button type="button" data-slug="${esc(t.slug)}">${esc(t.name)}, ',
    replace: '<li><button type="button" data-slug="${esc(t.slug)}">${esc(t.name)}${!fold(t.name).includes(v)&&oldHit(t,v)?` (includes ${esc(oldHit(t,v))})`:""}, ',
  },
  { // town list
    find: 'const q=norm(townFilter.q);const ts=liveTowns().filter(t=>(!q||norm(t.name).includes(q))&&',
    replace: 'const q=fold(townFilter.q);const ts=liveTowns().filter(t=>(!q||fold(t.name).includes(q)||oldHit(t,q))&&',
  },
  {
    find: 'el.innerHTML=ts.map(townCard).join("")||',
    replace: 'const moved=q.length>2?ts.filter(t=>!fold(t.name).includes(q)):[];\n' +
      'el.innerHTML=moved.slice(0,4).map(t=>`<p class="tt-moved" style="grid-column:1/-1;margin:0"><b>${esc(oldHit(t,q))}, ${esc(provName(t.prov))}</b>, is now part of ${esc(t.name)}.</p>`).join("")+ts.map(townCard).join("")||',
  },
  { // home page search
    find: 'F.find=f=>{const q=norm(val(f,"q"));', replace: 'F.find=f=>{const q=fold(val(f,"q"));',
  },
  {
    find: 'const hits=liveTowns().filter(x=>norm(x.name).startsWith(q));',
    replace: 'const hits=liveTowns().filter(x=>fold(x.name).startsWith(q)||oldStart(x,q));',
  },
  { // town page
    find: 'P.town=(slug,tab)=>{const w=town(slug);',
    replace: 'P.town=(slug,tab)=>{const w=town(slug);if(!w&&OLDTO[slug]){location.replace("#t-"+OLDTO[slug]);return "";}const old=OLDN[slug]||[];',
  },
  {
    find: 'document.title=`${w.name}, ${provName(w.prov)} — History, Archive and Timeline | TownTales`',
    replace: 'document.title=old.length?`${w.name} (${old.join(", ")}), ${provName(w.prov)} — History | TownTales`:`${w.name}, ${provName(w.prov)} — History, Archive and Timeline | TownTales`',
  },
  {
    find: '<h1>${esc(w.name)}, ${esc(provName(w.prov))}</h1>\n',
    replace: '${old.length?`<p class="tt-old" style="margin:0"><b>This page includes ${esc(andList(old))}.</b></p>`:""}<h1>${esc(w.name)}, ${esc(provName(w.prov))}</h1>\n',
  },
  { // adding a town that already lives on a merged page
    find: 'const slug=slugify(name,val(f,"prov"));const ex=town(slug);',
    replace: 'const slug=slugify(name,val(f,"prov"));const oldTo=Object.keys(OLDTO).find(k=>k.endsWith("-"+val(f,"prov").toLowerCase())&&(OLDN[OLDTO[k]]||[]).some(n=>fold(n)===fold(name)&&k===slugify(n,val(f,"prov")).normalize("NFD").replace(/\\p{M}/gu,"")));const home=oldTo&&!town(slug)&&town(OLDTO[oldTo]);\n' +
      'const nm=home&&OLDN[home.slug].find(n=>fold(n)===fold(name));if(home)return done("at-done",`<div class="notice warn"><h3>${esc(nm)} is now part of ${esc(home.name)}.</h3><p>Its history is on the ${esc(home.name)} page. You can add to it right now, and once ${esc(nm)} has enough of its own history we can give it its own page.</p><div class="btns"><a class="btn" href="#t-${esc(home.slug)}">Go to ${esc(home.name)}\'s page</a></div></div>`,f);\nconst ex=town(slug);',
  },
];
module.exports = { OLD, oldNames, list, titleName, PATCHES };
