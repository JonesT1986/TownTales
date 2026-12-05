// /api/extra?kind=boot: the town list and counts the app needs before it can draw anything.
// Fetched from the database in parallel and cached on Vercel's network, so visitors don't wait on
// several back-to-back database calls while the plain text version of the page sits on screen.
const { getApp } = require('./_app');

const TOWNS = 'towns?hidden=eq.false&select=slug,name,prov,est,line,intro,hidden,timeline_status,timeline_built_at,created_at&order=name,slug';
const STATS = 'town_stats?select=*&order=slug';
const STEP = 1000; // the database returns at most 1000 rows per call
const AHEAD = 4;   // calls made at once

async function getAll(url, key, path) {
  const page = async (n) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(url + '/rest/v1/' + path, { headers: { apikey: key, Authorization: 'Bearer ' + key, 'Range-Unit': 'items', Range: n * STEP + '-' + ((n + 1) * STEP - 1) }, signal: ctl.signal });
      if (r.status === 416) return []; // asked past the last row
      if (!r.ok) throw new Error('db ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  };
  const out = [];
  for (let first = 0; ; first += AHEAD) {
    const pages = await Promise.all(Array.from({ length: AHEAD }, (_, i) => page(first + i)));
    for (const rows of pages) {
      out.push(...rows);
      if (rows.length < STEP) return out;
    }
  }
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const html = getApp() || '';
    const url = (html.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
    const key = (html.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/) || [])[0];
    const [towns, stats] = await Promise.all([getAll(url, key, TOWNS), getAll(url, key, STATS)]);
    res.statusCode = 200;
    // Fresh for 5 minutes; after that the saved copy is served at once while a new one is fetched.
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
    res.end(JSON.stringify({ towns, stats }));
  } catch (e) {
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.end('{"error":"unavailable"}'); // the app then reads the database itself, as before
  }
};
