// Fake database used by the tests (no network).
const towns = [{ slug: 'wapella-sk', name: 'Wapella', prov: 'SK', hidden: false }, { slug: 'moose-jaw-sk', name: 'Moose Jaw', prov: 'SK', hidden: false }, { slug: 'baddeck-ns', name: 'Baddeck', prov: 'NS', hidden: false }];
const cems = [
  { id: 'wap-cem-1', town: 'wapella-sk', name: 'Wapella Cemetery', aka: ['Town Cemetery'], location_desc: 'North edge of town, east of Highway 1', affiliation: 'Municipal', status: 'active', managed_by: 'Town of Wapella', source: 'Saskatchewan Genealogical Society cemetery index', source_url: 'https://example.org/sgs' },
  { id: 'wap-cem-3', town: 'wapella-sk', name: 'Buck Cemetery', aka: [], source: 'x' }, { id: 'wap-cem-4', town: 'wapella-sk', name: 'Earlswood Cemetery', aka: [], source: 'x' }, { id: 'wap-cem-5', town: 'wapella-sk', name: 'St. Paul\'s Cemetery', aka: [], source: 'x' }, { id: 'wap-cem-6', town: 'wapella-sk', name: 'Wapella Jewish Cemetery', aka: [], source: 'x' },
  { id: 'wap-cem-2', town: 'wapella-sk', name: 'St. John\'s Anglican Cemetery', aka: [], location_desc: '5 km south', affiliation: 'Anglican', status: 'inactive', managed_by: null, source: 'Wapella history book (1979)', source_url: null },
];
const first = ['John', 'Mary', 'William', 'Margaret', 'James', 'Annie', 'Robert', 'Elizabeth'], last = ['Anderson', 'Brown', 'Campbell', 'Davidson', 'Elliott', 'Fraser', 'Gordon', 'Hamilton', 'Irvine', 'Johnston', 'Kerr', 'MacLeod', 'Nelson', 'Olson', 'Peterson', 'Reid', 'Smith', 'Thompson', 'Wilson', 'Young'];
const mems = [];
for (let i = 0; i < 1304; i++) {
  const by = 1850 + (i % 70), dy = by + 20 + (i % 60);
  mems.push({ id: 'wap-' + String(i + 1).padStart(4, '0'), town: 'wapella-sk', cemetery_id: i % 3 ? 'wap-cem-1' : 'wap-cem-2', cemetery_name: null,
    name: first[i % 8] + ' ' + last[(i * 7) % 20] + (i === 5 ? ' Jr.' : ''), maiden_name: i % 8 === 1 ? last[(i * 3) % 20] : null,
    birth_date_label: i % 11 ? (i % 4 ? String(by) : 'March 3, ' + by) : 'c. ' + by, birth_place: i % 5 ? null : 'Ontario',
    death_date_label: i % 13 ? String(dy) : null, death_place: null, note: i === 0 ? 'Farmed north of town for 40 years. <script>alert(1)</script>' : null,
    tier: i % 10 ? 'documented' : 'community', source: i % 10 ? 'Saskatchewan Genealogical Society cemetery index' : 'Submitted by Jane Doe (granddaughter) — family Bible', source_url: i % 10 ? 'https://example.org/sgs' : null, status: 'published' });
}
const clips = [
  { id: 'c1', town: 'wapella-sk', image_url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/clippings/x.jpg', paper_name: 'Wapella Post', date_label: 'June 1952', submitter_name: 'Ellen', description: 'Sports day', transcription: 'WAPELLA SPORTS DAY\nA large crowd gathered…', transcription_status: 'transcribed', moderation: 'approved' },
  { id: 'c2', town: 'wapella-sk', image_url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/clippings/y.jpg', paper_name: null, date_label: null, submitter_name: null, description: null, transcription: 'Checked text', transcription_status: 'checked', moderation: 'approved' },
];
const provinces = [{ code: 'SK', overview: 'Settlement followed the railway.\n\nHomesteaders arrived after 1882.', overview_source: 'Encyclopedia of Saskatchewan', overview_source_url: 'https://example.org/esk', topics: [{ title: 'The CPR main line', body: 'Towns were laid out every 10–15 km.', source: 'CPR archives' }, { title: 'No source topic', body: 'should be hidden' }] }];
const town_stats = towns.map((t) => ({ slug: t.slug, items: 0, entries: 1, timeline_status: 'ready', timeline_built_at: '2026-11-01T00:00:00Z' }));
const teams = [
  { id: 't1', town: 'wapella-sk', name: 'Wapella Red Sox', sport: 'Baseball', league: 'Qu\'Appelle Valley League', years_label: 'c. 1920s–1960s', home_venue: 'Wapella sports grounds', championships: ['1952 league champions', { year: '1958', title: 'Provincial intermediate B' }], note: 'Played Sunday doubleheaders.', tier: 'documented', source: 'Wapella history book (1979), p. 212', source_url: null, status: 'published' },
  { id: 't2', town: 'wapella-sk', name: 'Wapella Wolves', sport: 'Hockey', league: null, years_label: '1948–1972', home_venue: 'Wapella Rink', championships: [], note: null, tier: 'community', source: 'Recollection of J. Smith', source_url: null, status: 'published' },
];
const athletes = [{ id: 'a1', town: 'wapella-sk', name: 'Test Athlete', sport: 'Hockey', level: 'NHL', connection: 'Born in Wapella', teams_label: 'Test Team A, Test Team B', years_label: '1990s–2000s', achievements: ['Test highlight'], note: null, tier: 'documented', source: 'Test source', source_url: null, status: 'published' }];
const donors = [
  { id: 'd1', town: 'wapella-sk', display_name: 'The Anderson family', dedication: 'In memory of John and Mary Anderson', monthly: true, monthly_active: true, status: 'published', created_at: '2026-11-27T12:00:00Z' },
  { id: 'd2', town: 'wapella-sk', display_name: '<i>Bob</i> Lee', dedication: null, monthly: false, monthly_active: false, status: 'published', created_at: '2026-11-26T12:00:00Z' },
  { id: 'd3', town: null, display_name: 'Carol Smith', dedication: null, monthly: false, monthly_active: false, status: 'published', created_at: '2026-11-25T12:00:00Z' },
  { id: 'd4', town: 'wapella-sk', display_name: 'Not Yet Approved', dedication: null, monthly: false, monthly_active: false, status: 'pending', created_at: '2026-11-25T12:00:00Z' },
];
const tables = { donors, athletes, teams, town_stats, towns, cemeteries: cems, memorials: mems, clippings: clips, provinces, timeline: [
  {"town": "wapella-sk", "year": 1874, "label": "September 1874", "title": "Treaty 4 signed at Fort Qu'Appelle", "body": "", "sort": 0},
  {"town": "wapella-sk", "year": 1882, "label": "1882", "title": "The CPR main line reaches Wapella", "body": "", "sort": 1},
  {"town": "wapella-sk", "year": 1883, "label": "1883", "title": "Scottish settlement founded south of town", "body": "", "sort": 2},
  {"town": "wapella-sk", "year": 1883, "label": "Nov. 1, 1883 (reported)", "title": "Post office reportedly opens", "body": "", "sort": 3},
  {"town": "wapella-sk", "year": 1885, "label": "1885 or 1886", "title": "First school district, Wapella #11", "body": "", "sort": 4},
  {"town": "wapella-sk", "year": 1886, "label": "1886", "title": "Jewish farm colony founded northeast of town", "body": "", "sort": 5},
  {"town": "wapella-sk", "year": 1889, "label": "1889", "title": "Rabbi Edel Brotman takes up a homestead", "body": "", "sort": 6},
  {"town": "wapella-sk", "year": 1889, "label": "1889", "title": "The Bronfman family arrives in Wapella", "body": "", "sort": 7},
  {"town": "wapella-sk", "year": 1890, "label": "c. 1890", "title": "A small railway village takes shape", "body": "", "sort": 8},
  {"town": "wapella-sk", "year": 1898, "label": "1898", "title": "Jewish colony opens its own school", "body": "", "sort": 9},
  {"town": "wapella-sk", "year": 1901, "label": "1901", "title": "The Commercial Hotel is built", "body": "", "sort": 10},
  {"town": "wapella-sk", "year": 1901, "label": "1901", "title": "Frost destroys crops; farmers turn to JCA loans", "body": "", "sort": 11},
  {"town": "wapella-sk", "year": 1903, "label": "1903", "title": "Wapella incorporated as a town", "body": "", "sort": 12},
  {"town": "wapella-sk", "year": 1903, "label": "1903", "title": "CPR branch line opens up the district", "body": "", "sort": 13},
  {"town": "wapella-sk", "year": 1907, "label": "1906-1907", "title": "Old Town Hall designed and completed", "body": "", "sort": 14},
  {"town": "wapella-sk", "year": 1910, "label": "1910", "title": "First steam threshing outfit among Jewish farmers", "body": "", "sort": 15},
  {"town": "wapella-sk", "year": 1913, "label": "January 13, 1913", "title": "RM of Martin No. 122 incorporated", "body": "", "sort": 16},
  {"town": "wapella-sk", "year": 1921, "label": "1921", "title": "Farmers prosecuted under the Lord's Day Act", "body": "", "sort": 17},
  {"town": "wapella-sk", "year": 1924, "label": "1924", "title": "Wapella baseball team's near-perfect season", "body": "", "sort": 18},
  {"town": "wapella-sk", "year": 1930, "label": "1930s", "title": "Ten dry years in the Depression", "body": "", "sort": 19},
  {"town": "wapella-sk", "year": 1943, "label": "1943-1944", "title": "The Wapella Post weekly newspaper", "body": "", "sort": 20},
  {"town": "wapella-sk", "year": 1979, "label": "1979", "title": "Mingling Memories published", "body": "", "sort": 21},
  {"town": "wapella-sk", "year": 2017, "label": "September 2017", "title": "Grain elevator sold; rail switch reconnected", "body": "", "sort": 22}
], items: Array.from({ length: 26 }, (_, i) => ({ id: 'i' + i, town: 'wapella-sk', status: 'published' })) };

function filt(rows, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit'].includes(k)) continue;
    if (k === 'or') {
      const conds = v.replace(/^\(|\)$/g, '').split(',').map((c) => c.split('.'));
      rows = rows.filter((r) => conds.some(([col, op, ...rest]) => op === 'ilike' && String(r[col] || '').toLowerCase().includes(decodeURIComponent(rest.join('.')).replace(/[*"]/g, '').toLowerCase())));
      continue;
    }
    const m = v.match(/^(eq|neq)\.(.*)$/); if (!m) continue;
    const val = decodeURIComponent(m[2]);
    rows = rows.filter((r) => { const x = String(r[k]); return m[1] === 'eq' ? x === val : x !== val; });
  }
  return rows;
}
// Honour Pages (Nov 21): wap-0001 is honoured; m-pend1 is a family submission still waiting for review.
tables.honour_pages = [
  { id: 'hp_aaaaaaaaaaaaaaaaaaaaaaaa', memorial_id: 'wap-0001', town: 'wapella-sk', status: 'published', placed_by: 'The Anderson family', published_at: '2026-11-21T12:00:00Z',
    story: 'John came west on the CPR in 1882 with two oxen and a plough.\n\nHe farmed north of town for forty years, sang bass in the church choir, and never missed a Sports Day. <b>not bold</b>',
    photos: [{ url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/wap-0001/a.jpg', caption: 'John and Mary, 1910' }, { url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/wap-0001/b.jpg', caption: 'Harvest, 1948' }, { url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/wap-0001/c.jpg', caption: null }] },
];
tables.memorials.push(
  { id: 'mj-0001', town: 'moose-jaw-sk', name: 'Walter Kowalchuk', birth_date_label: '1912', death_date_label: '1990', status: 'published', tier: 'community', source: 'x' },
  { id: 'mj-0002', town: 'moose-jaw-sk', name: 'Helen Kowalchuk', maiden_name: 'Sawchuk', birth_date_label: '1915', death_date_label: '2004', status: 'published', tier: 'community', source: 'x' });
const pendingMem = { id: 'm-pend1', town: 'wapella-sk', name: 'Agnes Fraser', birth_date_label: '1901', death_date_label: '1988', status: 'pending' };
const mockFetch = async (url, opts = {}) => {
  const goalFn = String(url).match(/\/rest\/v1\/rpc\/(book_progress|books_closest|cast_book_vote)/);
  if (goalFn) {
    const mk = (town, name, have) => ({ town, name, prov: 'SK', photos: 3, chaptersDone: 6, names: 100, mainStreet: null, votingOpen: false, yes: 0, more: 0, needed: 5, lastCallEnds: null,
      chapters: ['The land and first peoples', 'Arrival and first families', 'Building the town', 'Faith and learning', 'Hard years', 'Town life', 'Changing times', 'The town today'].map((label, i) => ({ label, done: i < 6 })),
      levels: [['book', 'Book', 64, 5, 20], ['big', 'Big Book', 120, 8, 60]].map(([key, label, pages, chapters, photos]) => ({ key, label, pages, chapters, photos, have, auto: 20, met: false })) });
    let slug = 'wapella-sk'; try { slug = JSON.parse(opts.body).p_town || slug; } catch (e) { /* none */ }
    const body = goalFn[1] === 'books_closest' ? [mk('wapella-sk', 'Wapella', 34), mk('radville-sk', 'Radville', 22)] : mk(slug, slug.split('-')[0].replace(/^./, (c) => c.toUpperCase()), 34);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  const u = new URL(url);
  if (u.hostname === 'commons.wikimedia.org') {
    const md = (lic, art, desc) => ({ LicenseShortName: { value: lic }, Artist: { value: art }, ImageDescription: { value: desc } });
    const pages = {
      1: { index: 1, title: 'File:Main Street Moosomin 1905.jpg', imageinfo: [{ thumburl: 'ph/0.jpg', descriptionurl: 'x', mime: 'image/jpeg', width: 1600, height: 1000, extmetadata: md('Public domain', 'Unknown photographer', 'Main Street, Moosomin, Saskatchewan, about 1905') }] },
      2: { index: 2, title: 'File:Moosomin map.png', imageinfo: [{ thumburl: 'ph/1.jpg', mime: 'image/png', width: 1600, height: 1000, extmetadata: md('CC BY-SA 4.0', 'X', 'Location map of Moosomin') }] },
      3: { index: 3, title: 'File:Moosomin elevator.jpg', imageinfo: [{ thumburl: 'ph/1.jpg', mime: 'image/jpeg', width: 1400, height: 900, extmetadata: md('CC BY-SA 3.0', '<a href="#">Jane Doe</a>', 'Grain elevators at Moosomin') }] },
      4: { index: 4, title: 'File:Moosomin cenotaph.jpg', imageinfo: [{ thumburl: 'ph/2.jpg', mime: 'image/jpeg', width: 900, height: 1200, extmetadata: md('CC BY 4.0', 'John Roe', 'The Moosomin cenotaph') }] },
      5: { index: 5, title: 'File:Moosomin NC.jpg', imageinfo: [{ thumburl: 'ph/2.jpg', mime: 'image/jpeg', width: 900, height: 1200, extmetadata: md('CC BY-NC 2.0', 'No', 'Moosomin') }] },
    };
    return new Response(JSON.stringify(u.searchParams.get('gsrsearch').includes('Moosomin') ? { query: { pages } } : {}), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  const table = u.pathname.split('/').pop();
  if (table === 'honour_target') {
    const id = u.searchParams.get('p_id');
    const m = id === pendingMem.id ? pendingMem : tables.memorials.find((x) => x.id === id && x.status === 'published');
    const out = m ? { id: m.id, town: m.town, name: m.name, maiden_name: m.maiden_name || null, birth_date_label: m.birth_date_label, death_date_label: m.death_date_label, status: m.status,
      honoured: tables.honour_pages.some((h) => h.memorial_id === m.id && h.status === 'published') } : { id: null };
    return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (table === 'book_request_counts') return new Response(JSON.stringify([{ town: 'whitewood-sk', n: 2 }, { town: 'radville-sk', n: 7 }, { town: 'moose-jaw-sk', n: 3 }]), { status: 200, headers: { 'content-type': 'application/json' } });
  if (table === 'book_unsubscribe') { const t = JSON.parse(opts.body || '{}').tok; return new Response(JSON.stringify(t === '11111111-1111-1111-1111-111111111111'), { status: 200, headers: { 'content-type': 'application/json' } }); }
  let rows = tables[table];
  if (!rows) return new Response(JSON.stringify({ message: 'relation does not exist' }), { status: 404 });
  rows = filt(rows, u.searchParams);
  if (table === 'memorials' || table === 'clippings') rows = rows.filter((r) => r.status ? r.status === 'published' : true);
  const range = (opts.headers || {}).Range;
  if (range) { const [a, b] = range.split('-').map(Number); rows = rows.slice(a, b + 1); } else rows = rows.slice(0, 1000);
  return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
};


// Whitewood: the real Oct 20 problem report (timeline card "Read" + "From the archive" link).
towns.push({ slug: 'whitewood-sk', name: 'Whitewood', prov: 'SK', hidden: false });
town_stats.push({ slug: 'whitewood-sk', items: 1, entries: 2, timeline_status: 'ready', timeline_built_at: '2026-11-01T00:00:00Z' });
tables.items.push({ id: '568f3cdc-c042-4c15-a5b5-275cc5f7a05a', town: 'whitewood-sk', kind: 'document', title: 'First Agricultural Fair', body: 'The first Agricultural Fair was held in 1884 and the Presbyterian congregation was organized the same year.', year: 1884, date_label: '1884', image_url: '', source: 'Saskatchewan History', source_url: 'https://www.saskhistory.ca/whitewood-town-of/', contributor: 'TownTales research', origin: 'muse', status: 'published', created_at: '2026-10-01T00:00:00Z' });
// A neighbour's addition to that item ("Know more about this?").
tables.items.push({ id: '568f3cdc-c042-4c15-a5b5-275cc5f7a0ad', town: 'whitewood-sk', kind: 'story', title: 'More about: First Agricultural Fair', body: 'My grandfather showed two horses at the fair.', date_label: '1884', year: 1884, image_url: '', source: '', source_url: '', contributor: 'Ann Reid', origin: 'community', status: 'published', created_at: '2026-12-30T00:00:00Z' });
tables.timeline.push({ id: 'ww-1', town: 'whitewood-sk', year: 1884, label: '1884', title: 'First Agricultural Fair; Presbyterians organize', body: 'The first Agricultural Fair was held in 1884. The Presbyterian congregation was organized the same year.', cat: 'Churches', tier: 'documented', item_ids: ['568f3cdc-c042-4c15-a5b5-275cc5f7a05a'], cite: '', sort: 0 });
tables.timeline.push({ id: 'ww-2', town: 'whitewood-sk', year: 1905, label: 'September 1, 1905', title: 'Saskatchewan becomes a province', body: 'Whitewood becomes part of the new province.', cat: 'Events', tier: 'documented', item_ids: ['568f3cdc-c042-4c15-a5b5-275cc5f7a05a'], cite: 'p. 27', sort: 1 });

tables.memorial_photos = [{ memorial_id: 'wap-0003', status: 'published', url: 'ph/0.jpg', caption: 'On the farm, about 1940', kind: 'portrait', shared_by: 'Mary Smith', relation: 'granddaughter' }];
// Dec 6 2026: has_content (set by database triggers in real life). wap-0001 Honour Page, wap-0003 photo,
// wap-0004 a long biography note. Everything else is name-and-dates only.
for (const m of tables.memorials) m.has_content = false;
Object.assign(tables.memorials[0], { has_content: true, content_updated_at: '2026-11-21T12:00:00Z' });
Object.assign(tables.memorials[2], { has_content: true, content_updated_at: '2026-11-26T09:30:00Z' });
// "Create this page" (Dec 6): wap-0005 has an approved biography and family block; wap-0006 only a pending one.
Object.assign(tables.memorials[4], { has_content: true, content_updated_at: '2026-12-06T10:00:00Z' });
tables.memorial_contributions = [
  { memorial_id: 'wap-0005', kind: 'bio', status: 'published', contributor_name: 'Ruth Irvine', relationship: 'granddaughter', source: 'Family memory',
    body: 'Came west from Ontario in 1906 and farmed north of town for forty years.\n\nSang bass in the choir. <script>alert(1)</script>' },
  { memorial_id: 'wap-0005', kind: 'family', status: 'published', contributor_name: 'Ruth Irvine', relationship: 'granddaughter', source: null,
    body: 'Son of John and Mary Irvine. Married Annie Kerr in 1910.' },
  { memorial_id: 'wap-0006', kind: 'bio', status: 'pending', contributor_name: 'X', body: 'Still waiting for review, must not show on the page at all.' },
];
// Video links (Dec 6): wap-0007 has only a video (must stay noindex) plus a bad row that must not render;
// wap-0005 adds a Vimeo video and a funeral-home link; wap-0008 is full (3 videos), so the form has no video field.
const VT = 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/honour/video/';
const vid = (memorial_id, video_provider, video_id, body, extra = {}) => ({ memorial_id, kind: 'video', status: 'published', video_provider, video_id, body,
  contributor_name: 'Ruth Irvine', relationship: 'granddaughter', source: null, video_title: null, video_thumb: null, ...extra });
tables.memorial_contributions.push(
  vid('wap-0007', 'youtube', 'dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', { video_title: 'Service for <Tom> & family', video_thumb: VT + 'wap-0007/a.jpg' }),
  vid('wap-0007', 'youtube', '"><script>x', 'javascript:alert(1)'),
  vid('wap-0005', 'vimeo', '76979871/8f2e1a9b3c', 'https://vimeo.com/76979871/8f2e1a9b3c', { video_title: 'Celebration of life', video_thumb: VT + 'wap-0005/b.jpg' }),
  vid('wap-0005', 'link', null, 'https://www.smithfuneralhome.ca/obituaries/james-irvine'),
  vid('wap-0006', 'youtube', 'aaaaaaaaaaa', 'https://youtu.be/aaaaaaaaaaa', { status: 'pending' }),
  vid('wap-0008', 'youtube', 'bbbbbbbbbbb', 'https://youtu.be/bbbbbbbbbbb'),
  vid('wap-0008', 'youtube', 'ccccccccccc', 'https://youtu.be/ccccccccccc'),
  vid('wap-0008', 'vimeo', '123456789', 'https://vimeo.com/123456789'),
);
Object.assign(tables.memorials[3], { has_content: true, content_updated_at: '2026-11-16T00:00:00Z',
  note: 'Private, South Saskatchewan Regiment. Enlisted at Regina in June 1940 and served in England before landing in France in July 1944. Wounded near Falaise in August 1944, he came home to farm the family quarter north of Wapella and served on the town council for twelve years.' });
tables.town_books = [{ slug: 'whitewood-sk', pages: 60, title: 'Whitewood test book', ready_at: '2026-11-26T00:00:00Z', revision: 2, revised_at: '2026-11-30T12:00:00Z' }];

try { const mo = require('./data/moosomin.json'); towns.push(mo.town); tables.timeline.push(...mo.timeline); tables.items.push(...mo.items); tables.memorials.push(...mo.memorials); } catch (e) {}

// Real McFadyen records from the live site, for the family report preview.
try { const real = require('./data/mcfadyen.json'); tables.memorials.push(...real.memorials); tables.cemeteries.push(...real.cemeteries); } catch (e) {}

// Nov 26 2026: Radville (rink clipping linked to its timeline entry, 7 entries in 1929), a capital and a city.
towns.push({ slug: 'radville-sk', name: 'Radville', prov: 'SK', hidden: false, place_kind: 'town' },
  { slug: 'regina-sk', name: 'Regina', prov: 'SK', hidden: false, place_kind: 'capital' },
  { slug: 'saskatoon-sk', name: 'Saskatoon', prov: 'SK', hidden: false, place_kind: 'city' });
['radville-sk', 'regina-sk', 'saskatoon-sk'].forEach((slug) => town_stats.push({ slug, items: 2, entries: 8, timeline_status: 'ready', timeline_built_at: '2026-11-25T00:00:00Z' }));
const RINK = 'e9eb5c22-9ad8-4152-908f-7a3791ff407c', FRESH = '11111111-2222-4333-8444-555555555555';
const nowIso = new Date().toISOString();
tables.items.push(
  { id: RINK, town: 'radville-sk', kind: 'document', title: "Contract awarded for Radville's skating and curling rink", body: 'The Bennett Construction Company of Regina won the contract.', year: 1929, date_label: '4 October 1929', image_url: null, source: 'Regina Leader-Post', contributor: 'TownTales research', origin: 'muse', status: 'published', created_at: '2026-11-25T13:25:07Z' },
  { id: 'aaaaaaaa-0000-4000-8000-000000000001', town: 'radville-sk', kind: 'photo', title: 'Old photo test', body: 'Main Street.', year: 1908, date_label: '1908', image_url: 'https://x.test/not-approved.jpg', source: '', contributor: 'Ann', origin: 'community', status: 'published', book_ok: false, created_at: '2026-12-01T00:00:00Z' },
  { id: 'aaaaaaaa-0000-4000-8000-000000000002', town: 'radville-sk', kind: 'photo', title: 'Approved photo test', body: 'The rink.', year: 1930, date_label: '1930', image_url: 'https://x.test/approved.jpg', source: '', contributor: 'Ann', origin: 'community', status: 'published', book_ok: true, created_at: '2026-12-01T00:00:00Z' },
  { id: FRESH, town: 'radville-sk', kind: 'story', title: 'Skating on the new rink', body: 'We skated there every winter.', year: 1929, date_label: '1929', image_url: null, source: 'Family memory', contributor: '', origin: 'community', status: 'published', created_at: nowIso });
for (let n = 0; n < 7; n++) tables.timeline.push({ id: 'rv-' + n, town: 'radville-sk', year: 1929, label: n ? '1929' : '4 October 1929', title: n ? 'Radville 1929 event ' + n : 'Contract awarded for skating and curling rink', body: 'Body ' + n, cat: 'Sports', tier: 'documented', item_ids: [n === 0 ? RINK : n === 1 ? FRESH : RINK], sort: n });
tables.timeline.push({ id: 'rv-30', town: 'radville-sk', year: 1930, label: '1930', title: 'Radville 1930 event', body: 'b', cat: 'Events', tier: 'documented', item_ids: [RINK], sort: 8 });
clips.push({ id: 'cda732b0-6f79-4411-85d8-edc6bf568410', town: 'radville-sk', item_id: RINK, image_url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/clippings/rink.jpg', paper_name: 'Regina Leader Post', date_label: 'October 1929', headline: 'Bennett Construction Company Gets Contract for Skating and Curling Rink', submitter_name: 'Tourism Radville', description: null, transcription: 'Bennett Construction Company Gets Contract for Skating and Curling Rink\n\n(Special Despatch)\n\nRADVILLE, Sask., Oct. 4.—Work on the skating rink will be started at once.', transcription_status: 'published', moderation: 'approved', created_at: '2026-11-24T18:06:55Z' },
  { id: 'c-new', town: 'radville-sk', item_id: null, image_url: 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/clippings/new.jpg', paper_name: 'Radville Star', date_label: 'May 1950', headline: null, submitter_name: null, description: null, transcription: 'NEW SCHOOL OPENS\nPupils moved in Monday.', transcription_status: 'transcribed', moderation: 'approved', created_at: nowIso });
module.exports = { mockFetch, tables };

// Nov 27 2026: Rural municipalities. Wapella + Whitewood in the RM of Martin No. 122; Moose Jaw's RM has no towns linked.
tables.rms = [
  { slug: 'martin-122-sk', name: 'Martin', number: 122, prov: 'SK', kind_label: 'Rural Municipality', full_name: null, office_town: 'wapella-sk', est: '1913', est_label: 'January 13, 1913', intro: 'Formed in 1913 from Local Improvement District 3-A2.\n\nNamed for an early settler.', intro_source: 'Test RM history book (1980)', intro_source_url: 'https://example.org/rm122', hidden: false },
  { slug: 'moose-jaw-161-sk', name: 'Moose Jaw', number: 161, prov: 'SK', kind_label: 'Rural Municipality', hidden: false },
  { slug: 'rockwood-mb', name: 'Rockwood', number: null, prov: 'MB', kind_label: 'Rural Municipality', hidden: false },
  { slug: 'hidden-1-sk', name: 'Hidden', number: 1, prov: 'SK', hidden: true },
];
towns.find((t) => t.slug === 'wapella-sk').rm = 'martin-122-sk';
tables.rm_places = [
  { id: 'p1', rm: 'martin-122-sk', kind: 'school', name: 'Earlswood School District No. 1204', years_label: '1905–1960', location_desc: '10 km north of Wapella', note: 'One-room school. <b>x</b>', tier: 'documented', source: 'SK school district list', source_url: 'https://example.org/sd', status: 'published', sort: 0 },
  { id: 'p2', rm: 'martin-122-sk', kind: 'ghost_town', name: 'Hirsch Colony', years_label: '1886–1910s', tier: 'community', source: 'Family memory', status: 'published', sort: 0 },
  { id: 'p3', rm: 'martin-122-sk', kind: 'cemetery', name: 'Buck Lake Cemetery', location_desc: 'SE of town', tier: 'documented', source: 'SGS index', status: 'published', sort: 0 },
  { id: 'p4', rm: 'martin-122-sk', kind: 'hamlet', name: 'Hidden place', tier: 'documented', source: 'x', status: 'hidden', sort: 0 },
];
tables.rm_first_owners = [
  { id: 'f1', rm: 'martin-122-sk', township: 15, range: 33, meridian: 'W1', section: 2, quarter: 'NE', part: 'NE 2', grantee_name: 'John <i>Smith</i>', grant_reference: 'Patent 1', grant_date: '1905', notes: null, sort: 1, status: 'published' },
  { id: 'f2', rm: 'martin-122-sk', township: 15, range: 33, meridian: 'W1', section: 3, quarter: 'SW', part: 'SW 3', grantee_name: 'Anna Martin', grant_reference: null, grant_date: null, notes: null, sort: 2, status: 'published' },
];
tables.rm_maps = [
  { id: 'm2', rm: 'martin-122-sk', title: 'Cummins map, sheet 14', year: 1922, year_label: null, map_type: 'cummins', holder: 'Provincial Archives of Saskatchewan', url: 'https://example.org/cummins-1922', covers_whole_rm: 'part', access: 'free online', copyright_note: 'Published 1922', verified: true, image_url: 'https://example.org/m2.jpg', image_cleared: true, notes: null, sort: 0, status: 'published' },
  { id: 'm1', rm: 'martin-122-sk', title: 'Homesteader map <b>x</b>', year: 1914, year_label: 'c. 1914', map_type: 'homesteader', holder: 'Map project', url: 'https://example.org/h1914', covers_whole_rm: 'yes', access: 'free online', copyright_note: null, verified: false, image_url: 'https://example.org/secret.jpg', image_cleared: false, notes: null, sort: 0, status: 'published' },
  { id: 'm3', rm: 'martin-122-sk', title: 'Bad link map', year: null, url: 'javascript:alert(1)', covers_whole_rm: 'unknown', verified: true, status: 'published', sort: 0 },
  { id: 'm4', rm: 'martin-122-sk', title: 'Hidden map', year: 1930, url: 'https://example.org/hid', covers_whole_rm: 'yes', verified: true, status: 'hidden', sort: 0 },
];
tables.items.push({ id: 'rmw2', town: 'whitewood-sk', kind: 'story', title: 'Grouped RM story', body: 'Saved to two towns at once.', year: 1930, date_label: '1930', status: 'published', scope: 'rm', group_id: 'g1' });
tables.items.push({ id: 'rmw3', town: 'wapella-sk', kind: 'story', title: 'Grouped RM story', body: 'Saved to two towns at once.', year: 1930, date_label: '1930', status: 'published', scope: 'rm', group_id: 'g1' });
tables.items.push({ id: 'rmw1', town: 'wapella-sk', kind: 'story', title: 'Threshing crews across the RM', body: 'Every fall the crews moved farm to farm.', year: 1925, date_label: '1920s', source: 'Family memory', status: 'published', scope: 'rm' });
tables.items.push({ id: 'rmonly1', town: null, rm: 'martin-122-sk', kind: 'story', title: 'RM-only country school story', body: 'Belongs to the RM page alone.', year: 1915, date_label: '1915', status: 'published', scope: 'rm' });
// extra operators the RM pages use: in.(…), not.is.null, is.null, and the towns→rms embed
const _filt = filt;
filt = function (rows, params) {
  const rest = [];
  for (const [k, v] of params) {
    let m;
    if ((m = /^in\.\((.*)\)$/.exec(v))) { const vals = m[1].split(',').map((x) => decodeURIComponent(x.replace(/^"|"$/g, ''))); rows = rows.filter((r) => vals.includes(String(r[k]))); }
    else if (v === 'not.is.null') rows = rows.filter((r) => r[k] != null);
    else if (v === 'is.null') rows = rows.filter((r) => r[k] == null);
    else rest.push([k, v]);
  }
  rows = _filt(rows, rest);
  return rows;
};
{
  const base = module.exports.mockFetch;
  module.exports.mockFetch = async (url, opts) => {
    const u = new URL(url);
    const table = u.pathname.split('/').pop();
    const sel = u.searchParams.get('select') || '';
    if (table === 'towns' && /^rm:rms(!towns_rm_fkey)?\(/.test(sel)) { // embed: towns?slug=eq.x&select=rm:rms(...)
      const t = towns.find((x) => 'eq.' + x.slug === u.searchParams.get('slug'));
      const r = t && t.rm && tables.rms.find((x) => x.slug === t.rm && !x.hidden);
      return new Response(JSON.stringify(t ? [{ rm: r || null }] : []), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (table === 'items' && u.searchParams.get('or')) { // or=(rm.eq.X,and(scope.eq.rm,town.in.(a,b)))
      const m = /^\(rm\.eq\.([^,]+),and\(scope\.eq\.rm,town\.in\.\(([^)]*)\)\)\)$/.exec(u.searchParams.get('or'));
      const ts = m ? m[2].split(',') : [];
      const rows = tables.items.filter((i) => i.status === 'published' && m && (i.rm === m[1] || (i.scope === 'rm' && ts.includes(i.town))));
      return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const ok = (body, extra = {}) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...extra } });
    const pub = tables.memorials.filter((m) => m.status === 'published');
    // Remembrance RPCs (Nov 23) and memorial_towns (Dec 6).
    if (table === 'memorials_summary') {
      const t = u.searchParams.get('p_town'), by = {};
      const rows = pub.filter((m) => m.town === t);
      for (const m of rows) by[m.cemetery_id || ''] = (by[m.cemetery_id || ''] || 0) + 1;
      return ok({ total: rows.length, by_cemetery: by });
    }
    if (table === 'memorials_sample') return ok(pub.filter((m) => m.town === u.searchParams.get('p_town')).slice(0, Number(u.searchParams.get('p_n')) || 20));
    if (table === 'memorials_search') {
      const qq = (u.searchParams.get('p_q') || '').toLowerCase(), c = u.searchParams.get('p_cem') || '';
      const rows = pub.filter((m) => m.town === u.searchParams.get('p_town') && (!qq || m.name.toLowerCase().includes(qq)) && (!c || m.cemetery_id === c));
      return ok({ total: rows.length, rows: rows.slice(0, Number(u.searchParams.get('p_limit')) || 200) });
    }
    if (table === 'memorial_towns') return ok([...new Set(pub.map((m) => m.town))].sort());
    // count=exact (sitemap index): answer with a Content-Range header like PostgREST.
    const h = (opts && opts.headers) || {};
    if (table === 'memorials' && /count=exact/.test(h.Prefer || '')) {
      const n = filt(pub, u.searchParams).length;
      return ok(n ? [{}] : [], { 'content-range': `0-0/${n}` });
    }
    const res = await base(url, opts);
    if (!['rm_places', 'rm_maps', 'rm_first_owners'].includes(table) || res.status !== 200) return res;
    const rows = (await res.json()).filter((r) => r.status === 'published');
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
