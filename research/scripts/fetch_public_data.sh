#!/bin/sh
# Re-download the public inputs for the research notes into research/data/raw/.
# No API keys. Run from the repository root.
set -e
mkdir -p research/data/raw && cd research/data/raw
curl -sSL -o btcusdt-daily.csv https://www.cryptodatadownload.com/cdd/Binance_BTCUSDT_d.csv
for m in GFS NAM; do for y in 2023 2024 2025 2026; do
  curl -sSL -o "mos_${m}_KNYC_${y}.csv" \
    "https://mesonet.agron.iastate.edu/cgi-bin/request/mos.py?station=KNYC&model=${m}&sts=${y}-01-01T00:00Z&ets=$((y+1))-01-01T00:00Z&format=csv"
done; done
curl -sSL -o asos_NYC_p01i_2023_2026.csv \
  "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=NYC&data=p01i&year1=2022&month1=12&day1=31&year2=2026&month2=11&day2=29&tz=Etc/UTC&format=onlycomma&latlon=no&missing=M&trace=T&direct=no&report_type=3"
curl -sSL -o sp500-fred-daily.csv "https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500"
