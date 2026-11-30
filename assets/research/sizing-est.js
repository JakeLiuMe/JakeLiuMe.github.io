/* Note 03 add-on: Kelly multiple when the edge must be estimated. Synthetic, seeded; results precomputed by
   research/scripts/sizing_tables.py and read from /research/data/sizing-tables.json. Not trading results. */
(async function () {
  const svg = document.getElementById('est'); if (!svg) return;
  const d = (await (await fetch('/research/data/sizing-tables.json')).json()).estimation;
  const ks = d.k, gmax = Math.max(...d.known);
  let W = '100';
  const $ = (id) => document.getElementById(id);
  function draw() {
    const est = d.estimated[W], all = d.known.concat(est).map((v) => v / gmax);
    const ylo = Math.max(-1, Math.floor(Math.min(...all) * 4) / 4);
    const f = R.frame(svg, { x: [0, 2.05], y: [ylo, 1.05], yt: [ylo, 0, 0.5, 1].filter((v, i, a) => a.indexOf(v) === i && v >= ylo), yf: (v) => Math.round(v * 100) + '%', xt: [0.5, 1, 1.5, 2], xf: (v) => v + '×', xl: 'stake, multiple of Kelly' });
    R.s('line', { x1: f.X(0), x2: f.X(2.05), y1: f.Y(0), y2: f.Y(0), stroke: 'rgba(244,240,230,0.25)' }, svg);
    const clip = (v) => Math.max(ylo, v / gmax);
    R.s('path', { d: R.path(ks.map((k, i) => [f.X(k), f.Y(clip(d.known[i]))])), fill: 'none', stroke: 'rgba(244,240,230,0.7)', 'stroke-dasharray': '4 4', 'stroke-width': 1.6 }, svg);
    R.s('path', { d: R.path(ks.map((k, i) => [f.X(k), f.Y(clip(est[i]))])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2.4 }, svg);
    const bi = est.indexOf(Math.max(...est));
    R.s('circle', { cx: f.X(ks[bi]), cy: f.Y(est[bi] / gmax), r: 4.5, fill: '#F07A5F' }, svg);
    const t = R.s('text', { x: f.X(ks[bi]), y: f.Y(est[bi] / gmax) - 10, 'text-anchor': 'middle', fill: '#F4F0E6' }, svg); t.textContent = `best: ${ks[bi]}×`;
    const t2 = R.s('text', { x: f.X(1.02), y: f.Y(d.known[9] / gmax) - 8, 'text-anchor': 'start' }, svg); t2.textContent = 'edge known exactly';
    const at = (k) => Math.round((100 * est[ks.indexOf(k)]) / gmax) + '%';
    $('est-best').textContent = ks[bi] + '×'; $('est-1').textContent = at(1); $('est-05').textContent = at(0.5);
  }
  R.seg($('seg-est'), (v) => { W = v; draw(); });
  draw(); addEventListener('resize', draw);
})();
