"""Uncertainty on the 58-day variance ratio (note 01): Lo-MacKinlay z (iid and heteroskedasticity-robust)
and a moving-block bootstrap. Reads the saved Binance CSV; writes research/data/spread-vrci.json."""
import json, math
import numpy as np, pandas as pd
d = pd.read_csv('research/data/btcusdt-daily-20261129.csv', skiprows=1)
d['Date'] = pd.to_datetime(d['Date']); d = d.sort_values('Date').drop_duplicates('Date')
c = d.set_index('Date')['Close']
def kurt(x): x = x - x.mean(); return float((x**4).mean() / (x**2).mean()**2 - 3)
def vr_stats(closes, q=58, L=60, B=2000, seed=20261129):
    lc = np.log(closes); r = np.diff(lc); T = len(r)
    xq = lc[q:] - lc[:-q]; vr = xq.var(ddof=1) / (q * r.var(ddof=1))
    se_iid = math.sqrt(2 * (2*q - 1) * (q - 1) / (3 * q * T))
    e2 = (r - r.mean())**2; den = e2.sum()**2
    theta = sum((2 * (q - j) / q)**2 * T * np.sum(e2[j:] * e2[:-j]) / den for j in range(1, q))
    se_rob = math.sqrt(theta / T)
    rng = np.random.default_rng(seed); vrs = []
    for _ in range(B):
        st = rng.integers(0, T - L, size=T // L + 1); idx = (st[:, None] + np.arange(L)).ravel()[:T]
        rb = r[idx]; lb = np.concatenate([[0], np.cumsum(rb)]); xb = lb[q:] - lb[:-q]
        vrs.append(xb.var(ddof=1) / (q * rb.var(ddof=1)))
    lo, hi = np.percentile(vrs, [5, 95])
    k1 = kurt(r)
    return dict(n_returns=T, vr=round(vr, 3), z_iid=round((vr - 1) / se_iid, 2), z_robust=round((vr - 1) / se_rob, 2),
                boot90=[round(lo, 2), round(hi, 2)], boot_block=L, boot_reps=B, exkurt_1d=round(k1, 2), exkurt_58d_iid_ref=round(k1 / q, 2),
                exkurt_58d=round(kurt(xq), 2))
full = vr_stats(c.values)
last3 = vr_stats(c[c.index >= c.index[-1] - pd.Timedelta(days=3 * 365)].values)
out = {'q': 58, 'full': full, 'last3': last3, 'note': 'Lo & MacKinlay (1988) z statistics; moving-block bootstrap of daily log returns, block 60 days, seed 20261129'}
json.dump(out, open('research/data/spread-vrci.json', 'w'), indent=1); print(json.dumps(out, indent=1))
