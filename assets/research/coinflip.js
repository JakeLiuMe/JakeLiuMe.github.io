/* Coin game after Haghani & Dewey (2016), with the heads odds on a slider (the study used 60%).
   Synthetic flips from a seeded generator, all in the browser. Game dollars only: nothing here is a trading result. */
(function () {
  const $ = (id) => document.getElementById(id);
  const START = 2500, CAP = 25000, MAXF = 300;   // cents
  let P = 0.5;   // heads probability, 0.50-0.75; default fair coin
  const money = (c) => '$' + (c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (x) => Math.round(x * 100);
  const kellyF = () => Math.max(0, 2 * P - 1);
  const qs = new URLSearchParams(location.search);
  let seed, us, flips, N = 50, bank, hist, bets, side = 'H', over = false, syncBar = () => {}, kellyOn = false, curFrac = 0.1;   // kellyOn: bet tracks the Kelly share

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
    const kb = $('cf-kelly-btn'), kf = kellyF(); kb.textContent = `Kelly ${pct(kf)}%`; kb.setAttribute('aria-disabled', String(kf <= 0));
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
    mcToken++;
    bank = START; hist = [START]; bets = []; over = false;
    $('cf-result').hidden = true; $('cf-play').hidden = false; $('cf-log').innerHTML = ''; coinReset(); syncBar();
    kellyOn = false; setBet(0.1); ui(); chart(); lock();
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
    $('cf-amt-pct').textContent = bank && a > 0 ? Math.round((100 * a) / bank) + '% of bankroll' : '';
    $('cf-bet-show').textContent = money(a);
    if (!isFinite(r) || r <= 0) { m.textContent = 'Enter a bet of at least $0.01.'; m.className = 'cf-msg warn'; }
    else if (r > bank) { m.textContent = `Capped at all-in: ${money(bank)}.`; m.className = 'cf-msg info'; }
    else { m.textContent = ''; m.className = 'cf-msg'; }
  }
  function ui() {
    $('cf-bank').textContent = money(bank);
    $('cf-n').textContent = `${bets.length} / ${N}`;
    $('cf-bar-bank').textContent = money(bank); $('cf-bar-n').textContent = `flip ${bets.length} / ${N}`;
    const d = bank - START; $('cf-bar-d').textContent = (d >= 0 ? '+' : '−') + money(Math.abs(d)) + ' vs start';
    $('cf-bar-d').className = d >= 0 ? 'up' : 'dn';
    const sp = $('cf-bar-sp'), w = 96, h = 26, mx = Math.max(START * 1.2, ...hist), y0 = (h - (START / mx) * h).toFixed(1);
    sp.setAttribute('viewBox', `0 0 ${w} ${h}`);
    sp.innerHTML = `<line x1="0" x2="${w}" y1="${y0}" y2="${y0}" stroke="rgba(244,240,230,.25)" stroke-dasharray="2 3"/><path d="${R.path(hist.map((v, i) => [(i / Math.max(N, 1)) * w, h - (v / mx) * (h - 2) - 1]))}" fill="none" stroke="#F4F0E6" stroke-width="1.6"/>`;
    document.querySelectorAll('#cf-side button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === side)));
    if (!bets.length && !pending) outIdle();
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
  function toss(out, done) {
    pending = { out, done };
    coinBtn.classList.remove('is-win', 'is-loss'); coinBtn.classList.add('is-air');
    const turns = 3 + Math.floor(Math.random() * 2);   // look only; the outcome is already fixed
    const base = angle + 360 * turns, target = base + ((face(out) - (base % 360)) + 360) % 360;
    let main;
    if (R.reduce) {
      spin.style.transform = `rotateX(${target}deg)`;
      main = spin.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 220 });
      anims = [main];
    } else {
      const D = 1050, lift = Math.round(coinBtn.offsetWidth * (parseFloat(getComputedStyle(coinBtn).getPropertyValue('--lift')) || 0.32));   // the stage's top padding leaves room for this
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
    }
    main.onfinish = () => { if (pending && pending.done === done) flush(); };
  }
  function flip() {
    flush();
    if (over) return;
    const a = amt(); if (a <= 0) { amtUI(); $('cf-more').open = true; $('cf-amt').focus(); return; }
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
    over = true; syncBar(); chart(); $('cf-play').hidden = true; $('cf-result').hidden = false;
    const n = bets.length;
    const why = bank < 1 ? 'You went bust.' : bank >= CAP ? 'You hit the $250 cap.' : `${n} flips played.`;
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
    const f = R.frame(svg, { x: [0, Math.max(n, 1)], y: [0, CAP], yt: [0, 5000, 10000, 15000, 20000, 25000], yf: (v) => '$' + v / 100, xt: [0, Math.round(n / 2), n], xl: 'flip', m: { l: 48, r: 16, t: 14, b: 30 } });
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
    const res = []; let t0 = performance.now(), done = 0;
    for (const s of list) {
      const c = [0, 0, 0, 0], finals = new Float64Array(RUNS);
      for (let r = 0; r < RUNS; r++) {
        const v = final(s.f, n, s.hs == null ? 1 : s.hs, rng); finals[r] = v;
        c[v < 200 ? 0 : v < START ? 1 : v < 20000 ? 2 : 3]++; done++;
        if ((r & 63) === 0 && performance.now() - t0 > 8) {
          busy.textContent = `Simulating 10,000 games… ${Math.round((100 * done) / (RUNS * list.length))}%`;
          await yieldNow(); if (tok !== mcToken) return; t0 = performance.now();
        }
      }
      finals.sort();
      res.push({ s, c: c.map((x) => x / RUNS), med: finals[RUNS >> 1] });
    }
    if (tok !== mcToken) return;
    const lab = ['Bust (under $2)', 'Lost money', 'Up, under $200', 'Maxed out ($200+)'];
    const cols = ['#7A1F2B', '#8E8A84', '#5d7f86', '#F07A5F'];
    el.innerHTML = res.map((r) => `<div class="mc-row"><p class="mc-name"><i style="background:${r.s.col}"></i>${r.s.name}<span>median ${money(r.med)}</span></p>
      <div class="mc-bar">${r.c.map((x, i) => `<span style="width:${(x * 100).toFixed(2)}%;background:${cols[i]}" title="${lab[i]}: ${(x * 100).toFixed(1)}%">${x >= 0.07 ? Math.round(x * 100) + '%' : ''}</span>`).join('')}</div></div>`).join('')
      + `<p class="mc-legend">${lab.map((l, i) => `<span><i style="background:${cols[i]}"></i>${l}</span>`).join('')}</p>
      <p class="mc-note">${RUNS.toLocaleString()} fresh sequences of ${n} flips per row on a ${pct(P)}% coin, fixed seed 20261129. Buckets use the paper’s definitions of bust (under $2) and maxing out ($200 or more). In the study itself, on a 60% coin, 28% of players went bust and 21% maxed out.</p>`;
    el.classList.remove('is-busy'); el.setAttribute('aria-busy', 'false');
  }

  function chart() {
    const svg = $('cf-chart'), n = Math.max(N, 1);
    const kp = path(kellyF(), flips, hist.length - 1);   // Kelly on the same flips so far: always heads, same rules as the replay
    const ap = path(1, flips, hist.length - 1);   // bet it all, same flips and rules as the replay
    const ymax = Math.max(5000, ...hist, ...kp, ...ap) * 1.1;
    const f = R.frame(svg, { x: [0, n], y: [0, ymax], yt: [0, 2500, 5000, 10000, 15000, 20000, 25000].filter((v) => v <= ymax), yf: (v) => '$' + v / 100, xt: [0, Math.round(n / 2), n], xl: 'flip', m: { l: 48, r: 14, t: 12, b: 30 } });
    R.s('line', { x1: f.X(0), x2: f.X(n), y1: f.Y(START), y2: f.Y(START), stroke: 'rgba(244,240,230,0.25)', 'stroke-dasharray': '3 4' }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])) + `L${f.X(hist.length - 1)} ${f.Y(0)}L${f.X(0)} ${f.Y(0)}Z`, fill: 'rgba(244,240,230,0.07)' }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(ap.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#C9A0DC', 'stroke-width': 1.5, opacity: 0.6 }, svg);
    if (hist.length > 1) R.s('path', { d: R.path(kp.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F07A5F', 'stroke-width': 2, opacity: 0.95 }, svg);
    R.s('path', { d: R.path(hist.map((v, i) => [f.X(i), f.Y(v)])), fill: 'none', stroke: '#F4F0E6', 'stroke-width': 2.4 }, svg);
    if (hist.length > 1) R.s('circle', { cx: f.X(kp.length - 1), cy: f.Y(kp[kp.length - 1]), r: 3.5, fill: '#F07A5F' }, svg);
    R.s('circle', { cx: f.X(hist.length - 1), cy: f.Y(bank), r: 4, fill: '#F4F0E6' }, svg);
    const kv = kp[kp.length - 1], av = ap[ap.length - 1], k0 = kellyF() <= 0;
    $('cf-key').innerHTML = `<span class="cf-key__lead">Same flips:</span><span><i style="background:#F07A5F"></i>Kelly <b>${money(kv)}</b></span><span><i style="background:#F4F0E6"></i>You <b>${money(bank)}</b></span><span><i style="background:#C9A0DC"></i>All in <b>${money(av)}</b>${av < 1 && hist.length > 1 ? ' (bust)' : ''}</span>`;
    const g = bets.length;
    $('cf-luck').innerHTML = k0
      ? (g ? `<span>Fair coin, odds locked for this game.</span> <button type="button" class="cf-linkbtn" data-act="p60">Start over on the 60% coin</button>` : '')
      : (g ? `<span>Kelly and All in always bet heads. One game can go either way.</span>${over ? ' <button type="button" class="cf-linkbtn" data-act="mc">See 10,000 games ↓</button>' : ''}` : '');   // nothing extra before the first flip
  }
  $('cf-luck').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'p60') { reset(); setP(0.6, true); toGame(); notice('New game on the study’s 60% coin. Fresh $25.'); }
    else if (over) $('cf-mc').parentElement.scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
    else if (bets.length) end(true);   // ends the game, then scrolls straight to the 10,000-game results
    else notice('Flip at least once, then the 10,000-game results are one tap away.');
  });

  const toGame = () => $('cf-game').scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'start' });
  R.seg($('cf-side'), (v) => { flush(); side = v; ui(); });
  R.seg($('cf-len'), (v) => { N = +v; if (!bets.length) { ui(); chart(); } });
  R.seg($('cf-hz'), (v) => { horizon = v; mc(); });
  $('cf-p').addEventListener('input', (e) => setP(+e.target.value / 100, true));
  document.querySelectorAll('#cf-game [data-p]').forEach((b) => b.addEventListener('click', () => setP(+b.dataset.p, true)));
  $('cf-try60').addEventListener('click', () => { reset(); setP(0.6, true); toGame(); notice('New game on the study’s 60% coin. Fresh $25.'); });
  document.querySelectorAll('[data-frac]').forEach((b) => b.addEventListener('click', () => { flush(); if (!over) setBet(+b.dataset.frac); }));
  $('cf-kelly-btn').addEventListener('click', () => {
    if (kellyF() <= 0) {   // top banner already says this; pulse it instead of repeating the sentence
      const el = $('cf-noedge');
      if (el && !el.hidden) {
        el.classList.remove('is-nudged'); void el.offsetWidth; el.classList.add('is-nudged');
        const r = el.getBoundingClientRect();
        if (r.bottom < 8 || r.top > innerHeight - 8) el.scrollIntoView({ behavior: R.reduce ? 'auto' : 'smooth', block: 'center' });
      }
      return;
    }
    flush(); if (!over) setBet(kellyF(), true);
  });
  $('cf-amt').addEventListener('input', () => { flush(); kellyOn = false; curFrac = null; document.querySelectorAll('.chips--bet [data-frac]').forEach((b) => b.setAttribute('aria-pressed', 'false')); $('cf-kelly-btn').setAttribute('aria-pressed', 'false'); amtUI(); });
  $('cf-flip').addEventListener('click', flip);
  coinBtn.addEventListener('click', flip);
  $('cf-stop').addEventListener('click', () => { flush(); if (over) return; if (bets.length) end(); else notice('Flip at least once before comparing.'); });
  $('cf-again').addEventListener('click', () => { newSeed(); reset(); toGame(); notice('New coin, fresh $25. Odds unlocked.'); });
  $('cf-same').addEventListener('click', () => { reset(); toGame(); notice('Reset: same flips, fresh $25. Odds unlocked.'); });
  document.addEventListener('keydown', (e) => {
    if (over || (e.target.tagName === 'INPUT' && e.key !== 'Enter')) return;
    if (e.key === 'h' || e.key === 'H') { flush(); side = 'H'; ui(); }
    else if (e.key === 't' || e.key === 'T') { flush(); side = 'T'; ui(); }
    else if (e.key === 'Enter' && document.activeElement && document.activeElement.closest && document.activeElement.closest('#cf-play')) { e.preventDefault(); flip(); }
  });
  if (qs.has('p')) { let q = parseFloat(qs.get('p')); if (q > 1) q /= 100; if (isFinite(q)) P = Math.min(0.75, Math.max(0.5, Math.round(q * 100) / 100)); }
  newSeed(qs.has('seed') ? parseInt(qs.get('seed'), 10) : null); setP(P); reset();
  // Narrow screens: move the chart (with its Kelly line) right under the Flip row so it is seen while flipping
  const wrap = $('cf-chartwrap'), mq = window.matchMedia ? matchMedia('(max-width: 979px)') : null;
  const place = () => {
    const goRow = document.querySelector('#cf-play .cf-go');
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
