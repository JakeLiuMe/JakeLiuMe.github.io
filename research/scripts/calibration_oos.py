"""Out-of-sample recalibration for note 02. Fit on forecasts issued before 2025-01-01,
score on forecasts issued from 2025-01-01. Two maps: isotonic regression (pool-adjacent-violators)
and logistic recalibration on logit(p). Writes research/data/calibration-oos.json."""
import json, numpy as np, pandas as pd
d = pd.read_csv('research/data/calibration-pairs.csv', parse_dates=['runtime'])
SPLIT = pd.Timestamp('2025-01-01')
def brier(p, y): return float(np.mean((p - y) ** 2))
def pav(x, y):
    o = np.argsort(x, kind='mergesort'); xs, ys = x[o], y[o].astype(float)
    # pool ties first
    ux, inv = np.unique(xs, return_inverse=True); w = np.bincount(inv).astype(float); v = np.bincount(inv, ys) / w
    vals, wts, xs_b = [], [], []
    for xi, vi, wi in zip(ux, v, w):
        vals.append(vi); wts.append(wi); xs_b.append([xi])
        while len(vals) > 1 and vals[-2] > vals[-1]:
            v2, w2, x2 = vals.pop(), wts.pop(), xs_b.pop()
            vals[-1] = (vals[-1] * wts[-1] + v2 * w2) / (wts[-1] + w2); wts[-1] += w2; xs_b[-1] += x2
    kx = np.array([b[0] for b in xs_b]); kv = np.array(vals)
    return lambda q: np.interp(q, kx, kv)   # step-ish map, linear between block starts
def logit(p): p = np.clip(p, 0.005, 0.995); return np.log(p / (1 - p))
def platt(x, y, iters=50):
    X = np.c_[np.ones_like(x), logit(x)]; b = np.zeros(2)
    for _ in range(iters):
        z = X @ b; mu = 1 / (1 + np.exp(-z)); W = mu * (1 - mu)
        b += np.linalg.solve(X.T @ (X * W[:, None]) + 1e-9 * np.eye(2), X.T @ (y - mu))
    return (lambda q: 1 / (1 + np.exp(-(b[0] + b[1] * logit(q))))), b
out = {'split': str(SPLIT.date()), 'models': {}}
rng = np.random.default_rng(20261129)
for m, g in d.groupby('model'):
    tr, te = g[g.runtime < SPLIT], g[g.runtime >= SPLIT]
    iso = pav(tr.p.values, tr.y.values); pl, b = platt(tr.p.values, tr.y.values.astype(float))
    y = te.y.values.astype(float); raw = te.p.values; pi = iso(raw); pp = pl(raw)
    clim_te = y.mean() * (1 - y.mean())
    res = {'n_train': int(len(tr)), 'n_test': int(len(te)), 'test_base_rate': round(float(y.mean()), 4),
           'brier_raw': round(brier(raw, y), 4), 'brier_isotonic': round(brier(pi, y), 4), 'brier_logistic': round(brier(pp, y), 4),
           'bss_raw': round(1 - brier(raw, y) / clim_te, 3), 'bss_isotonic': round(1 - brier(pi, y) / clim_te, 3), 'bss_logistic': round(1 - brier(pp, y) / clim_te, 3),
           'logistic_coef': [round(float(b[0]), 3), round(float(b[1]), 3)]}
    # paired bootstrap by valid date on the Brier improvement (isotonic)
    days = pd.to_datetime(te.ftime).dt.date.values; ud = np.unique(days); idx = {u: np.where(days == u)[0] for u in ud}
    dif = (raw - y) ** 2 - (pi - y) ** 2; per = np.array([dif[idx[u]].sum() for u in ud]); cnt = np.array([len(idx[u]) for u in ud])
    bs = [per[s].sum() / cnt[s].sum() for s in (rng.integers(0, len(ud), len(ud)) for _ in range(2000))]
    res['iso_improvement'] = round(float(dif.mean()), 5); res['iso_improvement_ci95'] = [round(float(np.percentile(bs, 2.5)), 5), round(float(np.percentile(bs, 97.5)), 5)]
    dif2 = (raw - y) ** 2 - (pp - y) ** 2; per2 = np.array([dif2[idx[u]].sum() for u in ud])
    bs2 = [per2[s].sum() / cnt[s].sum() for s in (rng.integers(0, len(ud), len(ud)) for _ in range(2000))]
    res['logistic_improvement'] = round(float(dif2.mean()), 5); res['logistic_improvement_ci95'] = [round(float(np.percentile(bs2, 2.5)), 5), round(float(np.percentile(bs2, 97.5)), 5)]
    hi = raw >= 0.5 - 1e-9
    res['p50plus_test'] = {'n': int(hi.sum()), 'brier_raw': round(brier(raw[hi], y[hi]), 4), 'brier_isotonic': round(brier(pi[hi], y[hi]), 4), 'brier_logistic': round(brier(pp[hi], y[hi]), 4)}
    # the 70-79% bucket, test period
    k = (raw >= 0.7 - 1e-9) & (raw < 0.8 - 1e-9)
    res['bucket70_test'] = {'n': int(k.sum()), 'mean_raw': round(float(raw[k].mean()), 3), 'mean_iso': round(float(pi[k].mean()), 3), 'mean_logistic': round(float(pp[k].mean()), 3), 'observed': round(float(y[k].mean()), 3)}
    # train-period bucket gaps (for "worst of ten")
    gaps = []
    for lo in np.arange(0, 1.0, 0.1):
        kk = (g.p >= lo - 1e-9) & (g.p < lo + 0.1 - 1e-9) if lo < 0.9 else (g.p >= 0.9 - 1e-9)
        if kk.sum(): gaps.append([round(float(lo), 1), int(kk.sum()), round(float(g.y[kk].mean() - g.p[kk].mean()), 3)])
    res['bucket_gaps_full'] = gaps
    out['models'][m] = res
json.dump(out, open('research/data/calibration-oos.json', 'w'), indent=1); print(json.dumps(out, indent=1))
