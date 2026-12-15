/* TownTales family tree picture (Dec 14 2026).
   One drawing for the website and the printed book: the person the tree starts from sits at the bottom,
   parents and grandparents grow upward on branches, everyone else sits beside their own relative.
   Browser: window.TTTree. Book builder: node towntales-tree.js < tree.json  → JSON list of page SVGs. */
(function (root) {
  "use strict";
  var BW = 112, BH = 132, U = 122, ROW = 196, TEMPLATE = 3; // TEMPLATE 3 = 15 boxes (1 + 2 + 4 + 8)
  var BARK = "#5b3f28", BARK2 = "#7a5a3c", LEAF = "#6f8f4e", LEAF2 = "#9bb36f", PLATE = "#fffaf0", INK = "#2b2118", MUTED = "#6d6155", RED = "#a8452a";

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
    var bw = o.print ? 100 : BW, u = o.print ? 106 : U, pad = o.print ? 10 : 30;
    function add(n) { nodes.push(n); (rows[n.depth] = rows[n.depth] || []).push(n); if (n.id) placed[n.id] = n; return n; }
    function core(id, path, child) {
      var d = path.length, n = { id: id, depth: d, path: path, child: child, parents: [] };
      n.label = label(path);
      n.locked = !id && !!child && !child.id;
      if (id) placed[id] = n;
      var p = id && P[id], sl = p ? slotsFor(P, p) : [null, null];
      var real = !!(sl[0] || sl[1]);
      if (d < maxDepth && (d < template || real)) {
        sl.forEach(function (pid, i) {
          if (pid && placed[pid]) return; // already drawn elsewhere (cousins who married)
          n.parents.push(core(pid, path.concat(i), n));
        });
      }
      n.x = n.parents.length ? n.parents.reduce(function (s, q) { return s + q.x; }, 0) / n.parents.length : col++;
      add(n); return n;
    }
    core(rootId && P[rootId] ? rootId : null, [], null);

    function free(depth, x) { return !(rows[depth] || []).some(function (n) { return Math.abs(n.x - x) < 0.999; }); }
    function span(x) { var lo = x, hi = x; nodes.forEach(function (n) { lo = Math.min(lo, n.x); hi = Math.max(hi, n.x); }); return hi - lo + 1; }
    var overflow = [], skip = o.done || {};
    function place(id, depth, ax) {
      var x = null;
      for (var k = 0; x === null && k < 400; k++) {
        if (free(depth, ax + k / 2)) x = ax + k / 2; else if (free(depth, ax - k / 2)) x = ax - k / 2;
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
        place(i, at.depth + s[1], ax); queue.push(i);
      });
    }
    var lo = Math.min.apply(null, nodes.map(function (n) { return n.x; }));
    nodes.forEach(function (n) { n.x -= lo; });
    var depths = nodes.map(function (n) { return n.depth; });
    var top = Math.max.apply(null, depths), bot = Math.min.apply(null, depths);
    var cols = Math.max.apply(null, nodes.map(function (n) { return n.x; })) + 1;
    nodes.forEach(function (n) { n.cx = pad + n.x * u + u / 2; n.cy = 56 + (top - n.depth) * ROW + BH / 2; });
    return {
      P: P, rootId: rootId, bw: bw, u: u, nodes: nodes, placed: placed, overflow: overflow,
      loose: t.people.filter(function (p) { return !placed[p.id] && !skip[p.id]; }),
      w: pad * 2 + cols * u, h: 56 + (top - bot) * ROW + BH + 150,
    };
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

  /* The drawing inside a <svg>. o.edit shows the empty boxes; o.print shows empty boxes as write-in lines. */
  function body(t, L, o) {
    var out = [], P = L.P, BW = L.bw, U = L.u, slim = BW < 110;
    var font = o.font || "'Crimson Text',Georgia,serif";
    out.push("<g font-family=\"" + font + "\">");
    var rootNode = L.nodes.filter(function (n) { return n.depth === 0 && !n.side; })[0];
    var rx = rootNode.cx, ry = rootNode.cy + BH / 2, gy = ry + 112;
    var n = t.people.length, tw = 22 + Math.min(n, 40) * 1.1;
    var show = function (node) { return node.id || o.edit || (o.print && node.child && node.child.id) || (o.print && !node.child); };
    var full = function (node) { return !!node.id; };

    // ground, roots and trunk
    out.push("<ellipse cx='" + f(rx) + "' cy='" + f(gy + 6) + "' rx='" + f(Math.min(L.w / 2 - 6, 300)) + "' ry='16' fill='#d8c79f' opacity='.75'/>");
    [-70, -34, 30, 76].forEach(function (dx, i) {
      out.push("<path d='M" + f(rx + dx * 0.15) + " " + f(gy - 24) + " Q" + f(rx + dx * 0.5) + " " + f(gy - 6) + " " + f(rx + dx) + " " + f(gy + 6) + "' stroke='" + BARK + "' stroke-width='" + (i % 2 ? 7 : 5) + "' fill='none' stroke-linecap='round'/>");
    });
    out.push("<path d='M" + f(rx - tw) + " " + f(gy) + " C" + f(rx - tw * 0.45) + " " + f(gy - 30) + " " + f(rx - tw * 0.5) + " " + f(ry) + " " + f(rx - tw * 0.55) + " " + f(ry - 30) +
      " L" + f(rx + tw * 0.55) + " " + f(ry - 30) + " C" + f(rx + tw * 0.5) + " " + f(ry) + " " + f(rx + tw * 0.45) + " " + f(gy - 30) + " " + f(rx + tw) + " " + f(gy) + " Z' fill='" + BARK + "'/>");

    // leaves: a full cluster behind each person, a faint patch behind each empty box, so the tree fills in as you go
    L.nodes.forEach(function (node, k) {
      if (!show(node)) return;
      var r = seeded(k + 3);
      if (!full(node)) { out.push("<ellipse cx='" + f(node.cx) + "' cy='" + f(node.cy - 6) + "' rx='" + (BW / 2 + 16) + "' ry='80' fill='" + LEAF2 + "' opacity='.16'/>"); return; }
      out.push("<ellipse cx='" + f(node.cx) + "' cy='" + f(node.cy - 8) + "' rx='" + (BW / 2 + 20) + "' ry='82' fill='" + LEAF2 + "' opacity='.38'/>");
      for (var i = 0; i < 22; i++) {
        var a = r() * Math.PI * 2, x = node.cx + Math.cos(a) * (50 + r() * 26), y = node.cy - 8 + Math.sin(a) * (56 + r() * 30);
        out.push("<ellipse cx='" + f(x) + "' cy='" + f(y) + "' rx='10' ry='4.5' fill='" + (r() > 0.5 ? LEAF : LEAF2) + "' opacity='.85' transform='rotate(" + Math.round(r() * 180) + " " + f(x) + " " + f(y) + ")'/>");
      }
    });

    // branches: child (below) to parent (above), with an arrow. Thicker near the trunk.
    function branch(c, p, thin) {
      if (!show(c) || !show(p)) return;
      var x1 = c.cx, y1 = c.cy - BH / 2, x2 = p.cx, y2 = p.cy + BH / 2, down = y2 > y1;
      var my = (y1 + y2) / 2, solid = full(c) && full(p);
      var w = solid ? (thin ? 4.5 : Math.max(6, 17 - 4 * Math.max(0, p.depth - 1))) : 3; // brothers, sisters and cousins get twigs
      var d = "M" + f(x1) + " " + f(y1 + 4) + " C" + f(x1) + " " + f(my) + " " + f(x2) + " " + f(my + (down ? 0 : 8)) + " " + f(x2) + " " + f(y2 + 8);
      out.push("<path d='" + d + "' stroke='" + BARK + "' stroke-width='" + w + "' fill='none' stroke-linecap='round'" + (solid ? "" : " stroke-dasharray='2 9' opacity='.55'") + "/>");
      if (solid) { var half = w / 2 + 8; out.push("<path class='ft-arrow' d='M" + f(x2) + " " + f(y2 + 1) + " l" + f(-half) + " 19 h" + f(2 * half) + " z' fill='" + BARK + "' stroke='#fdf7e9' stroke-width='1.5'/>"); }
    }
    L.nodes.forEach(function (node) {
      node.parents.forEach(function (p) { branch(node, p); });
      if (!node.id) return;
      parentsOf(P, P[node.id]).forEach(function (pid) {
        var p = L.placed[pid];
        if (p && !p.over && node.parents.indexOf(p) < 0) branch(node, p, !!node.side);
      });
    });
    // partners: a dashed red line
    (t.unions || []).forEach(function (u) {
      var a = L.placed[u.a], b = L.placed[u.b];
      if (!a || !b || a.over || b.over) return;
      var near = Math.abs(a.cx - b.cx) <= U * 1.6 && a.cy === b.cy, mx = (a.cx + b.cx) / 2;
      var y = near ? a.cy : Math.max(a.cy, b.cy) + BH / 2, dip = near ? 0 : 26;
      out.push("<path d='M" + f(a.cx) + " " + f(near ? a.cy : a.cy + BH / 2) + " Q" + f(mx) + " " + f(y + dip) + " " + f(b.cx) + " " + f(near ? b.cy : b.cy + BH / 2) + "' stroke='" + RED + "' stroke-width='2.5' stroke-dasharray='6 4' fill='none'/>");
      out.push(text(mx, y + dip / 2 + 5, "♥", 15, "fill='" + RED + "'"));
    });

    // name plates
    L.nodes.forEach(function (node, k) {
      if (!show(node)) return;
      var x = node.cx - BW / 2, y = node.cy - BH / 2;
      var lab = String(node.label || "").split("|");
      if (!node.id) {
        var start = !node.child, key = node.path.join("");
        out.push("<g class='ft-slot" + (node.locked ? " locked" : "") + (start ? " start" : "") + "'" + (o.edit ? " tabindex='0' role='button' data-slot='" + key + "' aria-label='" + esc((node.locked ? "Fill the box below first: " : "Add ") + lab.join(" ")) + "'" : "") + ">");
        out.push("<rect x='" + f(x) + "' y='" + f(y) + "' width='" + BW + "' height='" + BH + "' rx='14' fill='" + (start ? "#fff3cf" : PLATE) + "' fill-opacity='" + (node.locked ? ".6" : ".95") + "' stroke='" + (start ? RED : BARK2) + "' stroke-width='" + (start ? 3 : 1.8) + "' stroke-dasharray='7 5'/>");
        if (o.print) {
          out.push("<line x1='" + f(x + 12) + "' x2='" + f(x + BW - 12) + "' y1='" + f(y + 74) + "' y2='" + f(y + 74) + "' stroke='" + BARK2 + "'/>");
          out.push(text(node.cx, y + 98, lab[0] === "Start here" ? "Name" : lab[0], slim ? 14 : 13, "fill='" + MUTED + "' font-style='italic'"));
        } else {
          if (start) out.push(text(node.cx, y + 36, "START HERE", 16, "font-weight='bold' fill='" + RED + "'") + text(node.cx, y + 72, "+", 34, "fill='" + RED + "'") + text(node.cx, y + 100, "Add yourself", 14, "fill='" + INK + "'") + text(node.cx, y + 117, "(or the youngest)", 11, "fill='" + MUTED + "'"));
          else {
            out.push(text(node.cx, y + 52, node.locked ? "·" : "+", 30, "fill='" + (node.locked ? "#b3a794" : BARK) + "'"));
            out.push(text(node.cx, y + 82, lab[0], 14, "font-weight='bold' fill='" + (node.locked ? MUTED : INK) + "'"));
            if (lab[1]) out.push(text(node.cx, y + 100, lab[1], 11, "fill='" + MUTED + "'"));
            if (node.locked) out.push(text(node.cx, y + 119, "fill below first", 11, "font-style='italic' fill='" + MUTED + "'"));
          }
        }
        out.push("</g>");
        return;
      }
      var p = P[node.id], priv = p.living && !o.allowLiving, name = nameOf(p, o);
      out.push("<g class='ft-box'" + (o.print ? "" : " tabindex='0' role='button' data-pid='" + esc(p.id) + "' aria-label='" + esc(name) + "'") + ">");
      out.push("<rect x='" + f(x) + "' y='" + f(y) + "' width='" + BW + "' height='" + BH + "' rx='14' fill='" + (priv ? "#f1efe9" : PLATE) + "' stroke='" + BARK + "' stroke-width='2'/>");
      var cy = y + 34;
      out.push("<circle cx='" + f(node.cx) + "' cy='" + f(cy) + "' r='26' fill='#eadfc4' stroke='" + BARK2 + "'/>");
      if (p.photo_url && !priv) {
        var cid = "ftc" + (o.pageNo || 0) + "-" + k;
        out.push("<clipPath id='" + cid + "'><circle cx='" + f(node.cx) + "' cy='" + f(cy) + "' r='26'/></clipPath><image href='" + esc(p.photo_url) + "' x='" + f(node.cx - 26) + "' y='" + f(cy - 26) + "' width='52' height='52' preserveAspectRatio='xMidYMid slice' clip-path='url(#" + cid + ")'/>");
      } else out.push(text(node.cx, cy + 8, (name.charAt(0) || "?").toUpperCase(), 23, "fill='" + BARK2 + "'"));
      var big = o.print ? 18 : 14, room = BW - 8;
      var lines = wrap(name, o.print ? 12 : 15, o.print ? 3 : 2), ly = y + (lines.length > 2 ? 73 : 78), gap = o.print ? 17 : 15;
      lines.forEach(function (s, i) { out.push(text(node.cx, ly + i * gap, s, f(Math.min(big, room / (s.length * 0.53))), "font-weight='bold' fill='" + INK + "'")); });
      var yrs = yearsOf(p, o);
      if (yrs) out.push(text(node.cx, ly + lines.length * gap, wrap(yrs, 19, 1)[0], f(Math.min(o.print ? 15 : 12, room / (yrs.length * 0.47))), "fill='" + MUTED + "' font-style='italic'"));
      var more = o.more && o.more[p.id];
      var marks = more ? "see page " + more : priv ? "" : [p.town_name ? wrap(p.town_name, 16, 1)[0] : "", p.memorial ? "✚" : "", p.history_family ? "❧" : ""].filter(Boolean).join(" ");
      if (marks && (more || !o.print)) out.push(text(node.cx, y + (o.print ? BH + 14 : 123), marks, o.print ? 14 : 11, "fill='" + RED + "'"));
      out.push("</g>");
    });
    out.push("</g>");
    return out.join("");
  }

  // Website: one picture, any size. The caller zooms it by setting its width.
  function screen(t, o) {
    o = Object.assign({ allowLiving: true }, o || {});
    var L = layout(t, o);
    var sign = o.edit ? text(L.nodes.filter(function (n) { return n.depth === 0 && !n.side; })[0].cx, L.h - 12, "▲ Start at the bottom. Your tree grows up.", 15, "font-weight='bold' fill='" + BARK + "' font-family='Georgia,serif'") : "";
    return { w: L.w, h: L.h, layout: L, svg: "<svg class='ft-svg' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + f(L.w) + " " + f(L.h) + "' width='" + f(L.w) + "' height='" + f(L.h) + "'>" + body(t, L, o) + sign + "</svg>" };
  }

  /* Printing: 8.5 x 11 pages (760 x 1000 units). Text never gets small: a page holds the bottom person and three
     generations above (15 boxes, 8 across). Older lines and crowded families continue on their own pages. */
  function pages(t, o) {
    o = Object.assign({ allowLiving: false, print: true }, o || {});
    var P = byId(t.people), title = o.title || t.title || "Family Tree", start = pickRoot(t);
    if (!start) return [];
    var list = [{ rootId: start }], sheets = [], done = {}, extra = [];
    for (var i = 0; i < list.length && i < 200; i++) {
      var L = layout(t, { rootId: list[i].rootId, print: true, maxDepth: TEMPLATE, template: i ? 0 : TEMPLATE, maxCols: 8, minDepth: -2, noUp: i > 0, done: done });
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

  var api = { screen: screen, pages: pages, layout: layout, pickRoot: pickRoot, isAncestor: isAncestor, parentsOf: parentsOf, slotsFor: slotsFor };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    if (require.main === module) {
      var input = JSON.parse(require("fs").readFileSync(0, "utf8"));
      process.stdout.write(JSON.stringify(pages(input, { title: input.title, allowLiving: false })));
    }
  } else root.TTTree = api;
})(typeof window !== "undefined" ? window : this);
