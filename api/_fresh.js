// /api/extra?kind=fresh: things visitors shared lately, so the site can point to them ("New" markers, towntales-more.js).
// Only what people sent in. Anything added by research is left out on purpose (Travis, Jan 1 2027).
// Cached for 10 minutes: the question reads the whole items table, so it must not run on every visit.
const { getApp } = require('./_app');
const DAYS = 60; // the page itself applies the admin's "new for N days" setting

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const html = getApp() || '';
    const url = (html.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
    const key = (html.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/) || [])[0];
    const since = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
    const get = async (path) => {
      const r = await fetch(url + '/rest/v1/' + path, { headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error('db ' + r.status);
      return r.json();
    };
    const [items, clips] = await Promise.all([
      get(`items?status=eq.published&origin=eq.community&created_at=gte.${since}&select=id,town,title,origin,created_at&order=created_at.desc&limit=300`),
      get(`clippings?created_at=gte.${since}&select=id,town,item_id,headline,paper_name,created_at&order=created_at.desc&limit=100`),
    ]);
    const have = new Set(items.map((i) => i.id));
    const out = items.filter((i) => i.origin === 'community').map((i) => ({ id: i.id, town: i.town, title: i.title, at: i.created_at }))
      .concat(clips.filter((c) => c.created_at && !have.has(c.item_id)).map((c) => ({ id: c.id, clip: true, town: c.town, title: c.headline || c.paper_name || 'Newspaper clipping', at: c.created_at })));
    res.statusCode = 200;
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
    res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = 503; res.setHeader('Cache-Control', 'no-store'); res.end('[]');
  }
};
