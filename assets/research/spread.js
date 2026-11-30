/* 3D density ridge: how BTC's return distribution spreads with horizon. Public data. */
(async function () {
  if (!document.getElementById('ridge')) return;
  const data = await (await fetch('/research/data/spread.json')).json();
  const cv = document.getElementById('ridge'), ctx = cv.getContext('2d');
  const host = cv.parentElement, tip = document.getElementById('ridge-tip');
  const XR = 0.62;                     // log-return half-range shown
  const gi = data.grid.map((g, k) => [g, k]).filter(([g]) => Math.abs(g) <= XR).map(([, k]) => k);
  const N = data.horizons.length, D = 2.3;  // depth of the ridge in world units
  let regime = 'full', scale = 'sqrt', yaw = -0.5, pitch = 0.46, auto = !R.reduce, t0 = performance.now();
  let shown = curvesOf(regime), from = shown, to = shown, tStart = 0, hover = -1, dragging = null;

  function curvesOf(k) { return data.regimes[k].curves.map((c) => c.dens.slice()); }
  const peakAll = Math.max(...Object.values(data.regimes).flatMap((r) => r.curves.map((c) => Math.max(...c.dens))));
  const hgt = (d) => (scale === 'sqrt' ? Math.sqrt(d / peakAll) : d / peakAll) * 1.05;
  const xw = (g) => (g / XR) * 1.1;   // world x
  const zw = (i) => (i / (N - 1)) * D; // world depth
  const dayZ = (t) => ((t - 1) / (data.horizons[N - 1] - 1)) * D;

  let W, H, dpr, fit = { sc: 1, cx: 0, cy: 0 };
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Fit the scene's bounding box (at the resting camera) to the canvas
    fit = { sc: 1, cx: 0, cy: 0 };
    const pts = [];
    [-1.16, 1.16].forEach((x) => [-0.08, D].forEach((z) => pts.push(proj(x, 0, z, yaw))));
    pts.push(proj(-1.16, hgt(peakAll), -0.08, yaw));
    pts.push(proj(0, hgt(peakAll), 0, yaw));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    const padX = W < 600 ? 36 : 70, padT = W < 600 ? 24 : 40, padB = W < 600 && host.hasAttribute('data-ridge-home') ? 56 : 34;
    const LBL = 44; // room for the depth labels on the right
    const sc = Math.min((W - 2 * padX - LBL) / bw, (H - padT - padB) / bh);
    fit = { sc, cx: (W - LBL) / 2 - ((Math.min(...xs) + Math.max(...xs)) / 2) * sc, cy: padT - Math.min(...ys) * sc + ((H - padT - padB) - bh * sc) / 2 };
  }
  function proj(x, y, z, yw) {
    const zc = z - D / 2;
    const c = Math.cos(yw), s = Math.sin(yw);
    let X = x * c - zc * s, Z = x * s + zc * c, Y = y;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const Y2 = Y * cp + Z * sp, Z2 = -Y * sp + Z * cp;
    const f = 5.2, k = f / (f + Z2 + 1.4);
    return [fit.cx + X * k * fit.sc, fit.cy - Y2 * k * fit.sc, Z2];
  }
  function line(pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); }
  const TICKS = [-0.4, -0.2, 0, 0.25, 0.5];    // simple price changes, placed at log(1+c)

  let polys = [];
  function draw(now) {
    const yw = yaw + (auto ? 0.16 * Math.sin((now - t0) / 4200) : 0);
    const a = tStart ? Math.min(1, (now - tStart) / 650) : 1, e = 1 - Math.pow(1 - a, 3);
    if (a < 1) shown = from.map((c, i) => c.map((v, k) => R.lerp(v, to[i][k], e))); else shown = to;
    ctx.clearRect(0, 0, W, H);
    const reg = data.regimes[regime].curves;

    // floor grid
    ctx.lineWidth = 1;
    TICKS.forEach((c) => {
      const x = xw(Math.log(1 + c)); const p0 = proj(x, 0, -0.08, yw), p1 = proj(x, 0, D + 0.05, yw);
      ctx.strokeStyle = c === 0 ? 'rgba(244,240,230,0.16)' : 'rgba(244,240,230,0.06)'; line([p0, p1]); ctx.stroke();
      ctx.fillStyle = '#8E8A84'; ctx.font = '11px Inter, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(c === 0 ? '0%' : (c > 0 ? '+' : '−') + Math.abs(c * 100) + '%', p0[0], p0[1] + 18);
    });
    [0, 9, N - 1].forEach((i) => {
      const p0 = proj(-1.16, 0, zw(i), yw), p1 = proj(1.16, 0, zw(i), yw);
      ctx.strokeStyle = 'rgba(244,240,230,0.05)'; line([p0, p1]); ctx.stroke();
      ctx.fillStyle = '#8E8A84'; ctx.textAlign = 'left'; ctx.fillText(data.horizons[i] + (i ? ' days' : ' day'), p1[0] + 8, p1[1] + 4);
    });

    // bootstrap paths on the floor
    data.paths.forEach((p, j) => {
      const pts = p.map((v, t) => proj(xw(Math.max(-XR, Math.min(XR, v))), 0, dayZ(Math.max(t, 0.6)), yw));
      ctx.strokeStyle = j % 3 ? 'rgba(158,211,220,0.42)' : 'rgba(240,122,95,0.5)'; ctx.lineWidth = 0.9; line(pts); ctx.stroke();
    });
    // 5-95% envelopes: empirical vs sqrt-time normal
    const env = (fn, col, dash) => {
      [0, 1].forEach((side) => {
        const pts = reg.map((c, i) => proj(xw(Math.max(-XR, Math.min(XR, fn(c, side)))), 0, zw(i), yw));
        ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = 1.3; line(pts); ctx.stroke(); ctx.setLineDash([]);
      });
    };
    env((c, s) => (s ? c.q[4] : c.q[0]), 'rgba(228,183,190,0.85)', []);
    env((c, s) => (s ? 1 : -1) * 1.645 * c.sd_sqrt, 'rgba(244,240,230,0.55)', [3, 4]);

    // vertical axis (density) at the front-left
    const base = proj(-1.16, 0, -0.08, yw), top = proj(-1.16, hgt(peakAll), -0.08, yw);
    ctx.strokeStyle = 'rgba(244,240,230,0.35)'; ctx.lineWidth = 1; line([base, top]); ctx.stroke();
    for (let k = 1; k <= 5; k++) {
      const p = proj(-1.16, (hgt(peakAll) * k) / 5, -0.08, yw);
      ctx.beginPath(); ctx.moveTo(p[0] - 5, p[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
    }
    ctx.fillStyle = '#8E8A84'; ctx.textAlign = 'left'; ctx.fillText(scale === 'sqrt' ? 'density (√ scale)' : 'density', top[0] - 4, top[1] - 10);

    // ridges, far to near
    const order = shown.map((c, i) => [i, proj(0, 0, zw(i), yw)[2]]).sort((p, q) => q[1] - p[1]);
    polys = [];
    order.forEach(([i]) => {
      const col = R.ramp(i / (N - 1)), z = zw(i), dens = shown[i];
      const pts = gi.map((k) => proj(xw(data.grid[k]), hgt(dens[k]), z, yw));
      const b0 = proj(xw(data.grid[gi[0]]), 0, z, yw), b1 = proj(xw(data.grid[gi[gi.length - 1]]), 0, z, yw);
      line([b0, ...pts, b1]); ctx.closePath();
      ctx.fillStyle = 'rgba(14,15,19,0.42)'; ctx.fill();
      const g = ctx.createLinearGradient(0, Math.min(...pts.map((p) => p[1])), 0, b0[1]);
      g.addColorStop(0, R.rgba(col, i === hover ? 0.34 : 0.18)); g.addColorStop(1, R.rgba(col, 0.0));
      ctx.fillStyle = g; ctx.fill();
      line(pts); ctx.strokeStyle = R.rgba(col, hover < 0 || i === hover ? 1 : 0.45);
      ctx.lineWidth = i === hover ? 2.6 : i === 0 ? 2 : 1.25; ctx.stroke();
      polys[i] = pts;
    });
    if (!host.classList.contains('is-live')) host.classList.add('is-live');
    if (visible) requestAnimationFrame(draw); else running = false;
  }

  function nearest(mx, my) {
    let best = -1, bd = 16;
    polys.forEach((pts, i) => { if (!pts) return; for (const p of pts) { const d = Math.hypot(p[0] - mx, p[1] - my); if (d < bd) { bd = d; best = i; } } });
    return best;
  }
  function showTip(i, mx, my) {
    const c = data.regimes[regime].curves[i];
    const q = (v) => R.pct(Math.exp(v) - 1, 1);
    R.tip(tip, host, mx, my, `<span class="tip__h">${c.h}-day horizon · ${data.regimes[regime].label}</span>
      Middle 90% of outcomes: <b>${q(c.q[0])}</b> to <b>${q(c.q[4])}</b><br>
      Spread (sd of log return): <b>${R.pctU(c.sd)}</b>, vs <b>${R.pctU(c.sd_sqrt)}</b> if it grew with √time<br>
      Excess kurtosis: <b>${c.exkurt.toFixed(1)}</b> · ${c.n.toLocaleString()} overlapping windows`);
  }
  cv.addEventListener('pointerdown', (e) => { dragging = [e.clientX, e.clientY, yaw, pitch]; auto = false; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
  cv.addEventListener('pointerup', () => (dragging = null));
  cv.addEventListener('pointercancel', () => (dragging = null));
  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (dragging) {
      yaw = dragging[2] + (e.clientX - dragging[0]) * 0.006;
      pitch = Math.max(0.1, Math.min(1.0, dragging[3] + (e.clientY - dragging[1]) * 0.004));
      return;
    }
    hover = nearest(mx, my);
    if (hover >= 0) showTip(hover, mx, my); else tip.classList.remove('on');
  });
  cv.addEventListener('pointerleave', () => { hover = -1; tip.classList.remove('on'); });

  R.seg(document.getElementById('seg-regime'), (v) => { regime = v; from = shown; to = curvesOf(v); tStart = performance.now(); minis(); });
  R.seg(document.getElementById('seg-scale'), (v) => { scale = v; });

  function minis() {
    if (!document.getElementById('mini-sd')) return;
    const reg = data.regimes[regime].curves, hs = reg.map((c) => c.h);
    // spread vs horizon
    let svg = document.getElementById('mini-sd');
    const ymax = Math.ceil(Math.max(...Object.values(data.regimes).flatMap((r) => r.curves.map((c) => c.sd))) * 20) / 20;
    let f = R.frame(svg, { x: [0, 60], y: [0, ymax], yt: [0, 0.1, 0.2, 0.3].filter((v) => v <= ymax), yf: (v) => v * 100 + '%', xt: [1, 15, 30, 45, 58], xl: 'horizon, days' });
    R.s('path', { d: R.path(reg.map((c) => [f.X(c.h), f.Y(c.sd_sqrt)])), fill: 'none', stroke: 'rgba(244,240,230,0.6)', 'stroke-dasharray': '3 4', 'stroke-width': 1.4 }, svg);
    R.s('path', { d: R.path(reg.map((c) => [f.X(c.h), f.Y(c.sd)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2.2 }, svg);
    reg.forEach((c) => R.s('circle', { cx: f.X(c.h), cy: f.Y(c.sd), r: 2.6, fill: '#F07A5F' }, svg));
    const last = reg[reg.length - 1];
    const tx = R.s('text', { x: f.X(last.h) - 4, y: f.Y(last.sd) - 10, 'text-anchor': 'end', fill: '#F4F0E6' }, svg);
    tx.textContent = `variance ratio ${last.vr.toFixed(2)} at ${last.h} days`;
    // kurtosis bars
    svg = document.getElementById('mini-k');
    const km = Math.max(4, Math.ceil(Math.max(...reg.map((c) => c.exkurt))));
    f = R.frame(svg, { x: [-1, 61], y: [Math.min(0, Math.floor(Math.min(...reg.map((c) => c.exkurt)))), km], yt: [0, Math.round(km / 2), km], xt: [1, 15, 30, 45, 58], xl: 'horizon, days' });
    reg.forEach((c, i) => {
      const y0 = f.Y(0), y1 = f.Y(c.exkurt);
      R.s('rect', { x: f.X(c.h) - 5, width: 10, y: Math.min(y0, y1), height: Math.max(1, Math.abs(y1 - y0)), rx: 2, fill: R.rgba(R.ramp(i / (N - 1)), 0.9) }, svg)
        .appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'title')).textContent = `${c.h} days: excess kurtosis ${c.exkurt.toFixed(2)}`;
    });
    R.s('line', { x1: f.X(-1), x2: f.X(61), y1: f.Y(0), y2: f.Y(0), stroke: 'rgba(244,240,230,0.3)' }, svg);
    // reference: independent days divide 1-day excess kurtosis by h
    const k1 = reg[0].exkurt / reg[0].h;
    R.s('path', { d: R.path(reg.map((c) => [f.X(c.h), f.Y(k1 / c.h)])), fill: 'none', stroke: 'rgba(244,240,230,0.75)', 'stroke-dasharray': '3 3', 'stroke-width': 1.4 }, svg);
    const t3 = R.s('text', { x: f.X(8), y: f.Y(Math.min(km * 0.55, k1 / 4)) - 4, 'text-anchor': 'start' }, svg); t3.textContent = 'independent days: k₁ / h';
    const t2 = R.s('text', { x: f.X(61), y: f.Y(0) - 6, 'text-anchor': 'end' }, svg); t2.textContent = 'normal = 0';
  }
  // Only animate while the chart is on screen
  let visible = true, running = true;
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible && !running) { running = true; requestAnimationFrame(draw); }
  }).observe(cv);
  size(); minis(); requestAnimationFrame(draw);
  addEventListener('resize', () => { size(); minis(); });
})();
