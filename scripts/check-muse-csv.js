#!/usr/bin/env node
// Checks Muse's RM CSV files before they're loaded. Usage: node scripts/check-muse-csv.js <folder-or-files...>
// Recognises files by name: rms.csv, rm_town_links.csv, rm_places.csv, rm_maps.csv, *first-owners*.csv
// Prints every problem with file + row number. Exit code 1 if any problem. Makes no changes.
const fs = require('fs'), path = require('path');

function parse(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}
const SPECS = {
  rms: { cols: 'slug,name,number,prov,kind_label,full_name,office_town,est,est_label,intro,intro_source,intro_source_url,hidden', req: ['slug', 'name', 'prov', 'kind_label', 'hidden'] },
  rm_town_links: { cols: 'town,rm', req: ['town', 'rm'] },
  rm_places: { cols: 'external_id,rm,kind,name,years_label,location_desc,note,town,tier,source,source_url,status,sort', req: ['external_id', 'rm', 'kind', 'name', 'tier', 'source', 'status'] },
  rm_maps: { cols: 'external_id,rm,title,year,year_label,map_type,holder,url,covers_whole_rm,access,copyright_note,verified,notes,sort,status', req: ['external_id', 'rm', 'title', 'status'] },
  first_owners: { cols: 'rm,township,range,meridian,section,quarter,part,grantee_name,grant_reference,grant_date,source_name,source_url,notes,sort,status,external_id', req: ['rm', 'township', 'range', 'meridian', 'section', 'part', 'grantee_name', 'source_name', 'status', 'external_id'] },
};
const ENUM = {
  rm_places: { kind: ['hamlet', 'ghost_town', 'school', 'church', 'post_office', 'cemetery', 'other'], tier: ['documented', 'community'], status: ['published', 'hidden'] },
  rm_maps: { covers_whole_rm: ['yes', 'part', 'unknown', ''], status: ['published', 'hidden'], verified: ['true', 'false', ''] },
  first_owners: { meridian: ['E1', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6'], quarter: ['NE', 'NW', 'SE', 'SW', ''], status: ['published', 'hidden'] },
  rms: { hidden: ['true', 'false'] },
};
const URL_COLS = ['url', 'source_url', 'intro_source_url'];
const kindOf = (f) => { const b = path.basename(f).toLowerCase(); return /first[-_]?owners/.test(b) ? 'first_owners' : ['rms', 'rm_town_links', 'rm_places', 'rm_maps'].find((k) => b === k + '.csv' || b.endsWith('-' + k + '.csv') || b.endsWith('_' + k + '.csv')); };

function check(files) {
  const problems = []; const bad = (f, n, m) => problems.push(`${path.basename(f)}${n ? ' row ' + n : ''}: ${m}`);
  const data = {};
  for (const f of files) {
    const k = kindOf(f); if (!k) { bad(f, 0, 'not a file I recognise (rename it to rms.csv, rm_town_links.csv, rm_places.csv, rm_maps.csv or *first-owners*.csv)'); continue; }
    const rows = parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
    if (!rows.length) { bad(f, 0, 'empty file'); continue; }
    const head = rows[0].map((h) => h.trim()), want = SPECS[k].cols.split(',');
    const missing = want.filter((c) => !head.includes(c)), extra = head.filter((c) => !want.includes(c));
    if (missing.length) bad(f, 1, 'missing columns: ' + missing.join(', '));
    if (extra.length) bad(f, 1, 'unexpected columns: ' + extra.join(', '));
    if (rows.length === 1) bad(f, 0, 'no data rows');
    const recs = rows.slice(1).map((r, i) => { const o = { _n: i + 2 }; head.forEach((h, j) => { o[h] = (r[j] ?? '').trim(); }); if (r.length !== head.length) bad(f, i + 2, `has ${r.length} columns, header has ${head.length} (an unquoted comma?)`); return o; });
    data[k] = { f, recs };
  }
  const rmSlugs = new Set((data.rms ? data.rms.recs : []).map((r) => r.slug));
  for (const [k, { f, recs }] of Object.entries(data)) {
    const seen = new Set();
    for (const r of recs) {
      for (const c of SPECS[k].req) if (!r[c]) bad(f, r._n, `${c} is empty`);
      for (const [c, ok] of Object.entries(ENUM[k] || {})) if (r[c] !== undefined && !ok.includes(r[c])) bad(f, r._n, `${c} "${r[c]}" must be one of: ${ok.filter(Boolean).join(', ')}`);
      for (const c of URL_COLS) if (r[c] && !/^https?:\/\/[^\s/.]+\.[^\s/]+/i.test(r[c])) bad(f, r._n, `${c} doesn't look like a web address: ${r[c].slice(0, 60)}`);
      if (r.external_id) { if (seen.has(r.external_id)) bad(f, r._n, `duplicate external_id ${r.external_id}`); seen.add(r.external_id); }
      if (k === 'rms' && r.slug && !/^[a-z0-9]+(-[a-z0-9]+)*-[a-z]{2}$/.test(r.slug)) bad(f, r._n, `slug "${r.slug}" should look like martin-122-sk`);
      if (k !== 'rms' && r.rm && rmSlugs.size && !rmSlugs.has(r.rm)) bad(f, r._n, `rm "${r.rm}" is not in rms.csv (fine only if it's already loaded)`);
      if (k === 'rms' && r.intro && !r.intro_source) bad(f, r._n, 'intro has no intro_source, so it will not show');
      if (k === 'rm_places' && r.town && !/^[a-z0-9-]+-[a-z]{2}$/.test(r.town)) bad(f, r._n, `town "${r.town}" is not a TownTales slug`);
      if (k === 'first_owners') {
        const sec = +r.section, tw = +r.township, rg = +r.range;
        if (!(Number.isInteger(sec) && sec >= 1 && sec <= 36)) bad(f, r._n, `section "${r.section}" must be 1 to 36`);
        if (!(Number.isInteger(tw) && tw > 0) || !(Number.isInteger(rg) && rg > 0)) bad(f, r._n, 'township and range must be whole numbers');
        if (r.quarter && r.part && !r.part.toUpperCase().includes(r.quarter)) bad(f, r._n, `part "${r.part}" doesn't mention quarter ${r.quarter}`);
      }
    }
  }
  return { problems, counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.recs.length])) };
}
module.exports = { check, parse };
if (require.main === module) {
  const args = process.argv.slice(2); if (!args.length) { console.error('Usage: node scripts/check-muse-csv.js <folder-or-files...>'); process.exit(2); }
  const files = args.flatMap((a) => fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter((x) => x.endsWith('.csv')).map((x) => path.join(a, x)) : [a]);
  const { problems, counts } = check(files);
  console.log('Rows found:', JSON.stringify(counts));
  if (problems.length) { console.log(problems.length + ' problem(s):\n- ' + problems.join('\n- ')); process.exit(1); }
  console.log('All clear. Safe to load.');
}
