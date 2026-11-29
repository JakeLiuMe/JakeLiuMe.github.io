"""How a return distribution spreads with horizon: public Binance BTCUSDT daily closes."""
import json, os
import numpy as np, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, '..', 'data', 'raw', 'btcusdt-daily.csv')
OUT = os.path.join(HERE, '..', 'data', 'spread.json')
d = pd.read_csv(RAW, skiprows=1).sort_values('Unix')
d['Date'] = pd.to_datetime(d['Date'].str[:10])
d = d.drop_duplicates('Date').set_index('Date')
lp = np.log(d['Close'].astype(float))
r1 = lp.diff().dropna()
H = list(range(1, 61, 3))  # 20 horizons: 1,4,...,58 days
grid = np.linspace(-0.9, 0.9, 241)

def kde(x, g):
    """Adaptive (Abramson) Gaussian KDE: narrow kernels in the dense centre,
    wider kernels in the sparse tails, so fat tails render smoothly."""
    x = np.asarray(x); s = x.std(ddof=1); n = len(x)
    iqr = np.subtract(*np.percentile(x, [75, 25])) / 1.34
    h0 = 0.9 * min(s, iqr) * n ** (-0.2)
    zp = (x[:, None] - x[None, :]) / h0
    pilot = np.exp(-0.5 * zp * zp).sum(1) / (n * h0 * np.sqrt(2 * np.pi))
    lam = (pilot / np.exp(np.mean(np.log(pilot)))) ** -0.5
    hi = h0 * lam
    z = (g[:, None] - x[None, :]) / hi[None, :]
    return (np.exp(-0.5 * z * z) / (hi[None, :] * np.sqrt(2 * np.pi))).sum(1) / n

def regime(lp, label):
    r = lp.diff().dropna(); s1 = r.std(ddof=1)
    curves = []
    for h in H:
        rh = (lp.shift(-h) - lp).dropna()
        dens = kde(rh.values, grid)
        q = np.percentile(rh, [5, 25, 50, 75, 95])
        kurt = float(((rh - rh.mean())**4).mean() / rh.var(ddof=0)**2 - 3)
        curves.append(dict(h=h, n=int(len(rh)), sd=round(float(rh.std(ddof=1)), 5),
                           sd_sqrt=round(float(s1*np.sqrt(h)), 5), vr=round(float(rh.var(ddof=1)/(h*r.var(ddof=1))), 4),
                           q=[round(float(v), 5) for v in q], exkurt=round(kurt, 3),
                           dens=[round(float(v), 4) for v in dens]))
    return dict(label=label, start=f"{lp.index[0]:%Y-%m-%d}", end=f"{lp.index[-1]:%Y-%m-%d}",
                n_days=int(len(lp)), sd1=round(float(s1), 5), curves=curves)

full = regime(lp, 'Full history')
last = regime(lp[lp.index > lp.index[-1] - pd.Timedelta(days=365*3)], 'Last 3 years')
# Bootstrap paths: resample real daily log returns (stationary block bootstrap, mean block 5d)
rng = np.random.default_rng(20261129)
rv = r1.values; paths = []
for k in range(14):
    out = [0.0]; i = rng.integers(len(rv))
    for t in range(58):
        if rng.random() < 0.2: i = rng.integers(len(rv))
        else: i = (i + 1) % len(rv)
        out.append(out[-1] + rv[i])
    paths.append([round(float(v), 4) for v in out])
res = dict(meta=dict(source='CryptoDataDownload, Binance spot BTCUSDT daily bars',
                     source_url='https://www.cryptodatadownload.com/cdd/Binance_BTCUSDT_d.csv',
                     fetched='2026-11-29', method='Overlapping h-day log returns from daily closes; adaptive Gaussian KDE (Abramson, Silverman pilot bandwidth); paths are a stationary block bootstrap (mean block 5 days) of the real daily log returns, seed 20261129.'),
           grid=[round(float(v), 4) for v in grid], horizons=H, regimes=dict(full=full, last3=last), paths=paths)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(res, open(OUT, 'w'))
for R in (full, last):
    print(R['label'], R['start'], R['end'], R['n_days'], R['sd1'])
    for c in R['curves'][::3] + [R['curves'][-1]]:
        print(c['h'], c['n'], c['sd'], c['sd_sqrt'], c['vr'], c['q'], c['exkurt'])
