/* Predicted vs observed effect for a synthetic log of system changes. Illustrative data only. */
(function () {
  const svg = document.getElementById('pv'); if (!svg) return;
  const tip = document.getElementById('pv-tip'), host = svg.parentNode;
  const r = R.rng(20261113);
  const AREAS = ['Data quality', 'Pipeline plumbing', 'Monitoring', 'Risk controls', 'Reporting'];
  const norm = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  // 48 logged changes. Early predictions are optimistic and noisy; later ones tighten as the log grows.
  const pts = Array.from({ length: 48 }, (_, i) => {
    const t = i / 47, pred = Math.round((0.4 + r() * 4.6) * 10) / 10;
    const bias = 1.6 * (1 - t), noise = (1.9 - 1.2 * t) * norm();
    const obs = Math.round((pred * (0.55 + 0.4 * t) - bias * 0.5 + noise) * 10) / 10;
    const decision = obs >= Math.max(0.5, pred * 0.5) ? 'kept' : obs > 0 ? 'revised' : 'reverted';
    return { i: i + 1, pred, obs, decision, area: AREAS[Math.floor(r() * AREAS.length)], late: i >= 24 };
  });
  const COL = { kept: '#F07A5F', revised: '#9ED3DC', reverted: '#8E8A84' };
  let view = 'all';
  function draw() {
    const show = pts.filter((p) => view === 'all' || (view === 'early' ? !p.late : p.late));
    const f = R.frame(svg, { x: [0, 5.5], y: [-4, 6], xt: [0, 1, 2, 3, 4, 5], yt: [-4, -2, 0, 2, 4, 6], xl: 'predicted effect →', m: { l: 40, r: 14, t: 14, b: 32 } });
    R.s('line', { x1: f.X(0), y1: f.Y(0), x2: f.X(5.5), y2: f.Y(5.5), stroke: 'rgba(244,240,230,0.35)', 'stroke-dasharray': '4 4' }, svg);
    R.s('line', { x1: f.X(0), y1: f.Y(0), x2: f.X(5.5), y2: f.Y(0), stroke: 'rgba(244,240,230,0.18)' }, svg);
    const lab = R.s('text', { x: f.X(5.4), y: f.Y(5.4) - 8, 'text-anchor': 'end' }, svg); lab.textContent = 'observed = predicted';
    const yl = R.s('text', { x: f.m.l + 4, y: f.m.t + 10 }, svg); yl.textContent = '↑ observed effect';
    // mean absolute error readout
    const mae = show.reduce((s, p) => s + Math.abs(p.obs - p.pred), 0) / show.length;
    const over = show.filter((p) => p.obs < p.pred).length / show.length;
    document.getElementById('pv-mae').textContent = mae.toFixed(2);
    document.getElementById('pv-over').textContent = Math.round(over * 100) + '%';
    document.getElementById('pv-kept').textContent = show.filter((p) => p.decision === 'kept').length + ' of ' + show.length;
    show.forEach((p) => {
      R.s('line', { x1: f.X(p.pred), x2: f.X(p.pred), y1: f.Y(p.pred), y2: f.Y(p.obs), stroke: COL[p.decision], 'stroke-opacity': 0.25 }, svg);
      const c = R.s('circle', { cx: f.X(p.pred), cy: f.Y(p.obs), r: 6, fill: COL[p.decision], 'fill-opacity': 0.85, stroke: '#0E0F13', tabindex: 0, 'aria-label': `Change ${p.i}, ${p.area}: predicted ${p.pred}, observed ${p.obs}, ${p.decision}` }, svg);
      const on = () => { const b = c.getBoundingClientRect(), h = host.getBoundingClientRect(); R.tip(tip, host, b.left - h.left, b.top - h.top, `<span class="tip__h">Change ${p.i} · ${p.area}</span>Predicted <b>${p.pred.toFixed(1)}</b> · observed <b>${p.obs.toFixed(1)}</b><br>Decision: <b>${p.decision}</b><br><small>illustrative entry</small>`); };
      c.addEventListener('pointerenter', on); c.addEventListener('focus', on); c.addEventListener('click', on);
      c.addEventListener('pointerleave', () => tip.classList.remove('on')); c.addEventListener('blur', () => tip.classList.remove('on'));
    });
  }
  R.seg(document.getElementById('pv-view'), (v) => { view = v; draw(); });
  draw(); addEventListener('resize', draw);
})();
