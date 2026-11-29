"""Calibration of public NWS MOS 12-hour precipitation probabilities (PoP12)
for New York Central Park (KNYC), verified against Central Park ASOS hourly
precipitation. All data public, fetched from Iowa Environmental Mesonet.
"""
import json, glob, os
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, '..', 'data', 'raw')
OUT = os.path.join(HERE, '..', 'data', 'calibration.json')

# Observations: routine hourly ASOS, p01i inches. Trace -> 0 (PoP is for >= 0.01 in).
a = pd.read_csv(os.path.join(RAW, 'asos_NYC_p01i_2023_2026.csv'))
a['valid'] = pd.to_datetime(a['valid'])
a['p'] = pd.to_numeric(a['p01i'].replace({'T': 0}), errors='coerce')
a['hour'] = a['valid'].dt.floor('h')
hourly = a.dropna(subset=['p']).groupby('hour')['p'].max()

rows = []
for model in ['GFS', 'NAM']:
    for f in sorted(glob.glob(os.path.join(RAW, f'mos_{model}_KNYC_*.csv'))):
        d = pd.read_csv(f, parse_dates=['runtime', 'ftime'])
        d = d[d['p12'].notna() & d['runtime'].dt.hour.isin([0, 12])]
        d['lead'] = ((d['ftime'] - d['runtime']).dt.total_seconds() / 3600).astype(int)
        for r in d[['runtime', 'ftime', 'lead', 'p12']].itertuples(index=False):
            rows.append((model, r.runtime, r.ftime, r.lead, float(r.p12)))
fc = pd.DataFrame(rows, columns=['model', 'runtime', 'ftime', 'lead', 'p12']).drop_duplicates()
fc = fc[(fc['ftime'] >= '2023-01-02') & (fc['ftime'] <= '2026-11-29')]

# 12-hour observed total for each verifying window (ftime-12h, ftime]
win = {}
for end in fc['ftime'].unique():
    end = pd.Timestamp(end)
    hrs = pd.date_range(end - pd.Timedelta(hours=12), end - pd.Timedelta(hours=1), freq='h')
    vals = hourly.reindex(hrs)
    if vals.notna().sum() == 12:
        win[end] = float(vals.sum())
fc['obs_in'] = fc['ftime'].map(win)
n_drop = int(fc['obs_in'].isna().sum())
fc = fc.dropna(subset=['obs_in'])
fc['y'] = (fc['obs_in'] >= 0.01).astype(int)
fc['p'] = fc['p12'] / 100.0

def summarize(df):
    bins = np.arange(0, 101, 10)
    out = []
    # MOS issues PoP in whole percents; bin by decile, centre on mean forecast
    df = df.copy()
    df['bin'] = np.clip((df['p12'] // 10).astype(int), 0, 9)
    df.loc[df['p12'] == 100, 'bin'] = 9
    for b, g in df.groupby('bin'):
        n = len(g); k = int(g['y'].sum()); ph = k / n
        # Wilson 95% interval
        z = 1.96; den = 1 + z*z/n; c = (ph + z*z/(2*n)) / den
        h = z * np.sqrt(ph*(1-ph)/n + z*z/(4*n*n)) / den
        out.append(dict(bin=int(b), lo=int(b*10), hi=int(b*10+10), n=n, hits=k,
                        mean_fc=round(float(g['p'].mean()), 4), obs=round(ph, 4),
                        ci_lo=round(float(c-h), 4), ci_hi=round(float(c+h), 4)))
    base = df['y'].mean()
    brier = float(((df['p'] - df['y'])**2).mean())
    brier_clim = float(base * (1 - base))
    # Murphy decomposition on the bins
    N = len(df); rel = res = 0.0
    for b, g in df.groupby('bin'):
        nk = len(g); fk = g['p'].mean(); ok = g['y'].mean()
        rel += nk * (fk - ok)**2; res += nk * (ok - base)**2
    return dict(n=N, base_rate=round(float(base), 4), brier=round(brier, 4),
                brier_climatology=round(brier_clim, 4), bss=round(1 - brier/brier_clim, 4),
                reliability=round(rel/N, 5), resolution=round(res/N, 5),
                uncertainty=round(brier_clim, 5), bins=out)

res = {'meta': {
    'title': 'NWS MOS PoP12 calibration, New York Central Park',
    'forecast_source': 'NWS GFS MOS (MAV) and NAM MOS (MET) for KNYC, archived by Iowa Environmental Mesonet: https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py',
    'obs_source': 'Central Park ASOS (NYC) routine hourly precipitation p01i, Iowa Environmental Mesonet: https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py',
    'event': '>= 0.01 inch measured in the 12 hours ending at the forecast valid time (trace counted as no)',
    'runs': '00Z and 12Z cycles, PoP12 at leads of 24, 36, 48, 60 and 72 hours',
    'window': f"{fc['ftime'].min():%Y-%m-%d} to {fc['ftime'].max():%Y-%m-%d} (UTC valid times)",
    'dropped_incomplete_windows': n_drop,
}, 'models': {}, 'by_lead': {}}
for model in ['GFS', 'NAM']:
    m = fc[fc['model'] == model]
    res['models'][model] = summarize(m)
    res['by_lead'][model] = []
    for lead, g in m.groupby('lead'):
        s = summarize(g)
        res['by_lead'][model].append(dict(lead=int(lead), n=s['n'], brier=s['brier'], bss=s['bss']))
# Sharpness: histogram of issued probabilities (GFS)
res['sharpness'] = {mdl: np.histogram(fc[fc.model == mdl]['p12'], bins=np.arange(0, 110, 10))[0].tolist() for mdl in ['GFS','NAM']}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(res, open(OUT, 'w'), indent=1)
fc.to_csv(os.path.join(HERE, '..', 'data', 'calibration-pairs.csv'), index=False)
print(json.dumps({k: {kk: vv for kk, vv in v.items() if kk != 'bins'} for k, v in res['models'].items()}, indent=1))
print(res['meta']); print(res['by_lead'])
for b in res['models']['GFS']['bins']: print(b)
