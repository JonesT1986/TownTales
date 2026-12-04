// Tests the Muse CSV checker. Usage: node test/check-muse-csv.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { check, parse } = createRequire(import.meta.url)('../scripts/check-muse-csv.js');

assert.deepEqual(parse('a,b\n"x,1","y ""q"""\n'), [['a', 'b'], ['x,1', 'y "q"']]);
const dir = mkdtempSync(join(tmpdir(), 'csv-'));
const H = 'rm,township,range,meridian,section,quarter,part,grantee_name,grant_reference,grant_date,source_name,source_url,notes,sort,status,external_id';
const w = (rows) => { const f = join(dir, 'first-owners.csv'); writeFileSync(f, [H, ...rows].join('\n') + '\n'); return f; };
let r = check([w(['martin-122-sk,15,33,W1,2,NE,NE 2,Smith,,,LAC,https://example.org/x,,1,published,a'])]);
assert.deepEqual(r.problems, [], 'good row passes');
r = check([w(['martin-122-sk,15,33,W9,40,NE,NW 2,Smith,,,LAC,nope,,1,published,a', 'martin-122-sk,15,33,W1,2,,NE 2,Jones,,,LAC,,,2,published,a'])]);
const t = r.problems.join('\n');
for (const m of [/meridian "W9"/, /section "40"/, /doesn't mention quarter NE/, /source_url/, /duplicate external_id a/]) assert.match(t, m);
assert.match(check([join(dir, 'whatever.csv')].map((f) => { writeFileSync(f, 'a\n1\n'); return f; })).problems[0], /not a file I recognise/);
// The real Martin file must stay clean.
assert.deepEqual(check(['rm-data/martin-122-first-owners-load.csv']).problems, []);
console.log('check-muse-csv: ok');
