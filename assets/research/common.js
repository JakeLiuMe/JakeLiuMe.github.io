/* Shared helpers for research notes. No dependencies. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const R = {};
  R.reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  R.s = (tag, attrs, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  R.pct = (v, d = 1) => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(d) + '%';
  R.pctU = (v, d = 1) => (v * 100).toFixed(d) + '%';
  R.lerp = (a, b, t) => a + (b - a) * t;
  R.mix = (c1, c2, t) => c1.map((v, i) => Math.round(v + (c2[i] - v) * t));
  // coral -> warm grey -> light cyan, the palette of the ridge chart
  R.ramp = (t) => {
    const A = [240, 122, 95], B = [158, 152, 146], C = [158, 211, 220];
    return t < 0.5 ? R.mix(A, B, t / 0.5) : R.mix(B, C, (t - 0.5) / 0.5);
  };
  R.rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // Seeded RNG (mulberry32) so every simulation is reproducible
  R.rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Segmented control: buttons with data-v inside el; cb(value)
  R.seg = (el, cb) => {
    if (!el) return;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      cb(b.dataset.v);
    });
  };
  // Minimal SVG plot frame. Returns helpers for scales.
  R.frame = (svg, opt) => {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const W = svg.clientWidth || 520, H = svg.clientHeight || 220;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const m = Object.assign({ l: 44, r: 12, t: 12, b: 30 }, opt.m || {});
    const [x0, x1] = opt.x, [y0, y1] = opt.y;
    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
    const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
    (opt.yt || []).forEach((v) => {
      R.s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'gr' }, svg);
      const t = R.s('text', { x: m.l - 7, y: Y(v) + 4, 'text-anchor': 'end' }, svg); t.textContent = opt.yf ? opt.yf(v) : v;
    });
    (opt.xt || []).forEach((v) => {
      const t = R.s('text', { x: X(v), y: H - m.b + 17, 'text-anchor': 'middle' }, svg); t.textContent = opt.xf ? opt.xf(v) : v;
    });
    R.s('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'ax' }, svg);
    if (opt.xl) { const t = R.s('text', { x: W - m.r, y: H - 2, 'text-anchor': 'end' }, svg); t.textContent = opt.xl; }
    return { X, Y, W, H, m };
  };
  R.path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  R.tip = (tip, host, x, y, html) => {
    tip.innerHTML = html; tip.classList.add('on');
    const w = tip.offsetWidth, h = tip.offsetHeight, hw = host.clientWidth;
    tip.style.left = Math.min(Math.max(8, x + 14), hw - w - 8) + 'px';
    tip.style.top = Math.max(8, y - h - 12) + 'px';
  };
  window.R = R;
})();
