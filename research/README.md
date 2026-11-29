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
