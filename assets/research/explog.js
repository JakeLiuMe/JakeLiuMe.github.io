/* Note 05: paired results from Yu et al. (2026), arXiv:2611.18856v1, Table 3 (preprint, not peer reviewed).
   Ten independent source runs; each continued ten rounds with and without the Self-Improvement Memory (SIM).
   Values transcribed from the paper; also saved as /research/data/sim-table3.csv. */
(function () {
  const svg = document.getElementById('pv'); if (!svg) return;
  const tip = document.getElementById('pv-tip'), host = svg.parentNode;
  const T3 = [[1, 18.18, 20.61, 22.42], [2, 16.97, 17.58, 19.39], [3, 17.58, 20.00, 20.61], [4, 18.18, 18.18, 23.64], [5, 17.58, 18.79, 20.61],
    [6, 19.39, 20.00, 23.64], [7, 18.79, 20.00, 21.82], [8, 18.18, 20.00, 19.39], [9, 19.39, 18.18, 23.03], [10, 19.39, 20.00, 22.42]]
    .map(([run, start, no, sim]) => ({ run, start, no, sim, d: Math.round((sim - no) * 100) / 100 }));
  let order = 'run';
  function draw() {
    const rows = T3.slice().sort((a, b) => (order === 'run' ? a.run - b.run : b.d - a.d));
    const f = R.frame(svg, { x: [0.4, 10.6], y: [16, 24.5], yt: [16, 18, 20, 22, 24], xt: [], m: { l: 40, r: 14, t: 18, b: 32 } });
    const yl = R.s('text', { x: f.m.l + 4, y: f.m.t - 4 }, svg); yl.textContent = '↑ held-out score';
    const xl = R.s('text', { x: f.W - f.m.r, y: f.H - 2, 'text-anchor': 'end' }, svg); xl.textContent = order === 'run' ? 'source run →' : 'source run, sorted by SIM advantage →';
    rows.forEach((p, i) => {
      const x = f.X(i + 1), up = p.sim >= p.no, col = up ? '#F07A5F' : '#8E8A84';
      const lab = R.s('text', { x, y: f.H - f.m.b + 17, 'text-anchor': 'middle' }, svg); lab.textContent = p.run;
      R.s('line', { x1: x - 9, x2: x + 9, y1: f.Y(p.start), y2: f.Y(p.start), stroke: 'rgba(244,240,230,0.45)', 'stroke-width': 2 }, svg);
      R.s('line', { x1: x, x2: x, y1: f.Y(p.no), y2: f.Y(p.sim), stroke: col, 'stroke-width': 3, 'stroke-opacity': 0.55 }, svg);
      R.s('circle', { cx: x, cy: f.Y(p.no), r: 5.5, fill: '#0E0F13', stroke: '#9ED3DC', 'stroke-width': 2 }, svg);
      const c = R.s('circle', { cx: x, cy: f.Y(p.sim), r: 6.5, fill: col, stroke: '#0E0F13', tabindex: 0, 'aria-label': `Run ${p.run}: start ${p.start}, without SIM ${p.no}, with SIM ${p.sim}, difference ${p.d}` }, svg);
      const hit = R.s('rect', { x: x - 16, width: 32, y: f.m.t, height: f.H - f.m.t - f.m.b, fill: 'transparent' }, svg);
      const on = () => { const b = c.getBoundingClientRect(), h = host.getBoundingClientRect(); R.tip(tip, host, b.left - h.left, b.top - h.top, `<span class="tip__h">Source run ${p.run}</span>Start <b>${p.start.toFixed(2)}</b><br>Without SIM <b>${p.no.toFixed(2)}</b> · with SIM <b>${p.sim.toFixed(2)}</b><br>Difference <b>${p.d > 0 ? '+' : '−'}${Math.abs(p.d).toFixed(2)}</b><br><small>Yu et al. 2026, Table 3</small>`); };
      [c, hit].forEach((el) => { el.addEventListener('pointerenter', on); el.addEventListener('click', on); el.addEventListener('pointerleave', () => tip.classList.remove('on')); });
      c.addEventListener('focus', on); c.addEventListener('blur', () => tip.classList.remove('on'));
    });
  }
  R.seg(document.getElementById('pv-view'), (v) => { order = v; draw(); });
  draw(); addEventListener('resize', draw);
})();
