// /anniversary/example — what an anniversary pack looks like, for a made-up event in Wapella.
// Nothing here reads the database. The history is hand-picked from Wapella's TownTales page; only the event is invented.
const { SITE, esc, page, send } = require('./_shell');

const EMAIL = 'towntalesinfo@gmail.com';
const MAIL = `mailto:${EMAIL}?subject=${encodeURIComponent('Anniversary pack')}&body=${encodeURIComponent('Our town:\nDate of the event:\nWhat we would like in the pack:\n')}`;
const PHOTO = '/anniversary-example/wapella-postcard.jpg';
const CREDIT = 'Postcard, "Wapella reservoir." Prairie Postcard Collection, Peel\'s Prairie Provinces, University of Alberta Library.';

const PANELS = [
  { years: '1882 to 1898', name: 'The railway and the first families', rows: [
    ['1882', 'The CPR main line reaches Wapella.'],
    ['1883', 'The post office opens.'],
    ['1886', 'A Jewish farm colony begins northeast of town. It is the first in Canada to succeed.'],
    ['1889', 'The Bronfman family settles at Wapella.'],
    ['1898', 'Colony families raise the money for their own school.'],
  ] },
  { years: '1901 to 1924', name: 'A town takes shape', rows: [
    ['1901', 'The Mundell Hotel is built. It is later the Commercial Hotel.'],
    ['1903', 'Wapella becomes a town.'],
    ['1907', 'The town hall is finished, with an opera hall, a jail and a fire hall inside.'],
    ['1911', 'Nearly 500 people live here.'],
    ['1924', 'The ball team wins 51 games and loses 5.'],
  ] },
  { years: '1930s to today', name: 'Hard years and new ones', rows: [
    ['1930s', 'About ten dry years in a row.'],
    ['1952', 'Oil is found in the Wapella area.'],
    ['1979', 'The history book committee publishes Mingling Memories.'],
    ['2003', 'The old town hall ends its years as town hall.'],
    ['2017', 'The elevator is sold and its rail switch is used again.'],
  ] },
];

// Family names that appear most often in Wapella's cemetery records on TownTales.
const NAMES = 'Ablass,Banin,Beutler,Blyth,Brown,Bryce,Burke,Buswell,Campbell,Carscadden,Clark,Clements,Dalziel,Dring,Dunn,Edwards,Fenwick,Garner,Garrett,Gessell,Gordon,Hamilton,Hicock,Higgins,Hill,Hintz,Holloway,Hutchinson,Ikert,Jones,Kidd,Klinger,Kydd,MacDonald,MacKenzie,MacPherson,Macrone,Marten,Martin,McDonald,McFadyen,McPherson,McRury,Miller,Montgomery,Morris,Morrison,Morton,Murray,Nixon,Northwood,Obre,Pranke,Restau,Rickman,Robertson,Robinson,Schmidt,Schoepp,Skiba,Smith,Spence,Spiers,Steinke,Surridge,Switzer,Talmay,Thompson,Thorn,Ward'.split(',');

const SLIDES = [
  { photo: true, big: 'Welcome home', small: 'Wapella, Saskatchewan' },
  { yr: '1882', big: 'The train arrives', small: 'The CPR main line reaches Wapella.' },
  { yr: '1907', big: 'One building, many jobs', small: 'The town hall held the council, an opera hall, a jail and the fire hall.' },
  { yr: '1924', big: '51 wins, 5 losses', small: 'Wapella\'s ball team won 16 of 20 tournaments and $2,600 in prize money. The town had about 400 people.' },
  { photo: true, big: 'Who do you remember?', small: 'Tell us at the memory table.' },
];

// A small drawn railway town, used on the poster and the booklet.
const ART = `<svg viewBox="0 0 400 190" role="img" aria-label="Drawing of a railway town with a grain elevator"><rect width="400" height="190" fill="#EAD9AE"/><circle cx="318" cy="52" r="26" fill="#E3B34A"/><path d="M0 132c90-14 300-14 400 0v58H0z" fill="#D2BC86"/>
<g stroke="#1E2930" stroke-width="2"><path d="M30 138V86h16V76h32v10h16v52z" fill="#B4512C"/><path d="M104 138V94h42v44z" fill="#B4512C"/><path d="M156 138V74h14V64h36v10h14v64z" fill="#8F3E1F"/><path d="M230 138V98h40v40z" fill="#E3B34A"/></g>
<g fill="#F5EFDF" stroke="#1E2930" stroke-width="1.4"><path d="M42 98h10v14H42zM72 98h10v14H72zM54 118h16v20H54zM114 104h9v13h-9zM128 104h9v13h-9zM168 86h10v14h-10zM183 86h10v14h-10zM198 86h10v14h-10zM178 114h20v24h-20zM239 107h9v12h-9zM253 107h9v12h-9z"/></g>
<path d="M290 138V62h-4v-8h14V38l14-10 14 10v16h14v8h-4v22l14-9 16 10v53z" fill="#1E2930"/>
<path d="M0 146h400M0 153h400" stroke="#1E2930" stroke-width="2.6"/><path d="${Array.from({ length: 34 }, (_, i) => `M${4 + i * 12} 142v15`).join('')}" stroke="#1E2930" stroke-width="2"/></svg>`;

