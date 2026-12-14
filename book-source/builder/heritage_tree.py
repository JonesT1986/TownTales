"""Heritage family tree drawing for printed town books (Dec 12, 2026).

Draws a real-looking tree: the founding couple at the roots, a trunk, and each later generation on branches
above, every person (with their spouse) on a name plate. Living people show by first name only, no dates.
Returns one SVG string sized for a full 8.5x11 page.
"""
import html
import math
import random


def esc(s):
    return html.escape(str(s or ""), quote=True)


BARK, BARK2, LEAF, LEAF2, PLATE, INK, MUTED = "#5b3f28", "#7a5a3c", "#6f8f4e", "#9bb36f", "#fbf6ea", "#2b2118", "#7d6f60"


def heritage_tree_svg(people, unions, title, subtitle="", allow_living=False, blanks=0):
    by = {p["id"]: p for p in people}
    spouse = {}
    for u in unions or []:
        spouse.setdefault(u["a"], []).append(u["b"])
        spouse.setdefault(u["b"], []).append(u["a"])

    def kids_of(pid):
        sp = set(spouse.get(pid, []))
        return sorted([c for c in people if pid in (c.get("parent1"), c.get("parent2"))],
                      key=lambda c: c.get("born_year") or 9999)

    # blood line: people with parents in the tree, plus the founder (no parents, but has children)
    has_par = lambda p: any(x in by for x in (p.get("parent1"), p.get("parent2")))
    # founders: no parents in the tree, have children, and did not marry into the family (their spouse has no parents either)
    founders = [p for p in people if not has_par(p) and kids_of(p["id"])
                and not any(has_par(by[s]) for s in spouse.get(p["id"], []) if s in by)]
    # keep one founder per couple (the other shows as spouse)
    root, seen = [], set()
    for f in founders:
        if f["id"] in seen:
            continue
        root.append(f)
        seen.add(f["id"])
        seen.update(spouse.get(f["id"], []))
    if not root:
        return ""

    # generations of blood descendants
    rows = [root]
    while True:
        nxt = []
        for p in rows[-1]:
            for c in kids_of(p["id"]):
                if c["id"] not in [x["id"] for x in nxt]:
                    nxt.append(c)
        if not nxt:
            break
        rows.append(nxt)

    W, H = 760, 1000
    top, bottom = 175, 820
    n = len(rows)
    nr = n + (1 if blanks else 0)
    ys = [bottom - i * (bottom - top) / max(nr - 1, 1) for i in range(nr)]
    # tidy layout: each person gets room for all their descendants, children sit above their own parents
    kids = {}
    placed_kid = set()
    for i in range(1, n):
        for c in rows[i]:
            par = next((x for x in (c.get("parent1"), c.get("parent2")) if x in [q["id"] for q in rows[i - 1]]), None)
            if par and c["id"] not in placed_kid:
                kids.setdefault(par, []).append(c)
                placed_kid.add(c["id"])
    width = {}

    def leafs(p):
        width[p["id"]] = max(1, sum(leafs(c) for c in kids.get(p["id"], [])))
        return width[p["id"]]
    total = sum(leafs(r) for r in root)
    unit = (W - 90) / total
    pos = {}

    def place(p, start, depth):
        pos[p["id"]] = (45 + (start + width[p["id"]] / 2) * unit, ys[depth])
        s0 = start
        for c in kids.get(p["id"], []):
            place(c, s0, depth + 1)
            s0 += width[c["id"]]
    s0 = 0
    for r in root:
        place(r, s0, 0)
        s0 += width[r["id"]]
    rows = [[p for p in row if p["id"] in pos] for row in rows]
    pwr = {}
    for i, row in enumerate(rows):  # plate width per row, then push plates apart so none overlap
        row.sort(key=lambda p: pos[p["id"]][0])
        pw_i = min(130, (W - 60) / len(row) - 10)
        pwr[i] = pw_i
        gap = pw_i + 10
        lo, hi = 30 + pw_i / 2, W - 30 - pw_i / 2
        xs = [min(max(pos[p["id"]][0], lo), hi) for p in row]
        for _ in range(3):  # push apart, then pull back inside the page
            for j in range(1, len(xs)):
                xs[j] = max(xs[j], xs[j - 1] + gap)
            if xs[-1] > hi:
                xs[-1] = hi
                for j in range(len(xs) - 2, -1, -1):
                    xs[j] = min(xs[j], xs[j + 1] - gap)
            if xs[0] < lo:
                xs[0] = lo
        for p, x in zip(row, xs):
            pos[p["id"]] = (x, ys[i])
    for p in list(pos):
        for sp_ in spouse.get(p, []):
            pos.setdefault(sp_, pos[p])
    gen_of = {p["id"]: i for i, row in enumerate(rows) for p in row}
    pw = max(pwr.values())
    ph = 46
    rnd = random.Random(7)
    out = [f"<svg class='heritage' viewBox='0 0 {W} {H}' xmlns='http://www.w3.org/2000/svg'>",
           "<defs><radialGradient id='hg' cx='50%' cy='45%' r='65%'><stop offset='0' stop-color='#fffaf0'/><stop offset='1' stop-color='#efe3c8'/></radialGradient>"
           "<linearGradient id='bark' x1='0' x2='1'><stop offset='0' stop-color='#4a3220'/><stop offset='.5' stop-color='#7a5a3c'/><stop offset='1' stop-color='#4a3220'/></linearGradient></defs>",
           f"<rect x='6' y='6' width='{W - 12}' height='{H - 12}' rx='14' fill='url(#hg)' stroke='{BARK}' stroke-width='3'/>",
           f"<rect x='16' y='16' width='{W - 32}' height='{H - 32}' rx='10' fill='none' stroke='{BARK2}' stroke-width='1' stroke-dasharray='2 4'/>"]
    # ground and roots
    out.append(f"<path d='M40 {H - 40} Q{W / 2} {H - 78} {W - 40} {H - 40} Z' fill='#d8c79f' opacity='.7'/>")
    rx, ry = pos[root[0]["id"]]
    for dx, wdt in ((-120, 7), (-60, 9), (55, 9), (125, 7), (-10, 6)):
        out.append(f"<path d='M{rx + dx * 0.15} {H - 70} C{rx + dx * 0.3} {H - 52} {rx + dx * 0.7} {H - 50} {rx + dx} {H - 40}' stroke='{BARK}' stroke-width='{wdt}' fill='none' stroke-linecap='round'/>")
    # branches: from each parent plate up to each child plate, thick near the trunk and thinner higher up
    leaves = []
    for i in range(1, n):
        for c in rows[i]:
            par = [x for x in (c.get("parent1"), c.get("parent2")) if x in pos]
            if not par:
                continue
            px, py = pos[par[0]]
            cx, cy = pos[c["id"]]
            w = max(4, 26 - i * 5)
            sy = py - ph / 2
            ey = cy + ph / 2
            mid = (sy + ey) / 2
            d = f"M{px} {sy} C{px} {mid} {cx} {mid + 10} {cx} {ey}"
            out.append(f"<path d='{d}' stroke='{BARK}' stroke-width='{w}' fill='none' stroke-linecap='round'/>")
            for t in (0.35, 0.55, 0.75):  # leaves along the branch
                bx = (1 - t) ** 3 * px + 3 * (1 - t) ** 2 * t * px + 3 * (1 - t) * t ** 2 * cx + t ** 3 * cx
                by_ = (1 - t) ** 3 * sy + 3 * (1 - t) ** 2 * t * mid + 3 * (1 - t) * t ** 2 * (mid + 10) + t ** 3 * ey
                for _ in range(2):
                    leaves.append((bx + rnd.uniform(-16, 16), by_ + rnd.uniform(-10, 10), rnd.uniform(0, 180), rnd.choice((LEAF, LEAF2))))
    # trunk from the ground up to the founders' plate
    out.append(f"<path d='M{rx - 40} {H - 66} C{rx - 26} {ry + 50} {rx - 30} {ry + 20} {rx - 26} {ry} L{rx + 26} {ry} "
               f"C{rx + 30} {ry + 20} {rx + 26} {ry + 50} {rx + 40} {H - 66} Z' fill='{BARK}'/>")
    # canopy leaves around the top generation
    for p in rows[-1]:
        x, y = pos[p["id"]]
        for _ in range(12):
            leaves.append((x + rnd.uniform(-pwr[n - 1] / 2 - 14, pwr[n - 1] / 2 + 14), y - ph / 2 - rnd.uniform(4, 26), rnd.uniform(0, 180), rnd.choice((LEAF, LEAF2))))
    for x, y, a, col in leaves:
        out.append(f"<ellipse cx='{x:.1f}' cy='{y:.1f}' rx='9' ry='4.2' fill='{col}' opacity='.85' transform='rotate({a:.0f} {x:.1f} {y:.1f})'/>")

    def masked(p):
        return p.get("living") and not allow_living

    def name(p):
        if masked(p):
            return p.get("given") or "Living"
        return f"{p.get('given') or ''} {p.get('surname') or ''}".strip()

    def years(p):
        if masked(p):
            return "living"
        b, d = p.get("born_label") or "", p.get("died_label") or ""
        return f"{b} – {d}" if b and d else (f"b. {b}" if b else (f"d. {d}" if d else ""))

    # name plates
    for i, row in enumerate(rows):
        pw = pwr[i]
        for p in row:
            x, y = pos[p["id"]]
            sps = [by[s] for s in spouse.get(p["id"], []) if s in by]
            h = ph + (13 if sps else 0)
            fill = PLATE if not masked(p) else "#f1efe9"
            out.append(f"<rect x='{x - pw / 2:.1f}' y='{y - h / 2:.1f}' width='{pw:.1f}' height='{h}' rx='{h / 2 if pw < 120 else 12}' fill='{fill}' stroke='{BARK}' stroke-width='1.6'/>")
            out.append(f"<rect x='{x - pw / 2 + 3:.1f}' y='{y - h / 2 + 3:.1f}' width='{pw - 6:.1f}' height='{h - 6}' rx='{(h - 6) / 2 if pw < 120 else 9}' fill='none' stroke='{BARK2}' stroke-width='.6'/>")
            nm = name(p)
            fs = 13 if len(nm) <= 16 else (11.5 if len(nm) <= 20 else 10)
            fs = min(fs, pw / max(len(nm), 1) * 1.9)
            yy = y - h / 2 + 18
            out.append(f"<text x='{x:.1f}' y='{yy:.1f}' text-anchor='middle' font-family='Crimson Text' font-weight='bold' font-size='{fs:.1f}' fill='{INK}'>{esc(nm)}</text>")
            out.append(f"<text x='{x:.1f}' y='{yy + 14:.1f}' text-anchor='middle' font-family='Crimson Text' font-style='italic' font-size='10' fill='{MUTED}'>{esc(years(p))}</text>")
            if sps:
                s = sps[0]
                sn = ("m. " + name(s)) if not masked(s) else ("m. " + name(s))
                out.append(f"<text x='{x:.1f}' y='{yy + 27:.1f}' text-anchor='middle' font-family='Crimson Text' font-size='9.5' fill='{INK}'>{esc(sn)}</text>")
    # blank name plates: fill open gaps in each row (top rows first) so families can write in names and draw their own branches
    if blanks:
        left = blanks
        pw_t = pwr[len(rows) - 1]
        hb = ph + 13
        k = min(left, int((W - 60) // (pw_t + 14)))
        x0 = W / 2 - (k * (pw_t + 14) - 14) / 2 + pw_t / 2
        yt = ys[len(rows)]
        for j in range(k):
            x = x0 + j * (pw_t + 14)
            out.append(f"<rect x='{x - pw_t / 2:.1f}' y='{yt - hb / 2:.1f}' width='{pw_t:.1f}' height='{hb}' rx='{hb / 2 if pw_t < 120 else 12}' fill='#fffdf7' stroke='{BARK}' stroke-width='1.4' stroke-dasharray='5 4'/>")
            for frac in (.42, .7):
                out.append(f"<line x1='{x - pw_t * .36:.1f}' x2='{x + pw_t * .36:.1f}' y1='{yt - hb / 2 + hb * frac:.1f}' y2='{yt - hb / 2 + hb * frac:.1f}' stroke='{BARK2}' stroke-width='.7'/>")
        left -= k
        for i in sorted(range(len(rows)), key=lambda k: -k):
            if left <= 0:
                break
            pw_b = pwr[i]
            hb = ph + 13
            xs = sorted(pos[p["id"]][0] for p in rows[i])
            edges = [30 - 10] + xs + [W - 30 + 10]
            for a, b in zip(edges, edges[1:]):
                need = pw_b + 12 if a in (20,) or b in (W - 20,) else pw_b + 12
                room_l = a + (pw_b / 2 + 6 if a != 20 else 0)
                room_r = b - (pw_b / 2 + 6 if b != W - 20 else 0)
                x = room_l + pw_b / 2 + 2
                while left > 0 and x + pw_b / 2 <= room_r - 2:
                    y = ys[i]
                    out.append(f"<rect x='{x - pw_b / 2:.1f}' y='{y - hb / 2:.1f}' width='{pw_b:.1f}' height='{hb}' rx='{hb / 2 if pw_b < 120 else 12}' fill='#fffdf7' stroke='{BARK}' stroke-width='1.4' stroke-dasharray='5 4'/>")
                    for k, frac in enumerate((.42, .7)):
                        out.append(f"<line x1='{x - pw_b * .36:.1f}' x2='{x + pw_b * .36:.1f}' y1='{y - hb / 2 + hb * frac:.1f}' y2='{y - hb / 2 + hb * frac:.1f}' stroke='{BARK2}' stroke-width='.7'/>")
                    left -= 1
                    x += pw_b + 10
    # title ribbon
    tw = min(560, 70 + len(title) * 15)
    out.append(f"<path d='M{W / 2 - tw / 2 - 26} 52 L{W / 2 - tw / 2} 40 L{W / 2 - tw / 2} 92 L{W / 2 - tw / 2 - 26} 80 L{W / 2 - tw / 2 - 12} 66 Z' fill='{BARK2}'/>")
    out.append(f"<path d='M{W / 2 + tw / 2 + 26} 52 L{W / 2 + tw / 2} 40 L{W / 2 + tw / 2} 92 L{W / 2 + tw / 2 + 26} 80 L{W / 2 + tw / 2 + 12} 66 Z' fill='{BARK2}'/>")
    out.append(f"<rect x='{W / 2 - tw / 2}' y='34' width='{tw}' height='52' fill='{BARK}'/>")
    out.append(f"<text x='{W / 2}' y='70' text-anchor='middle' font-family='Anton' font-size='26' letter-spacing='2' fill='#f6ecd6'>{esc(title.upper())}</text>")
    if subtitle:
        out.append(f"<text x='{W / 2}' y='112' text-anchor='middle' font-family='Crimson Text' font-style='italic' font-size='15' fill='{INK}'>{esc(subtitle)}</text>")
    out.append("</svg>")
    return "".join(out)
