// Shared: loads the live list of public towns from the TownTales database (anon key is public by design; RLS limits it to visible towns).
const SB = 'https://zpqwrzsgpwwjrlbnfynn.supabase.co';
const KEY = 'sb_publishable_j_Vw3H_ebMP7WL4uZwRowQ_u-DX37QU';
const PROVS = { SK: 'Saskatchewan', MB: 'Manitoba', AB: 'Alberta', BC: 'British Columbia', ON: 'Ontario', QC: 'Quebec', NB: 'New Brunswick', NS: 'Nova Scotia', PE: 'Prince Edward Island', NL: 'Newfoundland and Labrador', YT: 'Yukon', NT: 'Northwest Territories', NU: 'Nunavut' };

let cache = { at: 0, towns: null };
let failedAt = 0; // last failed load: don't hammer a database that is down
async function getTowns() {
  if (cache.towns && Date.now() - cache.at < 5 * 60 * 1000) return cache.towns;
  if (Date.now() - failedAt < 15 * 1000) {
    if (cache.towns) return cache.towns;
    throw new Error('towns unavailable');
  }
  try {
    // Page through every town: the API returns at most 1000 rows per call, and there are more than 2000 towns.
    const rows = [];
    for (let from = 0, step = 1000; ; from += step) {
      const r = await fetch(`${SB}/rest/v1/towns?select=slug,name,prov&hidden=eq.false&order=slug`, {
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Range-Unit': 'items', Range: `${from}-${from + step - 1}` },
        signal: AbortSignal.timeout(4000), // without this a stalled database holds the function open
      });
      if (!r.ok) throw new Error('towns ' + r.status);
      const page = await r.json();
      rows.push(...page);
      if (page.length < step) break;
    }
    cache = { at: Date.now(), towns: Object.fromEntries(rows.map((t) => [t.slug, { name: t.name, prov: PROVS[t.prov] || t.prov }])) };
  } catch (e) {
    failedAt = Date.now();
    if (!cache.towns) throw e;
  }
  return cache.towns;
}
module.exports = { getTowns };
