#!/usr/bin/env python3
"""TownTales automatic town book builder (Dec 12, 2026).

Builds any town's history book from what is on its TownTales page, with no AI and no hand work:
timeline entries become chapters (by era), plus sports, the Roll of Remembrance, a timeline at a glance,
sources, "About this edition" and notes pages. A family register is added when a family tree is given.

  python3 build_town.py delisle-sk                       # fetch from Supabase (needs SUPABASE_URL + SUPABASE_SERVICE_KEY)
  python3 build_town.py delisle-sk --data town.json      # build from a saved data file (no network)
  python3 build_town.py delisle-sk --family smith-family # add a family register for this tree
  python3 build_town.py delisle-sk --save-data town.json # fetch and save the data file only

Output in out/<slug>/r<revision>[-<family>]/:
  book-paperback.pdf (8.5x11), book-hardcover.pdf (8.25x11)
  preview/pNNN.jpg   low-res page images with "TOWNTALES PREVIEW" baked in; pages not in the sample are blurred
  manifest.json      pages, words, which pages are sample pages, chapter start pages, goal (64 pages)

Towns with a hand-written manuscript (book-source/<slug>/ms, e.g. wapella-sk) use that book's own build.py
for the PDF; this script only makes the preview pages for them.
Rules followed: book-source/BOOK-RULES.md (sources on every entry, memories labelled, living people masked,
even page count, body text 13 pt).
"""
import argparse, datetime, html, io, json, os, re, subprocess, sys, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BOOKS = os.path.dirname(HERE)
FONTS = os.environ.get("TT_FONTS", "/usr/share/fonts/truetype/google-fonts/ofl")
GOAL_PAGES = 64
FORMATS = {"paperback": (8.5, 11.0), "hardcover": (8.25, 11.0)}
PROV = {"SK": "Saskatchewan", "MB": "Manitoba", "AB": "Alberta", "BC": "British Columbia", "ON": "Ontario", "QC": "Quebec",
        "NB": "New Brunswick", "NS": "Nova Scotia", "PE": "Prince Edward Island", "NL": "Newfoundland and Labrador",
        "YT": "Yukon", "NT": "Northwest Territories", "NU": "Nunavut"}
ERAS = [(None, 1899, "Beginnings"), (1900, 1918, "Settling In"), (1919, 1945, "Hard Times and War"),
        (1946, 1969, "The Post-War Years"), (1970, 1999, "A Changing Town"), (2000, None, "Into a New Century")]


def esc(s):
    return html.escape(str(s or ""), quote=True)


