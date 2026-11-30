# Permutation-test illustration

Public daily Bitcoin closes used to illustrate a textbook permutation test on [jakeliu.me](https://jakeliu.me/). This is not a live result and not a result from any live book.

## Data

- File: `btcusdt-daily.csv`
- Source: [CryptoDataDownload](https://www.cryptodatadownload.com/cdd/Binance_BTCUSDT_d.csv), Binance spot BTCUSDT daily bars. No API key.
- Range used: 17 August 2017 to 27 November 2026 (3,363 daily closes).

To refresh the series:

    curl -L -o research/btcusdt-daily.csv \
      https://www.cryptodatadownload.com/cdd/Binance_BTCUSDT_d.csv

## Method

`permutation_test.py` applies a simple long-or-flat rule to the real close series, then to 500 reconstructed series whose daily log returns have been shuffled (the close-only form of a bar permutation). The test statistic is the terminal cumulative log return. The one-sided p-value is

    (1 + count of permutations at least as high as the real series) / (500 + 1)

A 20/100-day moving-average crossover was tried first. Its real path did not rise above most of the permutation cloud (p = 0.2056). A 50/200-day moving-average crossover was weaker (p = 0.5309). A 20/10-day Donchian breakout did rise above the cloud (p = 0.0100, 496 of 500 shuffles lower). That Donchian rule is what the published chart shows. All three p-values are reported in `permutation_summary.json`.

The comparison is in-sample, on one market.

## Rebuild the chart

From the repository root, with Python 3, matplotlib, numpy, and Pillow:

    python research/permutation_test.py

Writes `assets/img/permutation-test.webp` (2x), `assets/img/permutation-test.png` (1x fallback), and updates `permutation_summary.json`. The generator uses a fixed seed (20261128) so the paths and p-value are reproducible.

# Research notes (interactive pages)

Six pages under `/research/`, each reading a small JSON file built from public data or computed in the browser. None of them uses trading data.

| Page | Data | Built by |
|---|---|---|
| `/research/spread/` | Binance BTCUSDT daily closes (CryptoDataDownload), 17 Aug 2017 – 28 Nov 2026, saved as `research/data/btcusdt-daily-20261129.csv` | `research/scripts/spread.py` → `research/data/spread.json` |
| `/research/calibration/` | NWS GFS and NAM MOS PoP12 for KNYC, plus Central Park ASOS hourly precipitation, both from the Iowa Environmental Mesonet archive, Jan 2023 – Nov 2026 | `research/scripts/calibration.py` → `research/data/calibration.json`, `research/data/calibration-pairs.csv` |
| `/research/sizing/` | Synthetic only: seeded Monte Carlo (mulberry32, seed 20261129) run in the browser, plus precomputed tables | `assets/research/sizing.js`, `research/scripts/sizing_tables.py` → `research/data/sizing-tables.json` |
| `/research/coinflip/` | Game on synthetic flips (seeded, 60% heads) after Haghani & Dewey (2016); Monte Carlo seed 20261129, in the browser | `assets/research/coinflip.js` |
| `/research/experiment-log/` | Essay; one chart of the ten paired runs in Table 3 of Yu et al. (2026), arXiv:2611.18856 (preprint), saved as `research/data/sim-table3.csv` | `research/scripts/sim_table3_check.py`, `assets/research/explog.js` |
| `/research/backtest/` | Synthetic noise (seeded, in the browser) plus Binance BTCUSDT daily closes and FRED SP500 (`research/data/sp500-fred-daily-20261129.csv`) | `assets/research/backtest.js`, `research/scripts/backtest_public.py` → `research/data/backtest-public.json` |

To rebuild from scratch, run these from the repository root:

    sh research/scripts/fetch_public_data.sh   # downloads raw inputs to research/data/raw/ (not committed)
    python research/scripts/spread.py
    python research/scripts/calibration.py
    python research/scripts/spread_vr_ci.py
    python research/scripts/calibration_oos.py
    python research/scripts/sizing_tables.py
    python research/scripts/coinflip_dp.py
    python research/scripts/sim_table3_check.py
    python research/scripts/backtest_public.py

You need Python 3 with numpy and pandas. The chart code is plain JavaScript with no dependencies, in `assets/research/`.
