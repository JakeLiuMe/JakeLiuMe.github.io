"""Note 06: textbook rules on public daily data, scored the honest way.
Assets: Bitcoin (Binance BTC/USDT daily close, via CryptoDataDownload) and the S&P 500 index (FRED SP500,
price only). Rules are long-or-flat, decided on day t's close and held from t to t+1. Costs are charged in
basis points per side on every change of position. In-sample = first 60% of days, out-of-sample = last 40%.
Outputs: per-rule in-sample and out-of-sample Sharpe ratios, the Deflated Sharpe Ratio of the in-sample winner
(Bailey & Lopez de Prado 2014) and the Probability of Backtest Overfitting by CSCV (Bailey, Borwein,
Lopez de Prado & Zhu 2017). Writes research/data/backtest-public.json. Illustration only: not Jake's strategies."""
import json, math
from itertools import combinations
from statistics import NormalDist
import numpy as np, pandas as pd
Z = NormalDist(); EMC = 0.5772156649
def load_btc():
    d = pd.read_csv('research/data/btcusdt-daily-20261129.csv', skiprows=1, parse_dates=['Date'])
    return d.sort_values('Date').drop_duplicates('Date').set_index('Date')['Close']
def load_spx():
    d = pd.read_csv('research/data/sp500-fred-daily-20261129.csv', comment='#', parse_dates=['observation_date'])
    return d.set_index('observation_date')['SP500'].astype(float)
def rules(c):
    out = {}
    for f in [5, 10, 20, 50]:
        for s in [50, 100, 200]:
            if f < s: out[f'MA {f}/{s} crossover'] = (c.rolling(f).mean() > c.rolling(s).mean())
    for n in [20, 50, 100, 200]: out[f'Price above {n}-day MA'] = c > c.rolling(n).mean()
    for L in [20, 60, 120, 250]: out[f'{L}-day momentum'] = c > c.shift(L)
    for n, m in [(20, 10), (55, 20), (100, 50), (20, 20), (55, 55)]:
        hi, lo = c.rolling(n).max().shift(1), c.rolling(m).min().shift(1)
        pos = pd.Series(np.nan, index=c.index); pos[c > hi] = 1; pos[c < lo] = 0
        out[f'Donchian {n}/{m} breakout'] = pos.ffill().fillna(0).astype(bool)
    return out
def sharpe(x): s = x.std(ddof=1); return float(x.mean() / s) if s > 0 else 0.0
def exp_max_sr(V, N): return math.sqrt(V) * ((1 - EMC) * Z.inv_cdf(1 - 1 / N) + EMC * Z.inv_cdf(1 - 1 / (N * math.e)))
def dsr(sr, sr0, T, skew, kurt): return Z.cdf((sr - sr0) * math.sqrt(T - 1) / math.sqrt(1 - skew * sr + (kurt - 1) / 4 * sr * sr))
def moments(x):
    x = np.asarray(x); m = x.mean(); s = x.std(); return float(((x - m) ** 3).mean() / s ** 3), float(((x - m) ** 4).mean() / s ** 4)