# ------------------------------------------------------------------ data
def rest(path):
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/" + path
    key = os.environ["SUPABASE_SERVICE_KEY"]
    req = urllib.request.Request(url, headers={"apikey": key, "Authorization": "Bearer " + key, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


def rest_all(path, page=1000):
    out, start = [], 0
    while True:
        sep = "&" if "?" in path else "?"
        rows = rest(f"{path}{sep}limit={page}&offset={start}")
        out += rows
        if len(rows) < page:
            return out
        start += page


def fetch(slug, family=None):
    q = urllib.parse.quote
    one = lambda rows: rows[0] if rows else None
    d = {
        "town": one(rest(f"towns?slug=eq.{q(slug)}&select=slug,name,prov,est,line,intro,rm")),
        "goals": one(rest(f"town_goals?town=eq.{q(slug)}&select=main_street_url,main_street_credit")),
        "book": one(rest(f"town_books?slug=eq.{q(slug)}&select=revision,revision_note")),
        "timeline": rest_all(f"timeline?town=eq.{q(slug)}&select=year,label,title,body,cat,tier,cite,sort,item_ids&order=sort.asc,year.asc"),
        "items": rest_all(f"items?town=eq.{q(slug)}&status=eq.published&select=id,kind,title,body,year,date_label,image_url,source,source_url,contributor,origin"),
        "memorials": rest_all(f"memorials?town=eq.{q(slug)}&select=name,maiden_name,birth_date_label,death_date_label,cemetery_name,status"),
        "teams": rest_all(f"teams?town=eq.{q(slug)}&select=name,sport,league,years_label,championships,note,source"),
        "athletes": rest_all(f"athletes?town=eq.{q(slug)}&select=name,sport,level,connection,teams_label,years_label,achievements,note,source"),
    }
    if not d["town"]:
        sys.exit(f"No town called {slug}")
    d["memorials"] = [m for m in d["memorials"] if (m.get("status") or "published") not in ("hidden", "rejected")]
    if family:
        tree = one(rest(f"family_trees?slug=eq.{q(family)}&select=*"))
        if not tree:
            sys.exit(f"No family tree called {family}")
        d["family"] = {"tree": tree,
                       "people": rest_all(f"family_people?tree=eq.{tree['id']}&select=id,given,surname,maiden,born_label,born_year,born_place,died_label,died_year,died_place,living,bio,parent1,parent2,photo_url,sex"),
                       "unions": rest_all(f"family_unions?tree=eq.{tree['id']}&select=a,b,label")}
    return d


# ------------------------------------------------------------------ manuscript
def chapters(timeline):
    eras = [[lo, hi, title, []] for lo, hi, title in ERAS]
    undated = []
    for e in timeline:
        y = e.get("year")
        if not y:
            undated.append(e)
            continue
        for era in eras:
            if (era[0] is None or y >= era[0]) and (era[1] is None or y <= era[1]):
                era[3].append(e)
                break
    eras = [e for e in eras if e[3]]
    # fold eras with only one or two entries into the next (or previous) one, so no chapter is a single paragraph
    i = 0
    while len(eras) > 1 and i < len(eras):
        if len(eras[i][3]) < 3:
            j = i + 1 if i + 1 < len(eras) else i - 1
            a, b = sorted((i, j))
            merged = [eras[a][0], eras[b][1], eras[a][2] if len(eras[a][3]) >= len(eras[b][3]) else eras[b][2], eras[a][3] + eras[b][3]]
            eras[a:b + 1] = [merged]
            i = 0
            continue
        i += 1
    out = []
    for lo, hi, title, es in eras:
        ys = [e["year"] for e in es]
        out.append((title, f"{min(ys)} – {max(ys)}" if min(ys) != max(ys) else str(min(ys)), es))
    if undated:
        out.append(("More Stories", "", undated))
    return out


def source_of(e, items):
    srcs = []
    for iid in e.get("item_ids") or []:
        it = items.get(iid)
        if it and (it.get("source") or it.get("contributor")):
            srcs.append(it.get("source") or ("Shared by " + it["contributor"]))
    if e.get("cite"):
        srcs.append(e["cite"])
    return list(dict.fromkeys(s.strip() for s in srcs if s and s.strip()))


def figure_for(e, items, used):
    for iid in e.get("item_ids") or []:
        it = items.get(iid)
        if it and it.get("image_url") and iid not in used:
            used.add(iid)
            credit = it.get("source") or ("Shared by " + it["contributor"] if it.get("contributor") else "")
            return (f"<figure class='fig half'><img src='{esc(it['image_url'])}' alt=''>"
                    f"<figcaption>{esc(it.get('title'))}<span class='credit'>{esc(credit)}</span></figcaption></figure>")
    return ""


def entry_html(e, items, used):
    when = e.get("label") or (str(e["year"]) if e.get("year") else "")
    mem = (e.get("tier") == "memory")
    src = source_of(e, items)
    body = "".join(f"<p>{esc(p.strip())}</p>" for p in re.split(r"\n\s*\n", e.get("body") or "") if p.strip())
    return (f"<div class='entry'><p class='en-when'>{esc(when)}{' · Remembered by residents' if mem else ''}</p>"
            f"<h3>{esc(e.get('title'))}</h3>{figure_for(e, items, used)}{body}"
            + (f"<p class='en-src'>Source: {esc('; '.join(src))}</p>" if src else "") + "</div>")


def sports_html(teams, athletes, name):
    if not teams and not athletes:
        return ""
    out = [f"<section class='chapter' id='sports'><p class='ch-no'>Sports</p><h2 class='ch-title' data-toc='Sports in {esc(name)}'>Sports in {esc(name)}</h2>"]
    if teams:
        out.append("<h3>Teams</h3>")
        for t in teams:
            ch = t.get("championships") or []
            out.append(f"<div class='entry'><p><b>{esc(t['name'])}</b>" + (f" — {esc(t.get('sport'))}" if t.get("sport") else "")
                       + (f", {esc(t['league'])}" if t.get("league") else "") + (f" ({esc(t['years_label'])})" if t.get("years_label") else "") + "</p>"
                       + ("<ul class='ch'>" + "".join(f"<li>{esc(c)}</li>" for c in ch) + "</ul>" if ch else "")
                       + (f"<p>{esc(t['note'])}</p>" if t.get("note") else "")
                       + (f"<p class='en-src'>Source: {esc(t['source'])}</p>" if t.get("source") else "") + "</div>")
    if athletes:
        out.append("<h3>Hometown athletes</h3>")
        for a in athletes:
            ach = a.get("achievements") or []
            out.append(f"<div class='entry'><p><b>{esc(a['name'])}</b>" + (f" — {esc(a.get('sport'))}" if a.get("sport") else "")
                       + (f", {esc(a['level'])}" if a.get("level") else "") + (f" ({esc(a['years_label'])})" if a.get("years_label") else "") + "</p>"
                       + (f"<p>{esc(a['connection'])}</p>" if a.get("connection") else "")
                       + ("<ul class='ch'>" + "".join(f"<li>{esc(c)}</li>" for c in ach) + "</ul>" if ach else "")
                       + (f"<p>{esc(a['note'])}</p>" if a.get("note") else "")
                       + (f"<p class='en-src'>Source: {esc(a['source'])}</p>" if a.get("source") else "") + "</div>")
    return "".join(out) + "</section>"


def surname_key(n):
    parts = [p for p in re.sub(r"\(.*?\)", "", n or "").split() if p not in ("Jr.", "Sr.", "Rev.", "Mrs.", "Mr.", "Dr.")]
    return ((parts[-1] if parts else "").lower(), (n or "").lower())


def roll_html(memorials, name):
    if not memorials:
        return ""
    groups = {}
    for m in memorials:
        groups.setdefault(m.get("cemetery_name") or "Other burials", []).append(m)
    parts = []
    for cem in sorted(groups, key=lambda c: -len(groups[c])):
        items, letter = [], None
        for m in sorted(groups[cem], key=lambda m: surname_key(m["name"])):
            parts_ = (m["name"] or "").split()
            L = surname_key(m["name"])[0][:1].upper()
            if L and L != letter:
                letter = L
                items.append(f"<li class='rl-letter'>{esc(L)}</li>")
            nm = f"<b>{esc(parts_[-1])}</b>, {esc(' '.join(parts_[:-1]))}" if len(parts_) > 1 else f"<b>{esc(m['name'])}</b>"
            if m.get("maiden_name"):
                nm += f" <span class='nee'>(née {esc(m['maiden_name'])})</span>"
            b, d = m.get("birth_date_label") or "", m.get("death_date_label") or ""
            dt = f"{esc(b)} – {esc(d)}" if b and d else (f"d. {esc(d)}" if d else (f"b. {esc(b)}" if b else "<i>no dates recorded</i>"))
            items.append(f"<li>{nm}<span class='rl-d'>{dt}</span></li>")
        parts.append(f"<h3 class='rl-cem'>{esc(cem)} <span>({len(groups[cem]):,} names)</span></h3><ul class='roll'>{''.join(items)}</ul>")
    return (f"<section class='roll-sec' id='roll'><h2 class='fm-h' data-toc='Roll of Remembrance'>Roll of Remembrance</h2>"
            f"<p class='bm-intro'>{len(memorials):,} people recorded in the cemeteries of {esc(name)}, listed by surname. "
            f"Dates are as the cemetery records give them.</p>{''.join(parts)}</section>")


def tree_pages(tree, people, unions):
    """Page drawings from towntales-tree.js (needs node). Living people print by first name only."""
    script = os.path.join(os.path.dirname(BOOKS), "towntales-tree.js")
    data = json.dumps({"title": tree.get("title"), "root": tree.get("root"), "people": people, "unions": unions})
    run = subprocess.run(["node", script], input=data, capture_output=True, text=True, check=True)
    return json.loads(run.stdout)


def tree_svg(people, gen, spouses, nm_plain, life):
    """Family tree chart: one row per generation, couples side by side, lines from each couple to their children."""
    by = {p["id"]: p for p in people}
    rows = {}
    placed = set()
    W, BH, GAP = 690, 58, 120
    order = {}
    for n in sorted(set(gen.values())):
        cand = [p for p in people if gen[p["id"]] == n]
        # children sorted under their parents; people who married in sit beside their spouse
        def key(p):
            ps = [order.get(x, 0) for x in (p.get("parent1"), p.get("parent2")) if x in order]
            return (sum(ps) / len(ps) if ps else 0, p.get("born_year") or 9999)
        row = []
        for p in sorted([p for p in cand if any(x in by for x in (p.get("parent1"), p.get("parent2"))) or not spouses.get(p["id"])], key=key):
            if p["id"] in placed:
                continue
            row.append(p); placed.add(p["id"])
            for sid, _ in spouses.get(p["id"], []):
                sp = by.get(sid)
                if sp and sid not in placed and gen.get(sid) == n:
                    row.append(sp); placed.add(sid)
        for p in cand:  # anyone left (couples with no parents listed)
            if p["id"] not in placed:
                row.append(p); placed.add(p["id"])
        rows[n] = row
        k = len(row)
        for i, p in enumerate(row):
            order[p["id"]] = (i + 0.5) * W / k
    maxk = max(len(r) for r in rows.values())
    bw = min(150, W / maxk - 12)
    y = {n: 10 + (n - 1) * (BH + GAP) for n in rows}
    H = 20 + len(rows) * (BH + GAP) - GAP
    out = [f"<svg class='tree' viewBox='0 0 {W} {H}' xmlns='http://www.w3.org/2000/svg'>"]
    drawn = set()
    for n, row in rows.items():
        for p in row:
            par = tuple(x for x in (p.get("parent1"), p.get("parent2")) if x in order)
            if not par:
                continue
            px = sum(order[x] for x in par) / len(par)
            py = y[gen[par[0]]] + BH
            cx, cy = order[p["id"]], y[n]
            mid = py + GAP / 2
            if par not in drawn:
                out.append(f"<line x1='{px}' y1='{py}' x2='{px}' y2='{mid}' stroke='#555' stroke-width='1.2'/>")
                drawn.add(par)
            out.append(f"<polyline points='{px},{mid} {cx},{mid} {cx},{cy}' fill='none' stroke='#555' stroke-width='1.2'/>")
    for n, row in rows.items():
        for i, p in enumerate(row):
            x = order[p["id"]] - bw / 2
            for sid, _ in spouses.get(p["id"], []):
                if i + 1 < len(row) and row[i + 1]["id"] == sid:
                    out.append(f"<line x1='{x + bw}' y1='{y[n] + BH / 2}' x2='{order[sid] - bw / 2}' y2='{y[n] + BH / 2}' stroke='#6b2a1a' stroke-width='2'/>")
            fill = "#f1ece2" if not p.get("living") else "#e8e8e8"
            out.append(f"<rect x='{x}' y='{y[n]}' width='{bw}' height='{BH}' rx='5' fill='{fill}' stroke='#333' stroke-width='1'/>")
            name = nm_plain(p)
            fs = 12 if len(name) < 20 else 10
            out.append(f"<text x='{order[p['id']]}' y='{y[n] + 24}' text-anchor='middle' font-family='Crimson Text' font-weight='bold' font-size='{fs}'>{esc(name)}</text>")
            out.append(f"<text x='{order[p['id']]}' y='{y[n] + 42}' text-anchor='middle' font-family='Crimson Text' font-size='10.5' fill='#444'>{esc(life(p))}</text>")
    out.append("</svg>")
    return "".join(out)


def family_html(fam, allow_living=False):
    if not fam:
        return ""
    tree, people = fam["tree"], fam["people"]
    by = {p["id"]: p for p in people}
    spouses = {}
    for u in fam.get("unions") or []:
        spouses.setdefault(u["a"], []).append((u["b"], u.get("label")))
        spouses.setdefault(u["b"], []).append((u["a"], u.get("label")))

    def masked(p):
        return p.get("living") and not allow_living

    def nm(p):
        if masked(p):
            return esc(p.get("given") or "Living") + " (living)"
        s = f"{esc(p.get('given'))} {esc(p.get('surname'))}".strip()
        return s + (f" (née {esc(p['maiden'])})" if p.get("maiden") else "")

    # generation = longest chain of known parents above
    gen = {}

    def g(pid, seen=()):
        if pid in gen:
            return gen[pid]
        p = by.get(pid)
        ps = [x for x in (p.get("parent1"), p.get("parent2")) if x in by and x not in seen] if p else []
        gen[pid] = 1 + max((g(x, seen + (pid,)) for x in ps), default=0)
        return gen[pid]
    for p in people:
        g(p["id"])
    for p in people:  # married into the family with no parents listed: same generation as their spouse
        if not any(x in by for x in (p.get("parent1"), p.get("parent2"))) and spouses.get(p["id"]):
            gen[p["id"]] = max(gen.get(x, 1) for x, _ in spouses[p["id"]])
    out = [f"<section class='chapter fam' id='family'><p class='ch-no'>Families</p><h2 class='ch-title' data-toc='{esc(tree.get('title') or 'Family Register')}'>"
           f"{esc(tree.get('title') or (tree.get('surname') or '') + ' Family')}</h2>"]
    if tree.get("intro"):
        out.append(f"<p class='lead'>{esc(tree['intro'])}</p>")

    def nm_plain(p):
        if masked(p):
            return (p.get("given") or "Living") + " (living)"
        return f"{p.get('given') or ''} {p.get('surname') or ''}".strip() + (f" (née {p['maiden']})" if p.get("maiden") else "")

    def life(p):
        if masked(p):
            return ""
        return " – ".join(x for x in (p.get("born_label") or "", p.get("died_label") or "") if x)
    from heritage_tree import heritage_tree_svg
    # Trees made with the picture builder print the same way they look on the site, split across pages when big.
    drawn = tree_pages(tree, people, fam.get("unions") or []) if tree.get("root") else []
    out.extend(f"<div class='tree-page'>{svg}</div>" for svg in drawn)
    fancy = "" if drawn else heritage_tree_svg(people, fam.get("unions") or [], (tree.get("title") or "Family Tree").replace(" (Sample)", ""),
                              fam.get("subtitle") or "", allow_living, int(fam.get("blank_plates") or 0))
    if not drawn:
        out.append(f"<div class='tree-page'>{fancy or tree_svg(people, gen, spouses, nm_plain, life)}"
               "<p class='small'>Grey name plates are living family members, shown by first name only."
               + (" Dashed plates at the top are left blank for the next generation: write in a name and draw the branch." if fam.get("blank_plates") else "")
               + (" <b>Extra blank spaces are available when you order.</b>" if fam.get("blank_plates") else "") + "</p></div>")
    for h in fam.get("histories") or []:
        out.append(f"<div class='fam-story'><h3>{esc(h.get('title'))}</h3>"
                   + (f"<figure class='fig half'><div class='ph'><span>Family photograph<br>{esc(h['photo'])}</span></div><figcaption>{esc(h.get('caption') or '')}</figcaption></figure>" if h.get("photo") else "")
                   + "".join(f"<p>{esc(x.strip())}</p>" for x in re.split(r"\n\s*\n", h.get("body") or "") if x.strip())
                   + (f"<p class='en-src'>Shared by {esc(h['by'])}</p>" if h.get("by") else "") + "</div>")
    out.append("<h3 class='reg-h'>Family Register</h3>")
    for n in sorted(set(gen.values())):
        out.append(f"<h4 class='gen-h'>Generation {n}</h4>")
        for p in sorted([p for p in people if gen[p["id"]] == n], key=lambda p: (p.get("born_year") or 9999, p.get("given") or "")):
            bits = []
            if not masked(p):
                life = " – ".join(x for x in (p.get("born_label") or "", p.get("died_label") or "") if x)
                if life:
                    bits.append(esc(life))
                if p.get("born_place"):
                    bits.append("born " + esc(p["born_place"]))
                if p.get("died_place"):
                    bits.append("died " + esc(p["died_place"]))
            par = [nm(by[x]) for x in (p.get("parent1"), p.get("parent2")) if x in by]
            sp = [nm(by[x]) + (f" ({esc(l)})" if l and not masked(p) else "") for x, l in spouses.get(p["id"], []) if x in by]
            kids = [nm(c) for c in people if p["id"] in (c.get("parent1"), c.get("parent2"))]
            out.append(f"<div class='fam-p'><p><b>{nm(p)}</b>" + (f" · {'; '.join(bits)}" if bits else "") + "</p>"
                       + (f"<p class='small'>Parents: {', '.join(par)}</p>" if par else "")
                       + (f"<p class='small'>Married: {', '.join(sp)}</p>" if sp else "")
                       + (f"<p class='small'>Children: {', '.join(kids)}</p>" if kids else "")
                       + (f"<p>{esc(p['bio'])}</p>" if p.get("bio") and not masked(p) else "") + "</div>")
        for _ in range(int(fam.get("blank_register") or 0)):
            out.append("<div class='fam-p blank-line'><p>Name <span class='bl w60'></span></p><p class='small'>Born <span class='bl w25'></span> Died <span class='bl w25'></span></p><p class='small'>Parents / married <span class='bl w60'></span></p></div>")
    out.append(f"<p class='small'>Family register from the TownTales family tree “{esc(tree.get('title'))}”"
               + (f", built by {esc(tree['owner_name'])}" if tree.get("owner_name") else "") + ". Living people are shown by first name only.</p>")
    if fam.get("blank_memorial_lines"):
        rows = "".join("<tr><td></td><td></td><td></td><td></td></tr>" for _ in range(int(fam["blank_memorial_lines"])))
        out.append("<div class='mem-page'><h3 class='reg-h'>Remembered by Our Family</h3>"
                   "<p class='small'>For family members who have passed and are not yet in this book. Write them in here.</p>"
                   f"<table class='mem-tbl'><thead><tr><th>Name</th><th>Born</th><th>Died</th><th>Remembered by</th></tr></thead><tbody>{rows}</tbody></table>"
                   + (f"<p class='blank-note'>{esc(fam['blank_note'])}</p>" if fam.get("blank_note") else "") + "</div>")
    out.append("</section>")
    return "".join(out)


def manuscript(d, kind, family_allow_living=False):
    t = d["town"]
    name, prov = t["name"], PROV.get((t.get("prov") or "").upper(), t.get("prov") or "")
    rev = (d.get("book") or {}).get("revision") or 1
    items = {i["id"]: i for i in d.get("items") or []}
    used = set()
    chs = chapters(d.get("timeline") or [])
    written = d.get("written")  # approved written chapters (AI draft approved in #admin), used instead of timeline entries
    today = datetime.date.today().strftime("%B %-d, %Y")
    toc_rows = []
    body = []
    if written:
        chs = [(c["title"], c.get("span") or "", c["paras"]) for c in written]
    for n, (title, span, es) in enumerate(chs, 1):
        cid = f"ch{n}"
        if written:
            paras = "".join(f"<p>{esc(p['text'])}</p>" + (f"<p class='en-src'>Source: {esc(p['src'])}</p>" if p.get("src") else "") for p in es)
            toc_rows.append(f"<li><a href='#{cid}'></a></li>")
            body.append(f"<section class='chapter written' id='{cid}'><p class='ch-no'>Chapter {n}</p><h2 class='ch-title' data-toc='{esc(title)}'>{esc(title)}</h2>"
                        + (f"<p class='ch-span'>{esc(span)}</p>" if span else "") + paras + "</section>")
            continue
        toc_rows.append(f"<li><a href='#{cid}'></a></li>")
        body.append(f"<section class='chapter' id='{cid}'><p class='ch-no'>Chapter {n}</p><h2 class='ch-title' data-toc='{esc(title)}'>{esc(title)}</h2>"
                    + (f"<p class='ch-span'>{esc(span)}</p>" if span else "") + "".join(entry_html(e, items, used) for e in es) + "</section>")
    sports = sports_html(d.get("teams") or [], d.get("athletes") or [], name)
    if sports:
        toc_rows.append("<li><a href='#sports'></a></li>")
    fam = family_html(d.get("family"), family_allow_living)
    if fam:
        toc_rows.append("<li class='toc-part'>Families</li><li><a href='#family'></a></li>")
    roll = roll_html(d.get("memorials") or [], name)
    back = []
    if roll:
        toc_rows.append("<li class='toc-part'>Back of the book</li><li><a href='#roll'></a></li>")
    glance = "".join(f"<li><span class='gl-d'>{esc(e.get('label') or e.get('year') or '')}</span><span>{esc(e.get('title'))}</span></li>"
                     for e in d.get("timeline") or [])
    if glance:
        toc_rows.append(("" if roll else "<li class='toc-part'>Back of the book</li>") + "<li><a href='#glance'></a></li>")
        back.append(f"<section class='backmatter' id='glance'><h2 class='fm-h' data-toc='{esc(name)} at a Glance'>{esc(name)} at a Glance</h2><ol class='glance'>{glance}</ol></section>")
    srcs = {}
    for i in d.get("items") or []:
        if i.get("source"):
            srcs.setdefault(i["source"].strip(), i.get("source_url") or "")
    for x in (d.get("teams") or []) + (d.get("athletes") or []):
        if x.get("source"):
            srcs.setdefault(x["source"].strip(), "")
    if srcs:
        toc_rows.append("<li><a href='#sources'></a></li>")
        back.append("<section class='backmatter' id='sources'><h2 class='fm-h' data-toc='Sources'>Sources</h2><p class='bm-intro'>Everything in this book comes from the "
                    f"{esc(name)} page on TownTales.ca and the sources below. Corrections are welcome at towntales.ca.</p><ul class='src'>"
                    + "".join(f"<li>{esc(s)}" + (f"<br><span class='small'>{esc(u)}</span>" if u else "") + "</li>" for s, u in sorted(srcs.items())) + "</ul></section>")
    toc_rows.append("<li><a href='#about'></a></li>")
    back.append(f"<section class='backmatter' id='about'><h2 class='fm-h' data-toc='About TownTales'>About TownTales</h2>"
                f"<p>TownTales.ca keeps the history of small Canadian towns in one place: the stories, photos, clippings and records that families and "
                f"museums share, and the research behind each town's timeline. Every town's book grows as more history is added to its page.</p>"
                f"<h3>About this edition</h3><p>Revision {rev}, {today}. {esc((d.get('book') or {}).get('revision_note') or '')}</p>"
                f"<p>To add a photo, a story or a correction for the next edition, visit towntales.ca/{esc(t['slug'])}.</p></section>")
    notes = "<section class='notes-page' id='notes'><h2 class='fm-h'>Family Notes</h2><div class='lines'></div></section><section class='notes-page'><div class='lines tall'></div></section>"
    kick = f"A TownTales History" + (f" · {esc(prov)}" if prov else "")
    front = (f"<section class='half-title'><p class='ht'>{esc(name)}</p></section>"
             f"<section class='title-page'><p class='tp-kicker'>{kick}</p><p class='tp-title'>{esc(name)}</p>"
             + (f"<p class='tp-sub'>{esc(t['line'])}</p>" if t.get("line") else "")
             + f"<div class='tp-rule'></div><p class='tp-pub'>TownTales<br><span>towntales.ca</span></p></section>"
             f"<section class='copyright'><p>{esc(name)}: A TownTales History</p><p>Revision {rev} · {today}</p>"
             f"<p class='cp-small'>Compiled by TownTales from the {esc(name)} page on TownTales.ca. Text and pictures shared by residents remain theirs; "
             f"each entry names its source. Printed in Canada.</p></section>"
             f"<section class='contents'><h2 class='fm-h'>Contents</h2><ol class='toc'>{''.join(toc_rows)}</ol></section>")
    if t.get("intro"):
        front += f"<section class='foreword'><h2 class='fm-h' data-toc='Introduction'>Introduction</h2><p class='lead'>{esc(t['intro'])}</p></section>"
    doc = front + "".join(body) + sports + fam + roll + "".join(back) + notes
    return doc, name


def fill_toc(body):
    titles = dict(re.findall(r"id='([^']+)'[^>]*>(?:(?!<section).)*?data-toc='([^']+)'", body, flags=re.S))
    nums = dict(re.findall(r"<section class='chapter' id='(ch\d+)'><p class='ch-no'>Chapter (\d+)</p>", body))

    def rep(m):
        i = m.group(1)
        return f"<a href='#{i}'><span class='toc-n'>{esc(nums.get(i, ''))}</span><span class='toc-t'>{titles.get(i, i)}</span></a>"
    return re.sub(r"<a href='#([^']+)'></a>", rep, body)


def css(w, h, name):
    with open(os.path.join(HERE, "book.css"), encoding="utf-8") as f:
        c = f.read()
    return c.replace("{F}", FONTS).replace("{W}", str(w)).replace("{H}", str(h)).replace("{TOWN}", name.upper().replace('"', ""))


def render(d, kind, out_pdf, family_allow_living=False):
    from weasyprint import HTML, CSS
    w, h = FORMATS[kind]
    body, name = manuscript(d, kind, family_allow_living)
    body = fill_toc(body)
    doc = f"<!doctype html><html lang='en'><head><meta charset='utf-8'><title>{esc(name)}: A TownTales History</title></head><body>{body}</body></html>"
    st = [CSS(string=css(w, h, name))]
    r = HTML(string=doc, base_url=HERE).render(stylesheets=st)
    if len(r.pages) % 2:  # printers want an even page count
        doc = doc.replace("</body>", "<section class='blank' style='break-before: page'></section></body>")
        r = HTML(string=doc, base_url=HERE).render(stylesheets=st)
    r.write_pdf(out_pdf)
    starts = {}

    def walk(tree):
        for label, dest, kids, *_ in tree:
            starts.setdefault(re.sub(r"\s+", " ", label).strip(), dest[0])
            walk(kids)
    walk(r.make_bookmark_tree())
    words = len(re.sub(r"<[^>]+>", " ", body).split())
    return len(r.pages), starts, words


# ------------------------------------------------------------------ preview pages
def preview(pdf, outdir, starts, family, cover_title, cover_url=None, dpi=80):
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    os.makedirs(outdir, exist_ok=True)
    for f in os.listdir(outdir):
        os.remove(os.path.join(outdir, f))
    subprocess.run(["pdftoppm", "-r", str(dpi), "-jpeg", "-jpegopt", "quality=70", pdf, os.path.join(outdir, "raw")], check=True)
    raws = sorted(f for f in os.listdir(outdir) if f.startswith("raw"))
    n = len(raws)
    # sample pages: title, contents, first chapter (2 pages), the first page of the next chapters, the family section, first roll page
    chapter_pages = sorted(p for lab, p in starts.items() if lab not in ("Contents",))
    show = {1, 3}
    cont = starts.get("Contents")
    if cont is not None:
        show |= {cont, cont + 1}
    if chapter_pages:
        first = chapter_pages[0]
        show |= {first, first + 1, first + 2}
    for p in chapter_pages[1:]:
        if len(show) >= 10:
            break
        show.add(p)
    fam_pages = set()
    if family:
        fam_start = next((p for lab, p in starts.items() if lab.lower().startswith(family.lower()[:12])), None)
        if fam_start is not None:
            nxt = min([p for p in chapter_pages if p > fam_start] + [n])
            fam_pages = set(range(fam_start, nxt))
    show |= fam_pages
    show = {p for p in show if 0 <= p < n}
    try:
        font = ImageFont.truetype(os.path.join(FONTS, "anton", "Anton-Regular.ttf"), 34)
        small = ImageFont.truetype(os.path.join(FONTS, "anton", "Anton-Regular.ttf"), 14)
    except OSError:
        font = small = ImageFont.load_default()
    pages = []
    for i, f in enumerate(raws):
        im = Image.open(os.path.join(outdir, f)).convert("RGB")
        if i in show:
            mark = Image.new("RGBA", (im.width * 2, im.height * 2), (0, 0, 0, 0))
            dr = ImageDraw.Draw(mark)
            for y in range(0, mark.height, 150):
                dr.text(((y // 150) % 2 * 160, y), "TOWNTALES PREVIEW     " * 6, font=font, fill=(150, 30, 30, 46))
            mark = mark.rotate(32, resample=Image.BICUBIC)
            mark = mark.crop(((mark.width - im.width) // 2, (mark.height - im.height) // 2, (mark.width + im.width) // 2, (mark.height + im.height) // 2))
            im = Image.alpha_composite(im.convert("RGBA"), mark).convert("RGB")
            ImageDraw.Draw(im).text((12, im.height - 22), "Preview only · towntales.ca", font=small, fill=(150, 30, 30))
        else:
            im = im.resize((im.width // 8, im.height // 8)).filter(ImageFilter.GaussianBlur(2)).resize((im.width, im.height))
        name = f"p{i + 1:03d}.jpg"
        im.save(os.path.join(outdir, name), quality=68)
        os.remove(os.path.join(outdir, f))
        pages.append({"file": name, "sample": i in show, "family": i in fam_pages})
    # front cover: Main Street photo where the town has one (Book Rules), otherwise a plain TownTales cover
    cover = Image.new("RGB", (pages and Image.open(os.path.join(outdir, pages[0]["file"])).size or (680, 880)), (34, 52, 44))
    if cover_url:
        try:
            with urllib.request.urlopen(cover_url, timeout=30) as r:
                ph = Image.open(io.BytesIO(r.read())).convert("L").convert("RGB")
            ph = ph.resize((cover.width, int(ph.height * cover.width / ph.width)))
            cover.paste(ph, (0, int(cover.height * 0.38)))
        except Exception as e:
            print("cover photo not used:", e)
    dr = ImageDraw.Draw(cover)
    try:
        big = ImageFont.truetype(os.path.join(FONTS, "anton", "Anton-Regular.ttf"), 64)
    except OSError:
        big = font
    dr.text((cover.width // 2, int(cover.height * 0.14)), cover_title.upper(), font=big, fill=(244, 236, 220), anchor="mm")
    dr.text((cover.width // 2, int(cover.height * 0.24)), "A TOWNTALES HISTORY", font=small, fill=(244, 236, 220), anchor="mm")
    if not cover_url:
        dr.text((cover.width // 2, int(cover.height * 0.62)), "Your town's Main Street photo goes here", font=small, fill=(200, 190, 170), anchor="mm")
    cover.save(os.path.join(outdir, "cover.jpg"), quality=72)
    return pages


def outline_starts(pdf):
    """Chapter start pages (0-based) from a PDF's bookmarks, for hand-built books: the top bookmark level
    that has more than one entry (chapters, not their sub-headings)."""
    from pypdf import PdfReader
    r = PdfReader(pdf)
    level = r.outline
    while True:
        top = [it for it in level if not isinstance(it, list)]
        kids = next((it for it in level if isinstance(it, list)), None)
        if len(top) > 1 or kids is None:
            break
        level = kids
    out = {}
    for it in level:
        if not isinstance(it, list):
            t = re.sub(r"\s+", " ", it.title).strip()
            out.setdefault(t.title() if t.isupper() else t, r.get_destination_page_number(it))
    return out


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--data")
    ap.add_argument("--save-data")
    ap.add_argument("--family", help="family tree slug to add as a Families section")
    ap.add_argument("--allow-living", action="store_true", help="buyer confirmed permission to print living people")
    ap.add_argument("--out", default=os.path.join(HERE, "out"))
    ap.add_argument("--formats", default="paperback,hardcover")
    a = ap.parse_args()
    d = json.load(open(a.data)) if a.data else fetch(a.slug, a.family)
    if a.save_data:
        json.dump(d, open(a.save_data, "w"), indent=1)
        print("saved", a.save_data)
        return
    rev = (d.get("book") or {}).get("revision") or 1
    tag = f"r{rev}" + (f"-{a.family}" if a.family else "")
    out = os.path.join(a.out, a.slug, tag)
    os.makedirs(out, exist_ok=True)
    hand = os.path.join(BOOKS, a.slug, "build.py")
    pdfs, pages, starts, words = {}, 0, {}, 0
    for kind in a.formats.split(","):
        pdf = os.path.join(out, f"book-{kind}.pdf")
        if os.path.exists(hand):
            # hand-written book (Wapella): use its own build, copy the result
            src, pages = __import__("importlib.util").util.spec_from_file_location("hb", hand), 0
            mod = __import__("importlib.util").util.module_from_spec(src)
            src.loader.exec_module(mod)
            os.makedirs(os.path.join(BOOKS, a.slug, "build"), exist_ok=True)
            extra = family_html(d.get("family"), a.allow_living) if d.get("family") else ""
            toc = '<li class="toc-part">Families</li><li><a href="#family"></a></li>' if extra else ""
            fam_css = open(os.path.join(HERE, "book.css"), encoding="utf-8").read().split("/* families */")[-1] if extra else ""
            fm = d.get("family") or {}
            built, pages = mod.build(kind, extra, toc, fam_css, f"showcase-{kind}.pdf" if extra else None,
                                     int(fm.get("blank_roll") or 0), fm.get("blank_note") or "")
            starts = starts or outline_starts(built)
            os.replace(built, pdf) if os.path.dirname(built) != out else None
        else:
            pages, starts, words = render(d, kind, pdf, a.allow_living)
        pdfs[kind] = os.path.basename(pdf)
        print(f"{kind}: {pages} pages -> {pdf}")
    fam_title = (d.get("family") or {}).get("tree", {}).get("title") if d.get("family") else None
    pv = preview(os.path.join(out, pdfs.get("paperback") or list(pdfs.values())[0]), os.path.join(out, "preview"), starts, fam_title,
                 d["town"]["name"], (d.get("goals") or {}).get("main_street_url"))
    man = {"slug": a.slug, "town": d["town"]["name"], "revision": rev, "family": a.family, "built_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "pages": pages, "words": words, "goal_pages": GOAL_PAGES, "meets_goal": pages >= GOAL_PAGES, "pdfs": pdfs,
           "has_main_street": bool((d.get("goals") or {}).get("main_street_url")), "chapters": starts,
           "cover": "cover.jpg", "preview": pv, "sample_pages": [p["file"] for p in pv if p["sample"]]}
    json.dump(man, open(os.path.join(out, "manifest.json"), "w"), indent=1)
    print(f"{d['town']['name']}: {pages} pages ({words:,} words), goal {GOAL_PAGES}: {'met' if pages >= GOAL_PAGES else 'not yet'}; "
          f"{len(man['sample_pages'])} sample pages; main street photo: {'yes' if man['has_main_street'] else 'NO'}")


if __name__ == "__main__":
    main()
