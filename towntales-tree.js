/* TownTales family tree picture (Dec 14 2026).
   One drawing for the website and the printed book: the person the tree starts from sits at the bottom,
   parents and grandparents grow upward on branches, everyone else sits beside their own relative.
   Browser: window.TTTree. Book builder: node towntales-tree.js < tree.json  → JSON list of page SVGs. */
(function (root) {
  "use strict";
  var BW = 112, BH = 132, U = 122, ROW = 184, TEMPLATE = 3; // TEMPLATE 3 = 15 boxes (1 + 2 + 4 + 8)
  var BLANK = "New box", BARK = "#5b3f28", BARK2 = "#7a5a3c", LEAF = "#6f8f4e", LEAF2 = "#9bb36f", PLATE = "#fffaf0", INK = "#2b2118", MUTED = "#6d6155", RED = "#a8452a";

  function esc(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function byId(people) { var m = {}; people.forEach(function (p) { m[p.id] = p; }); return m; }
  function parentsOf(P, p) { return [p.parent1, p.parent2].filter(function (i, n, a) { return i && P[i] && i !== p.id && a.indexOf(i) === n; }); }
  // [father's side, mother's side]
  function slotsFor(P, p) {
    var ps = parentsOf(P, p);
    if (!ps.length) return [null, null];
    if (ps.length === 1) return P[ps[0]].sex === "F" ? [null, ps[0]] : [ps[0], null];
    var a = P[ps[0]].sex, b = P[ps[1]].sex;
    return (a === "F" && b !== "F") || (b === "M" && a !== "M") ? [ps[1], ps[0]] : ps;
  }
  // Is `anc` an ancestor of `id` (or the same person)? Used to stop arrows going in a circle.
  function isAncestor(people, anc, id) {
    var P = byId(people), seen = {}, todo = [id];
    while (todo.length) {
      var x = todo.pop(); if (x === anc) return true;
      if (seen[x] || !P[x]) continue; seen[x] = 1;
      todo.push.apply(todo, parentsOf(P, P[x]));
    }
    return false;
  }
  // The bottom box: the one the owner chose, otherwise the youngest end of the longest family line.
  function pickRoot(t) {
    var P = byId(t.people);
    if (t.root && P[t.root]) return t.root;
    var hasKids = {};
    t.people.forEach(function (p) { parentsOf(P, p).forEach(function (i) { hasKids[i] = 1; }); });
    function depth(id, seen) {
      if (seen[id]) return 0; seen[id] = 1;
      var d = parentsOf(P, P[id]).reduce(function (m, i) { return Math.max(m, 1 + depth(i, seen)); }, 0);
      delete seen[id]; return d;
    }
    var ends = t.people.filter(function (p) { return !hasKids[p.id]; });
    if (!ends.length) ends = t.people;
    var best = null, bd = -1;
    ends.forEach(function (p) { var d = depth(p.id, {}); if (d > bd) { bd = d; best = p.id; } });
    return best;
  }
  function label(path) {
    var d = path.length;
    if (!d) return "Start here";
    var mum = path[d - 1] === 1;
    if (d === 1) return mum ? "Mom" : "Dad";
    var via = path.slice(0, d - 1).map(function (b) { return b ? "mom" : "dad"; });
    var base = (d === 2 ? "" : d === 3 ? "Great-" : "Great×" + (d - 2) + " ") + (mum ? (d === 2 ? "Grandma" : "grandma") : (d === 2 ? "Grandpa" : "grandpa"));
    return base + "|" + (d <= 3 ? via.join("'s ") + "'s side" : "");
  }

  /* Where everyone goes. x is in columns, depth 0 is the bottom box, 1 parents, -1 children. */
  function layout(t, o) {
    o = o || {};
    var P = byId(t.people), rootId = o.rootId !== undefined ? o.rootId : pickRoot(t);
    var maxDepth = o.maxDepth || 12, nodes = [], placed = {}, rows = {}, col = 0;
    var template = o.template !== undefined ? o.template : TEMPLATE;
    var slimBox = o.print && !o.arranged;
    var bw = o.print ? 100 : BW, u = o.print ? 106 : U, pad = o.print ? 28 : 74;
    function add(n) { nodes.push(n); (rows[n.depth] = rows[n.depth] || []).push(n); if (n.id) placed[n.id] = n; return n; }
    function core(id, path, child) {
      var d = path.length, n = { id: id, depth: d, path: path, child: child, parents: [] };
      n.label = label(path);
      n.locked = !id && !!child && !child.id;
      if (id) placed[id] = n;
      var p = id && P[id], sl = p ? slotsFor(P, p) : [null, null];
      var real = !!(sl[0] || sl[1]);
      if (d < maxDepth && (d < template || real || (o.grow && id))) {
        sl.forEach(function (pid, i) {
          if (pid && placed[pid]) return; // already drawn elsewhere (cousins who married)
          n.parents.push(core(pid, path.concat(i), n));
        });
      }
      n.x = n.parents.length ? n.parents.reduce(function (s, q) { return s + q.x; }, 0) / n.parents.length : col++;
      add(n); return n;
    }
    var rootBox = core(rootId && P[rootId] ? rootId : null, [], null);
    // Screen (and a hand-arranged page): keep every family together. Printed branch pages keep the packed layout below.
    var families = !o.print || !!o.arranged;
    if (families) { nodes = []; rows = {}; placed = {}; arrange(t, P, rootBox, maxDepth).forEach(add); }

    function free(depth, x) { return !(rows[depth] || []).some(function (n) { return Math.abs(n.x - x) < 0.999; }); }
    function span(x) { var lo = x, hi = x; nodes.forEach(function (n) { lo = Math.min(lo, n.x); hi = Math.max(hi, n.x); }); return hi - lo + 1; }
    var overflow = [], skip = o.done || {};
    function place(id, depth, ax, pref) {
      var x = null, sg = pref || 1;
      for (var k = 0; x === null && k < 400; k++) {
        if (free(depth, ax + sg * k / 2)) x = ax + sg * k / 2; else if (free(depth, ax - sg * k / 2)) x = ax - sg * k / 2;
      }
      if ((o.maxCols && span(x) > o.maxCols) || (o.minDepth !== undefined && depth < o.minDepth)) { overflow.push(id); placed[id] = { over: true, depth: depth, x: ax }; return; }
      add({ id: id, depth: depth, x: x, parents: [], side: true });
    }
    // Everyone else, one step at a time out from the people already placed: partners, then children, then parents.
    var kids = {}, mates = {};
    t.people.forEach(function (p) { parentsOf(P, p).forEach(function (i) { (kids[i] = kids[i] || []).push(p.id); }); });
    (t.unions || []).forEach(function (u) { if (P[u.a] && P[u.b]) { (mates[u.a] = mates[u.a] || []).push(u.b); (mates[u.b] = mates[u.b] || []).push(u.a); } });
    var queue = Object.keys(placed);
    for (var q = 0; q < queue.length; q++) {
      var id = queue[q], at = placed[id], p = P[id];
      var steps = [].concat(
        (mates[id] || []).map(function (i) { return [i, 0]; }),
        (kids[id] || []).map(function (i) { return [i, -1]; }),
        o.noUp ? [] : parentsOf(P, p).map(function (i) { return [i, 1]; }).filter(function (s) { return at.depth < maxDepth; }));
      steps.forEach(function (s) {
        var i = s[0]; if (placed[i] || skip[i]) return;
        var ax = at.x;
        if (s[1] === -1) { var ps = parentsOf(P, P[i]).map(function (x) { return placed[x]; }).filter(Boolean); ax = ps.reduce(function (a, n) { return a + n.x; }, 0) / ps.length; }
        // a second husband or wife sits on the other side, away from the first one
        var pref = s[1] === 0 && (mates[id] || []).some(function (m) { return m !== i && placed[m] && placed[m].x > at.x; }) ? -1 : 1;
        place(i, at.depth + s[1], ax, pref); queue.push(i);
      });
    }
    var lo = Math.min.apply(null, nodes.map(function (n) { return n.x; }));
    nodes.forEach(function (n) { n.x -= lo; });
    var top = Math.max.apply(null, nodes.map(function (n) { return n.depth; }));
    nodes.forEach(function (n) { n.cx = n.x * u + u / 2; n.cy = (top - n.depth) * ROW + BH / 2; });
    // boxes that aren't joined to anyone yet sit in a column beside the tree
    var loose = t.people.filter(function (p) { return !placed[p.id] && !skip[p.id]; });
    var rootNode = nodes.filter(function (n) { return n.depth === 0 && !n.side; })[0];
    if (o.showLoose) {
      var right = Math.max.apply(null, nodes.map(function (n) { return n.cx; }));
      loose.forEach(function (p, i) {
        var n = { id: p.id, depth: 0, x: 0, parents: [], side: true, loose: true, cx: right + u * (1 + Math.floor(i / 4)), cy: rootNode.cy - (i % 4) * (BH + 16) };
        nodes.push(n); placed[p.id] = n;
      });
    }
    // Where the owner dragged things. Saved as distance from where the bottom box starts out.
    var ax = rootNode.cx, ay = rootNode.cy, sx = o.print ? u / U : 1, pos = o.noPos ? {} : t.pos || {};
    function move(n, dx, dy) {
      var q = n.id && pos[n.id], ox = n.cx, oy = n.cy;
      if (q) { n.cx = ax + q[0] * sx; n.cy = ay + q[1]; }
      else if (!n.id) { n.cx += dx; n.cy += dy; } // empty boxes follow the person below them
      var mx = n.id && !q ? 0 : n.cx - ox, my = n.id && !q ? 0 : n.cy - oy; // real people who were not dragged stay put
      n.parents.forEach(function (m) { move(m, mx, my); });
    }
    nodes.forEach(function (n) { n.hx = n.cx; n.hy = n.cy; }); // where the tidy layout puts it
    move(rootNode, 0, 0);
    nodes.forEach(function (n) { var q = n.side && pos[n.id]; if (q) { n.cx = ax + q[0] * sx; n.cy = ay + q[1]; } });
    // The picture is measured from where the tidy tree would sit, so dragging never slides the whole thing back.
    var minX = Math.min.apply(null, nodes.map(function (n) { return Math.min(n.cx, n.hx) - bw / 2; }));
    var minY = Math.min.apply(null, nodes.map(function (n) { return Math.min(n.cy, n.hy) - BH / 2; }));
    var shiftX = pad - minX, shiftY = (o.print ? 40 : 74) - minY;
    nodes.forEach(function (n) { n.cx += shiftX; n.cy += shiftY; n.hx += shiftX; n.hy += shiftY; });
    var maxX = Math.max.apply(null, nodes.map(function (n) { return Math.max(n.cx, n.hx) + bw / 2; }));
    var maxY = Math.max.apply(null, nodes.map(function (n) { return Math.max(n.cy, n.hy) + BH / 2; }));
    // The trunk stays where the tidy tree puts it, and the crown is centred on it, so the tree always looks like a normal tree
    // and just gets bigger as people are added. Dragging a box around never moves the trunk or the ground.
    // Children and grandchildren hang below the start person, so on screen the trunk begins under the lowest row.
    var tx = rootNode.hx, ty = o.print ? rootNode.hy : Math.max.apply(null, nodes.filter(function (n) { return !n.loose; }).map(function (n) { return n.hy; }));
    var reach = Math.max.apply(null, nodes.map(function (n) { return Math.abs(n.hx - tx) + bw / 2; })); // tidy places only, so dragging never skews the crown
    // the crown fills out a little with every person added
    var half = Math.max(reach + (o.print ? 6 : 44), 250) + (o.print ? 0 : Math.min((t.people || []).length, 60) * 5), edge = o.print ? 30 : 6;
    var shift = Math.max(0, half + edge - tx);
    nodes.forEach(function (n) { n.cx += shift; n.hx += shift; });
    tx += shift;
    var w = Math.max(maxX + shift + pad, tx + half + edge);
    var gy = ty + BH / 2 + 150; // the ground is fixed under the trunk
    return {
      P: P, rootId: rootId, bw: bw, u: u, slim: slimBox, nodes: nodes, placed: placed, overflow: overflow, rootNode: rootNode,
      ax: ax + shiftX + shift, ay: ay + shiftY, gy: gy, loose: loose, tx: tx, ty: ty, half: half,
      w: w, h: Math.max(gy + (o.print ? 30 : 56), maxY + 30),
    };
  }

  /* Family by family. Everyone is worked out as a block: a person with their partners beside them and their children
     underneath, brothers and sisters next to each other, parents centred above. Blocks are then packed so rows never overlap.
     Dad's brothers and sisters go out to the left, Mom's to the right. In-laws' own families are added last, in the nearest gap. */
  function arrange(t, P, rootBox, maxDepth) {
    var used = {}, kidsOf = {}, matesOf = {};
    function push(m, k, v) { m[k] = m[k] || []; if (m[k].indexOf(v) < 0) m[k].push(v); }
    t.people.forEach(function (p) {
      var ps = parentsOf(P, p); ps.forEach(function (i) { push(kidsOf, i, p.id); });
    });
    (t.unions || []).forEach(function (u) { if (P[u.a] && P[u.b] && u.a !== u.b) { push(matesOf, u.a, u.b); push(matesOf, u.b, u.a); } });
    t.people.forEach(function (p) { var ps = parentsOf(P, p); if (ps.length === 2) { push(matesOf, ps[0], ps[1]); push(matesOf, ps[1], ps[0]); } });
    function open(list) { return (list || []).filter(function (i) { return !used[i]; }); }
    function byAge(list) { return list.every(function (i) { return P[i].born_year; }) ? list.slice().sort(function (a, b) { return P[a].born_year - P[b].born_year; }) : list; }

    function blk(nodes) { var b = { nodes: nodes, lo: {}, hi: {} }; nodes.forEach(function (n) { grow(b, n.depth, n.x, n.x); }); return b; }
    function grow(b, d, lo, hi) { b.lo[d] = b.lo[d] === undefined ? lo : Math.min(b.lo[d], lo); b.hi[d] = b.hi[d] === undefined ? hi : Math.max(b.hi[d], hi); }
    function slide(b, dx) { if (!dx) return b; b.nodes.forEach(function (n) { n.x += dx; }); Object.keys(b.lo).forEach(function (d) { b.lo[d] += dx; b.hi[d] += dx; }); return b; }
    function join(a, b) { a.nodes = a.nodes.concat(b.nodes); Object.keys(b.lo).forEach(function (d) { grow(a, d, b.lo[d], b.hi[d]); }); return a; }
    // how far b must move right to clear a (negative = it could come closer)
    function clear(a, b) { var m = null; Object.keys(b.lo).forEach(function (d) { if (a.hi[d] !== undefined) { var g = a.hi[d] + 1 - b.lo[d]; m = m === null ? g : Math.max(m, g); } }); return m; }
    function pack(list) {
      return list.reduce(function (a, b) { if (!a) return b; var g = clear(a, b); return join(a, slide(b, g === null ? 0 : g)); }, null) || blk([]);
    }
    function mid(ns) { var x = ns.map(function (n) { return n.x; }); return (Math.min.apply(null, x) + Math.max.apply(null, x)) / 2; }

    // a person, their partners and everyone below them
    function down(id, depth, dir, node) {
      used[id] = 1;
      var self = node || { id: id, parents: [], side: true }; self.depth = depth; self.x = 0;
      var row = [self], order = [id];
      open(matesOf[id]).forEach(function (m, i) {
        used[m] = 1;
        var q = { id: m, depth: depth, x: 0, parents: [], side: true }, right = (i % 2 === 0) === (dir > 0);
        if (right) { row.push(q); order.push(m); } else { row.unshift(q); order.unshift(m); }
      });
      row.forEach(function (n, i) { n.x = i; });
      var me = order.indexOf(id), groups = order.map(function () { return []; }), alone = [];
      byAge(open(kidsOf[id])).forEach(function (k) {
        var other = parentsOf(P, P[k]).filter(function (x) { return x !== id; })[0], at = order.indexOf(other);
        used[k] = 1; (at < 0 ? alone : groups[at]).push(k);
      });
      order.forEach(function (m, i) { // a partner's children from before
        if (m !== id) byAge(open(kidsOf[m])).forEach(function (k) { used[k] = 1; if (i < me) groups[i].unshift(k); else groups[i].push(k); });
      });
      groups[me] = alone;
      var kids = [].concat.apply([], groups), top = blk(row);
      if (!kids.length) return { b: top, n: self };
      var made = kids.map(function (k) { return down(k, depth - 1, 1); }), under = pack(made.map(function (k) { return k.b; }));
      var parentsX = kids.length && order.length === 2 ? (alone.length === kids.length ? self.x : 0.5) : mid(row);
      slide(under, parentsX - mid(made.map(function (k) { return k.n; })));
      return { b: join(top, under), n: self };
    }
    // someone on the direct line, with their brothers and sisters beside them and both parents' families above
    function up(n) {
      var last = n.path ? n.path[n.path.length - 1] : n.turn, dir = last === 0 ? -1 : 1, S, group = [n];
      if (n.id) {
        var ps = parentsOf(P, P[n.id]), me = P[n.id].born_year;
        var sibs = ps.length ? byAge(open([].concat.apply([], ps.map(function (i) { return kidsOf[i] || []; })).filter(function (i, k, a) {
          return i !== n.id && a.indexOf(i) === k && parentsOf(P, P[i]).every(function (x) { return ps.indexOf(x) >= 0; }); // half brothers and sisters go with their own parents
        }))) : [];
        sibs.forEach(function (i) { used[i] = 1; });
        var self = n.fixed ? null : down(n.id, n.depth, dir, n);
        var blocks = sibs.map(function (i) { var b = down(i, n.depth, dir); group.push(b.n); return { id: i, b: b.b }; });
        var left = blocks.filter(function (b) { return last === undefined ? !(me && P[b.id].born_year > me) : last === 0; });
        var right = blocks.filter(function (b) { return left.indexOf(b) < 0; });
        S = pack(left.map(function (b) { return b.b; }).concat(self ? [self.b] : [], right.map(function (b) { return b.b; })));
      } else { n.x = 0; S = blk([n]); }
      if (!n.parents.length) return { b: S, n: n };
      var ups = n.parents.map(up);
      if (ups.length === 2) { var g = clear(ups[0].b, ups[1].b); slide(ups[1].b, Math.max(g, ups[0].n.x + 1 - ups[1].n.x)); }
      if (n.fixed) group = group.slice(1);
      var want = group.length ? mid(group) : 0, move = want - mid(n.parents);
      ups.forEach(function (q) { slide(q.b, move); });
      ups.forEach(function (q, i) {
        var isLeft = ups.length === 2 ? i === 0 : side(n.parents[0]) === 0;
        if (!S.nodes.length) return;
        if (isLeft) { var a = clear(q.b, S); if (a > 0) slide(q.b, -a); } else { var c = clear(S, q.b); if (c > 0) slide(q.b, c); }
      });
      ups.forEach(function (q) { join(S, q.b); });
      return { b: S, n: n };
    }
    function side(n) { return n.path ? n.path[n.path.length - 1] : n.turn; }

    (function mark(n) { if (n.id) used[n.id] = 1; n.parents.forEach(mark); })(rootBox);
    var all = up(rootBox).b, seen = {}, queue = all.nodes.slice();
    // Put a finished block as near as possible to where it belongs without covering anyone.
    function fit(b, x0) {
      var taken = {}; all.nodes.forEach(function (n) { (taken[n.depth] = taken[n.depth] || []).push(n.x); });
      function ok(dx) { return b.nodes.every(function (n) { return !(taken[n.depth] || []).some(function (x) { return Math.abs(x - n.x - dx) < 0.999; }); }); }
      for (var k = 0; k < 4000; k++) {
        if (ok(x0 + k / 2)) { slide(b, x0 + k / 2); break; }
        if (ok(x0 - k / 2)) { slide(b, x0 - k / 2); break; }
      }
      join(all, b); queue = queue.concat(b.nodes);
    }
    for (var i = 0; i < queue.length; i++) {
      var n = queue[i], id = n.id; if (!id || seen[id]) continue; seen[id] = 1;
      open(matesOf[id]).forEach(function (m) { if (used[m]) return; var d = down(m, n.depth, 1); fit(d.b, n.x + 1 - d.n.x); });
      open(kidsOf[id]).forEach(function (k) { if (used[k]) return; var d = down(k, n.depth - 1, 1); fit(d.b, n.x - d.n.x); });
      if (n.depth < maxDepth && open(parentsOf(P, P[id])).length) { // an in-law's own parents, brothers and sisters
        var h = { id: id, depth: n.depth, fixed: true, turn: 1, parents: line(id, n.depth) };
        var above = h.parents.slice(), B = up(h).b;
        fit(B, n.x - mid(above));
      }
    }
    function line(id, depth) {
      if (depth >= maxDepth) return [];
      return slotsFor(P, P[id]).map(function (pid, k) {
        if (!pid || used[pid]) return null; used[pid] = 1;
        var q = { id: pid, depth: depth + 1, side: true, turn: k, parents: [], line: null }; q.line = line(pid, depth + 1); return q;
      }).filter(Boolean).map(function (q) { q.parents = q.line; return q; });
    }
    all.nodes.forEach(function (n) { if (n.side) n.parents = []; }); // their arrows are drawn from the family links
    return all.nodes;
  }

  function nameOf(p, o) {
    if (p.living && !o.allowLiving) return String(p.given || "Living").split(" ")[0];
    return [p.given, p.surname].filter(Boolean).join(" ");
  }
  function yearsOf(p, o) {
    if (p.living) return o.allowLiving ? "Living" : "living";
    var b = p.born_label || p.born_year || "", d = p.died_label || p.died_year || "";
    return b && d ? b + " – " + d : b ? "b. " + b : d ? "d. " + d : "";
  }
  function wrap(s, n, max) {
    var out = [], line = "";
    String(s).replace(/-(?=.)/g, "- ").split(/\s+/).forEach(function (w) {
      var join = !line ? w : line.slice(-1) === "-" ? line + w : line + " " + w;
      if (join.length <= n) line = join;
      else { if (line) out.push(line); line = w.length > n ? w.slice(0, n - 1) + "…" : w; }
    });
    if (line) out.push(line);
    if (out.length > max) { out = out.slice(0, max); out[max - 1] = out[max - 1].slice(0, n - 1) + "…"; }
    return out;
  }
  function seeded(n) { var s = 7 + n * 97; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function f(n) { return Math.round(n * 10) / 10; }
  function text(x, y, s, size, extra) { return "<text x='" + f(x) + "' y='" + f(y) + "' text-anchor='middle' font-size='" + size + "' " + (extra || "") + ">" + esc(s) + "</text>"; }

  /* ---------- the tree itself ---------- */
  var LEAVES = [["#2f5226", "#3c6330", "#27441f"], ["#4f7d34", "#63923f", "#45702c"], ["#7aa645", "#93bb55", "#b4cc63"]];
  // Twig-ends of real leaf shapes, drawn once and reused all over the crown.
  function leafDefs(uid, lite) { // lite: fewer, bigger leaves so printed pages stay a sensible file size
    var out = "<defs>";
    LEAVES.forEach(function (shades, k) {
      var r = seeded(40 + k);
      out += "<g id='lf" + uid + k + "'>";
      for (var i = 0; i < (lite ? 14 : 26); i++) {
        var a = r() * 6.283, d = Math.sqrt(r()) * 34, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.82, rot = Math.round(a * 57.3 + r() * 90 - 45), sz = (0.75 + r() * 0.6) * (lite ? 1.3 : 1);
        out += "<g transform='translate(" + f(x) + " " + f(y) + ") rotate(" + rot + ") scale(" + f(sz) + ")'><path d='M0 0 C4 -7 13 -7 19 0 C13 7 4 7 0 0 Z' fill='" + shades[i % 3] + "'/>" + (lite ? "" : "<path d='M1 0 L16 0' stroke='#e8f0c8' stroke-width='.7' opacity='.45'/>") + "</g>";
      }
      out += "</g>";
    });
    return out + "<linearGradient id='bk" + uid + "' x1='0' x2='1' y1='0' y2='0'><stop offset='0' stop-color='#3b2818'/><stop offset='.35' stop-color='#8a6642'/><stop offset='.6' stop-color='#6b4a2e'/><stop offset='1' stop-color='#2f1f12'/></linearGradient></defs>";
  }
  // A limb that starts thick and ends thin, bending from (x1,y1) to (x2,y2).
  function limb(x1, y1, x2, y2, w1, w2, fill) {
    var my = (y1 + y2) / 2;
    return "<path d='M" + f(x1 - w1 / 2) + " " + f(y1) + " C" + f(x1 - w1 / 2) + " " + f(my) + " " + f(x2 - w2 / 2) + " " + f(my) + " " + f(x2 - w2 / 2) + " " + f(y2) +
      " L" + f(x2 + w2 / 2) + " " + f(y2) + " C" + f(x2 + w2 / 2) + " " + f(my + w1 / 3) + " " + f(x1 + w1 / 2) + " " + f(my + w1 / 3) + " " + f(x1 + w1 / 2) + " " + f(y1) + " Z' fill='" + fill + "'/>";
  }
  function scenery(t, L, o) {
    var uid = (o.print ? "p" + (o.pageNo || 0) : "s"), out = [leafDefs(uid, o.print || o.split)], r = seeded(5);
    var rx = L.tx, ry = L.ty + BH / 2, gy = L.gy;
    // the crown: a lumpy cloud centred on the trunk and big enough to sit behind every box
    var tops = L.nodes.map(function (n) { return n.hy; }), bots = L.nodes.map(function (n) { return n.hy; });
    var y0 = Math.min.apply(null, tops) - BH / 2, y1 = Math.max.apply(null, bots);
    var half = L.half, mx = rx;
    var cyTop = Math.max(8, y0 - (o.print ? 24 : 40)), cyBot = Math.max(y1 + 10, cyTop + 380);
    cyBot = Math.min(cyBot, gy - 70);
    var my = (cyTop + cyBot) / 2, ry2 = (cyBot - cyTop) / 2;
    var step = Math.max(40, Math.sqrt(half * 2 * ry2 / (o.print ? 430 : o.split ? 2400 : 650))); // on screen the leaves stay the same size and there are more of them as the tree grows
    var size = step / 40;
    function inside(x, y) {
      var dx = (x - mx) / half, dy = (y - my) / ry2, a = Math.atan2(dy, dx);
      var lump = 1 + 0.07 * Math.sin(a * 9) + 0.05 * Math.sin(a * 5 + 2);
      return Math.pow(Math.abs(dx), 2.6) + Math.pow(Math.abs(dy), 2.3) <= lump;
    }
    var back = [], mid = [], front = [], shade = [];
    function clump(list, x, y, k, sc) {
      var edge = o.print ? 52 : 34; x = Math.max(edge, Math.min(L.w - edge, x)); y = Math.max(30, y);
      list.push("<use href='#lf" + uid + k + "' transform='translate(" + f(x) + " " + f(y) + ") rotate(" + Math.round(r() * 360) + ") scale(" + f(sc * size) + ")'/>");
    }
    for (var y = cyTop; y <= cyBot; y += step) {
      for (var x = mx - half; x <= mx + half; x += step) {
        var px = x + (r() - 0.5) * step * 0.7, py = y + (r() - 0.5) * step * 0.7;
        if (!inside(px, py)) continue;
        var high = (py - cyTop) / (cyBot - cyTop);
        shade.push("<circle cx='" + f(px) + "' cy='" + f(py) + "' r='" + f(step * 0.82) + "' fill='#355b2b'/>");
        clump(back, px, py, 0, 1.15 + r() * 0.3);
        clump(mid, px + (r() - 0.5) * step, py + (r() - 0.5) * step, high < 0.55 || r() > 0.6 ? 1 : 0, 0.95 + r() * 0.3);
        if (r() > 0.3 + high * 0.25) clump(front, px + (r() - 0.5) * step, py - r() * step * 0.6, 2, 0.6 + r() * 0.35);
      }
    }
    // every box gets its own bunch of leaves, wherever it has been dragged
    L.nodes.forEach(function (n) {
      for (var i = 0; i < 7; i++) clump(i < 4 ? back : mid, n.cx + Math.cos(i * 0.9) * L.bw * 0.55, n.cy + Math.sin(i * 0.9) * BH * 0.4, i < 4 ? 0 : 1, 1);
    });
    out.push("<g class='ft-crown'><g opacity='.9'>" + shade.join("") + "</g>" + back.join("") + mid.join(""));
    // big limbs reaching up into the crown
    var forkY = ry - 36, bark = "url(#bk" + uid + ")";
    [[-0.78, 0.42], [-0.5, 0.14], [-0.16, 0.05], [0.2, 0.08], [0.52, 0.17], [0.8, 0.46]].forEach(function (q, i) {
      var ex = mx + q[0] * half, ey = cyTop + q[1] * (cyBot - cyTop) + 30;
      out.push(limb(rx + (i - 2.5) * 10, forkY + 20, ex, ey, 40, 4, bark));
      out.push(limb((rx + ex) / 2, (forkY + ey) / 2, ex + (q[0] < 0 ? -70 : 70), ey + 70, 12, 2, bark));
    });
    out.push(front.join("") + "</g>");

    // ground and grass
    out.push("<ellipse cx='" + f(rx) + "' cy='" + f(gy + 8) + "' rx='" + f(Math.min(L.half - 6, 340)) + "' ry='22' fill='#8aa657'/><ellipse cx='" + f(rx) + "' cy='" + f(gy + 12) + "' rx='" + f(Math.min(L.half - 20, 250)) + "' ry='13' fill='#769447'/>");
    var tw = 40 + Math.min(t.people.length, 40) * 0.8;
    // trunk, roots and bark
    out.push("<path d='M" + f(rx - tw * 2.6) + " " + f(gy + 14) + " C" + f(rx - tw) + " " + f(gy + 2) + " " + f(rx - tw * 0.9) + " " + f(gy - 34) + " " + f(rx - tw * 0.72) + " " + f(ry) +
      " C" + f(rx - tw * 0.66) + " " + f(ry - 34) + " " + f(rx - tw) + " " + f(forkY - 20) + " " + f(rx - tw * 1.5) + " " + f(forkY - 44) +
      " L" + f(rx) + " " + f(forkY - 6) + " L" + f(rx + tw * 1.5) + " " + f(forkY - 44) +
      " C" + f(rx + tw) + " " + f(forkY - 20) + " " + f(rx + tw * 0.66) + " " + f(ry - 34) + " " + f(rx + tw * 0.72) + " " + f(ry) +
      " C" + f(rx + tw * 0.9) + " " + f(gy - 34) + " " + f(rx + tw) + " " + f(gy + 2) + " " + f(rx + tw * 2.6) + " " + f(gy + 14) +
      " Q" + f(rx + tw) + " " + f(gy) + " " + f(rx + tw * 0.5) + " " + f(gy + 18) + " Q" + f(rx) + " " + f(gy - 8) + " " + f(rx - tw * 0.6) + " " + f(gy + 17) + " Q" + f(rx - tw) + " " + f(gy) + " " + f(rx - tw * 2.6) + " " + f(gy + 14) + " Z' fill='" + bark + "'/>");
    var g = seeded(11);
    for (var i = 0; i < 16; i++) {
      var bx = rx + (i / 15 - 0.5) * tw * 1.25, top = ry - 20 + g() * 50, len = 30 + g() * (gy - top - 30);
      out.push("<path d='M" + f(bx) + " " + f(top) + " q" + f(g() * 9 - 4.5) + " " + f(len / 2) + " " + f((bx - rx) * 0.12) + " " + f(Math.min(len, gy - top)) + "' fill='none' stroke='" + (i % 3 ? "#2e1d10" : "#a98560") + "' stroke-width='" + f(1 + g() * 1.6) + "' opacity='.6' stroke-linecap='round'/>");
    }
    for (var j = 0; j < 46; j++) {
      var gx = rx + (g() - 0.5) * Math.min(L.w - 30, 620), by = gy + 10 + g() * 14;
      out.push("<path d='M" + f(gx) + " " + f(by) + " l-4 -" + f(7 + g() * 9) + " M" + f(gx) + " " + f(by) + " l1 -" + f(9 + g() * 9) + " M" + f(gx) + " " + f(by) + " l5 -" + f(6 + g() * 8) + "' stroke='" + (j % 2 ? "#5c7d32" : "#6f9140") + "' stroke-width='2' fill='none' stroke-linecap='round'/>");
    }
    return out.join("");
  }

  // The small green + that says "tap to add their family"
  function plus(x, y) { return "<circle cx='" + f(x) + "' cy='" + f(y) + "' r='11' fill='#2f6b34' stroke='#fdf7e9' stroke-width='1.5'/><path d='M" + f(x - 5.5) + " " + f(y) + " h11 M" + f(x) + " " + f(y - 5.5) + " v11' stroke='#fff' stroke-width='2.4' stroke-linecap='round'/>"; }

  function shown(node, o) { return node.id || o.edit || (o.print && node.child && node.child.id) || (o.print && !node.child); }

  // Where two partners meet: between them when they sit side by side, else on the curve just under them.
  // The heart sits here, and their children's one arrow comes out of here.
  function couple(a, b) {
    var near = Math.abs(a.cx - b.cx) <= U * 1.6 && Math.abs(a.cy - b.cy) < 20, mx = (a.cx + b.cx) / 2;
    if (near) {
      var l = a.cx < b.cx ? a : b, r = l === a ? b : a;
      // level with the round pictures, so it never covers a letter of either name
      var up = BH / 2 - 34;
      return { near: true, x: mx, y: (a.cy + b.cy) / 2 - up, d: "M" + f(l.cx + BW / 2 - 2) + " " + f(l.cy - up) + " L" + f(r.cx - BW / 2 + 2) + " " + f(r.cy - up) };
    }
    var y = Math.max(a.cy, b.cy) + BH / 2;
    return { near: false, x: mx, y: 0.25 * (a.cy + BH / 2) + 0.25 * (b.cy + BH / 2) + 0.5 * (y + 26),
      d: "M" + f(a.cx) + " " + f(a.cy + BH / 2) + " Q" + f(mx) + " " + f(y + 26) + " " + f(b.cx) + " " + f(b.cy + BH / 2) };
  }
  // The lines between boxes: all thin dotted lines with a small arrow pointing up at the parents.
  // Kept apart from the rest so they can follow a box while it is dragged.
  function links(t, L, o) {
    var out = [], P = L.P, pairs = {}, isUnion = {};
    (t.unions || []).forEach(function (u) { isUnion[[u.a, u.b].sort().join("|")] = u; });
    function dots(d, solid) {
      if (!solid) out.push("<path d='" + d + "' stroke='#fdf3d8' stroke-width='3' fill='none' stroke-linecap='round' stroke-dasharray='2 9'/>");
      else out.push("<path d='" + d + "' stroke='#fdf7e9' stroke-width='6' fill='none' stroke-linecap='round' opacity='.9'/><path d='" + d + "' stroke='" + BARK + "' stroke-width='2.5' fill='none' stroke-linecap='round' stroke-dasharray='1 7'/>");
    }
    function arrow(x, y) { out.push("<path class='ft-arrow' d='M" + f(x) + " " + f(y) + " l-8 13 h16 z' fill='" + BARK + "' stroke='#fdf7e9' stroke-width='1.2'/>"); }
    function hit(key, d) { if (o.edit) out.push("<path class='ft-hit' data-link='" + key + "' d='" + d + "' stroke='transparent' stroke-width='26' fill='none'/>"); }
    // the line from a child's box up to a point (x2, y2)
    function up(c, x2, y2) {
      var x1 = c.cx, y1 = c.cy - BH / 2, my = (y1 + y2) / 2;
      return "M" + f(x1) + " " + f(y1 + 2) + " C" + f(x1) + " " + f(my) + " " + f(x2) + " " + f(my) + " " + f(x2) + " " + f(y2);
    }
    L.nodes.forEach(function (node) {
      if (!shown(node, o)) return;
      var ps = node.parents.filter(function (p) { return shown(p, o); });
      if (node.id) parentsOf(P, P[node.id]).forEach(function (pid) {
        var p = L.placed[pid];
        if (p && !p.over && ps.indexOf(p) < 0) ps.push(p);
      });
      ps = ps.slice(0, 2);
      if (!ps.length) return;
      var solid = !!node.id && ps.every(function (p) { return p.id; });
      if (ps.length === 1) {
        var p = ps[0], d1 = up(node, p.cx, p.cy + BH / 2 + 10);
        dots(d1, solid); if (solid) { arrow(p.cx, p.cy + BH / 2 + 1); hit("p:" + esc(node.id) + ":" + esc(p.id), d1); }
        return;
      }
      var a = ps[0], b = ps[1], k = couple(a, b), key = (a.id || a.path.join("")) + "|" + (b.id || b.path.join(""));
      // the two parents are joined once (a red heart line if they are partners, drawn below; a plain dotted line if not)
      if (!pairs[key] && !(a.id && b.id && isUnion[[a.id, b.id].sort().join("|")])) { pairs[key] = 1; dots(k.d, solid); }
      var married = !!(a.id && b.id && isUnion[[a.id, b.id].sort().join("|")]);
      var tip = k.y + (married ? 15 : 3), d = up(node, k.x, tip + 12); // the arrow tip just touches the heart
      dots(d, solid);
      if (solid) { arrow(k.x, tip); hit("k:" + esc(node.id), d); }
    });
    // partners: a dashed red line with a heart (the heart is drawn on top of the boxes, in hearts())
    (t.unions || []).forEach(function (u) {
      var a = L.placed[u.a], b = L.placed[u.b];
      if (!a || !b || a.over || b.over) return;
      var d = couple(a, b).d;
      out.push("<path d='" + d + "' stroke='#fdf7e9' stroke-width='7' fill='none' opacity='.9'/><path d='" + d + "' stroke='" + RED + "' stroke-width='2.5' stroke-dasharray='6 4' fill='none'/>");
      hit("u:" + esc(u.a) + ":" + esc(u.b), d);
    });
    return out.join("");
  }

  // The heart between two partners, drawn on top of the boxes so it always shows between their names.
  function hearts(t, L, o) {
    var out = [];
    (t.unions || []).forEach(function (u) {
      var a = L.placed[u.a], b = L.placed[u.b];
      if (!a || !b || a.over || b.over) return;
      var k = couple(a, b);
      out.push("<circle cx='" + f(k.x) + "' cy='" + f(k.y) + "' r='" + (o.print ? 9 : 13) + "' fill='#fdf7e9' stroke='" + RED + "' stroke-width='1.5'/>" + text(k.x, k.y + (o.print ? 5 : 6), "♥", o.print ? 13 : 18, "fill='" + RED + "'"));
    });
    return out.join("");
  }

  /* The drawing inside a <svg>. o.edit shows the empty boxes; o.print shows empty boxes as write-in lines. */
  // part: "bg" is just the leaves and trunk, "fg" is just the arrows and boxes, none is everything (print).
  function body(t, L, o, part) {
    var out = [], P = L.P, BW = L.bw, slim = L.slim;
    var font = o.font || "'Crimson Text',Georgia,serif";
    out.push("<g font-family=\"" + font + "\">");
    if (part !== "fg") out.push(scenery(t, L, o));
    if (part === "bg") return out.join("") + "</g>";
    out.push("<g class='ft-links'>" + links(t, L, o) + "</g>");

    // name plates
    L.nodes.forEach(function (node, k) {
      if (!shown(node, o)) return;
      var x = node.cx - BW / 2, y = node.cy - BH / 2;
      var lab = String(node.label || "").split("|");
      if (!node.id) {
        var start = !node.child, key = node.path.join("");
        out.push("<g class='ft-slot" + (node.locked ? " locked" : "") + (start ? " start" : "") + "'" + (o.edit ? " tabindex='0' role='button' data-slot='" + key + "' aria-label='" + esc((node.locked ? "Fill the box below first: " : "Add ") + lab.join(" ")) + "'" : "") + ">");
        out.push("<rect x='" + f(x) + "' y='" + f(y) + "' width='" + BW + "' height='" + BH + "' rx='14' fill='" + (start ? "#fff3cf" : PLATE) + "' fill-opacity='" + (node.locked ? ".93" : ".97") + "' stroke='" + (start ? RED : BARK2) + "' stroke-width='" + (start ? 3 : 1.8) + "' stroke-dasharray='7 5'/>");
        if (o.print) {
          out.push("<line x1='" + f(x + 12) + "' x2='" + f(x + BW - 12) + "' y1='" + f(y + 74) + "' y2='" + f(y + 74) + "' stroke='" + BARK2 + "'/>");
          out.push(text(node.cx, y + 98, lab[0] === "Start here" ? "Name" : lab[0], slim ? 14 : 13, "fill='" + MUTED + "' font-style='italic'"));
        } else {
          if (start) out.push(text(node.cx, y + 36, "START HERE", 16, "font-weight='bold' fill='" + RED + "'") + text(node.cx, y + 72, "+", 34, "fill='" + RED + "'") + text(node.cx, y + 100, "Add yourself", 14, "fill='" + INK + "'") + text(node.cx, y + 117, "(or the youngest)", 11, "fill='" + MUTED + "'"));
          else {
            out.push(text(node.cx, y + 52, node.locked ? "·" : "+", 30, "fill='" + (node.locked ? "#8f8270" : BARK) + "'"));
            out.push(text(node.cx, y + 82, lab[0], 14, "font-weight='bold' fill='" + (node.locked ? MUTED : INK) + "'"));
            if (lab[1]) out.push(text(node.cx, y + 100, lab[1], 11, "fill='" + MUTED + "'"));
            if (node.locked) out.push(text(node.cx, y + 119, "fill below first", 11, "font-style='italic' fill='" + MUTED + "'"));
          }
        }
        out.push("</g>");
        return;
      }
      var p = P[node.id], priv = p.living && !o.allowLiving, name = nameOf(p, o), blank = p.given === BLANK && !p.surname;
      out.push("<g class='ft-box'" + (o.print ? "" : " tabindex='0' role='button' data-pid='" + esc(p.id) + "' aria-label='" + esc(name) + "'") + ">");
      out.push("<rect x='" + f(x + 3) + "' y='" + f(y + 4) + "' width='" + BW + "' height='" + BH + "' rx='14' fill='#1d2b12' opacity='.28'/>");
      out.push("<rect class='ft-plate' x='" + f(x) + "' y='" + f(y) + "' width='" + BW + "' height='" + BH + "' rx='14' fill='" + (priv ? "#f1efe9" : PLATE) + "' stroke='" + BARK + "' stroke-width='2'/>");
      if (blank) {
        if (o.plus) out.push(plus(node.cx + BW / 2 - 15, y + BH - 15));
        out.push(text(node.cx, y + 62, "New box", 15, "font-weight='bold' fill='" + INK + "'") + text(node.cx, y + 84, "tap to name", 12, "fill='" + MUTED + "' font-style='italic'") + "</g>");
        return;
      }
      var cy = y + 34;
      out.push("<circle cx='" + f(node.cx) + "' cy='" + f(cy) + "' r='26' fill='#eadfc4' stroke='" + BARK2 + "'/>");
      if (p.photo_url && !priv) {
        var cid = "ftc" + (o.pageNo || 0) + "-" + k;
        out.push("<clipPath id='" + cid + "'><circle cx='" + f(node.cx) + "' cy='" + f(cy) + "' r='26'/></clipPath><image href='" + esc(p.photo_url) + "' x='" + f(node.cx - 26) + "' y='" + f(cy - 26) + "' width='52' height='52' preserveAspectRatio='xMidYMid slice' clip-path='url(#" + cid + ")'/>");
      } else out.push(text(node.cx, cy + 8, (name.charAt(0) || "?").toUpperCase(), 23, "fill='" + BARK2 + "'"));
      var big = slim ? 18 : 14, room = BW - 8;
      var lines = wrap(name, slim ? 12 : 15, slim ? 3 : 2), ly = y + (lines.length > 2 ? 73 : 78), gap = slim ? 17 : 15;
      lines.forEach(function (s, i) { out.push(text(node.cx, ly + i * gap, s, f(Math.min(big, room / (s.length * 0.53))), "font-weight='bold' fill='" + INK + "'")); });
      var yrs = yearsOf(p, o);
      if (yrs) out.push(text(node.cx, ly + lines.length * gap, wrap(yrs, 19, 1)[0], f(Math.min(slim ? 15 : 12, room / (yrs.length * 0.47))), "fill='" + MUTED + "' font-style='italic'"));
      var more = o.more && o.more[p.id];
      var marks = more ? "see page " + more : priv ? "" : [p.town_name ? wrap(p.town_name, 16, 1)[0] : "", p.memorial ? "✚" : "", p.history_family ? "❧" : ""].filter(Boolean).join(" ");
      if (more) out.push("<rect x='" + f(node.cx - 40) + "' y='" + f(y + BH + 2) + "' width='80' height='17' rx='8' fill='#fdf7e9'/>" + text(node.cx, y + BH + 15, marks, 13, "fill='" + RED + "'"));
      else if (marks && !o.print) out.push(text(node.cx, y + 123, marks, 11, "fill='" + RED + "'"));
      if (o.plus) out.push(plus(node.cx + BW / 2 - 15, y + BH - 15));
      out.push("</g>");
    });
    out.push("<g class='ft-hearts' pointer-events='none'>" + hearts(t, L, o) + "</g></g>");
    return out.join("");
  }

  // A box added with the toolbar but never filled in or joined to anyone is not shown to visitors or printed.
  function tidyPeople(t) {
    var P = byId(t.people), used = {};
    t.people.forEach(function (p) { parentsOf(P, p).forEach(function (i) { used[i] = used[p.id] = 1; }); });
    (t.unions || []).forEach(function (u) { used[u.a] = used[u.b] = 1; });
    return Object.assign({}, t, { people: t.people.filter(function (p) { return used[p.id] || p.given !== BLANK || p.surname; }) });
  }

  // Website: one picture, any size. The caller zooms it by setting its width.
  function screen(t, o) {
    o = Object.assign({ allowLiving: true, showLoose: true }, o || {});
    if (!o.edit) t = tidyPeople(t);
    // On screen the empty boxes only show one step above someone already filled in, so the tree stays compact and grows as it is built.
    if (o.template === undefined && !o.print) { o.template = 1; o.grow = true; }
    var L = layout(t, o), rn = L.rootNode;
    var sign = o.edit ? "<rect x='" + f(L.tx - 170) + "' y='" + f(L.gy + 30) + "' width='340' height='24' rx='12' fill='#fdf7e9'/>" + text(L.tx, L.gy + 47, "Tap anyone to add their family", 15, "font-weight='bold' fill='" + BARK + "' font-family='Georgia,serif'") : "";
    var box = "viewBox='0 0 " + f(L.w) + " " + f(L.h) + "' width='" + f(L.w) + "' height='" + f(L.h) + "'";
    if (o.split) {
      // Two pictures stacked: the leaves never change while a box is dragged, so the browser only repaints the boxes.
      // The leaves are one picture file (the browser draws it once and keeps it), the boxes and arrows are live on top.
      var bg = "<svg xmlns='http://www.w3.org/2000/svg' " + box + ">" + body(t, L, o, "bg") + "</svg>";
      var svg = "<div class='ft-stack' style='position:relative;display:inline-block;vertical-align:bottom'><img class='ft-bg' alt='' draggable='false' src=\"data:image/svg+xml;charset=utf-8," + encodeURIComponent(bg) + "\" width='" + f(L.w) + "' height='" + f(L.h) + "' style='display:block;max-width:none;pointer-events:none;user-select:none'>" +
        "<svg class='ft-svg' xmlns='http://www.w3.org/2000/svg' " + box + " style='position:absolute;left:0;top:0'>" + body(t, L, o, "fg") + sign + "</svg></div>";
      return { w: L.w, h: L.h, layout: L, options: o, svg: svg };
    }
    return { w: L.w, h: L.h, layout: L, options: o, svg: "<svg class='ft-svg' xmlns='http://www.w3.org/2000/svg' " + box + ">" + body(t, L, o) + sign + "</svg>" };
  }

  /* Printing: 8.5 x 11 pages (760 x 1000 units). Text never gets small: a page holds the bottom person and three
     generations above (15 boxes, 8 across). Older lines and crowded families continue on their own pages. */
  function pages(t, o) {
    o = Object.assign({ allowLiving: false, print: true }, o || {});
    t = tidyPeople(t);
    var P = byId(t.people), title = o.title || t.title || "Family Tree", start = pickRoot(t);
    if (!start) return [];
    var list = [{ rootId: start }], sheets = [], done = {}, extra = [];
    var whole = null;
    if (t.pos && Object.keys(t.pos).length) {
      var W = layout(t, { rootId: start, print: true, arranged: true, showLoose: true });
      if (Math.min(740 / W.w, 865 / W.h) >= 0.72) { whole = W; W.nodes.forEach(function (n) { if (n.id) done[n.id] = 1; }); sheets.push({ L: W, spec: list[0] }); list = []; }
    }
    for (var i = 0; i < list.length && i < 200; i++) {
      var L = layout(t, { rootId: list[i].rootId, noPos: true, print: true, maxDepth: TEMPLATE, template: i ? 0 : TEMPLATE, maxCols: 8, minDepth: -2, noUp: i > 0, done: done });
      L.nodes.forEach(function (n) {
        if (!n.id) return;
        done[n.id] = 1;
        if (!n.side && n.depth === TEMPLATE && parentsOf(P, P[n.id]).length) { list.push({ rootId: n.id, from: i + 1 }); n.more = list.length; }
      });
      L.overflow.forEach(function (id) { if (extra.indexOf(id) < 0) extra.push(id); });
      sheets.push({ L: L, spec: list[i] });
    }
    // Anyone joined to the family who didn't fit on a branch page goes on a list page.
    var linked = {};
    t.people.forEach(function (p) { parentsOf(P, p).forEach(function (x) { linked[x] = linked[p.id] = 1; }); });
    (t.unions || []).forEach(function (u) { if (P[u.a] && P[u.b]) linked[u.a] = linked[u.b] = 1; });
    var rest = t.people.filter(function (p) { return !done[p.id] && linked[p.id]; });
    var total = sheets.length + Math.ceil(rest.length / 30);
    function frame(no, heading, sub) {
      return "<svg class='heritage' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 760 1000' width='760' height='1000'>" +
        "<rect x='6' y='6' width='748' height='988' rx='14' fill='#fdf7e9' stroke='" + BARK + "' stroke-width='3'/>" +
        "<g font-family=\"'Crimson Text',Georgia,serif\">" + text(380, 58, wrap(heading, 40, 1)[0], 30, "font-weight='bold' fill='" + BARK + "'") + text(380, 84, sub, 15, "font-style='italic' fill='" + MUTED + "'") +
        (total > 1 ? text(380, 982, "Tree page " + no + " of " + total, 12, "fill='" + MUTED + "'") : "") + "</g>";
    }
    var out = sheets.map(function (s, i) {
      var L = s.L, more = {};
      L.nodes.forEach(function (n) { if (n.more) more[n.id] = n.more; });
      var k = Math.min(1.15, 740 / L.w, 865 / L.h), dx = (760 - L.w * k) / 2, dy = 100 + (870 - L.h * k) * (i ? 0.5 : 1);
      var sub = i ? "Older family of " + nameOf(P[s.spec.rootId], o) + ", continued from page " + s.spec.from : "Living family are shown by first name only";
      return frame(i + 1, title, sub) + "<g transform='translate(" + f(dx) + " " + f(Math.max(100, dy)) + ") scale(" + (Math.round(k * 1000) / 1000) + ")'>" + body(t, L, Object.assign({}, o, { pageNo: i + 1, more: more })) + "</g></svg>";
    });
    function rel(p) {
      var names = function (ids) { return ids.map(function (x) { return nameOf(P[x], o); }).join(" and "); };
      var ps = parentsOf(P, p); if (ps.length) return "child of " + names(ps);
      var m = (t.unions || []).filter(function (u) { return (u.a === p.id && P[u.b]) || (u.b === p.id && P[u.a]); }).map(function (u) { return u.a === p.id ? u.b : u.a; });
      if (m.length) return "partner of " + names(m);
      var kids = t.people.filter(function (c) { return parentsOf(P, c).indexOf(p.id) >= 0; }).map(function (c) { return c.id; });
      return kids.length ? "parent of " + names(kids) : "";
    }
    for (var at = 0, no = sheets.length + 1; at < rest.length; at += 30, no++) {
      var svg = frame(no, title, "More of the family") + "<g font-family=\"'Crimson Text',Georgia,serif\">";
      rest.slice(at, at + 30).forEach(function (p, j) {
        var x = 30 + (j % 2) * 355, y = 104 + Math.floor(j / 2) * 56, cx = x + 172;
        svg += "<rect x='" + x + "' y='" + y + "' width='345' height='50' rx='10' fill='#fffaf0' stroke='" + BARK2 + "'/>" +
          text(cx, y + 21, wrap(nameOf(p, o) + (yearsOf(p, o) ? ", " + yearsOf(p, o) : ""), 44, 1)[0], 15, "font-weight='bold' fill='" + INK + "'") +
          text(cx, y + 40, wrap(rel(p), 52, 1)[0] || "", 13, "font-style='italic' fill='" + MUTED + "'");
      });
      out.push(svg + "</g></svg>");
    }
    return out;
  }

  var api = { BLANK: BLANK, links: links, hearts: hearts, screen: screen, pages: pages, layout: layout, pickRoot: pickRoot, isAncestor: isAncestor, parentsOf: parentsOf, slotsFor: slotsFor };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    if (require.main === module) {
      var input = JSON.parse(require("fs").readFileSync(0, "utf8"));
      process.stdout.write(JSON.stringify(pages(input, { title: input.title, allowLiving: false })));
    }
  } else root.TTTree = api;
})(typeof window !== "undefined" ? window : this);
