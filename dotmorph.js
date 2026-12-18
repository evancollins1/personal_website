/* design9: dots that morph between a network, a lipid and a brain.
   Put an empty div with id "dotmorph" and class "dotmorph" in the page, then load this file. */
(function () {
  "use strict";
  var host = document.getElementById("dotmorph");
  if (!host) return;

  // ---- settings ----
  var CYCLE_MS = 15000;          // one full loop through all three shapes
  var MORPH_MS = 2200;           // how long a transition takes
  var STAGGER_MS = 700;          // left-to-right wave across the shape
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var SHAPES = [
    { key: "network" },
    { key: "lipid" },
    { key: "brain" }
  ];

  // site palette (light, dark): teal, nano blue, neuro coral
  var PAL = {
    light: [[50, 104, 97], [74, 86, 216], [196, 82, 42]],
    dark: [[127, 194, 184], [169, 177, 255], [242, 162, 131]]
  };

  // ---- seeded random so shapes look the same on every load ----
  var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

  // ---- geometry helpers ----
  function catmull(pts, closed, steps) {
    var out = [], n = pts.length;
    var last = closed ? n : n - 1;
    for (var i = 0; i < last; i++) {
      var p0 = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)];
      var p1 = pts[i], p2 = pts[(i + 1) % n];
      var p3 = pts[closed ? (i + 2) % n : Math.min(i + 2, n - 1)];
      for (var s = 0; s < steps; s++) {
        var t = s / steps, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    if (closed) out.push(out[0].slice()); else out.push(pts[n - 1].slice());
    return out;
  }
  function ellipse(cx, cy, rx, ry, a0, a1, steps) {
    var out = [];
    for (var i = 0; i <= steps; i++) { var a = a0 + (a1 - a0) * i / steps; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    return out;
  }
  function plen(p) { var L = 0; for (var i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }

  // A shape is a list of strokes {pts, w (density weight), c (color), a (alpha), r (dot size)} and discs.
  function Builder() { this.strokes = []; this.discs = []; }
  Builder.prototype.line = function (pts, o) { o = o || {}; this.strokes.push({ pts: pts, w: o.w || 1, c: o.c || 0, a: o.a || 0.9, r: o.r || 1, grp: o.grp || 0 }); };
  Builder.prototype.disc = function (x, y, r, o) { o = o || {}; this.discs.push({ x: x, y: y, r: r, c: o.c || 0, a: o.a || 1, rr: o.r || 1.2, grp: o.grp || 0 }); };

  // Turn strokes and discs into exactly n dots, spaced evenly by arc length.
  Builder.prototype.sample = function (n) {
    var self = this, total = 0;
    var discMass = this.discs.map(function (d) { return Math.PI * d.r * d.r * 170; });
    this.strokes.forEach(function (s) { s.len = plen(s.pts); total += s.len * s.w; });
    discMass.forEach(function (m) { total += m; });
    var out = [];
    this.strokes.forEach(function (s) {
      var k = Math.max(2, Math.round(n * s.len * s.w / total));
      var seg = 0, acc = 0, pts = s.pts, step = s.len / k;
      var target = step * 0.5;
      for (var i = 1; i < pts.length && out.length < n * 1.2; i++) {
        var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], L = Math.hypot(dx, dy);
        while (target <= acc + L) {
          var t = (target - acc) / L;
          out.push({ x: pts[i - 1][0] + dx * t, y: pts[i - 1][1] + dy * t, c: s.c, a: s.a, r: s.r, ph: target / s.len, grp: s.grp, sd: s.seed || 0 });
          target += step;
        }
        acc += L;
      }
    });
    this.discs.forEach(function (d, j) {
      var k = Math.max(3, Math.round(n * discMass[j] / total));
      for (var i = 0; i < k; i++) { // sunflower fill
        var rr = d.r * Math.sqrt((i + 0.5) / k), a = i * 2.39996;
        out.push({ x: d.x + rr * Math.cos(a), y: d.y + rr * Math.sin(a), c: d.c, a: d.a, r: d.rr, ph: 0, grp: d.grp, node: 1 });
      }
    });
    // trim or pad to exactly n
    while (out.length > n) out.splice(Math.floor(rnd() * out.length), 1);
    while (out.length < n) { var q = out[Math.floor(rnd() * out.length)]; out.push({ x: q.x + (rnd() - .5) * .006, y: q.y + (rnd() - .5) * .006, c: q.c, a: q.a, r: q.r, ph: q.ph, grp: q.grp, node: q.node }); }
    return out;
  };

  // Center a set of dots and scale it into a box (units: canvas height = 1).
  function fit(pts, maxW, maxH) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    pts.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    var s = Math.min(maxW / (x1 - x0), maxH / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    pts.forEach(function (p) { p.x = (p.x - cx) * s; p.y = (p.y - cy) * s; });
    return pts;
  }

  // ---- shape 1: an ionizable lipid, drawn as a skeletal formula ----
  function lipid(n, wide) {
    var b = new Builder(), L = 0.085, D = Math.PI / 180;
    var GAP = 0; // no atom letters, so bonds meet at the vertices
    function walk(p, angs) { var out = [p]; angs.forEach(function (a) { var q = out[out.length - 1]; out.push([q[0] + L * Math.cos(a * D), q[1] + L * Math.sin(a * D)]); }); return out; }
    function bond(p, q, gapP, gapQ, dbl) {
      var dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      var a = [p[0] + ux * gapP, p[1] + uy * gapP], c = [q[0] - ux * gapQ, q[1] - uy * gapQ];
      if (dbl) {
        var o = 0.011;
        b.line([[a[0] - uy * o, a[1] + ux * o], [c[0] - uy * o, c[1] + ux * o]]);
        b.line([[a[0] + uy * o, a[1] - ux * o], [c[0] + uy * o, c[1] - ux * o]]);
      } else b.line([a, c]);
    }
    function chain(pts, gapStart, gapEnd) { for (var i = 1; i < pts.length; i++) bond(pts[i - 1], pts[i], i === 1 ? gapStart : 0, i === pts.length - 1 ? gapEnd : 0); }
    var N = [0, 0];
    // head group: N-CH2-CH2-CH2-CH2-OH
    var head = walk(N, [150, -150, 150, -150]);
    chain(head, GAP, GAP);

    // two arms, mirrored: chain -> ester -> branched tail (like SM-102 / ALC-0315)
    [-1, 1].forEach(function (s) {
      var arm = walk(N, [-90, -30, 30, -30, 30, -30].map(function (a) { return a * s; }));
      chain(arm, GAP, 0);
      var C = arm[arm.length - 1];
      var Ocarb = [C[0], C[1] + s * -L];               // C=O pointing outward
      bond(C, Ocarb, 0, GAP, true);
      var Oest = walk(C, [30 * s])[1];                  // ester oxygen in the chain
      bond(C, Oest, 0, GAP);
      var Cb = walk(Oest, [-30 * s])[1];
      bond(Oest, Cb, GAP, 0);
      var bend = wide ? [30, -30, 30, -30, 30, -30, 30] : [30, -30, 30, -30, 30];
      chain(walk(Cb, bend.map(function (a) { return a * s; })), 0, 0);              // tail 1
      var t2 = walk(Cb, [-90].concat(bend.slice(0, -1)).map(function (a) { return a * s; }));
      chain(t2, 0, 0);                                                              // tail 2
    });
    return fit(b.sample(n), wide ? 1.75 : 1.5, 0.86);
  }

  // ---- shape 2: a brain, lateral view, frontal lobe to the left ----
  function brain(n) {
    var b = new Builder();
    var outline = [[-0.72, 0.04], [-0.71, -0.14], [-0.62, -0.29], [-0.45, -0.39], [-0.2, -0.45], [0.06, -0.45], [0.3, -0.4], [0.5, -0.29], [0.65, -0.13], [0.72, 0.04], [0.68, 0.17], [0.56, 0.22], [0.4, 0.2],
      [0.24, 0.21], [0.06, 0.27], [-0.14, 0.28], [-0.3, 0.23], [-0.38, 0.14], [-0.47, 0.11], [-0.62, 0.13]];
    b.line(catmull(outline, true, 10), { w: 1.15, r: 1.15 });
    var sulci = [
      [[-0.37, 0.1], [-0.2, 0.03], [0.02, -0.02], [0.2, -0.07], [0.33, -0.15]],          // lateral (Sylvian) fissure
      [[0.04, -0.45], [0.0, -0.33], [0.05, -0.22], [-0.02, -0.08]],                      // central sulcus
      [[-0.1, -0.44], [-0.14, -0.31], [-0.09, -0.2], [-0.14, -0.08]],                    // precentral
      [[0.18, -0.42], [0.14, -0.3], [0.19, -0.18], [0.15, -0.09]],                       // postcentral
      [[-0.6, -0.2], [-0.45, -0.27], [-0.3, -0.29], [-0.18, -0.26]],                     // superior frontal
      [[-0.64, -0.04], [-0.5, -0.11], [-0.36, -0.11], [-0.22, -0.15]],                   // inferior frontal
      [[0.2, -0.25], [0.33, -0.24], [0.45, -0.18], [0.56, -0.08]],                       // intraparietal
      [[-0.27, 0.16], [-0.05, 0.1], [0.16, 0.06], [0.34, 0.0], [0.44, -0.04]],           // superior temporal
      [[-0.17, 0.23], [0.04, 0.19], [0.22, 0.15], [0.38, 0.12]],                         // inferior temporal
      [[0.55, 0.12], [0.6, 0.02], [0.6, -0.08]]                                          // occipital
    ];
    sulci.forEach(function (s, i) { b.line(catmull(s, false, 8), { a: i < 2 ? 0.85 : 0.55, w: 0.85 }); });
    // cerebellum with folia, and the brainstem
    b.line(catmull([[0.26, 0.24], [0.4, 0.22], [0.58, 0.23], [0.66, 0.3], [0.6, 0.39], [0.44, 0.42], [0.3, 0.38]], false, 8), { w: 1, r: 1.1 });
    [[[0.36, 0.28], [0.48, 0.27], [0.6, 0.3]], [[0.36, 0.33], [0.48, 0.33], [0.6, 0.35]], [[0.38, 0.38], [0.5, 0.385], [0.58, 0.39]]]
      .forEach(function (f) { b.line(catmull(f, false, 6), { a: 0.5, w: 0.7 }); });
    b.line(catmull([[0.12, 0.27], [0.16, 0.38], [0.18, 0.5]], false, 6), { w: 0.9 });
    b.line(catmull([[0.27, 0.27], [0.28, 0.38], [0.29, 0.5]], false, 6), { w: 0.9 });
    var pts = b.sample(n);
    pts.forEach(function (p) { p.grp = 1; });
    return fit(pts, 1.5, 0.88);
  }

  // ---- shape 3: a network (nodes + edges) ----
  function network(n, wide) {
    seed = 11;
    var b = new Builder(), nodes = [], W = wide ? 0.95 : 0.8, H = 0.42, tries = 0;
    var want = wide ? 30 : 22, minD = wide ? 0.16 : 0.15;
    while (nodes.length < want && tries++ < 5000) {
      var x = (rnd() * 2 - 1) * W, y = (rnd() * 2 - 1) * H;
      if ((x * x) / (W * W) + (y * y) / (H * H) > 1) continue;
      if (nodes.some(function (q) { return Math.hypot(q[0] - x, q[1] - y) < minD; })) continue;
      nodes.push([x, y]);
    }
    var edges = {}, deg = nodes.map(function () { return 0; });
    function add(i, j) { var k = i < j ? i + "-" + j : j + "-" + i; if (!edges[k] && i !== j) { edges[k] = [i, j]; deg[i]++; deg[j]++; } }
    nodes.forEach(function (p, i) {
      var near = nodes.map(function (q, j) { return [Math.hypot(q[0] - p[0], q[1] - p[1]), j]; }).sort(function (a, c) { return a[0] - c[0]; });
      add(i, near[1][1]); add(i, near[2][1]); if (rnd() < 0.45) add(i, near[3][1]);
    });
    for (var e = 0; e < 4; e++) add(Math.floor(rnd() * nodes.length), Math.floor(rnd() * nodes.length)); // a few long-range links
    var ei = 0;
    Object.keys(edges).forEach(function (k) {
      var a = nodes[edges[k][0]], c = nodes[edges[k][1]];
      var dx = c[0] - a[0], dy = c[1] - a[1], L = Math.hypot(dx, dy), g = 0.03;
      b.line([[a[0] + dx / L * g, a[1] + dy / L * g], [c[0] - dx / L * g, c[1] - dy / L * g]], { a: 0.55, w: 1, r: 0.9, grp: 2 });
      b.strokes[b.strokes.length - 1].seed = (ei++ * 0.618) % 1;
    });
    nodes.forEach(function (p, i) {
      var hub = deg[i] >= 5, r = hub ? 0.03 : 0.012 + deg[i] * 0.0025;
      b.disc(p[0], p[1], r, { c: hub ? 1 : (deg[i] >= 4 ? 2 : 0), r: 1.25, grp: 2 });
      b.line(ellipse(p[0], p[1], r + 0.012, r + 0.012, 0, Math.PI * 2, 20), { a: 0.45, w: 0.6, r: 0.9, c: hub ? 1 : 0, grp: 2 });
    });
    return fit(b.sample(n), wide ? 1.8 : 1.5, 0.86);
  }

  // ---- DOM ----
  function el(tag, cls, parent) { var x = document.createElement(tag); if (cls) x.className = cls; if (parent) parent.appendChild(x); return x; }
  var cv = el("canvas", "dm-canvas", host);
  cv.setAttribute("role", "img");
  cv.setAttribute("aria-label", "Dots that rearrange into a network, a lipid molecule, and a brain");
  var ctx = cv.getContext("2d");

  var Wc = 0, Hc = 0, dpr = 1, targets = [], P = [], N = 0, cur = 0, wide = true;
  var morphStart = -1e9, shownAt = 0, pausedAt = 0, visible = true, mouse = { x: -9, y: -9 };

  function build() {
    var r = cv.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    Wc = r.width; Hc = r.height;
    cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr);
    var newWide = Wc / Hc > 2.1;
    var newN = Wc < 560 ? 360 : 480;   // few enough that dots stay separate, never a solid line
    if (newN !== N || newWide !== wide || !targets.length) {
      N = newN; wide = newWide; seed = 7;
      var lip = lipid(N, wide), br = brain(N), net = network(N, wide);
      targets = [net, lip, br];
      if (P.length !== N) {
        // start scattered, then gather into the first shape
        P = [];
        for (var i = 0; i < N; i++) P.push({ x: (rnd() * 2 - 1) * (Wc / Hc) * 0.5, y: rnd() - 0.5, fx: 0, fy: 0, t: null, fc: 0, curl: (rnd() - 0.5) * 0.35, jit: rnd() * 6.28, dx: 0, dy: 0 });
        P.forEach(function (p) { p.fx = p.x; p.fy = p.y; });
        assign(cur, reduce);
      } else assign(cur, true);
    }
  }

  // pair dots with targets by sorting both along x, so they flow sideways in a wave
  function assign(i, instant) {
    var T = targets[i].slice().sort(function (a, c) { return a.x - c.x; });
    var idx = P.map(function (_, k) { return k; }).sort(function (a, c) { return P[a].x - P[c].x; });
    var now = performance.now();
    idx.forEach(function (k, j) {
      var p = P[k];
      p.fx = p.x; p.fy = p.y; p.fc = p.t ? p.t.c : 0; p.fa = p.t ? p.t.a : 0.4; p.fr = p.t ? p.t.r : 1;
      p.t = T[j];
      if (instant) { p.x = p.fx = p.t.x; p.y = p.fy = p.t.y; }
    });
    morphStart = instant ? -1e9 : now;
    cur = i; shownAt = now;
    host.setAttribute("data-shape", SHAPES[i].key);
  }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function mix(a, c, t) { return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]; }

  var HOLD = CYCLE_MS / SHAPES.length;
  function draw(now) {
    var dark = document.documentElement.classList.contains("dark") || document.body.classList.contains("dark");
    var pal = dark ? PAL.dark : PAL.light;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, Wc, Hc);
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    var s = Hc, ox = Wc / 2, oy = Hc / 2, tt = now / 1000;
    var mx = (mouse.x - ox) / s, my = (mouse.y - oy) / s;
    for (var i = 0; i < P.length; i++) {
      var p = P[i], T = p.t;
      // progress for this dot: a wave that sweeps left to right
      var delay = ((T.x / (Wc / Hc)) + 0.5) * STAGGER_MS;
      var raw = Math.min(1, Math.max(0, (now - morphStart - delay) / (MORPH_MS - STAGGER_MS)));
      var e = ease(raw);
      var x, y;
      if (raw < 1) {
        var dx = T.x - p.fx, dy = T.y - p.fy, arc = Math.sin(Math.PI * e) * p.curl;
        x = p.fx + dx * e - dy * arc; y = p.fy + dy * e + dx * arc;
      } else { x = T.x; y = T.y; }
      p.x = x; p.y = y;
      var settle = raw >= 1 ? 1 : 0;
      var glow = 0;
      if (!reduce) {
        // gentle breathing once settled
        x += Math.sin(tt * 0.9 + p.jit) * 0.0025 * settle; y += Math.cos(tt * 0.7 + p.jit) * 0.0025 * settle;
        // the cursor softly pushes dots aside
        var ddx = x - mx, ddy = y - my, d2 = ddx * ddx + ddy * ddy;
        var push = d2 < 0.012 ? (0.012 - d2) / 0.012 : 0;
        p.dx += (ddx * push * 0.5 - p.dx) * 0.12; p.dy += (ddy * push * 0.5 - p.dy) * 0.12;
        x += p.dx; y += p.dy;
        // shape-specific shimmer
        if (T.grp === 2 && !T.node) glow = Math.pow(Math.max(0, Math.cos(6.283 * (T.ph - tt * 0.45 + (T.sd || 0)))), 14);  // signals along edges
        else if (T.grp === 1) glow = Math.pow(Math.max(0, Math.cos((T.x * 2.2 - tt * 1.1))), 20) * 0.8;                       // activity sweeping across cortex
        else glow = Math.pow(Math.max(0, Math.cos((T.x * 3 + T.y * 2 - tt * 0.8))), 24) * 0.6;                                 // shimmer across the molecule
        glow *= settle;
      }
      var c = raw < 1 ? mix(pal[p.fc], pal[T.c], e) : pal[T.c];
      if (glow > 0.01 && T.grp !== 0) c = mix(c, pal[T.grp === 1 ? 2 : 1], glow * 0.8);
      var a = (raw < 1 ? p.fa + (T.a - p.fa) * e : T.a) + glow * 0.5;
      var r = ((raw < 1 ? p.fr + (T.r - p.fr) * e : T.r) * 1.1 + glow * 0.3) * (Wc < 560 ? 0.9 : 1);
      ctx.fillStyle = "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + Math.min(1, a) + ")";
      ctx.beginPath(); ctx.arc(ox + x * s, oy + y * s, r, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function loop(now) {
    if (visible && !document.hidden) {
      if (!reduce && now - shownAt > HOLD) assign((cur + 1) % SHAPES.length, false);
      draw(now);
    }
    if (!reduce) requestAnimationFrame(loop);
  }

  // pause the timer while off screen or in a background tab, so nobody misses a shape
  function pause() { pausedAt = performance.now(); }
  function resume() { if (pausedAt) { var d = performance.now() - pausedAt; shownAt += d; morphStart += d; pausedAt = 0; } }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { var v = es[0].isIntersecting; if (v && !visible) resume(); if (!v && visible) pause(); visible = v; }).observe(cv);
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); else resume(); });
  cv.addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
  cv.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });
  var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { build(); if (reduce) draw(performance.now()); }, 120); });
  // redraw on theme toggle when motion is off
  new MutationObserver(function () { if (reduce) draw(performance.now()); }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  build();
  // small hook for testing and for other scripts: dotmorph.show(2) jumps to the brain
  window.dotmorph = { show: function (i) { assign(i, true); draw(performance.now()); }, morphFrame: function (i, f) { assign(i, false); var t = morphStart + f * MORPH_MS; draw(t); } };
  if (reduce) draw(performance.now());
  else { morphStart = performance.now() + 250; shownAt = morphStart; requestAnimationFrame(loop); }
})();
