"""Note 04: the best possible play in the capped game vs constant-fraction Kelly.
Game: $25 start, 60% coin, even money, payout capped at $250 (play stops at the cap), N flips.
Optimal policy by backward induction on a $0.25 bankroll grid (bets in $0.25 steps), for two goals:
expected payout (risk-neutral) and probability of reaching the cap. Constant-fraction strategies are
simulated in cents with the game's $0.01 minimum bet. Writes research/data/coinflip-dp.json."""
import json, numpy as np
P, STEP, CAP, START = 0.6, 0.25, 250.0, 25.0
G = int(CAP / STEP); s0 = int(START / STEP); i = np.arange(G + 1)
def solve(N, terminal):
    V = terminal.copy(); first = None; Pc = (i == G).astype(float); out = {}
    for n in range(1, N + 1):
        best = V.copy(); arg = np.zeros(G + 1, int)        # a = 0 (no bet) as baseline
        for a in range(1, G // 2 + 1):
            ok = (i >= a) & (i + a <= G)
            c = np.full(G + 1, -1.0); c[ok] = P * V[i[ok] + a] + (1 - P) * V[i[ok] - a]
            m = c > best + 1e-12; best[m] = c[m]; arg[m] = a
        # probability of reaching the cap under this policy
        Pc = np.where(i == G, 1.0, P * Pc[np.minimum(i + arg, G)] + (1 - P) * Pc[np.maximum(i - arg, 0)])
        V = best; V[G] = terminal[G]
        out[n] = (V[s0], Pc[s0], arg[s0] * STEP)
    return out
term_ev = i * STEP; term_p = (i == G).astype(float)
Ns = [30, 50, 100, 300]
ev = solve(max(Ns), term_ev); pc = solve(max(Ns), term_p)
def sim(f, N, M=200000, seed=20261129):
    rng = np.random.default_rng(seed); b = np.full(M, 2500, np.int64)  # cents
    for _ in range(N):
        live = (b < 25000) & (b >= 1)
        bet = np.maximum(1, np.round(f * b)).astype(np.int64); bet = np.minimum(bet, b)
        w = rng.random(M) < P
        b = np.where(live, np.where(w, b + bet, b - bet), b)
    pay = np.minimum(b, 25000) / 100
    return float(pay.mean()), float((b >= 25000).mean()), float(np.median(pay))
rows = []
for N in Ns:
    r = {'flips': N, 'opt_ev': round(ev[N][0], 2), 'opt_ev_pcap': round(ev[N][1], 3), 'opt_ev_first_bet': ev[N][2],
         'opt_p': round(pc[N][1] if False else pc[N][0], 3), 'opt_p_first_bet': pc[N][2]}
    for name, f in [('kelly', 0.2), ('half', 0.1), ('double', 0.4), ('five', 0.05)]:
        m, p, med = sim(f, N); r[name] = {'ev': round(m, 2), 'pcap': round(p, 3), 'median': round(med, 2)}
    rows.append(r); print(r)
out = {'p': P, 'start': START, 'cap': CAP, 'grid': STEP, 'rows': rows, 'seed': 20261129,
       'source_check': 'Haghani & Dewey (2016), section 5: constant 10-20% bets reach the $250 cap ~95% of the time; capped-game value just under $240; 5% or 40% bets ~70%.'}
json.dump(out, open('research/data/coinflip-dp.json', 'w'), indent=1)
