# jakeliu.me

Personal site of Jake Liu. Static HTML and CSS, plus a short script, served by GitHub Pages. No cookies or ad trackers; the one third-party script is Cloudflare Web Analytics for cookie-free visit counts.

Fonts are Source Serif 4, Inter, and IBM Plex Mono, self-hosted under the SIL Open Font License. License texts are in `assets/fonts/`.

Trading sections use `data-show-trading` on `<body>` in `index.html`, `404.html`, and `colophon/index.html`. `"true"` shows them. `"false"` hides them.

`/data/daily.json` feeds the activity chart. It is a list of `{ "date", "settled_trades", "contracts" }`. No dollar figures are published anywhere on this site. An empty list, or a missing file, draws nothing.

## Resume

`/Jake-Liu-Resume.pdf` is the current public resume.

## Domain

`CNAME` is `jakeliu.me`. Leave it in place. Enforce HTTPS is a GitHub Pages setting, not a file in this repository.
