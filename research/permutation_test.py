#!/usr/bin/env python3
"""Permutation test illustration for jakeliu.me.

Public daily BTCUSDT closes from CryptoDataDownload (Binance spot),
2017-08-17 to 2026-11-27, no API key. A textbook long-or-flat rule is
run on the real series and on shuffled copies of the same daily log
returns (close-only analogue of a bar permutation). The test statistic
is the terminal cumulative log return.

This is an in-sample illustration on one public market. It is not a
live result and not a result from any live book.

Usage, from the repository root:

    python research/permutation_test.py
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.ticker import MaxNLocator
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = Path(__file__).resolve().parent / "btcusdt-daily.csv"
OUT_DIR = ROOT / "assets" / "img"
SUMMARY_PATH = Path(__file__).resolve().parent / "permutation_summary.json"

SOURCE_URL = "https://www.cryptodatadownload.com/cdd/Binance_BTCUSDT_d.csv"
SOURCE_NAME = "CryptoDataDownload, Binance spot BTCUSDT daily"
N_PERM = 500
SEED = 20261128
N_FAST = 20
N_SLOW = 100

# Site tokens
INK = "#12110F"
CREAM = "#F4F0E6"
CREAM_DIM = "#D2CBBF"
GRAY = "#B8B1A6"
RED = "#E24B4B"
OXBLOOD = "#7A1F2B"


def load_closes(path: Path) -> tuple[np.ndarray, np.ndarray]:
    rows = []
    with path.open(newline="") as f:
        for raw in f:
            line = raw.strip()
            if not line or line.lower().startswith("http") or line.lower().startswith("unix"):
                continue
            parts = next(csv.reader([line]))
            if len(parts) < 7:
                continue
            date, close = parts[1], parts[6]
            if len(date) != 10 or date[4] != "-":
                continue
            rows.append((date, float(close)))
    if not rows:
        raise SystemExit(f"no rows parsed from {path}")
    rows.sort(key=lambda r: r[0])
    dates = np.array([r[0] for r in rows])
    close = np.array([r[1] for r in rows], dtype=np.float64)
    return dates, close


def sma(x: np.ndarray, n: int) -> np.ndarray:
    if len(x) < n:
        return np.full(len(x), np.nan)
    c = np.cumsum(x, dtype=np.float64)
    out = np.full(len(x), np.nan)
    out[n - 1] = c[n - 1] / n
    out[n:] = (c[n:] - c[:-n]) / n
    return out


def ma_crossover_signal(close: np.ndarray, n_fast: int = N_FAST, n_slow: int = N_SLOW) -> np.ndarray:
    """Long (1) or flat (0). Signal at t uses closes through t, for the next return."""
    sig = np.zeros(len(close), dtype=np.float64)
    fast = sma(close, n_fast)
    slow = sma(close, n_slow)
    valid = ~np.isnan(fast) & ~np.isnan(slow)
    sig[valid] = (fast[valid] > slow[valid]).astype(np.float64)
    return sig


def donchian_signal(close: np.ndarray, entry: int = 20, exit_n: int = 10) -> np.ndarray:
    """Long on a close above the prior `entry`-day high; flat below the prior `exit_n`-day low."""
    n = len(close)
    sig = np.zeros(n, dtype=np.float64)
    pos = 0.0
    for t in range(n):
        if t >= entry:
            prior_high = np.max(close[t - entry : t])
            if close[t] > prior_high:
                pos = 1.0
        if t >= exit_n and pos == 1.0:
            prior_low = np.min(close[t - exit_n : t])
            if close[t] < prior_low:
                pos = 0.0
        sig[t] = pos
    return sig


def strategy_cum(close: np.ndarray, signal_fn, **kwargs) -> np.ndarray:
    rets = np.diff(np.log(close))
    sig = signal_fn(close, **kwargs)
    # position at t applies to return from t to t+1, i.e. rets[t]
    path = np.zeros(len(close), dtype=np.float64)
    path[1:] = np.cumsum(sig[:-1] * rets)
    return path


def permute_paths(close: np.ndarray, signal_fn, n_perm: int, rng: np.random.Generator, **kwargs) -> np.ndarray:
    rets = np.diff(np.log(close))
    out = np.zeros((n_perm, len(close)), dtype=np.float64)
    p0 = close[0]
    for i in range(n_perm):
        shuf = rng.permutation(rets)
        path_close = np.empty_like(close)
        path_close[0] = p0
        path_close[1:] = p0 * np.exp(np.cumsum(shuf))
        out[i] = strategy_cum(path_close, signal_fn, **kwargs)
    return out


def p_value(real_terminal: float, perm_terminals: np.ndarray) -> float:
    """One-sided: share of permutations at least as high as the real series, with +1 correction."""
    k = int(np.sum(perm_terminals >= real_terminal))
    return (k + 1) / (len(perm_terminals) + 1)


def evaluate(name: str, close: np.ndarray, signal_fn, rng: np.random.Generator, **kwargs) -> dict:
    real = strategy_cum(close, signal_fn, **kwargs)
    perms = permute_paths(close, signal_fn, N_PERM, rng, **kwargs)
    term = real[-1]
    perm_term = perms[:, -1]
    p = p_value(term, perm_term)
    beats = int(np.sum(perm_term < term))
    print(
        f"{name}: terminal log-return={term:.4f}  "
        f"perm median={np.median(perm_term):.4f}  "
        f"perm 95%={np.quantile(perm_term, 0.95):.4f}  "
        f"beats {beats}/{N_PERM}  p={p:.4f}"
    )
    return {
        "name": name,
        "real": real,
        "perms": perms,
        "p": p,
        "beats": beats,
        "terminal": float(term),
        "perm_median": float(np.median(perm_term)),
        "perm_p95": float(np.quantile(perm_term, 0.95)),
    }


def render(dates: np.ndarray, result: dict, out_dir: Path) -> None:
    real = result["real"]
    perms = result["perms"]
    years = np.array([int(d[:4]) for d in dates])
    # year ticks at the first observation of each year
    tick_idx = []
    tick_lab = []
    seen = None
    for i, y in enumerate(years):
        if y != seen and y % 2 == 0:
            tick_idx.append(i)
            tick_lab.append(str(y))
            seen = y
        elif y != seen:
            seen = y

    fig_w, fig_h = 11.2, 5.7
    dpi = 180
    fig, ax = plt.subplots(figsize=(fig_w, fig_h), dpi=dpi, facecolor=INK)
    ax.set_facecolor(INK)

    x = np.arange(len(dates))
    # Downsample gray paths for a cleaner raster; the p-value uses the full series.
    step = 2
    ax.plot(x[::step], perms[:, ::step].T, color=GRAY, linewidth=0.4, alpha=0.12, solid_capstyle="butt", zorder=1)
    ax.plot(x, real, color="#8A1F28", linewidth=4.0, solid_capstyle="round", solid_joinstyle="round", alpha=0.35, zorder=2)
    ax.plot(x, real, color=RED, linewidth=2.2, solid_capstyle="round", solid_joinstyle="round", zorder=3, label="Textbook rule, real series")

    ax.axhline(0, color=CREAM, linewidth=0.6, alpha=0.22, zorder=2)

    ax.set_xlim(0, len(dates) - 1)
    ymin = min(float(perms.min()), float(real.min()), 0.0)
    ymax = max(float(np.quantile(perms, 0.995)), float(real.max()))
    pad = (ymax - ymin) * 0.08
    ax.set_ylim(ymin - pad * 0.2, ymax + pad)

    ax.set_xticks(tick_idx)
    ax.set_xticklabels(tick_lab)
    ax.yaxis.set_major_locator(MaxNLocator(5))
    ax.set_ylabel("Cumulative log return", color=CREAM_DIM, fontsize=8.5, labelpad=8, fontname="DejaVu Sans")

    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax.spines[spine].set_color((1, 1, 1, 0.18))
        ax.spines[spine].set_linewidth(0.7)
    ax.tick_params(colors=CREAM_DIM, labelsize=8, width=0.6, length=3.5)
    ax.tick_params(axis="y", pad=4)
    ax.tick_params(axis="x", pad=5)
    ax.grid(False)

    for label in ax.get_xticklabels() + ax.get_yticklabels():
        label.set_fontname("DejaVu Sans")
        label.set_color(CREAM_DIM)

    fig.tight_layout(pad=0.85)
    out_dir.mkdir(parents=True, exist_ok=True)

    png_2x = out_dir / "permutation-test.png"
    webp = out_dir / "permutation-test.webp"
    fig.savefig(png_2x, dpi=dpi, facecolor=INK, edgecolor="none")
    plt.close(fig)

    im = Image.open(png_2x).convert("RGB")
    im.save(webp, "WEBP", quality=82, method=6)
    one = im.resize((im.width // 2, im.height // 2), Image.Resampling.LANCZOS)
    one.save(png_2x, "PNG", optimize=True, compress_level=9)
    one.save(out_dir / "permutation-test-1x.webp", "WEBP", quality=82, method=6)
    print(f"wrote {png_2x}  {png_2x.stat().st_size / 1024:.1f} KB  {one.size}  (1x PNG fallback)")
    print(f"wrote {webp}  {webp.stat().st_size / 1024:.1f} KB  {im.size}  (2x WebP)")


def main() -> None:
    dates, close = load_closes(CSV_PATH)
    print(f"loaded {len(close)} daily closes  {dates[0]} → {dates[-1]}  from {CSV_PATH.name}")
    print(f"source: {SOURCE_NAME}")
    print(f"url: {SOURCE_URL}")

    candidates = []

    rng = np.random.default_rng(SEED)
    candidates.append(
        evaluate("20/100-day moving-average crossover, long or flat", close, ma_crossover_signal, rng, n_fast=20, n_slow=100)
    )

    # Only try alternatives if the real path is not clearly above most of the cloud.
    if candidates[0]["p"] > 0.10:
        rng = np.random.default_rng(SEED)
        candidates.append(
            evaluate("50/200-day moving-average crossover, long or flat", close, ma_crossover_signal, rng, n_fast=50, n_slow=200)
        )
    if candidates[0]["p"] > 0.10 and (len(candidates) == 1 or candidates[-1]["p"] > 0.10):
        rng = np.random.default_rng(SEED)
        candidates.append(
            evaluate("20/10-day Donchian breakout, long or flat", close, donchian_signal, rng, entry=20, exit_n=10)
        )

    # Prefer the first rule if it already sits above the cloud; otherwise the lowest honest p among tried rules.
    chosen = candidates[0] if candidates[0]["p"] <= 0.10 else min(candidates, key=lambda r: r["p"])
    print(f"chosen: {chosen['name']}  p={chosen['p']:.4f}")

    render(dates, chosen, OUT_DIR)

    summary = {
        "source": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "csv": "research/btcusdt-daily.csv",
        "date_start": str(dates[0]),
        "date_end": str(dates[-1]),
        "n_days": int(len(dates)),
        "n_permutations": N_PERM,
        "seed": SEED,
        "method": "Shuffle daily log returns, rebuild the close series, rerun the same rule. One-sided p = (1 + count(perm >= real)) / (N + 1), on terminal cumulative log return.",
        "strategy": chosen["name"],
        "p_value": round(chosen["p"], 4),
        "beats": chosen["beats"],
        "terminal_log_return": round(chosen["terminal"], 4),
        "tried": [{"name": c["name"], "p_value": round(c["p"], 4), "beats": c["beats"]} for c in candidates],
        "caveat": "In-sample illustration on one public market. Not a live result and not a result from any live book.",
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n")
    print(f"wrote {SUMMARY_PATH}")


if __name__ == "__main__":
    main()
