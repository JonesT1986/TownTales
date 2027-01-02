# Draws each town's own anniversary pictures: a square Facebook post and a Facebook cover.
# Usage: python3 scripts/anniversary/draw.py <outdir> [slug ...]
# Every picture is drawn from scratch (no stock art). Scene, colours and layout differ for every town.
import math, os, random, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
from towns import TOWNS

YEAR = 2027
# sky top, sky bottom, sun, far, mid, near, ground, water, roof, wall, ink (text), accent
PAL = {
 'dawn':   ['#F6C38B','#FBE7C6','#FFF6DF','#B9889A','#8A6A86','#4F5B6E','#2F4450','#9CC2C4','#A63F2E','#FFF3DC','#3A2433','#A63F2E'],
 'noon':   ['#7FBAD0','#DCEFE9','#FFF9E3','#8FB3B5','#5E9184','#39705E','#22503F','#4E93A8','#B8442F','#FFFAEC','#15343D','#8E2F1D'],
 'dusk':   ['#2B2F5B','#E58A6B','#FFD9A0','#6B4A74','#4A3862','#2F2A4C','#1C1B36','#6F6291','#D9694A','#FFE7C2','#FFF4DF','#FFCF87'],
 'autumn': ['#F3D9A4','#FAF0D6','#E8813A','#C79A5B','#B4602E','#8C3B22','#4F2A1C','#8FA9A0','#5A2218','#FFF6E2','#43200F','#9A3A1C'],
 'night':  ['#0E2238','#2D5D73','#FDF3D0','#244A5E','#1B3A4D','#122A3A','#0A1B28','#3D7488','#C4563C','#FFE2A6','#FFF6E0','#F6C667'],
 'spring': ['#BFDCC6','#F7F3DC','#FFFDF0','#9DBE9A','#6FA06B','#477B4C','#29543A','#79B0B2','#B34A3A','#FFFBEF','#1E3B2B','#9A3527'],
 'gold':   ['#E9A93C','#F9E2A6','#FFF8DC','#C98E43','#9C6A36','#6B4A2B','#3E2D1E','#C9B987','#7C2F20','#FFF5DB','#3B220E','#7C2F20'],
 'winter': ['#A9C4D6','#EEF3F3','#FFFFFF','#B7CAD6','#8FA9BB','#E4ECEF','#F8FAFA','#86A9BE','#A63F34','#FFF7E8','#1B3247','#A5352B'],
}
ORDER = ['noon','autumn','dusk','spring','dawn','night','gold','winter']
def pts(p): return ' '.join(f'{x:.1f},{y:.1f}' for x, y in p)

