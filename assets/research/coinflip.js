/* Coin game after Haghani & Dewey (2016), with the heads odds on a slider (the study used 60%). Synthetic flips from a seeded generator, all in the browser.
   Game dollars only: nothing here is a trading result. */
(function () {
  const $ = (id) => document.getElementById(id);
  const START = 2500, CAP = 25000, MAXF = 300;   // cents
  let P = 0.5;   // heads probability, 0.50-0.75; default fair coin
  const money = (c) => '$' + (c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qs = new URLSearchParams(location.search);
  let seed, us, flips, N = 50, bank, hist, bets, side = 'H', over = false, syncBar = () => {};

  function newSeed(s) {
    seed = s != null ? s >>> 0 : (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
    const r = R.rng(seed); us = Array.from({ length: MAXF }, () => r());
    flips = us.map((u) => (u < P ? 'H' : 'T'));
    $('cf-seed').textContent = seed;
  }
  const pct = (x) => Math.round(x * 100);
  const kellyF = () => Math.max(0, 2 * P - 1);
  // Odds: same seeded draws, so raising p only turns some tails into heads
  function setP(p, fromUser) {
    if (bets && bets.length) return;   // locked while a game is under way
    P = Math.min(0.75, Math.max(0.5, Math.round(p * 100) / 100));
    if (us) flips = us.map((u) => (u < P ? 'H' : 'T'));
    $('cf-p').value = pct(P); $('cf-p-o').textContent = pct(P) + '% heads';
    $('cf-p-k').textContent = P > 0.5 ? `Kelly: ${pct(kellyF())}% of bankroll on heads` : 'Kelly: bet nothing';
    document.querySelectorAll('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.p === P)));
    const hb = document.querySelector('#cf-side [data-v="H"]'), tb = document.querySelector('#cf-side [data-v="T"]');
    hb.textContent = `Heads · ${pct(P)}%`; tb.textContent = `Tails · ${100 - pct(P)}%`;
    document.querySelectorAll('.cf-noedge').forEach((el) => { el.hidden = P > 0.5; });
    if (fromUser && history.replaceState) { const u = new URL(location.href); u.searchParams.set('p', P.toFixed(2)); history.replaceState(null, '', u); }
  }
  function lock() {
    const on = bets.length > 0;
    $('cf-p').disabled = on; document.querySelectorAll('[data-p]').forEach((b) => { b.disabled = on; });
    $('cf-odds').classList.toggle('is-locked', on);
    $('cf-p-lock').hidden = !on;
  }
  function reset() {
    bank = START; hist = [START]; bets = []; over = false;
    $('cf-result').hidden = true; $('cf-play').hidden = false; $('cf-log').innerHTML = ''; syncBar();
    setBet(0.1); ui(); chart(); lock();
  }
  function setBet(frac) {
    const el = $('cf-amt'); el.max = (bank / 100).toFixed(2);
    el.value = Math.max(0.01, Math.min(bank, Math.round(bank * frac)) / 100).toFixed(2); amtUI();
  }
  function amt() { return Math.max(0, Math.min(bank, Math.round(parseFloat($('cf-amt').value || '0') * 100))); }
  function amtUI() { const a = amt(); $('cf-amt-pct').textContent = bank ? Math.round((100 * a) / bank) + '% of bankroll' : ''; }
  function ui() {
    $('cf-bank').textContent = money(bank);
    $('cf-n').textContent = `${bets.length} / ${N}`;
    if ($('cf-bar')) {
      $('cf-bar-bank').textContent = money(bank); $('cf-bar-n').textContent = `flip ${bets.length} / ${N}`;
      const d = bank - START; $('cf-bar-d').textContent = (d >= 0 ? '+' : '−') + money(Math.abs(d)).slice(0) + ' vs start';
      $('cf-bar-d').className = d >= 0 ? 'up' : 'dn';
      const sp = $('cf-bar-sp'), w = 96, h = 26, mx = Math.max(START * 1.2, ...hist);
      sp.setAttribute('viewBox', `0 0 ${w} ${h}`);
      sp.innerHTML = `<line x1="0" x2="${w}" y1="${(h - (START / mx) * h).toFixed(1)}" y2="${(h - (START / mx) * h).toFixed(1)}" stroke="rgba(244,240,230,.25)" stroke-dasharray="2 3"/><path d="${R.path(hist.map((v, i) => [(i / Math.max(N, 1)) * w, h - (v / mx) * (h - 2) - 1]))}" fill="none" stroke="#F07A5F" stroke-width="1.6"/>`;
    }
    document.querySelectorAll('#cf-side button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === side)));
  }
  function flip() {
    if (over) return;
    const a = amt(); if (a <= 0) { $('cf-amt').focus(); return; }
    const out = flips[bets.length], win = out === side;
    bets.push({ a, frac: a / bank, side, out, win });
    bank = Math.min(CAP, bank + (win ? a : -a)); hist.push(bank);
    const coin = $('cf-coin'); coin.textContent = out === 'H' ? 'H' : 'T'; coin.className = 'coin ' + (win ? 'win' : 'loss');
    void coin.offsetWidth; coin.classList.add('pop');
    $('cf-log').insertAdjacentHTML('afterbegin', `<li class="${win ? 'w' : 'l'}"><span>#${bets.length}</span> ${money(a)} on ${side === 'H' ? 'heads' : 'tails'} → ${out === 'H' ? 'heads' : 'tails'} <b>${win ? '+' : '−'}${money(a)}</b></li>`);
    // keep the same fraction for the next bet
    const f = bets[bets.length - 1].frac; if (bank > 0) setBet(f);
    ui(); chart(); lock();
    if (bank < 1 || bank >= CAP || bets.length >= N) end();
  }
  function end() {
    over = true; syncBar(); $('cf-play').hidden = true; $('cf-result').hidden = false;
    const n = bets.length;
    const why = bank < 1 ? 'You went bust.' : bank >= CAP ? 'You hit the $250 cap.' : `${n} flips played.`;
    $('cf-why').textContent = `${why} You finished with ${money(bank)} on a ${pct(P)}% coin.`;
    replay(n); mc(); $('cf-result').scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
  }

  // Fixed-fraction strategies on the same flips (always heads), stopping at the cap
  const strats = () => {
    const k = kellyF(), fmt = (x) => (Math.round(x * 1000) / 10).toString().replace(/\.0$/, '') + '%';
    return [
      { k: 'kelly', name: k > 0 ? `Kelly · ${fmt(k)} on heads` : 'Kelly · bets $0 (no edge)', f: k, col: '#F07A5F' },
      { k: 'half', name: k > 0 ? `Half Kelly · ${fmt(k / 2)}` : 'Half Kelly · bets $0', f: k / 2, col: '#9ED3DC' },
      { k: 'all', name: 'Bet it all · 100%', f: 1, col: '#C9A0DC' },
    ];
  };
  function path(f, seq, n, headsShare = 1, rng = null) {
    let b = START; const out = [b];
    for (let i = 0; i < n; i++) {
      if (b >= CAP || b < 1) { out.push(b); continue; }
      if (f <= 0) { out.push(b); continue; }
      const a = Math.max(1, Math.round(b * f)), s = headsShare >= 1 || (rng ? rng() : 0) < headsShare ? 'H' : 'T';
      b = Math.min(CAP, b + (seq[i] === s ? a : -Math.min(a, b))); out.push(b);
    }
    return out;
  }
  function replay(n) {
    const svg = $('cf-replay');
    const f = R.frame(svg, { x: [0, Math.max(n, 1)], y: [0, CAP], yt: [0, 5000, 10000, 15000, 20000, 25000], yf: (v) => '$' + v / 100, xt: [0, Math.round(n / 2), n], xl: 'flip', m: { l: 48, r: 16, t: 14, b: 30 } });
    R.s('line', { x1: f.X(0), x2: f.X(n), y1: f.Y(START), y2: f.Y(START), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    const rows = [];
    strats().forEach((s) => { const p = path(s.f, flips, n); rows.push([s.name, p[p.length - 1], s.col]); R.s('path', { d: R.path(p.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: s.col, 'stroke-width': 1.8, opacity: 0.9 }, svg); });
    R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F4F0E6', 'stroke-width': 2.6 }, svg);
    rows.unshift(['You', bank, '#F4F0E6']);
    $('cf-replay-tab').innerHTML = rows.map(([n2, v, c]) => `<li><i style="background:${c}"></i><span>${n2}</span><b>${money(v)}</b></li>`).join('');
    const heads = flips.slice(0, n).filter((x) => x === 'H').length;
    $('cf-seq').textContent = `Same ${n} flips for everyone: ${heads} heads, ${n - heads} tails (seed ${seed}).`;
  }

  // Monte Carlo: many fresh sequences, paper's outcome buckets
  let horizon = 'mine';
  function mc() {
    const n = horizon === 'mine' ? Math.max(bets.length, 1) : 300, RUNS = 10000, rng = R.rng(20261129);
    const avgF = bets.length ? bets.reduce((s, b) => s + b.frac, 0) / bets.length : 0.1;
    const headsShare = bets.length ? bets.filter((b) => b.side === 'H').length / bets.length : 1;
    const list = [...strats(), { k: 'you', name: `Your style · ${Math.round(avgF * 100)}%, heads ${Math.round(headsShare * 100)}% of the time`, f: avgF, col: '#F4F0E6', hs: headsShare }];
    const res = list.map((s) => {
      const c = [0, 0, 0, 0]; const finals = [];
      for (let r = 0; r < RUNS; r++) {
        const seq = Array.from({ length: n }, () => (rng() < P ? 'H' : 'T'));
        const p = path(s.f, seq, n, s.hs == null ? 1 : s.hs, rng), v = p[p.length - 1]; finals.push(v);
        c[v < 200 ? 0 : v < START ? 1 : v < 20000 ? 2 : 3]++;
      }
      finals.sort((a, b) => a - b);
      return { s, c: c.map((x) => x / RUNS), med: finals[RUNS >> 1] };
    });
    const el = $('cf-mc'); const lab = ['Bust (under $2)', 'Lost money', 'Up, under $200', 'Maxed out ($200+)'];
    const cols = ['#7A1F2B', '#8E8A84', '#5d7f86', '#F07A5F'];
    el.innerHTML = res.map((r) => `<div class="mc-row"><p class="mc-name"><i style="background:${r.s.col}"></i>${r.s.name}<span>median ${money(r.med)}</span></p>
      <div class="mc-bar">${r.c.map((x, i) => `<span style="width:${(x * 100).toFixed(2)}%;background:${cols[i]}" title="${lab[i]}: ${(x * 100).toFixed(1)}%">${x >= 0.07 ? Math.round(x * 100) + '%' : ''}</span>`).join('')}</div></div>`).join('')
      + `<p class="mc-legend">${lab.map((l, i) => `<span><i style="background:${cols[i]}"></i>${l}</span>`).join('')}</p>
      <p class="mc-note">${RUNS.toLocaleString()} fresh sequences of ${n} flips per row on a ${pct(P)}% coin, fixed seed 20261129. Buckets use the paper’s definitions of bust (under $2) and maxing out ($200 or more). In the study itself, on a 60% coin, 28% of players went bust and 21% maxed out.</p>`;
  }

  function chart() {
    const svg = $('cf-chart'), n = Math.max(N, 1);
    const ymax = Math.max(5000, ...hist) * 1.1;
    const f = R.frame(svg, { x: [0, n], y: [0, ymax], yt: [0, 2500, 5000, 10000, 15000, 20000, 25000].filter((v) => v <= ymax), yf: (v) => '$' + v / 100, xt: [0, Math.round(n / 2), n], xl: 'flip', m: { l: 48, r: 14, t: 12, b: 30 } });
    R.s('line', { x1: f.X(0), x2: f.X(n), y1: f.Y(START), y2: f.Y(START), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])) + `L${f.X(hist.length - 1)} ${f.Y(0)}L${f.X(0)} ${f.Y(0)}Z`, fill: 'rgba(240,122,95,0.12)' }, svg);
    R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2.4 }, svg);
    R.s('circle', { cx: f.X(hist.length - 1), cy: f.Y(bank), r: 4, fill: '#F07A5F' }, svg);
  }

  R.seg($('cf-side'), (v) => { side = v; });
  $('cf-p').addEventListener('input', (e) => setP(+e.target.value / 100, true));
  document.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => setP(+b.dataset.p, true)));
  R.seg($('cf-len'), (v) => { N = +v; if (!bets.length) { ui(); chart(); } });
  R.seg($('cf-hz'), (v) => { horizon = v; mc(); });
  document.querySelectorAll('[data-frac]').forEach((b) => b.addEventListener('click', () => setBet(+b.dataset.frac)));
  $('cf-amt').addEventListener('input', amtUI);
  $('cf-flip').addEventListener('click', flip);
  $('cf-stop').addEventListener('click', () => bets.length && end());
  $('cf-again').addEventListener('click', () => { newSeed(); reset(); $('cf-game').scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth' }); });
  $('cf-same').addEventListener('click', () => { reset(); $('cf-game').scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth' }); });
  document.addEventListener('keydown', (e) => {
    if (over || e.target.tagName === 'INPUT' && e.key !== 'Enter') return;
    if (e.key === 'h' || e.key === 'H') { side = 'H'; ui(); }
    else if (e.key === 't' || e.key === 'T') { side = 'T'; ui(); }
    else if (e.key === 'Enter' && document.activeElement && document.activeElement.closest && document.activeElement.closest('#cf-game')) { e.preventDefault(); flip(); }
  });
  if (qs.has('p')) { let q = parseFloat(qs.get('p')); if (q > 1) q /= 100; if (isFinite(q)) P = Math.min(0.75, Math.max(0.5, Math.round(q * 100) / 100)); }
  newSeed(qs.has('seed') ? parseInt(qs.get('seed'), 10) : null); setP(P); reset();
  addEventListener('resize', () => { chart(); if (over) replay(bets.length); });
  // Mobile: sticky bankroll bar while the game is on screen and the chart is not
  const bar = $('cf-bar'), chartEl = $('cf-chart');
  if (bar && 'IntersectionObserver' in window) {
    let gameIn = false, chartIn = true;
    const sync = () => bar.classList.toggle('on', gameIn && !chartIn && !over);
    new IntersectionObserver((es) => { gameIn = es[0].isIntersecting; sync(); }).observe($('cf-play'));
    new IntersectionObserver((es) => { chartIn = es[0].isIntersecting; sync(); }, { rootMargin: '-64px 0px 0px 0px' }).observe(chartEl);
    syncBar = sync;
  }
})();