const CSS = `<style>
.ax-flag{background:var(--ink);color:#FFF8EC;text-align:center;font:700 1rem/1.45 var(--body,inherit);padding:12px 16px}
.ax-flag b{color:var(--wheat)}
.ax-h{display:flex;gap:12px;align-items:flex-start}
.ax-n{flex:none;width:40px;height:40px;border-radius:50%;background:var(--red);color:#fff;font:700 1.25rem/40px var(--display);text-align:center}
.ax-h h2{margin:0}
.ax-poster{max-width:430px;margin:0 auto;background:var(--card);border:3px solid var(--ink);box-shadow:8px 8px 0 var(--wheat);text-align:center}
.ax-poster svg{display:block;width:100%;height:auto;border-bottom:3px solid var(--ink)}
.ax-poster div{padding:18px 18px 22px}
.ax-poster .y{font:800 clamp(4.2rem,20vw,6.4rem)/.85 var(--display);color:var(--red)}
.ax-poster .t{font:800 2.1rem/1 var(--display);text-transform:uppercase;margin:8px 0 6px}
.ax-poster p{margin:4px 0;font-size:1.08rem}
.ax-banners{display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.ax-ban{background:var(--denim);color:#FFF8EC;border:3px solid var(--ink);display:flex;flex-direction:column;position:relative;margin-bottom:14px}
.ax-ban::after{content:"";position:absolute;left:8%;right:8%;bottom:-15px;height:12px;background:var(--ink);border-radius:0 0 6px 6px}
.ax-ban:nth-child(2){background:var(--red-2)}.ax-ban:nth-child(3){background:#3D5A28}
.ax-ban header{background:none;border:0;position:static;padding:18px 18px 12px;border-bottom:4px solid var(--wheat);display:block;color:inherit}
.ax-ban .y{font:800 2.3rem/1 var(--display);color:#F6CF74;display:block}
.ax-ban h3{margin:6px 0 0;font:700 1.35rem/1.15 var(--display);color:#FFF8EC}
.ax-ban dl{margin:0;padding:14px 18px 6px;flex:1}
.ax-ban dt{font:700 1.15rem/1.2 var(--hand);color:#F6CF74}
.ax-ban dd{margin:2px 0 14px;font-size:1.06rem;line-height:1.4}
.ax-ban footer{all:unset;display:block;padding:10px 18px 16px;font-size:.9rem;color:#FFF8EC}
.ax-show{background:#11181D;border:3px solid var(--ink);color:#FFF8EC;max-width:900px;position:relative;aspect-ratio:16/10;overflow:hidden}
.ax-sl{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:6%;opacity:0;visibility:hidden;transition:opacity .8s}
.ax-sl.on{opacity:1;visibility:visible}
.ax-sl img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ax-sl.ph::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(17,24,29,.25),rgba(17,24,29,.82))}
.ax-sl>*:not(img){position:relative;z-index:1}
.ax-sl .y{font:800 clamp(2.6rem,11vw,6rem)/1 var(--display);color:#F6CF74}
.ax-sl b{font:800 clamp(1.7rem,6.6vw,3.6rem)/1.05 var(--display)}
.ax-sl span.s{font-size:clamp(1rem,2.9vw,1.5rem);line-height:1.35;margin-top:10px;max-width:34ch}
.ax-show.full{position:fixed;inset:0;z-index:9999;max-width:none;aspect-ratio:auto;border:0}
.ax-x{display:none;position:absolute;right:12px;top:12px;z-index:3;min-height:44px;padding:0 16px;font-weight:700;background:#FFF8EC;color:#1E2930;border:0;border-radius:4px}
.ax-show.full .ax-x{display:block}
.ax-find{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.ax-find input{font-size:1.15rem;min-height:48px;padding:6px 12px;border:2px solid var(--ink);border-radius:4px;background:#fff;max-width:100%}
.ax-board{background:#6B4A2B;border:10px solid #4A3119;padding:18px 14px;list-style:none;margin:0;display:flex;flex-wrap:wrap;gap:9px;justify-content:center}
.ax-board li{background:var(--card);padding:7px 12px;font:700 1.08rem/1.2 var(--hand);color:var(--ink);box-shadow:1px 2px 3px rgba(0,0,0,.4);transition:opacity .2s}
.ax-board.q li{opacity:.28}.ax-board.q li.hit{opacity:1;background:var(--wheat);outline:3px solid #FFF8EC}
.ax-book{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));max-width:900px}
.ax-pg{background:#FFFDF6;border:1px solid var(--rule);box-shadow:0 6px 18px rgba(0,0,0,.18);padding:20px;font-family:Georgia,"Times New Roman",serif;color:#1E2930;min-height:360px;font-size:1.04rem;line-height:1.55}
.ax-pg p{margin:0 0 10px}
.ax-pg h3{font:800 1.6rem/1.1 var(--display);margin:0 0 10px}
.ax-pg.cv{background:var(--ink);color:#FFF8EC;display:flex;flex-direction:column;gap:12px}
.ax-pg.cv svg{width:100%;height:auto;border:3px solid #F5EFDF}
.ax-pg.cv h3{color:#FFF8EC;font-size:2.7rem;margin:0}
.ax-pg.cv i{color:#F6CF74}
.ax-pg img{width:100%;height:auto;border:1px solid #1E2930}
.ax-pg small{display:block;font-size:.84rem;line-height:1.4;color:#4E5A62}
.ax-card{background:#FFFDF6;border:3px dashed var(--ink);padding:20px;max-width:620px}
.ax-card h3{margin:0 0 4px;font:800 1.8rem/1.1 var(--display)}
.ax-card p{margin:12px 0 0;font-weight:700}
.ax-card .l{border-bottom:1.5px solid #8a8577;height:34px}
.ax-cost{background:#FFF7E0;border:2px solid var(--wheat);padding:18px;max-width:820px}
.ax-cost p:last-child{margin-bottom:0}
@media(prefers-reduced-motion:reduce){.ax-sl{transition:none}}
@media print{body.ax-pr>*:not(main){display:none!important}body.ax-pr main>*:not(#ax-memory){display:none!important}body.ax-pr #ax-memory>*:not(.ax-card){display:none!important}}
</style>`;