def pbo(M, S=12):
    T, N = M.shape; b = np.array_split(np.arange(T), S)
    s1 = np.array([M[i].sum(0) for i in b]); s2 = np.array([(M[i] ** 2).sum(0) for i in b]); n = np.array([len(i) for i in b])
    lam = []
    for J in combinations(range(S), S // 2):
        J = list(J); K = [k for k in range(S) if k not in J]
        def sr(ix):
            nn = n[ix].sum(); mu = s1[ix].sum(0) / nn; var = s2[ix].sum(0) / nn - mu ** 2
            return mu / np.sqrt(np.maximum(var, 1e-18))
        ins, oos = sr(J), sr(K); best = int(np.argmax(ins))
        w = (np.sum(oos < oos[best]) + 0.5 * (np.sum(oos == oos[best]) - 1) + 1) / (N + 1)   # relative rank in (0,1)
        lam.append(math.log(w / (1 - w)))
    lam = np.array(lam); return float((lam <= 0).mean()), int(len(lam))
res = {'meta': {'split_in_sample': 0.6, 'costs_bps_per_side': [0, 10, 25], 'sharpe': 'annualised, zero risk-free rate',
                'not_jakes_strategies': True}, 'assets': {}}
for key, name, c, ann, src in [('btc', 'Bitcoin (BTC/USDT)', load_btc(), 365, 'Binance BTC/USDT daily close via CryptoDataDownload, saved as research/data/btcusdt-daily-20261129.csv'),
                               ('spx', 'S&P 500 index', load_spx(), 252, 'FRED series SP500 (price index, no dividends), saved as research/data/sp500-fred-daily-20261129.csv')]:
    r = np.log(c).diff()
    rl = rules(c); start = 250   # skip warm-up so every rule is defined
    idx = c.index[start + 1:]; T = len(idx); cut = int(0.6 * T)
    ret = r.loc[idx]
    A = {'name': name, 'source': src, 'from': str(idx[0].date()), 'to': str(idx[-1].date()), 'days': T,
         'in_sample': [str(idx[0].date()), str(idx[cut - 1].date())], 'out_of_sample': [str(idx[cut].date()), str(idx[-1].date())],
         'n_rules': len(rl), 'rules': list(rl.keys()), 'costs': {}}
    bh = ret.values
    A['buy_hold'] = {'is': round(sharpe(bh[:cut]) * math.sqrt(ann), 2), 'oos': round(sharpe(bh[cut:]) * math.sqrt(ann), 2)}
    for bps in [0, 10, 25]:
        cols = []
        for nm, sig in rl.items():
            pos = sig.astype(float).shift(1).loc[idx].fillna(0).values          # yesterday's signal, held today
            turn = np.abs(np.diff(np.r_[0, pos]))
            cols.append(pos * ret.values - turn * bps / 1e4)
        M = np.array(cols).T
        is_sr = np.array([sharpe(M[:cut, j]) for j in range(M.shape[1])]); oos_sr = np.array([sharpe(M[cut:, j]) for j in range(M.shape[1])])
        b = int(np.argmax(is_sr)); N = len(is_sr); V = float(is_sr.var(ddof=1))
        sr0 = exp_max_sr(V, N); sk, ku = moments(M[:cut, b])
        D = dsr(is_sr[b], sr0, cut, sk, ku)
        p, ncomb = pbo(M, 12)
        rank = int(np.sum(oos_sr > oos_sr[b])) + 1
        A['costs'][str(bps)] = {
            'is': [round(v * math.sqrt(ann), 3) for v in is_sr], 'oos': [round(v * math.sqrt(ann), 3) for v in oos_sr],
            'best': b, 'best_name': list(rl)[b], 'best_is': round(is_sr[b] * math.sqrt(ann), 2), 'best_oos': round(oos_sr[b] * math.sqrt(ann), 2),
            'best_oos_rank': rank, 'expected_max_is_null': round(sr0 * math.sqrt(ann), 2), 'dsr': round(D, 3), 'skew': round(sk, 2), 'kurtosis': round(ku, 2),
            'pbo': round(p, 3), 'cscv_splits': ncomb, 'median_is': round(float(np.median(is_sr)) * math.sqrt(ann), 2), 'median_oos': round(float(np.median(oos_sr)) * math.sqrt(ann), 2),
            'share_positive_oos': round(float((oos_sr > 0).mean()), 3), 'share_beat_bh_oos': round(float((oos_sr > sharpe(bh[cut:])).mean()), 3)}
        print(key, bps, {k: v for k, v in A['costs'][str(bps)].items() if k not in ('is', 'oos')})
    A['avg_trades_per_year'] = {nm: round(float(np.abs(np.diff(sig.astype(float).loc[idx].values)).sum() / (T / ann)), 1) for nm, sig in rl.items()}
    res['assets'][key] = A
    print(key, A['from'], A['to'], A['days'], A['buy_hold'])
json.dump(res, open('research/data/backtest-public.json', 'w'), indent=1)
