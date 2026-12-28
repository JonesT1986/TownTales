#!/usr/bin/env python3
"""Checks a town-office CSV filled in by Muse and writes the SQL that loads the good rows.
Usage: python3 scripts/check-office-csv.py original.csv filled.csv BATCH out.sql
A problem holds a row back; a note is only for a person to look at."""
import csv, re, sys
from collections import Counter
from urllib.parse import urlparse
AREA = {'SK': '306 639 474', 'MB': '204 431 584', 'AB': '403 587 780 825 368', 'BC': '604 250 778 236 672 257',
  'ON': '416 647 437 905 289 365 742 519 226 548 382 705 249 683 613 343 753 807', 'QC': '514 438 263 450 579 354 418 581 367 819 873 468',
  'NB': '506 428', 'NS': '902 782', 'PE': '902 782', 'NL': '709 879', 'YT': '867', 'NT': '867', 'NU': '867'}
FREE = re.compile(r'@(gmail|hotmail|outlook|yahoo|live|icloud|sasktel|mymts|telus|shaw)\.', re.I)
SOCIAL = re.compile(r'(facebook|instagram|twitter|x|linkedin|yellowpages|canada411|yelp)\.(com|ca)$', re.I)
KEEP = ['batch', 'slug', 'town', 'prov']; FIELDS = ['office_name', 'website', 'phone', 'email', 'address', 'source_url']
host = lambda u: re.sub(r'^www\.', '', (urlparse(u).hostname or '').lower())
read = lambda f: list(csv.DictReader(open(f, encoding='utf-8-sig', newline='')))
def check(orig, rows):
    out = []; phones = Counter(re.sub(r'\D', '', r.get('phone') or '')[-10:] for r in rows)
    if [[o[k] for k in KEEP] for o in orig] != [[(r.get(k) or '').strip() for k in KEEP] for r in rows]: raise SystemExit('STOP: rows are missing, added, reordered, or a batch/slug/town/prov was changed.')
    for r in rows:
        v = {k: (r.get(k) or '').strip() for k in FIELDS}; p = []; n = []; f = (r.get('found') or '').strip().lower()
        if f not in ('yes', 'no'): p.append('found must be yes or no')
        if f == 'yes':
            if not v['office_name']: p.append('no office name')
            if not re.match(r'https?://\S+\.\S+$', v['source_url']): p.append('no source page')
            elif SOCIAL.search(host(v['source_url'])): p.append('source is a social or listing site')
            if v['website'] and not re.match(r'https?://\S+\.\S+$', v['website']): p.append('bad website')
            if not (v['website'] or v['phone'] or v['email']): p.append('no website, phone or email')
            if v['phone']:
                d = re.sub(r'\D', '', re.split(r'(?i)\s*(?:ext|x)\.?\s*\d', v['phone'])[0]); d = d[1:] if len(d) == 11 and d[0] == '1' else d
                if len(d) != 10: p.append('phone is not 10 digits')
                elif d[:3] not in AREA[r['prov']].split() and d[:3] not in ('800', '833', '844', '855', '866', '877', '888'): p.append('area code is not ' + r['prov'])
                elif phones[d] > 1: n.append('same phone as another row')
            if v['email']:
                if not re.match(r'^[^\s@<>"\']+@[^\s@<>"\']+\.[A-Za-z]{2,}$', v['email']): p.append('bad email')
                elif FREE.search(v['email']): n.append('email is not on the office\'s own domain')
                elif v['website'] and host(v['website']).split('.')[-2:] != v['email'].lower().split('@')[1].split('.')[-2:]: n.append('email domain differs from website')
        elif f == 'no' and any(v.values()): n.append('found = no but has details')
        out.append((r, v, f, p, n))
    return out
q = lambda s: "'" + s.replace("'", "''") + "'"
def sql(res):
    good = [(r['slug'], v) for r, v, f, p, _ in res if f == 'yes' and not p]
    vals = ',\n'.join('(' + ','.join(q(x) for x in [s] + [v[k] for k in FIELDS]) + ')' for s, v in good)
    # Only fills towns still marked not_found or queued, so a visitor's or admin's newer details are never overwritten.
    return good, f"""update towns t set contact_status='found', office_name=left(v.n,120), office_website=v.w, office_phone=v.p, office_email=v.e,
 office_address=left(v.a,250), office_source_url=v.s, contact_checked_at=now()
from (values
{vals}
) v(slug,n,w,p,e,a,s) where t.slug=v.slug and t.contact_status in ('not_found','queued') returning t.slug;\n""" if good else ''
if __name__ == '__main__':
    o, f, b, out = sys.argv[1:]; res = check([r for r in read(o) if r['batch'] == b], read(f))
    for r, v, fd, p, n in res:
        for x in p: print('HOLD', r['slug'], '-', x)
        for x in n: print('look', r['slug'], '-', x)
    good, s = sql(res); open(out, 'w').write(s); print(f"{len(res)} rows: {len(good)} ready, {sum(f == 'no' for _, _, f, _, _ in res)} not found, {sum(bool(p) for *_, p, _ in res)} held")