const h = (n, t) => `<div class="ax-h"><span class="ax-n" aria-hidden="true">${n}</span><h2>${t}</h2></div>`;

const main = `${CSS}
<div class="ax-flag" role="note"><b>This is a sample.</b> The homecoming is made up. The history is real and comes from <a href="/wapella-sk" style="color:#fff">Wapella's page</a>.</div>
<section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/anniversary">Anniversaries and reunions</a> › Sample</p>
<h1>What an anniversary pack looks like</h1>
<p class="lede">Say Wapella, Saskatchewan held a homecoming in 2028, 125 years after it became a town. This is what we could put up in the hall. Scroll down to see each piece.</p>
<div class="ax-poster">${ART}<div><p class="y">125</p><p class="t">Wapella Homecoming</p><p><b>1903 to 2028</b></p><p>Made-up event, for this sample only</p></div></div>
</section>

<section class="wrap stack">${h(1, 'Timeline banners')}
<p>Tall banners for the hall or the rink. Each one covers a part of the town's story.</p>
<div class="ax-banners">${PANELS.map((p) => `<article class="ax-ban"><header><span class="y">${esc(p.years)}</span><h3>${esc(p.name)}</h3></header><dl>${p.rows.map(([y, t]) => `<dt>${esc(y)}</dt><dd>${esc(t)}</dd>`).join('')}</dl><footer>Read more at towntales.ca/wapella-sk</footer></article>`).join('')}</div>
</section>

<section class="wrap stack">${h(2, 'Slideshow')}
<p>It plays by itself on a TV or a big screen while people visit.</p>
<div class="ax-show" id="ax-show" role="group" aria-label="Sample slideshow"><button type="button" class="ax-x" id="ax-x">Close</button>${SLIDES.map((s, i) => `<div class="ax-sl${s.photo ? ' ph' : ''}${i ? '' : ' on'}"${i ? ' aria-hidden="true"' : ''}>${s.photo ? `<img src="${PHOTO}" alt="Old postcard of Wapella with its grain elevators" ${i ? 'loading="lazy"' : ''}>` : ''}${s.yr ? `<span class="y">${esc(s.yr)}</span>` : ''}<b>${esc(s.big)}</b><span class="s">${esc(s.small)}</span></div>`).join('')}</div>
<div class="btns"><button type="button" class="btn alt" id="ax-next">Next slide</button><button type="button" class="btn alt" id="ax-play">Pause</button><button type="button" class="btn" id="ax-full">Fill the screen</button></div>
<p class="small muted">${esc(CREDIT)}</p>
</section>

<section class="wrap stack">${h(3, 'Families board')}
<p>A wall of family names where visitors look for their own. These are ${NAMES.length} of the names in Wapella's cemetery records.</p>
<div class="ax-find"><label for="ax-q"><b>Find a name</b></label><input id="ax-q" type="search" autocomplete="off" placeholder="Try Campbell"><span id="ax-hit" role="status"></span></div>
<ul class="ax-board" id="ax-board">${NAMES.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
</section>

<section class="wrap stack">${h(4, 'Keepsake booklet')}
<p>A short history people can take home. Your committee can hand it out or sell it to raise money.</p>
<div class="ax-book">
<div class="ax-pg cv">${ART}<h3>Wapella</h3><i>125 years, 1903 to 2028</i><span style="margin-top:auto">Sample booklet</span></div>
<div class="ax-pg"><h3>A ball team to remember</h3><p>In 1924 the Wapella baseball team won 51 games and lost only 5. They won 16 of the 20 tournaments they entered and took home $2,600 in prize money.</p><p>The Regina Leader-Post called them the most successful ball club in Saskatchewan that season. The town had about 400 people.</p></div>
<div class="ax-pg"><h3>Elevators on the skyline</h3><img src="${PHOTO}" alt="Old postcard of Wapella with its grain elevators" width="1500" height="628" loading="lazy"><small>${esc(CREDIT)}</small><p>The railway reached Wapella in 1882. By about 1890 there was a station, the Queen's Hotel, a store, a blacksmith shop and a few houses.</p></div>
</div></section>

<section class="wrap stack" id="ax-memory">${h(5, 'Memory table')}
<p>Visitors fill in a card and leave it in a box. We add the stories to the town's page afterwards.</p>
<div class="ax-card"><h3>I remember when...</h3><span>Wapella Homecoming (sample card)</span><div class="l"></div><div class="l"></div><div class="l"></div><div class="l"></div><p>My name</p><div class="l"></div><p>Years I lived here</p><div class="l"></div><p>☐ Yes, TownTales may put my story and name on the town's page</p></div>
<div class="btns"><button type="button" class="btn alt" id="ax-print">Print this card</button></div>
</section>

<section class="wrap stack">${h(6, 'The town history book')}
<p>The full history of the town, to sell at the event.</p>
<div class="btns"><a class="btn alt" href="/sample-book/read">Read the sample Wapella book</a></div>
</section>

<section class="wrap stack"><h2>What does it cost?</h2>
<div class="ax-cost"><p><b>Looking at this sample is free, and so is asking.</b></p>
<p>The price depends on what you pick and how many you need. Send us your town and your date. We will email you a price before anything is printed.</p></div>
<div class="btns"><a class="btn" href="${esc(MAIL)}">Ask about a pack for your town</a><a class="btn alt" href="/anniversary">Back to anniversary packs</a></div>
<p>Or write to <b>${EMAIL}</b></p>
</section>
<script>(function(){
var $=function(i){return document.getElementById(i)},show=$('ax-show'),s=[].slice.call(show.querySelectorAll('.ax-sl')),n=0,t=null,play=$('ax-play');
function go(i){s[n].classList.remove('on');s[n].setAttribute('aria-hidden','true');n=(i+s.length)%s.length;s[n].classList.add('on');s[n].removeAttribute('aria-hidden')}
function start(){stop();t=setInterval(function(){go(n+1)},5000);play.textContent='Pause'}
function stop(){clearInterval(t);t=null;play.textContent='Play'}
$('ax-next').onclick=function(){var was=t;go(n+1);if(was)start()};
play.onclick=function(){t?stop():start()};
function close(){if(!show.classList.contains('full'))return;show.classList.remove('full');document.body.style.overflow='';if(document.fullscreenElement)document.exitFullscreen();$('ax-full').focus()}
$('ax-full').onclick=function(){show.classList.add('full');document.body.style.overflow='hidden';if(show.requestFullscreen)show.requestFullscreen().catch(function(){});start();$('ax-x').focus()};
$('ax-x').onclick=close;
document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
document.addEventListener('fullscreenchange',function(){if(!document.fullscreenElement)close()});
if(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches)stop();else start();
var b=$('ax-board'),li=[].slice.call(b.children);
$('ax-q').oninput=function(){var v=this.value.trim().toLowerCase(),c=0;b.classList.toggle('q',!!v);li.forEach(function(x){var ok=!!v&&x.textContent.toLowerCase().indexOf(v)===0;x.classList.toggle('hit',ok);if(ok)c++});$('ax-hit').textContent=!v?'':c?c+(c===1?' name found':' names found'):'Not on this sample board'};
$('ax-print').onclick=function(){document.body.classList.add('ax-pr');window.print()};
window.addEventListener('afterprint',function(){document.body.classList.remove('ax-pr')});
})()</script>`;

module.exports = (req, res) => send(res, 200, page({
  title: 'Sample town anniversary pack | TownTales',
  desc: 'See a sample anniversary pack: timeline banners, a slideshow, a families board, a keepsake booklet and a memory table.',
  canonical: SITE + '/anniversary/example', main, noindex: true,
}));