class Scene:
    def __init__(s, t, i, w, h, top):
        s.t, s.w, s.h, s.top = t, w, h, top            # top = where the land starts
        s.r = random.Random(t['slug'])
        if t['scene'] == 'arctic': k = 'night' if i % 2 else 'winter'
        elif t['scene'] == 'orchard': k = 'autumn'
        elif t['scene'] == 'prairie': k = 'gold'
        else: k = ORDER[i % len(ORDER)]
        s.k = k
        s.sky1, s.sky2, s.sun, s.far, s.mid, s.near, s.ground, s.water, s.roof, s.wall, s.ink, s.acc = PAL[k]
        s.dark = k in ('dusk', 'night')
        s.o = []
        s.u = h / 1200 if w == h else .62      # unit size
    def add(s, x): s.o.append(x)
    def poly(s, p, c, a=''): s.add(f'<polygon points="{pts(p)}" fill="{c}" {a}/>')
    def rect(s, x, y, w, h, c, a=''): s.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{c}" {a}/>')
    def circ(s, x, y, r, c, a=''): s.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{c}" {a}/>')

    def hills(s, base, amp, c, waves=2.2):
        ph = [s.r.uniform(0, 6.28) for _ in range(3)]
        f = lambda x: base - amp * (.55 * math.sin(x / s.w * waves * 3.1 + ph[0]) + .3 * math.sin(x / s.w * waves * 7 + ph[1]) + .15 * math.sin(x / s.w * waves * 13 + ph[2]))
        s.poly([(0, s.h)] + [(x, f(x)) for x in range(0, s.w + 21, 20)] + [(s.w, s.h)], c)
        return f
    def peaks(s, base, height, c, snow=True):
        n = s.r.randint(4, 6); step = s.w / (n - 1); ps = []
        for k in range(n):
            x = k * step + s.r.uniform(-.25, .25) * step; y = base - height * s.r.uniform(.6, 1); ps.append((x, y, step * s.r.uniform(.75, 1.05)))
        for x, y, hw in ps:
            s.poly([(x - hw, s.h), (x - hw, base + 60), (x, y), (x + hw, base + 60), (x + hw, s.h)], c)
            s.poly([(x, y), (x + hw, base + 60), (x + hw * .1, base + 60)], '#000', 'opacity=".12"')
            if snow:
                d = (base + 60 - y) * .28; q = hw * .28
                s.poly([(x, y), (x + q, y + d), (x + q * .45, y + d * .8), (x + q * .1, y + d * 1.12), (x - q * .35, y + d * .78), (x - q, y + d)], '#FFFFFF' if not s.dark else '#DCE6EE', 'opacity=".92"')
    def tree(s, x, y, z, c=None, kind='fir'):
        c = c or s.ground; z *= s.u
        if kind == 'fir':
            for k in range(3):
                hw = z * (.20 + .075 * k); yt = y - z + k * z * .25
                s.poly([(x, yt), (x + hw, yt + z * .42), (x - hw, yt + z * .42)], c)
            s.rect(x - z * .035, y - z * .1, z * .07, z * .12, c)
        else:
            s.rect(x - z * .035, y - z * .45, z * .07, z * .47, '#4A3222'); s.circ(x, y - z * .62, z * .3, c); s.circ(x - z * .2, y - z * .48, z * .2, c); s.circ(x + z * .2, y - z * .48, z * .2, c)
    def forest(s, f, n, z, c, lo=0, hi=1, kind='fir'):
        for x in sorted(s.r.uniform(lo, hi) * s.w for _ in range(n)):
            s.tree(x, f(x) + 8, z * s.r.uniform(.7, 1.2), c, kind)
    def win(s): return '#FFD978' if s.dark else '#4B5E68'
    def house(s, x, y, z, wall=None, roof=None):
        z *= s.u; w, h = z, z * .62; wall = wall or s.wall; roof = roof or s.roof
        s.rect(x, y - h, w, h + 6, wall); s.poly([(x - z * .1, y - h), (x + z * .18, y - h - z * .46), (x + w - z * .18, y - h - z * .46), (x + w + z * .1, y - h)], roof)
        s.rect(x + w * .68, y - h - z * .62, z * .12, z * .25, roof)
        for k in (.16, .62): s.rect(x + w * k, y - h * .68, z * .2, z * .24, s.win())
        s.rect(x + w * .42, y - h * .5, z * .15, h * .5 + 6, roof)
    def church(s, x, y, z):
        z *= s.u; w, h = z * 1.15, z * .8
        s.rect(x, y - h, w, h + 6, s.wall); s.poly([(x - 8, y - h), (x + w * .12, y - h - z * .48), (x + w, y - h - z * .48), (x + w + 10, y - h)], s.roof)
        tw = z * .42; tx = x - tw * .75; th = z * 1.35
        s.rect(tx, y - th, tw, th + 6, s.wall); s.rect(tx + tw, y - h, 4, h + 6, '#000', 'opacity=".18"')
        s.rect(tx + tw * .32, y - th + z * .14, tw * .36, z * .24, s.win(), f'rx="{tw*.18:.1f}"')
        s.poly([(tx - 5, y - th), (tx + tw / 2, y - th - z * .85), (tx + tw + 5, y - th)], s.roof)
        cx, cy = tx + tw / 2, y - th - z * .85
        s.rect(cx - 2, cy - z * .2, 4, z * .22, s.ink if not s.dark else s.wall); s.rect(cx - z * .06, cy - z * .14, z * .12, 4, s.ink if not s.dark else s.wall)
        for k in range(3): s.rect(x + w * (.3 + k * .23), y - h * .72, z * .12, z * .34, s.win(), f'rx="{z*.06:.1f}"')
        s.rect(tx + tw * .28, y - z * .36, tw * .44, z * .36 + 6, s.roof, f'rx="{tw*.2:.1f}"')
    def barn(s, x, y, z):
        z *= s.u; w, h = z * 1.3, z * .62
        s.rect(x, y - h, w, h + 6, '#9E3526'); s.poly([(x - 8, y - h), (x + w * .14, y - h - z * .36), (x + w * .5, y - h - z * .58), (x + w * .86, y - h - z * .36), (x + w + 8, y - h)], '#4A3C38')
        s.rect(x + w * .36, y - h * .72, w * .28, h * .72 + 6, s.wall); s.add(f'<path d="M{x+w*.36:.0f} {y-h*.72:.0f}L{x+w*.64:.0f} {y+6:.0f}M{x+w*.64:.0f} {y-h*.72:.0f}L{x+w*.36:.0f} {y+6:.0f}" stroke="#9E3526" stroke-width="4"/>')
        s.rect(x + w * 1.1, y - z * 1.05, z * .3, z * 1.05 + 6, '#C9C4B4'); s.add(f'<ellipse cx="{x+w*1.1+z*.15:.1f}" cy="{y-z*1.05:.1f}" rx="{z*.15:.1f}" ry="{z*.13:.1f}" fill="#7D7A72"/>')
    def elevator(s, x, y, z, c='#A23B28'):
        z *= s.u; w = z * .62; h = z * 1.35
        s.rect(x, y - h, w, h + 8, c); s.poly([(x - 5, y - h), (x + w * .24, y - h - z * .26), (x + w * .76, y - h - z * .26), (x + w + 5, y - h)], '#3D2A25')
        s.rect(x + w * .26, y - h - z * .52, w * .48, z * .3, c); s.poly([(x + w * .2, y - h - z * .5), (x + w * .5, y - h - z * .68), (x + w * .8, y - h - z * .5)], '#3D2A25')
        s.rect(x + w, y - h, 5, h + 8, '#000', 'opacity=".2"'); s.rect(x + w, y - z * .42, z * .5, z * .42 + 8, c); s.poly([(x + w, y - z * .42), (x + w, y - z * .62), (x + w + z * .56, y - z * .42)], '#3D2A25')
    def headframe(s, x, y, z):
        z *= s.u; c = s.ink if not s.dark else '#EAD6B8'; sw = max(5, z * .045)
        L = lambda a, b, d, e, q=1: s.add(f'<line x1="{a:.1f}" y1="{b:.1f}" x2="{d:.1f}" y2="{e:.1f}" stroke="{c}" stroke-width="{sw*q:.1f}"/>')
        h = z * 1.7; L(x, y, x + z * .12, y - h); L(x + z * .55, y, x + z * .43, y - h); L(x + z * 1.25, y, x + z * .43, y - h * .93)
        for k in range(5):
            a, b = k / 5, (k + 1) / 5; xl = lambda q: x + z * .12 * q; xr = lambda q: x + z * (.55 - .12 * q)
            L(xl(a), y - h * a, xr(b), y - h * b, .55); L(xr(a), y - h * a, xl(b), y - h * b, .55); L(xl(b), y - h * b, xr(b), y - h * b, .7)
        s.add(f'<circle cx="{x+z*.27:.1f}" cy="{y-h-z*.16:.1f}" r="{z*.18:.1f}" fill="none" stroke="{c}" stroke-width="{sw:.1f}"/>'); s.circ(x + z * .27, y - h - z * .16, z * .04, c)
        s.rect(x + z * 1.15, y - z * .55, z * 1.0, z * .55 + 8, s.roof); s.poly([(x + z * 1.1, y - z * .55), (x + z * 1.65, y - z * .85), (x + z * 2.2, y - z * .55)], s.ink if not s.dark else '#2A2038')
        for k in range(3): s.rect(x + z * (1.25 + k * .29), y - z * .4, z * .15, z * .18, s.win())
    def lighthouse(s, x, y, z):
        z *= s.u; red = s.t['slug'].startswith('la-martre'); h = z * (1.7 if red else 1.25)
        wall = '#B23A2A' if red else s.wall
        s.poly([(x - z * .24, y + 6), (x - z * .15, y - h), (x + z * .15, y - h), (x + z * .24, y + 6)], wall)
        if red: s.poly([(x - z * .05, y + 6), (x - z * .035, y - h), (x + z * .035, y - h), (x + z * .05, y + 6)], '#FFF8EA')
        else:
            for q in (.3, .62): s.rect(x - z * .05, y - h * q - z * .1, z * .1, z * .16, s.win())
            s.rect(x - z * .07, y - z * .3, z * .14, z * .3 + 6, s.roof)
        s.rect(x - z * .22, y - h - z * .06, z * .44, z * .07, s.ink if not s.dark else '#1B1630'); s.rect(x - z * .12, y - h - z * .3, z * .24, z * .25, '#FFD978'); s.poly([(x - z * .17, y - h - z * .3), (x, y - h - z * .5), (x + z * .17, y - h - z * .3)], s.roof)
        if s.dark: s.poly([(x, y - h - z * .18), (s.w if x < s.w / 2 else 0, y - h - z * .75), (s.w if x < s.w / 2 else 0, y - h + z * .25)], '#FFE9A8', 'opacity=".28"')
    def boat(s, x, y, z, sail=True):
        z *= s.u; s.poly([(x, y), (x + z, y), (x + z * .84, y + z * .2), (x + z * .14, y + z * .2)], s.roof)
        if sail:
            s.rect(x + z * .44, y - z * .9, z * .035, z * .9, s.ink if not s.dark else '#E9DCC0'); s.poly([(x + z * .5, y - z * .88), (x + z * .95, y - z * .1), (x + z * .5, y - z * .1)], s.wall); s.poly([(x + z * .41, y - z * .75), (x + z * .41, y - z * .1), (x + z * .1, y - z * .1)], s.wall, 'opacity=".85"')
        else:
            s.rect(x + z * .5, y - z * .28, z * .27, z * .29, s.wall); s.rect(x + z * .56, y - z * .2, z * .1, z * .1, s.win()); s.rect(x + z * .25, y - z * .55, z * .03, z * .55, s.ink if not s.dark else '#E9DCC0')
    def sea(s, y, until=None):
        u = until or s.h; s.rect(0, y, s.w, u - y, s.water)
        for _ in range(26):
            yy = s.r.uniform(y + 10, u - 8); L = s.r.uniform(30, 130) * (.5 + (yy - y) / max(1, u - y)); s.rect(s.r.uniform(-40, s.w), yy, L, 4, '#FFFFFF', 'opacity=".28" rx="2"')
    def cbridge(s, x, y, z):
        z *= s.u; w = z * 2.3; h = z * .55
        s.rect(x - z * .18, y - z * .05, z * .3, z * .55, '#8B8577'); s.rect(x + w - z * .12, y - z * .05, z * .3, z * .55, '#8B8577')
        s.rect(x, y - h, w, h, '#A23B28'); s.poly([(x - 14, y - h), (x + 14, y - h - z * .3), (x + w - 14, y - h - z * .3), (x + w + 14, y - h)], '#3D2E2A')
        for k in range(1, 16): s.rect(x + w * k / 16, y - h, 3, h, '#000', 'opacity=".2"')
        for k in range(5): s.rect(x + w * (.1 + k * .18), y - h * .78, w * .09, h * .26, '#2A1D1A')
    def fields(s, y):
        cols = {'winter': ['#EEF3F5', '#DCE6EB', '#FFFFFF', '#CFDDE4']}.get(s.k, [s.near, s.ground, s.mid, s.acc if not s.dark else s.near])
        vx = s.w * s.r.uniform(.3, .7); n = 9; xs = [(-.6 + 2.2 * k / n) * s.w for k in range(n + 1)]
        for k in range(n):
            a, b = xs[k], xs[k + 1]; f = lambda q: vx + (q - vx) * .22
            s.poly([(f(a), y), (f(b), y), (b, s.h), (a, s.h)], cols[k % len(cols)], 'opacity=".9"')
    def river(s, y):
        m = s.w * s.r.uniform(.4, .62); d = s.w * s.r.uniform(.12, .2) * s.r.choice([-1, 1]); H = s.h - y
        s.add(f'<path d="M{m:.0f} {y:.0f}C{m+d:.0f} {y+H*.25:.0f} {m-d*1.6:.0f} {y+H*.45:.0f} {m-d*.4:.0f} {s.h}L{m+s.w*.34:.0f} {s.h}C{m+s.w*.1-d:.0f} {y+H*.5:.0f} {m+d*1.5+30:.0f} {y+H*.25:.0f} {m+16:.0f} {y:.0f}Z" fill="{s.water}"/>')
    def village(s, f, church=True, c=.5, spread=.3, z=86, n=7):
        xs = [c + spread * (k / (n - 1) - .5) * 2 for k in range(n)]; cols = [s.wall, '#F1D9A8', '#D9E3DE', '#E7BFA4']
        for k, q in enumerate(xs):
            if church and k == n // 2: continue
            x = q * s.w + s.r.uniform(-12, 12); s.house(x - z * s.u / 2, f(x) + 14, z * s.r.uniform(.8, 1.1), s.r.choice(cols), s.r.choice([s.roof, s.roof, '#4A4A52']))
        if church: s.church(c * s.w - z * s.u * .5, f(c * s.w) + 12, z * 1.45)

    def draw(s):
        a, _, b = s.t['scene'].partition('-'); T, H, w = s.top, s.h, s.w; D = H - T; r = s.r; side = r.choice([.3, .68]); other = 1 - side
        s.add(f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{s.sky1}"/><stop offset="1" stop-color="{s.sky2}"/></linearGradient></defs>'); s.rect(0, 0, w, H, 'url(#g)')
        if s.dark:
            for _ in range(70): s.circ(r.uniform(0, w), r.uniform(0, T * .9), r.uniform(1, 2.8), '#fff', f'opacity="{r.uniform(.3,.9):.2f}"')
        if a == 'arctic' and s.dark:
            for k, c in enumerate(('#7BE0B0', '#5CC5C9', '#B48BE0')):
                y = T * (.5 + .14 * k); p = r.uniform(0, 6); up = [(x, y + 50 * math.sin(x / w * 5 + p)) for x in range(0, w + 31, 30)]
                s.poly(up + [(x, yy + 120) for x, yy in reversed(up)], c, 'opacity=".22"')
        sq = w == H      # keep the sun or moon clear of the lettering
        sx, R = w * (other + r.uniform(-.08, .08) if sq else (.15 if other < .5 else .85) + r.uniform(-.03, .03)), D * (r.uniform(.15, .2) if sq else r.uniform(.17, .22))
        sy = T + D * (.15 if sq else .06); s.circ(sx, sy, R * 1.35, s.sun, 'opacity=".25"'); s.circ(sx, sy, R, s.sun)
        if b == 'peaks' and not s.t['slug'].endswith('-bc'):   # old rounded mountains (Quebec), not the Rockies
            for base, amp, c in ((.3, .24, s.far), (.42, .17, s.mid)): s.hills(T + D * base, D * amp, c, 1.5 if c == s.far else 2)
        elif b == 'peaks': s.peaks(T + D * .45, D * .55, s.far); s.peaks(T + D * .5, D * .34, s.mid, False)
        elif a == 'prairie': s.hills(T + D * .32, D * .05, s.far, 1.4); s.hills(T + D * .42, D * .04, s.mid, 1.8)
        elif a == 'arctic': s.hills(T + D * .33, D * .05, s.far, 1.6)
        else: s.hills(T + D * .22, D * .1, s.far); s.hills(T + D * .36, D * .08, s.mid, 2.8)
        flat = lambda y: (lambda x: y)
        if a in ('farm', 'prairie', 'orchard', 'ranch'):
            y = T + D * .52; f = s.hills(y, D * .02, s.near, 1.2); s.fields(y + 6)
            if a == 'prairie':
                for k, q in enumerate((.56, .68)): s.elevator(w * q, y + 12, 190 - 25 * k, ['#A23B28', '#D8CDB4'][k])
                s.village(flat(y), False, .27, .17, 74, 5); s.rect(0, y + 16, w, 7, '#4A3828')
                for x in range(0, w, 26): s.rect(x, y + 20, 12, 8, '#4A3828')
            elif a == 'orchard':
                s.village(flat(y), True, other, .17, 70, 5)
                for row in range(4):
                    for k in range(9 + row):
                        yy = y + 40 + D * .11 * (row + .6); x = (k + .5 * (row % 2)) * w / (8 + row) ; z = 78 + row * 22; s.tree(x, yy, z, ['#6E8A3C', '#8A9A3E'][k % 2], 'round')
                        for _ in range(5): s.circ(x + r.uniform(-.25, .25) * z * s.u, yy - r.uniform(.45, .8) * z * s.u, 4.5 * s.u + 1, '#C5281C')
            else:
                s.forest(f, 9, 84, s.ground if s.k != 'winter' else '#35506A', 0, 1, r.choice(['fir', 'round']))
                s.barn(w * side - 70, y + 20, 150); s.house(w * (side + (.2 if side < .5 else -.24)), y + 18, 96)
                if b == 'village': s.village(flat(y), True, other, .15, 66, 5)
        elif a in ('village', 'river'):
            y = T + D * .56
            if b == 'forest': s.forest(lambda x: y - 6, 46, 130, s.mid if s.k != 'winter' else '#4F6F86')
            f = s.hills(y, D * (.07 if b in ('hill', 'peaks') else .03), s.near, 1.5)
            s.forest(f, 10, 96, s.ground if s.k != 'winter' else '#35506A'); s.village(f, True, r.choice([.42, .5, .58]), .3, 92, 8 if b != 'bridge' else 6)
            if b == 'river': s.river(y + D * .1)
            elif a == 'river': yy = y + D * .14; s.sea(yy); s.boat(w * side, yy + D * .17, 130) if b == 'village' else None
            if b == 'bridge': s.cbridge(w * .3, T + D * .86, 190)
            if b in ('hill', 'forest', 'peaks'): g = s.hills(H - D * .12, D * .05, s.ground if s.k != 'winter' else '#C9D8E1', 2); s.forest(g, 13, 120, s.ground if s.k != 'winter' else '#35506A')
        elif a == 'lake':
            y = T + D * .5; f = s.hills(y, D * .03, s.near, 1.8); dk = s.ground if s.k != 'winter' else '#35506A'
            if b == 'forest': s.forest(f, 34, 120, dk); s.house(w * side, y + 16, 92)
            elif b == 'farm': s.forest(f, 10, 84, dk); s.barn(w * side - 60, y + 14, 120); s.church(w * other, y + 14, 96)
            elif b == 'peaks': s.forest(f, 22, 110, dk); s.village(f, False, side, .1, 78, 3)
            else: s.forest(f, 8, 90, dk); s.village(f, True, side, .2, 82, 7)
            s.sea(y + 22); s.boat(w * other - 70, y + D * .25, 150, r.random() > .25)
            g = s.hills(H - D * .05, D * .05, s.ground if s.k != 'winter' else '#DCE7EC', 1.4); s.forest(g, 5, 190, dk, 0, .16); s.forest(g, 4, 180, dk, .86, 1)
        elif a == 'coast':
            y = T + D * .5; s.sea(y); dk = s.ground if s.k != 'winter' else '#35506A'; L = side < .5
            e = [(0, y - D * .1), (w * .26, y - D * .12), (w * .48, y - D * .04), (w * .6, y + D * .12), (w * .5, y + D * .26), (w * .22, y + D * .34), (0, y + D * .42)]
            if not L: e = [(w - x, q) for x, q in e]
            d = f'M{e[0][0]:.0f} {e[0][1]:.0f}L{e[1][0]:.0f} {e[1][1]:.0f}C{e[2][0]:.0f} {e[2][1]:.0f} {e[3][0]:.0f} {e[3][1]-D*.04:.0f} {e[3][0]:.0f} {e[3][1]:.0f}C{e[3][0]:.0f} {e[3][1]+D*.1:.0f} {e[4][0]:.0f} {e[4][1]:.0f} {e[5][0]:.0f} {e[5][1]:.0f}S{e[6][0]:.0f} {e[6][1]-20:.0f} {e[6][0]:.0f} {e[6][1]:.0f}Z'
            s.add(f'<path d="{d}" fill="{"#E9D3A4" if b == "beach" else "#6E6259"}" transform="translate(0 {D*.035:.0f})"/><path d="{d}" fill="{s.near}"/>')
            X = (lambda q: q * w) if L else (lambda q: (1 - q) * w)
            g = lambda q: y - D * .085 + (q - .25) * D * .18
            if b in ('forest', 'peaks', 'mill'):
                for q in (.03, .07, .11, .15, .2, .24): s.tree(X(q), y - D * .06, 130 * r.uniform(.8, 1.2), dk)
            if b == 'light': s.lighthouse(X(.36), y - D * .02, 165); s.house(X(.2) - 40, y - D * .01, 88); s.house(X(.1) - 30, y + D * .04, 80)
            elif b == 'farm': s.barn(X(.2) - 60, y + D * .02, 110); s.house(X(.4) - 30, y + D * .04, 84)
            elif b == 'beach': s.house(X(.18) - 40, y + D * .01, 100); s.house(X(.33) - 40, y + D * .05, 80); s.tree(X(.06), y + D * .02, 140, dk)
            else:
                ch = b == 'village'
                if ch: s.church(X(.2) - 30, y + D * .0, 110)
                for q in ((.07, .33, .42) if ch else (.17, .29, .4)): s.house(X(q) - 36, y + D * (.03 + q * .1), 80, r.choice([s.wall, '#E7BFA4', '#F1D9A8', '#BFD3D0']))
                if b == 'mill': s.rect(X(.47) - 60, y + D * .02, 130 * s.u, 70 * s.u, '#8A5A3A'); s.poly([(X(.47) - 70, y + D * .02), (X(.47) - 60 + 65 * s.u, y - D * .06), (X(.47) - 50 + 130 * s.u, y + D * .02)], '#3D2E2A')
            s.boat(X(.78) - 70, y + D * .22, 160, b in ('light', 'beach', 'farm')); s.boat(X(.66) - 40, y + D * .38 if b != 'light' else y + D * .08, 90, r.random() > .5)
            g = s.hills(H - D * .02, D * .03, s.ground if s.k != 'winter' else '#DCE7EC', 2)
        elif a == 'mine':
            y = T + D * .55; dk = s.ground if s.k != 'winter' else '#35506A'; s.forest(lambda x: y - 2, 34 if b != 'peaks' else 20, 105, s.mid if s.k != 'winter' else '#4F6F86'); f = s.hills(y, D * .02, s.near, 1.4)
            hx = w * (.12 if side < .5 else .52); s.headframe(hx, y + 14, 185); s.village(flat(y + D * .08), False, .72 if side < .5 else .24, .18, 76, 5)
            if b == 'lake': s.sea(y + D * .15)
            g = s.hills(H - D * .12, D * .04, s.ground if s.k != 'winter' else '#DCE7EC', 2); s.forest(g, 14, 125, dk)
        elif a == 'falls':
            y = T + D * .42; dk = s.ground if s.k != 'winter' else '#35506A'; f = s.hills(y, D * .03, s.near, 1.6); s.forest(f, 30, 125, dk); s.house(w * (.16 if b == 'bridge' else side - .1), y + 24, 90)
            x0, x1, yb = w * .33, w * .67, T + D * .78
            s.poly([(0, y + D * .1), (x0, y + D * .12), (x0 - 20, yb), (0, H)], '#5D564F'); s.poly([(w, y + D * .1), (x1, y + D * .12), (x1 + 20, yb), (w, H)], '#4F4943')
            s.rect(x0 - 2, y + D * .11, x1 - x0 + 4, yb - y - D * .1, s.water)
            for _ in range(22): s.rect(r.uniform(x0, x1 - 14), y + D * .11, r.uniform(5, 15), (yb - y - D * .1) * r.uniform(.5, 1), '#fff', 'opacity=".6" rx="5"')
            s.sea(yb)
            for _ in range(20): s.circ(r.uniform(x0 - 30, x1 + 30), yb + r.uniform(-16, 22), r.uniform(12, 32) * s.u, '#fff', 'opacity=".8"')
            if b == 'bridge': s.cbridge(w * .5 - 235 * s.u, y + D * .1, 205)
            s.forest(flat(H - 6), 4, 190, dk, 0, .2); s.forest(flat(H - 6), 4, 190, dk, .82, 1)
        elif a == 'arctic':
            y = T + D * .45; snow = '#F2F6F7' if not s.dark else '#B9CEDA'; f = s.hills(y, D * .03, snow, 1.3)
            cols = ['#C4563C', '#E2B04A', '#4E8BA0', '#7BA05B', '#F4E8CF']
            for k in range(8): x = w * (.12 + .1 * k) + r.uniform(-10, 10); s.house(x, f(x) + 18, 78 * r.uniform(.85, 1.1), cols[(k + len(s.t['slug'])) % 5], '#3B4650')
            s.sea(y + D * .2)
            for _ in range(9): x, yy, q = (r.uniform(.5, .95) if side < .5 else r.uniform(.02, .4)) * w, r.uniform(y + D * .26, H - 20), r.uniform(50, 130); s.poly([(x, yy), (x + q * .3, yy - q * .16), (x + q, yy - q * .1), (x + q * 1.15, yy + 6), (x + q * .5, yy + q * .12)], '#F7FAFB')
            s.boat(w * side - 60, y + D * .35, 140, False)
        if s.k == 'winter' and a != 'arctic':
            for _ in range(90): s.circ(r.uniform(0, w), r.uniform(T * .1, H), r.uniform(2, 5), '#fff', 'opacity=".75"')
        return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{H}" viewBox="0 0 {w} {H}">' + ''.join(s.o) + '</svg>'

def page(t, i, kind, fr):
    n = YEAR - int(t['est']); sq = kind == 'post'; w, h = (1200, 1200) if sq else (1640, 924)
    s = Scene(t, i, w, h, 560 if sq else 470); svg = s.draw()
    fact = t['fr'] if fr else t['en']; word = 'ans' if fr else 'years'; glow = s.sky1
    css = f'''*{{margin:0;box-sizing:border-box}}body{{width:{w}px;height:{h}px;position:relative;overflow:hidden;color:{s.ink};font-family:Poppins}}svg{{position:absolute;inset:0}}
.t{{position:absolute;left:0;right:0;text-align:center}}.n{{font:700 {250 if sq else 170}px/0.86 Lora;letter-spacing:-.03em;color:{s.acc};display:inline-flex;align-items:baseline;gap:.1em}}.n i{{font:600 {74 if sq else 54}px/1 Lora;font-style:italic;letter-spacing:0}}
.nm{{font:700 100px/1.02 Lora;letter-spacing:-.01em;padding:0 70px;text-wrap:balance}}.f{{font:500 {33 if sq else 27}px/1.35 Poppins;padding:0 90px;margin-top:{16 if sq else 8}px;text-wrap:balance}}
.b{{position:absolute;left:0;right:0;bottom:{34 if sq else 176}px;text-align:center}}.b span{{display:inline-block;background:{'#14121F' if s.dark else '#FFF8E8'};color:{'#FFF4DF' if s.dark else '#2B2118'};font:600 {27 if sq else 22}px/1 Poppins;padding:13px 24px 12px;border-radius:3px}}'''
    top = 62 if sq else 168
    return f'''<!doctype html><meta charset="utf-8"><style>{css}</style>{svg}<div class="t" id="t" style="top:{top}px"><div class="n">{n}<i>{word}</i></div><div class="nm" id="nm">{t['name']}</div><div class="f">{fact}</div></div>{'<div class="b"><span>' + t['est'] + ' – ' + str(YEAR) + '</span></div>' if sq else ''}
<script>document.fonts.ready.then(()=>{{const e=document.getElementById('nm'),b=document.getElementById('t');let z={118 if sq else 92};do{{e.style.fontSize=z+'px';z-=3}}while(z>34&&(e.scrollWidth>{w}||e.offsetHeight>{190 if sq else 110}||b.offsetHeight>{505 if sq else 330}));document.title='ok'}})</script>''', w, h

if __name__ == '__main__':
    out = sys.argv[1]; only = set(sys.argv[2:]); os.makedirs(out, exist_ok=True)
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg = br.new_page()
        for i, t in enumerate(TOWNS):
            if only and t['slug'] not in only: continue
            for fr in ([False, True] if t['fr'] else [False]):
                for kind in ('post', 'cover'):
                    html, w, h = page(t, i, kind, fr); pg.set_viewport_size({'width': w, 'height': h}); pg.set_content(html); pg.wait_for_function("document.title==='ok'")
                    pg.screenshot(path=f"{out}/{t['slug']}-{kind}{'-fr' if fr else ''}.jpg", type='jpeg', quality=84)
        br.close()
