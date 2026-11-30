"""Note 03 tables, synthetic data only (seeded).
1) CUSUM no-edge halt: false-alarm rate in the first 500 bets while the edge holds (p = 0.55),
   and detection delay after the win rate drops to 0.48 at bet 500, for several thresholds.
2) Kelly multiple under estimation error: the bettor estimates p from its last W outcomes and stakes
   k * max(0, 2*p_hat - 1). Expected log growth per bet, averaged over paths, vs k.
Writes research/data/sizing-tables.json."""
import json, numpy as np
rng = np.random.default_rng(20261129)
P1, P0, PA, CH, M = 0.55, 0.5, 0.48, 500, 20000
winI, lossI = np.log(P0 / P1), np.log((1 - P0) / (1 - P1))
U = rng.random((M, CH + 3000))
cus = []
for h in [2, 3, 4, 5, 6, 8]:
    S = np.zeros(M); halt = np.full(M, -1)
    for t in range(U.shape[1]):
        p = P1 if t < CH else PA
        w = U[:, t] < p
        S = np.maximum(0, S + np.where(w, winI, lossI))
        new = (S >= h) & (halt < 0); halt[new] = t + 1
        S[halt >= 0] = 0
    fa = (halt > 0) & (halt <= CH)
    d = halt[(halt > CH)] - CH
    never = int(((halt < 0)).sum())
    cus.append({'h': h, 'false_alarm_pct': round(100 * fa.mean(), 1), 'delay_median': int(np.median(d)), 'delay_p90': int(np.percentile(d, 90)), 'not_halted_by_3000_after': never})
    print(cus[-1])
# Estimated-p sizing
P, T, MP = 0.55, 2000, 400
ks = np.round(np.arange(0.1, 2.01, 0.1), 2)
def g(f): return P * np.log1p(f) + (1 - P) * np.log1p(-np.minimum(f, 0.95))
known = [float(g(k * (2 * P - 1))) for k in ks]
est = {}
for W in [100, 250, 1000]:
    X = (rng.random((MP, W + T)) < P).astype(np.int32)
    cs = np.concatenate([np.zeros((MP, 1), np.int32), np.cumsum(X, 1)], 1)
    phat = (cs[:, W:W + T] - cs[:, 0:T]) / W           # estimate from the W outcomes before each bet
    fh = np.maximum(0, 2 * phat - 1)
    est[W] = [float(g(k * fh).mean()) for k in ks]
    kb = ks[int(np.argmax(est[W]))]
    print(W, 'best k', kb, 'growth at 1x', est[W][9] / known[9], 'at 0.5x', est[W][4] / known[9], 'sd(fhat)', fh.std(), 'share f=0', (fh == 0).mean())
out = {'cusum': {'p1': P1, 'p0': P0, 'p_after': PA, 'change_at': CH, 'paths': M, 'rows': cus},
       'estimation': {'p': P, 'bets': T, 'paths': MP, 'k': ks.tolist(), 'known': known, 'estimated': {str(k): v for k, v in est.items()}},
       'seed': 20261129, 'note': 'Synthetic data only. Not trading results.'}
json.dump(out, open('research/data/sizing-tables.json', 'w'), indent=1)
