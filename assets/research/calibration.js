/* Reliability diagram, Brier decomposition, sharpness and skill-by-lead. Public NWS data. */
(async function () {
  const D = await (await fetch('/research/data/calibration.json')).json();
  const COL = { GFS: '#F07A5F', NAM: '#9ED3DC' };
  let mode = 'GFS';
  const host = document.getElementById('rel-host'), tip = document.getElementById('rel-tip');

  function reliability() {
    const svg = document.getElementById('rel');
    const models = mode === 'both' ? ['GFS', 'NAM'] : [mode];
    const f = R.frame(svg, { x: [0, 1], y: [0, 1], m: { l: 52, r: 18, t: 18, b: 44 }, yt: [0, .2, .4, .6, .8, 1], xt: [0, .2, .4, .6, .8, 1], yf: (v) => Math.round(v * 100) + '%', xf: (v) => Math.round(v * 100) + '%' });
    const base = D.models[models[0]].base_rate;
    // positive-skill region (closer to the diagonal than to climatology)
    const ns = (x) => (x + base) / 2;
    [[[0, 0], [0, ns(0)], [base, base], [base, 0]], [[base, base], [1, ns(1)], [1, 1], [base, 1]]].forEach((poly) =>
      R.s('path', { d: R.path(poly.map(([x, y]) => [f.X(x), f.Y(y)])) + 'Z', fill: 'rgba(228,183,190,0.045)' }, svg));
    R.s('line', { x1: f.X(0), y1: f.Y(ns(0)), x2: f.X(1), y2: f.Y(ns(1)), stroke: 'rgba(228,183,190,0.35)', 'stroke-dasharray': '2 5' }, svg);
    R.s('line', { x1: f.X(0), y1: f.Y(base), x2: f.X(1), y2: f.Y(base), stroke: 'rgba(244,240,230,0.28)', 'stroke-dasharray': '4 4' }, svg);
    R.s('line', { x1: f.X(0), y1: f.Y(0), x2: f.X(1), y2: f.Y(1), stroke: 'rgba(244,240,230,0.55)', 'stroke-width': 1.2 }, svg);
    const ang = -Math.atan2(f.Y(0) - f.Y(1), f.X(1) - f.X(0)) * 180 / Math.PI, lx = f.X(0.86), ly = f.Y(0.86) + 16;
    let t = R.s('text', { x: lx, y: ly, 'text-anchor': 'middle', transform: `rotate(${ang} ${lx} ${ly})`, fill: '#cfc8bb' }, svg); t.textContent = 'perfectly calibrated';
    t = R.s('text', { x: f.X(0.99), y: f.Y(base) + 15, 'text-anchor': 'end' }, svg); t.textContent = `base rate ${(base * 100).toFixed(1)}%`;
    t = R.s('text', { x: f.X(0.985), y: f.Y(ns(0.985)) + 15, 'text-anchor': 'end', fill: '#b9939a' }, svg); t.textContent = 'no-skill line';
    t = R.s('text', { x: f.X(0.5), y: f.H - 6, 'text-anchor': 'middle' }, svg); t.textContent = 'forecast probability of rain (PoP12)';
    t = R.s('text', { x: 14, y: f.Y(0.5), transform: `rotate(-90 14 ${f.Y(0.5)})`, 'text-anchor': 'middle' }, svg); t.textContent = 'how often it actually rained';
    const nmax = Math.max(...models.flatMap((m) => D.models[m].bins.map((b) => b.n)));
    models.forEach((m, mi) => {
      const bins = D.models[m].bins, c = COL[m], dx = models.length > 1 ? (mi ? 5 : -5) : 0;
      R.s('path', { d: R.path(bins.map((b) => [f.X(b.mean_fc) + dx, f.Y(b.obs)])), fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-opacity': 0.9 }, svg);
      bins.forEach((b) => {
        const x = f.X(b.mean_fc) + dx;
        R.s('line', { x1: x, x2: x, y1: f.Y(b.ci_lo), y2: f.Y(b.ci_hi), stroke: c, 'stroke-width': 1.4, 'stroke-opacity': 0.8 }, svg);
        const dot = R.s('circle', { cx: x, cy: f.Y(b.obs), r: 3.5 + 9 * Math.sqrt(b.n / nmax), fill: c, 'fill-opacity': 0.28, stroke: c, 'stroke-width': 1.6, tabindex: 0 }, svg);
        const html = `<span class="tip__h">${m} MOS · forecasts of ${b.lo}–${b.hi - 1 + (b.hi === 100 ? 1 : 0)}%</span>
          Average forecast <b>${(b.mean_fc * 100).toFixed(1)}%</b><br>
          It rained in <b>${(b.obs * 100).toFixed(1)}%</b> of <b>${b.n.toLocaleString()}</b> cases<br>
          95% interval ${(b.ci_lo * 100).toFixed(1)}–${(b.ci_hi * 100).toFixed(1)}%`;
        const show = () => { const r = host.getBoundingClientRect(), d = dot.getBoundingClientRect(); R.tip(tip, host, d.left - r.left + d.width / 2, d.top - r.top, html); dot.setAttribute('fill-opacity', 0.7); };
        const hide = () => { tip.classList.remove('on'); dot.setAttribute('fill-opacity', 0.28); };
        dot.addEventListener('pointerenter', show); dot.addEventListener('focus', show);
        dot.addEventListener('pointerleave', hide); dot.addEventListener('blur', hide);
      });
    });
  }

  function decomposition() {
    const el = document.getElementById('decomp'); el.innerHTML = '';
    const models = mode === 'both' ? ['GFS', 'NAM'] : [mode];
    models.forEach((m) => {
      const s = D.models[m], c = COL[m], mx = s.uncertainty;
      const row = (k, v, w, col, sign) => `<div class="dc-row"><span class="dc-k">${k}</span><span class="dc-bar"><i style="width:${(100 * w / mx).toFixed(1)}%;background:${col}"></i></span><span class="dc-v">${sign}${v.toFixed(4)}</span></div>`;
      el.insertAdjacentHTML('beforeend', `<div class="dc"><p class="dc-h" style="color:${c}">${m} MOS · ${s.n.toLocaleString()} forecasts</p>
        ${row('Uncertainty', s.uncertainty, s.uncertainty, 'rgba(244,240,230,0.28)', '')}
        ${row('− Resolution', s.resolution, s.resolution, c, '−')}
        ${row('+ Reliability', s.reliability, Math.max(s.reliability, mx * 0.004), '#E4B7BE', '+')}
        ${row('= Brier score', s.brier, s.brier, 'rgba(244,240,230,0.75)', '')}
        <p class="dc-bss"><b>${s.bss.toFixed(2)}</b> Brier skill score vs. climatology (${s.brier_climatology.toFixed(4)})</p></div>`);
    });
  }

  function sharpness() {
    const svg = document.getElementById('sharp');
    const models = mode === 'both' ? ['GFS', 'NAM'] : [mode];
    const mx = Math.max(...models.flatMap((m) => D.sharpness[m]));
    const f = R.frame(svg, { x: [0, 100], y: [2, 4], m: { l: 44, r: 22, t: 8, b: 26 }, yt: [2, 3, 4], yf: (v) => (10 ** v).toLocaleString(), xt: [0, 50, 100], xf: (v) => v + '%' });
    models.forEach((m, mi) => D.sharpness[m].forEach((n, i) => {
      const w = (f.X(10) - f.X(0)) / models.length - 2, x = f.X(i * 10) + 1 + mi * (w + 1);
      R.s('rect', { x, width: w, y: f.Y(Math.log10(n)), height: f.Y(2) - f.Y(Math.log10(n)), rx: 2, fill: COL[m], 'fill-opacity': 0.75 }, svg)
        .appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'title')).textContent = `${m}: ${n.toLocaleString()} forecasts of ${i * 10}–${i * 10 + 9}%`;
    }));
  }

  function lead() {
    const svg = document.getElementById('lead');
    const f = R.frame(svg, { x: [20, 76], y: [0.3, 0.7], yt: [0.3, 0.4, 0.5, 0.6, 0.7], yf: (v) => v.toFixed(1), xt: [24, 36, 48, 60, 72], xf: (v) => v + 'h', xl: 'lead time' });
    ['GFS', 'NAM'].forEach((m) => {
      const L = D.by_lead[m];
      R.s('path', { d: R.path(L.map((p) => [f.X(p.lead), f.Y(p.bss)])), fill: 'none', stroke: COL[m], 'stroke-width': 2.2, opacity: mode === 'both' || mode === m ? 1 : 0.25 }, svg);
      L.forEach((p) => R.s('circle', { cx: f.X(p.lead), cy: f.Y(p.bss), r: 3, fill: COL[m], opacity: mode === 'both' || mode === m ? 1 : 0.25 }, svg)
        .appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'title')).textContent = `${m} ${p.lead}h: BSS ${p.bss.toFixed(2)}, ${p.n.toLocaleString()} forecasts`);
      const e = L[L.length - 1]; const t = R.s('text', { x: f.X(e.lead) + 6, y: f.Y(e.bss) + 4, fill: COL[m] }, svg); t.textContent = m;
    });
  }
  const all = () => { reliability(); decomposition(); sharpness(); lead(); };
  R.seg(document.getElementById('seg-model'), (v) => { mode = v; all(); });
  all(); addEventListener('resize', all);
})();
