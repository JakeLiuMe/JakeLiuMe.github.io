/* Coin game after Haghani & Dewey (2016), with the heads odds on a slider (the study used 60%).
   Synthetic flips from a seeded generator, all in the browser. Game dollars only: nothing here is a trading result. */
(function () {
  const $ = (id) => document.getElementById(id);
  const MAXF = 1000;   // seeded draws per coin (enough for the 1,000-flip auto-play)
  // Starting bankroll (cents) is set in More options; the win cap is always 10x the start. Default $25 start, $250 cap, as in the study.
  const START_DEF = 2500, START_MIN = 100, START_MAX = 1000000, CAP_X = 10;
  let START = START_DEF, CAP = START * CAP_X;
  let P = 0.6;   // heads probability, 0.50-0.75; default is the study’s 60% coin so Kelly is on from the start
  const money = (c) => '$' + (c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (x) => Math.round(x * 100);
  // Short dollars: $25, $1,000, $33.50 (cents only when there are some)
  const usd = (c) => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
  // Chart axis labels: short dollars, and $10k and up as thousands so labels fit the margin
  const axisUsd = (v) => (v >= 1000000 ? '$' + (Math.round(v / 1000) / 100).toLocaleString('en-US') + 'k' : usd(Math.round(v)));
  // Round tick step (1, 2, 2.5 or 5 x 10^k cents) giving about five ticks up to max
  function niceTicks(max) {
    const raw = max / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-9);
    const out = []; for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v)); return out;
  }
  const kellyF = () => Math.max(0, 2 * P - 1);
  const qs = new URLSearchParams(location.search);
  let seed, us, flips, N = 50, lenN = 50, axisN = 0, auto = null, autoDone = false, bank, hist, bets, side = 'H', over = false, syncBar = () => {}, kellyOn = false, curFrac = 0.1;   // kellyOn: bet tracks the Kelly share

  function newSeed(s) {
    seed = s != null && isFinite(s) ? s >>> 0 : (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
    const r = R.rng(seed); us = Array.from({ length: MAXF }, () => r());
    flips = us.map((u) => (u < P ? 'H' : 'T'));
  }
  // Odds: same seeded draws, so raising p only turns some tails into heads
  function setP(p, fromUser) {
    if (bets && bets.length) return;   // locked while a game is under way
    P = Math.min(0.75, Math.max(0.5, Math.round(p * 100) / 100));
    if (us) flips = us.map((u) => (u < P ? 'H' : 'T'));
    $('cf-p').value = pct(P); $('cf-p-o').textContent = pct(P) + '% heads';
    document.querySelectorAll('#cf-game [data-p]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.p === P)));
    $('cf-side-h').textContent = `Heads · ${pct(P)}%`; $('cf-side-t').textContent = `Tails · ${100 - pct(P)}%`;
    const kb = $('cf-kelly-btn'); if (kb) { const kf = kellyF(); kb.textContent = `Kelly ${pct(kf)}%`; kb.setAttribute('aria-disabled', String(kf <= 0)); }
    if (bets && !bets.length) chart();
    $('cf-noedge').hidden = P > 0.5; $('cf-p60').hidden = P === 0.5; $('cf-p50').hidden = P === 0.5;
    if (fromUser && history.replaceState) { const u = new URL(location.href); u.searchParams.set('p', P.toFixed(2)); history.replaceState(null, '', u); }
  }
  function lock() {
    const on = bets.length > 0;
    $('cf-p').disabled = on; document.querySelectorAll('#cf-game [data-p]').forEach((b) => { b.disabled = on; });
    $('cf-odds').classList.toggle('is-locked', on); $('cf-p-lock').hidden = !on; $('cf-noedge').hidden = on || P > 0.5;
  }
  let noticeT;
  function notice(msg) {
    const el = $('cf-notice'); el.textContent = msg; el.hidden = false;
    clearTimeout(noticeT); noticeT = setTimeout(() => { el.hidden = true; }, 3500);
  }
  function reset() {
    mcToken++; stopAuto(true); N = lenN; axisN = 0; lastAuto = null;
    bank = START; hist = [START]; bets = []; over = false;
    $('cf-result').hidden = true; $('cf-play').hidden = false; $('cf-log').innerHTML = ''; coinReset(); syncBar();
    const frac = curFrac != null ? curFrac : 0.1;
    kellyOn = false; setBet(frac); autoDone = false; autoUI(); ui(); chart(); lock();
  }
  function canReset() { return !!(auto || autoDone || over || (bets && bets.length)); }
  function syncReset() { const el = $('cf-reset'); if (el) el.disabled = !canReset(); }
  function playReset() {
    if (!canReset()) return;
    newSeed();
    reset();
    notice(`Reset. Fresh ${usd(START)}.`);
  }
  function setBet(frac, kelly) {
    kellyOn = !!kelly; curFrac = frac;
    document.querySelectorAll('.chips--bet [data-frac]').forEach((b) => b.setAttribute('aria-pressed', String(!kellyOn && Math.abs(+b.dataset.frac - frac) < 1e-9)));
    const el = $('cf-amt'); el.max = (bank / 100).toFixed(2);
    el.value = (Math.max(1, Math.min(bank, Math.round(bank * frac))) / 100).toFixed(2); amtUI();
    const kb = $('cf-kelly-btn'); if (kb) kb.setAttribute('aria-pressed', String(kellyOn));
  }
  function raw() { const v = parseFloat($('cf-amt').value); return isFinite(v) ? Math.round(v * 100) : NaN; }
  function amt() { const r = raw(); return isFinite(r) ? Math.max(0, Math.min(bank, r)) : 0; }
  function amtUI() {
    const r = raw(), a = amt(), m = $('cf-msg');
    $('cf-amt-pct').textContent = bank && a > 0 ? Math.round((100 * a) / bank) + '% · your share' : '';
    const show = $('cf-bet-show'); if (show) show.textContent = money(a);
    if (!isFinite(r) || r <= 0) { m.textContent = 'Enter a bet of at least $0.01.'; m.className = 'cf-msg warn'; }
    else if (r > bank) { m.textContent = `Capped at all-in: ${money(bank)}.`; m.className = 'cf-msg info'; }
    else { m.textContent = ''; m.className = 'cf-msg'; }
  }
  function ui() {
    $('cf-bank').textContent = money(bank);
    $('cf-n').textContent = `${bets.length.toLocaleString('en-US')} / ${N.toLocaleString('en-US')}`;
    $('cf-bar-bank').textContent = money(bank); $('cf-bar-n').textContent = `flip ${bets.length.toLocaleString('en-US')} / ${N.toLocaleString('en-US')}`;
    const d = bank - START; $('cf-bar-d').textContent = (d >= 0 ? '+' : '−') + money(Math.abs(d)) + ' vs start';
    $('cf-bar-d').className = d >= 0 ? 'up' : 'dn';
    const sp = $('cf-bar-sp'), w = 96, h = 26, mx = Math.max(START * 1.2, ...hist), y0 = (h - (START / mx) * h).toFixed(1);
    sp.setAttribute('viewBox', `0 0 ${w} ${h}`);
    sp.innerHTML = `<line x1="0" x2="${w}" y1="${y0}" y2="${y0}" stroke="rgba(244,240,230,.25)" stroke-dasharray="2 3"/><path d="${R.path(hist.map((v, i) => [(i / Math.max(N, 1)) * w, h - (v / mx) * (h - 2) - 1]))}" fill="none" stroke="#F4F0E6" stroke-width="1.6"/>`;
    document.querySelectorAll('#cf-side button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === side)));
    if (!bets.length && !pending) outIdle();
    syncReset();
  }
  const sideWord = (v) => (v === 'H' ? 'heads' : 'tails');
  function outIdle() { const o = $('cf-out'); o.className = 'cf-out'; o.innerHTML = `You’re on <b>${sideWord(side)}</b>. Pick a bet, then flip.`; }

  // The quarter: a CSS 3D coin (two SVG faces and a reeded edge) that is tossed on each flip.
  // The outcome is decided first by the seeded flips; the toss only shows it.
  const spin = $('cf-spin'), tossEl = $('cf-toss'), shadow = $('cf-shadow'), coinBtn = $('cf-coin');
  for (let i = 0; i < 16; i++) { const e = document.createElement('i'); e.style.setProperty('--i', i); $('cf-edge').appendChild(e); }
  let angle = 0, anims = [], pending = null;
  const face = (out) => (out === 'T' ? 180 : 0);
  function settle(out) { anims.forEach((a) => a.cancel()); anims = []; angle = face(out); spin.style.transform = `rotateX(${angle}deg)`; coinBtn.classList.remove('is-air'); }
  function cancelToss() { const had = pending; pending = null; if (had) settle(had.out); }
  function flush() { const p = pending; if (!p) return; pending = null; settle(p.out); p.done(); }
  function coinReset() { cancelToss(); settle('H'); coinBtn.classList.remove('is-win', 'is-loss'); outIdle(); }
  function toss(out, done, dur) {
    pending = { out, done };
    coinBtn.classList.remove('is-win', 'is-loss'); coinBtn.classList.add('is-air');
    const turns = dur ? 2 : 3 + Math.floor(Math.random() * 2);   // look only; the outcome is already fixed
    const base = angle + 360 * turns, target = base + ((face(out) - (base % 360)) + 360) % 360;
    let main;
    // Always the 3D toss, even if the computer asks for reduced motion.
    const D = dur || 1050, lift = Math.round(coinBtn.offsetWidth * (parseFloat(getComputedStyle(coinBtn).getPropertyValue('--lift')) || 0.32));   // the stage's top padding leaves room for this
    main = spin.animate([
      { transform: `rotateX(${angle}deg)`, easing: 'cubic-bezier(.3,.55,.55,1)' },
      { transform: `rotateX(${target}deg)`, offset: 0.84 },
      { transform: `rotateX(${target + 10}deg)`, offset: 0.91 },
      { transform: `rotateX(${target}deg)` }], { duration: D, fill: 'forwards' });
    anims = [main,
      tossEl.animate([
        { transform: 'translateY(0) scale(1)', easing: 'cubic-bezier(.2,.65,.4,1)' },
        { transform: `translateY(-${lift}px) scale(1.14)`, offset: 0.42, easing: 'cubic-bezier(.6,0,.85,.45)' },
        { transform: 'translateY(0) scale(1)', offset: 0.84, easing: 'ease-out' },
        { transform: 'translateY(-7px) scale(1.01)', offset: 0.92, easing: 'ease-in' },
        { transform: 'translateY(0) scale(1)' }], { duration: D, fill: 'forwards' }),
      shadow.animate([
        { transform: 'scale(1)', opacity: 0.55 },
        { transform: 'scale(.5)', opacity: 0.18, offset: 0.42 },
        { transform: 'scale(1)', opacity: 0.55, offset: 0.84 },
        { transform: 'scale(.92)', opacity: 0.45, offset: 0.92 },
        { transform: 'scale(1)', opacity: 0.55 }], { duration: D, fill: 'forwards' })];
    main.onfinish = () => { if (pending && pending.done === done) flush(); };
  }
  function flip() {
    if (auto) { stopAuto(); return; }   // during auto-play, Flip (and the coin, and Enter) means stop
    flush();
    if (over) return;
    const a = amt(); if (a <= 0) { amtUI(); $('cf-amt').focus(); return; }
    const out = flips[bets.length], win = out === side, onSide = side;
    bets.push({ a, frac: a / bank, side, out, win });
    bank = Math.min(CAP, bank + (win ? a : -a)); hist.push(bank);
    lock();
    const o = $('cf-out'); o.className = 'cf-out'; o.innerHTML = `Flipping… <b>${money(a)}</b> on ${sideWord(onSide)}`;
    const carry = curFrac != null ? curFrac : bets[bets.length - 1].frac, k = kellyOn;
    toss(out, () => {
      coinBtn.classList.add(win ? 'is-win' : 'is-loss');
      o.className = 'cf-out ' + (win ? 'win' : 'loss');
      o.innerHTML = `<b>${out === 'H' ? 'Heads' : 'Tails'}.</b> You ${win ? 'won' : 'lost'} ${money(a)}.`;
      $('cf-log').insertAdjacentHTML('afterbegin', `<li class="${win ? 'w' : 'l'}"><span>#${bets.length}</span> ${money(a)} on ${sideWord(onSide)} → ${sideWord(out)} <b>${win ? '+' : '−'}${money(a)}</b></li>`);
      if (bank > 0) { if (k) setBet(kellyF(), true); else setBet(carry); }   // same share of bankroll next time
      ui(); chart();
      if (bank < 1 || bank >= CAP || bets.length >= N) end();
    });
  }
  function end(toMc) {
    autoDone = false; autoUI();
    over = true; syncBar(); chart(); $('cf-play').hidden = true; $('cf-result').hidden = false;
    const n = bets.length;
    const why = bank < 1 ? 'You went bust.' : bank >= CAP ? `You hit the ${usd(CAP)} cap.` : `${n} flips played.`;
    $('cf-why').textContent = `${why} You finished with ${money(bank)} on a ${pct(P)}% coin.`;
    const k = kellyF();
    $('cf-kelly').textContent = k > 0 ? `Kelly’s answer for a ${pct(P)}% coin: bet ${pct(k)}% of bankroll on heads every flip (2p − 1). Half Kelly bets ${Math.round(k * 50 * 10) / 10}%.` : '';
    $('cf-kelly').hidden = !(k > 0); $('cf-noedge-res').hidden = k > 0;
    replay(n); mc(); (toMc ? $('cf-mc').parentElement : $('cf-result')).scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
  }

  // Fixed-fraction strategies on the same flips (always heads), stopping at the cap
  const strats = () => {
    const k = kellyF(), fmt = (x) => (Math.round(x * 1000) / 10).toString() + '%';
    return [
      { k: 'kelly', name: k > 0 ? `Kelly · ${fmt(k)} on heads` : 'Kelly · bets $0 (no edge)', f: k, col: '#F07A5F' },
      { k: 'half', name: k > 0 ? `Half Kelly · ${fmt(k / 2)}` : 'Half Kelly · bets $0', f: k / 2, col: '#9ED3DC' },
      { k: 'all', name: 'Bet it all · 100%', f: 1, col: '#C9A0DC' },
    ];
  };
  function path(f, seq, n, headsShare = 1, rng = null) {
    let b = START; const out = [b];
    for (let i = 0; i < n; i++) {
      if (b >= CAP || b < 1 || f <= 0) { out.push(b); continue; }
      const a = Math.max(1, Math.round(b * f)), s = headsShare >= 1 || (rng ? rng() : 0) < headsShare ? 'H' : 'T';
      b = Math.min(CAP, b + (seq[i] === s ? a : -Math.min(a, b))); out.push(b);
    }
    return out;
  }
  // Final bankroll only, no arrays: used by the Monte Carlo
  function final(f, n, headsShare, rng) {
    let b = START;
    for (let i = 0; i < n; i++) {
      const heads = rng() < P;
      if (b >= CAP || b < 1 || f <= 0) continue;
      const a = Math.max(1, Math.round(b * f)), onHeads = headsShare >= 1 || rng() < headsShare;
      b = Math.min(CAP, b + (heads === onHeads ? a : -Math.min(a, b)));
    }
    return b;
  }
  function replay(n) {
    const svg = $('cf-replay');
    const f = R.frame(svg, { x: [0, Math.max(n, 1)], y: [0, CAP], yt: niceTicks(CAP), yf: axisUsd, xt: [0, Math.round(n / 2), n], xl: 'flip', m: { l: 48, r: 16, t: 14, b: 30 } });
    R.s('line', { x1: f.X(0), x2: f.X(n), y1: f.Y(START), y2: f.Y(START), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    const rows = [];
    strats().forEach((s) => { const p = path(s.f, flips, n); rows.push([s.name, p[p.length - 1], s.col]); R.s('path', { d: R.path(p.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: s.col, 'stroke-width': 1.8, opacity: 0.9 }, svg); });
    R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F4F0E6', 'stroke-width': 2.6 }, svg);
    rows.unshift(['You', bank, '#F4F0E6']);
    $('cf-replay-tab').innerHTML = rows.map(([n2, v, c]) => `<li><i style="background:${c}"></i><span>${n2}</span><b>${money(v)}</b></li>`).join('');
    const heads = flips.slice(0, n).filter((x) => x === 'H').length;
    $('cf-seq').textContent = `Same ${n} flips for everyone: ${heads} heads, ${n - heads} tails.`;
  }

  // Monte Carlo: many fresh sequences, paper's outcome buckets. Time-sliced so the page never freezes.
  let horizon = 'mine', mcToken = 0;
  const yieldNow = () => (window.scheduler && scheduler.yield) ? scheduler.yield() : new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  async function mc() {
    const tok = ++mcToken, el = $('cf-mc');
    const n = horizon === 'mine' ? Math.max(bets.length, 1) : 300, RUNS = 10000, rng = R.rng(20261129);
    const avgF = bets.length ? bets.reduce((s, b) => s + b.frac, 0) / bets.length : 0.1;
    const headsShare = bets.length ? bets.filter((b) => b.side === 'H').length / bets.length : 1;
    const list = [...strats(), { k: 'you', name: `Your style · ${Math.round(avgF * 100)}%, heads ${Math.round(headsShare * 100)}% of the time`, f: avgF, col: '#F4F0E6', hs: headsShare }];
    el.classList.add('is-busy'); el.setAttribute('aria-busy', 'true');
    let busy = el.querySelector('.mc-busy'); if (!busy) { busy = document.createElement('p'); busy.className = 'mc-busy'; el.prepend(busy); }
    busy.textContent = 'Simulating 10,000 games…';
    // The paper's buckets (bust under $2, maxed out at $200+ on a $25 start, $250 cap) scaled to the chosen start and cap
    const bustT = Math.round(START * 0.08), maxT = Math.round(CAP * 0.8);
    const res = []; let t0 = performance.now(), done = 0;
    for (const s of list) {
      const c = [0, 0, 0, 0], finals = new Float64Array(RUNS);
      for (let r = 0; r < RUNS; r++) {
        const v = final(s.f, n, s.hs == null ? 1 : s.hs, rng); finals[r] = v;
        c[v < bustT ? 0 : v < START ? 1 : v < maxT ? 2 : 3]++; done++;
        if ((r & 63) === 0 && performance.now() - t0 > 8) {
          busy.textContent = `Simulating 10,000 games… ${Math.round((100 * done) / (RUNS * list.length))}%`;
          await yieldNow(); if (tok !== mcToken) return; t0 = performance.now();
        }
      }
      finals.sort();
      res.push({ s, c: c.map((x) => x / RUNS), med: finals[RUNS >> 1] });
    }
    if (tok !== mcToken) return;
    const lab = [`Bust (under ${usd(bustT)})`, 'Lost money', `Up, under ${usd(maxT)}`, `Maxed out (${usd(maxT)}+)`];
    const cols = ['#7A1F2B', '#8E8A84', '#5d7f86', '#F07A5F'];
    el.innerHTML = res.map((r) => `<div class="mc-row"><p class="mc-name"><i style="background:${r.s.col}"></i>${r.s.name}<span>median ${money(r.med)}</span></p>
      <div class="mc-bar">${r.c.map((x, i) => `<span style="width:${(x * 100).toFixed(2)}%;background:${cols[i]}" title="${lab[i]}: ${(x * 100).toFixed(1)}%">${x >= 0.07 ? Math.round(x * 100) + '%' : ''}</span>`).join('')}</div></div>`).join('')
      + `<p class="mc-legend">${lab.map((l, i) => `<span><i style="background:${cols[i]}"></i>${l}</span>`).join('')}</p>
      <p class="mc-note">${RUNS.toLocaleString()} fresh sequences of ${n} flips per row on a ${pct(P)}% coin, ${START === START_DEF ? '' : `${usd(START)} start, ${usd(CAP)} cap, `}fixed seed 20261129. ${START === START_DEF ? 'Buckets use the paper’s definitions of bust (under $2) and maxing out ($200 or more).' : `Buckets scale the paper’s definitions (bust under $2, maxing out at $200 or more, on a $25 start) to your ${usd(START)} start: bust under ${usd(bustT)}, maxed out at ${usd(maxT)} or more.`} In the study itself, on a 60% coin, 28% of players went bust and 21% maxed out.</p>`;
    el.classList.remove('is-busy'); el.setAttribute('aria-busy', 'false');
  }

  function chart() {
    const svg = $('cf-chart'), n = Math.max(axisN || N, 1);
    const kp = path(kellyF(), flips, hist.length - 1);   // Kelly on the same flips so far: always heads, same rules as the replay
    const ap = path(1, flips, hist.length - 1);   // bet it all, same flips and rules as the replay
    const ymax = Math.max(2 * START, ...hist, ...kp, ...ap) * 1.1;
    const f = R.frame(svg, { x: [0, n], y: [0, ymax], yt: [0, 1, 2, 4, 6, 8, 10].map((k) => k * START).filter((v) => v <= ymax), yf: axisUsd, xt: [...new Set([0, Math.round(n / 2), n])], xl: 'flip', m: { l: 48, r: 14, t: 12, b: 30 } });
    R.s('line', { x1: f.X(0), x2: f.X(n), y1: f.Y(START), y2: f.Y(START), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])) + `L${f.X(hist.length - 1)} ${f.Y(0)}L${f.X(0)} ${f.Y(0)}Z`, fill: 'rgba(244,240,230,0.07)' }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(kp.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': kellyF() > 0 ? 2 : 1.6, opacity: kellyF() > 0 ? 0.95 : 0.45 }, svg);   // fair coin: Kelly sits flat on the start line, so keep it quiet
    R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F4F0E6', 'stroke-width': 2.4 }, svg);
    if (hist.length > 1) R.s('circle', { cx: f.X(kp.length - 1), cy: f.Y(kp[kp.length - 1]), r: 3.5, fill: '#F07A5F', opacity: kellyF() > 0 ? 1 : 0.5 }, svg);
    R.s('circle', { cx: f.X(hist.length - 1), cy: f.Y(bank), r: 4, fill: '#F4F0E6' }, svg);
    const kv = kp[kp.length - 1], av = ap[ap.length - 1], k0 = kellyF() <= 0;
    const yourShare = bank > 0 ? Math.round((100 * amt()) / bank) : 0;
    const kellyShare = Math.round(kellyF() * 100);
    const kellyTag = `bets ${kellyShare}%`;
    $('cf-key').innerHTML = `<span class="cf-key__lead">Same flips:</span><span><i style="background:#F07A5F"></i>Kelly <small>${kellyTag}</small> <b>${money(kv)}</b></span><span><i style="background:#F4F0E6"></i>You <small>bet ${yourShare}%</small> <b>${money(bank)}</b></span>`;
    const g = bets.length;
    $('cf-luck').innerHTML = k0
      ? (g ? `<span>Fair coin, odds locked for this game.</span> <button type="button" class="cf-linkbtn" data-act="p60">Start over on the 60% coin</button>` : '')
      : (g ? `<span>The Kelly line always bets heads. One game can go either way.</span>${over ? ' <button type="button" class="cf-linkbtn" data-act="mc">See 10,000 games ↓</button>' : ''}` : '');   // nothing extra before the first flip
  }
  $('cf-luck').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'p60') { reset(); setP(0.6, true); toGame(); notice(`New game on the study’s 60% coin. Fresh ${usd(START)}.`); }
    else if (over && !$('cf-result').hidden) $('cf-mc').parentElement.scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
    else if (bets.length) end(true);   // ends the game, then scrolls straight to the 10,000-game results
    else notice('Flip at least once, then the 10,000-game results are one tap away.');
  });


  // Auto-play ("Watch it play"): a fresh game at the starting bankroll of 10, 100 or 1,000 flips on a new coin, using the bet size,
  // side and odds currently selected. Same bet rules as a manual flip; the line draws as it goes and stays on screen.
  const AUTO_MS = { 10: 5000, 100: 8000, 1000: 12000 };
  const fmtN = (x) => x.toLocaleString('en-US');
  function autoUI() {
    const run = !!auto, fb = $('cf-flip');
    fb.textContent = run ? 'Stop' : autoDone ? 'New game' : 'Flip';
    fb.classList.toggle('is-stop', run);
    $('cf-stop').disabled = run;
    document.querySelectorAll('#cf-auto [data-n]').forEach((b) => { b.disabled = run; b.setAttribute('aria-pressed', String(run && +b.dataset.n === auto.n)); });
    document.querySelectorAll('#cf-play .chips--bet button, #cf-side button, #cf-amt, #cf-start, #cf-len button').forEach((b) => { b.disabled = run; });
    $('cf-game').classList.toggle('is-auto', run);
    syncReset();
  }
  function autoStep() {   // one flip, same math as flip(): whole cents, one-cent minimum, capped at all-in and at the cap
    const frac = auto.kelly ? kellyF() : auto.frac;
    const a = Math.max(0, Math.min(bank, Math.max(1, Math.min(bank, Math.round(bank * frac)))));
    const out = flips[bets.length], win = out === side;
    bets.push({ a, frac: a / bank, side, out, win });
    bank = Math.min(CAP, bank + (win ? a : -a)); hist.push(bank);
    auto.log.push(`<li class="${win ? 'w' : 'l'}"><span>#${bets.length}</span> ${money(a)} on ${sideWord(side)} → ${sideWord(out)} <b>${win ? '+' : '−'}${money(a)}</b></li>`);
    return out;
  }
  function autoBet() {   // bet line during and after a run: the next bet for this bankroll and share, or $0.00 once broke
    const a = auto || lastAuto; if (!a) return;
    if (bank >= 1) { const f = a.kelly ? kellyF() : a.frac; setBet(f, a.kelly); $('cf-amt-pct').textContent = `${Math.round(f * 100)}% · your share`; return; }   // the chosen share, not the penny-rounded ratio
    $('cf-amt').value = '0.00'; const show0 = $('cf-bet-show'); if (show0) show0.textContent = money(0); $('cf-amt-pct').textContent = ''; $('cf-msg').textContent = ''; $('cf-msg').className = 'cf-msg';
  }
  let lastAuto = null;
  const autoStopped = () => bank < 1 || bank >= CAP || bets.length >= auto.n;
  function autoPlay(n) {
    if (auto) return;
    flush();
    const kelly = kellyOn && kellyF() > 0, frac = curFrac != null ? curFrac : (bank > 0 ? amt() / bank : 0.1);
    newSeed(qs.has('seed') ? seed : null); reset();   // fresh game at the starting bankroll, so the whole line is drawn from the start
    N = n; if (kelly) setBet(kellyF(), true); else setBet(frac);
    auto = { n, kelly, frac: kelly ? kellyF() : frac, t0: performance.now(), raf: 0, timer: 0, log: [], spin: null, last: 'H' };
    autoUI(); lock(); ui(); chart();
    const o = $('cf-out'); o.className = 'cf-out'; o.innerHTML = `Auto-playing <b>${fmtN(n)}</b> flips…`;
    const tok = auto;
    if (mq && mq.matches) {   // phone: bring the chart fully into view (without pushing the coin under the header) so the line is watched
      const r = wrap.getBoundingClientRect(), top = $('cf-bank').getBoundingClientRect().top - 72;
      const dy = Math.min(r.bottom - innerHeight + 40, top);   // +40: room for a two-line result sentence when the run ends
      if (dy > 4) scrollBy({ top: dy, behavior: R.reduce ? 'auto' : 'smooth' });
    }
    // Watch it play always animates, even if the computer asks for reduced motion.
    if (n <= 10) {   // short tosses, one per flip
      const per = AUTO_MS[10] / 10, step = () => {
        if (auto !== tok) return;
        if (autoStopped()) { finishAuto(false); return; }
        const out = autoStep(), win = out === side; auto.last = out; lock();
        o.className = 'cf-out'; o.innerHTML = `Flip <b>${bets.length}</b> of ${fmtN(n)}…`;
        toss(out, () => {
          if (auto !== tok) return;
          coinBtn.classList.add(win ? 'is-win' : 'is-loss');
          ui(); chart(); flushLog(); autoBet();
          auto.timer = setTimeout(step, 40);
        }, per - 40);
      };
      step(); return;
    }
    // 100 and 1,000: the quarter spins in the air while the flips stream in at a steady rate
    coinBtn.classList.remove('is-win', 'is-loss'); coinBtn.classList.add('is-air');
    const lift = Math.round(coinBtn.offsetWidth * 0.12);
    auto.spin = [
      spin.animate([{ transform: `rotateX(${angle}deg)` }, { transform: `rotateX(${angle + 360}deg)` }], { duration: 260, iterations: Infinity }),
      tossEl.animate([{ transform: 'translateY(0) scale(1)' }, { transform: `translateY(-${lift}px) scale(1.06)` }], { duration: 300, fill: 'forwards', easing: 'ease-out' }),
      shadow.animate([{ transform: 'scale(1)', opacity: 0.55 }, { transform: 'scale(.75)', opacity: 0.3 }], { duration: 300, fill: 'forwards' })];
    const D = AUTO_MS[n] || 12000;
    const frame = (now) => {
      if (auto !== tok) return;
      const want = Math.min(n, Math.ceil(((now - auto.t0) / D) * n));
      while (bets.length < want && !autoStopped()) auto.last = autoStep();
      if (bets.length === want || autoStopped()) lock();
      ui(); chart(); flushLog(); autoBet();
      o.className = 'cf-out'; o.innerHTML = `Flip <b>${fmtN(bets.length)}</b> of ${fmtN(n)} · ${money(bank)}`;
      if (autoStopped()) finishAuto(true); else auto.raf = requestAnimationFrame(frame);
    };
    auto.raf = requestAnimationFrame(frame);
  }
  function flushLog() { if (auto && auto.log.length) { $('cf-log').insertAdjacentHTML('afterbegin', auto.log.reverse().join('')); auto.log = []; } }
  function finishAuto(land, stopped) {
    const a = auto; if (!a) return;
    cancelAnimationFrame(a.raf); clearTimeout(a.timer); flushLog();
    if (a.spin) { a.spin.forEach((x) => x.cancel()); a.spin = null; }
    auto = null; autoDone = true; over = true; lastAuto = a;
    const n = bets.length;
    if (n && n < a.n) axisN = n;   // ended early (broke, cap or Stop): the finished line uses the full chart width
    autoBet();
    ui(); chart(); lock(); autoUI(); syncBar();
    const broke = bank < 1, d = bank - START, up = d >= 0;
    const lead = broke ? '' : bank >= CAP ? '' : stopped ? `Stopped at flip ${fmtN(n)}. ` : `${fmtN(n)} flips. `;
    const tail = broke ? `<b>You lost.</b> ${stopped ? `Stopped at flip ${fmtN(n)}, broke.` : `Broke at flip ${fmtN(n)}.`}`
      : bank >= CAP ? `You hit the <b>${usd(CAP)} cap</b> at flip ${fmtN(n)}.`
      : d > 0 ? `You finished up <b>${money(d)}</b>, with ${money(bank)}.`
      : d < 0 ? `You finished down <b>${money(-d)}</b>, with ${money(bank)} left.`
      : `You finished even, at <b>${money(bank)}</b>.`;
    const o = $('cf-out');
    const msg = () => { o.className = 'cf-out ' + (up ? 'win' : 'loss'); o.innerHTML = lead + tail; coinBtn.classList.add(up ? 'is-win' : 'is-loss'); };
    if (!n) { coinReset(); return; }
    const last = bets[n - 1].out;
    if (land) { settle(angle % 360 >= 90 && angle % 360 < 270 ? 'T' : 'H'); toss(last, msg, 650); }
    else { cancelToss(); settle(last); msg(); }
  }
  function stopAuto(silent) {
    if (!auto) return;
    if (silent) { const a = auto; cancelAnimationFrame(a.raf); clearTimeout(a.timer); if (a.spin) a.spin.forEach((x) => x.cancel()); auto = null; autoUI(); cancelToss(); return; }
    cancelToss(); finishAuto(true, true);
  }
  document.querySelectorAll('#cf-auto [data-n]').forEach((b) => b.addEventListener('click', () => autoPlay(+b.dataset.n)));

  const toGame = () => $('cf-game').scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
  R.seg($('cf-side'), (v) => { flush(); side = v; ui(); });
  R.seg($('cf-len'), (v) => { lenN = +v; if (!bets.length && !auto) { N = lenN; ui(); chart(); } });
  R.seg($('cf-hz'), (v) => { horizon = v; mc(); });
  $('cf-p').addEventListener('input', (e) => setP(+e.target.value / 100, true));
  document.querySelectorAll('#cf-game [data-p]').forEach((b) => b.addEventListener('click', () => setP(+b.dataset.p, true)));
  // Starting bankroll (More options): whole cents, $1 to $10,000, cap 10x. Any change starts a new game at the new start.
  function startUI() {
    const s = usd(START), c = usd(CAP);
    $('cf-start').value = (START / 100).toFixed(2);
    $('cf-start-cap').textContent = c;
    $('cf-t-start').textContent = s; $('cf-t-cap').textContent = c; $('cf-cap').textContent = c; $('cf-foot-start').textContent = s;
    $('cf-auto').setAttribute('aria-label', `Watch it play: auto-flip a fresh ${s} game`);
    $('cf-chart').setAttribute('aria-label', `Line chart of your game bankroll after each flip, beside Kelly and bet-it-all lines on the same flips. The dashed line marks the ${s} start; the game stops at the ${c} cap.`);
  }
  function startMsg(t, cls) { const m = $('cf-start-msg'); m.textContent = t; m.className = 'cf-msg' + (cls ? ' ' + cls : ''); }
  function applyStart() {
    if (auto) return;
    const v = parseFloat($('cf-start').value);
    if (!isFinite(v) || Math.round(v * 100) < START_MIN) { startMsg(`Enter at least $1.00. Kept ${usd(START)}.`, 'warn'); startUI(); return; }
    let c = Math.round(v * 100), clamped = false;
    if (c > START_MAX) { c = START_MAX; clamped = true; }
    startMsg(clamped ? 'The most is $10,000. Set to $10,000.' : '', clamped ? 'info' : '');
    if (c === START) { startUI(); return; }
    const underway = bets.length > 0 || over || autoDone;
    START = c; CAP = c * CAP_X; startUI(); reset();
    notice(underway ? `New game: fresh ${usd(START)} start, ${usd(CAP)} cap.` : `Starting bankroll ${usd(START)}. Cap ${usd(CAP)}.`);
    if (history.replaceState) { const u = new URL(location.href); if (START === START_DEF) u.searchParams.delete('start'); else u.searchParams.set('start', (START / 100).toFixed(2).replace(/\.00$/, '')); history.replaceState(null, '', u); }
  }
  $('cf-start').addEventListener('change', applyStart);
  $('cf-start').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applyStart(); } });
  $('cf-try60').addEventListener('click', () => { reset(); setP(0.6, true); toGame(); notice(`New game on the study’s 60% coin. Fresh ${usd(START)}.`); });
  document.querySelectorAll('[data-frac]').forEach((b) => b.addEventListener('click', () => { flush(); if (!over) setBet(+b.dataset.frac); }));
  $('cf-amt').addEventListener('input', () => { flush(); kellyOn = false; curFrac = null; document.querySelectorAll('.chips--bet [data-frac]').forEach((b) => b.setAttribute('aria-pressed', 'false')); amtUI(); });
  $('cf-flip').addEventListener('click', () => { if (autoDone) { newSeed(qs.has('seed') ? seed : null); reset(); notice(`Fresh ${usd(START)}. Odds unlocked.`); } else flip(); });
  coinBtn.addEventListener('click', flip);
  $('cf-stop').addEventListener('click', () => { flush(); if (auto) return; if (autoDone) { end(); return; } if (over) return; if (bets.length) end(); else notice('Flip at least once before comparing.'); });
  $('cf-reset').addEventListener('click', playReset);
  $('cf-again').addEventListener('click', () => { newSeed(); reset(); toGame(); notice(`New coin, fresh ${usd(START)}. Odds unlocked.`); });
  $('cf-same').addEventListener('click', () => { reset(); toGame(); notice(`Reset: same flips, fresh ${usd(START)}. Odds unlocked.`); });
  document.addEventListener('keydown', (e) => {
    if (over || auto || (e.target.tagName === 'INPUT' && e.key !== 'Enter')) return;
    if (e.key === 'h' || e.key === 'H') { flush(); side = 'H'; ui(); }
    else if (e.key === 't' || e.key === 'T') { flush(); side = 'T'; ui(); }
    else if (e.key === 'Enter' && document.activeElement && document.activeElement.closest && document.activeElement.closest('#cf-play')) { e.preventDefault(); flip(); }
  });
  if (qs.has('p')) { let q = parseFloat(qs.get('p')); if (q > 1) q /= 100; if (isFinite(q)) P = Math.min(0.75, Math.max(0.5, Math.round(q * 100) / 100)); }
  if (qs.has('start')) { const s = Math.round(parseFloat(qs.get('start')) * 100); if (isFinite(s)) { START = Math.min(START_MAX, Math.max(START_MIN, s)); CAP = START * CAP_X; } }
  startUI();
  newSeed(qs.has('seed') ? parseInt(qs.get('seed'), 10) : null); setP(P); reset();
  // Narrow screens: move the chart (with its Kelly line) right under the Flip row so it is seen while flipping
  const wrap = $('cf-chartwrap'), mq = window.matchMedia ? matchMedia('(max-width: 979px)') : null;
  const place = () => {
    const goRow = $('cf-auto') || document.querySelector('#cf-play .cf-go');
    if (mq && mq.matches) { if (wrap.parentNode !== $('cf-play')) { goRow.after(wrap); wrap.classList.add('is-inline'); } }
    else if (wrap.parentNode !== $('cf-play').parentNode) { $('cf-play').after(wrap); wrap.classList.remove('is-inline'); }
    chart();
  };
  if (mq) { place(); (mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place)); }
  addEventListener('resize', () => { chart(); if (over) replay(bets.length); });
  // Mobile: sticky bankroll bar while the controls are on screen and the chart is not
  const bar = $('cf-bar'), chartEl = $('cf-chart');
  if (bar && 'IntersectionObserver' in window) {
    // shown only when the bankroll readout has scrolled away but the controls are still in use
    let gameIn = false, statIn = true;
    const sync = () => bar.classList.toggle('on', gameIn && !statIn && !over);
    new IntersectionObserver((es) => { gameIn = es[0].isIntersecting; sync(); }).observe($('cf-play'));
    new IntersectionObserver((es) => { statIn = es[0].isIntersecting; sync(); }, { rootMargin: '-64px 0px 0px 0px' }).observe($('cf-bank'));
    syncBar = sync;
  }
})();
