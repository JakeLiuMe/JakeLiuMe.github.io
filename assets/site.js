/* Optional. The page is readable with this file blocked. */
(() => {
  "use strict";

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && "IntersectionObserver" in window) {
    document.documentElement.classList.add("motion");
    const nodes = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    nodes.forEach((el) => io.observe(el));
    window.setTimeout(() => {
      nodes.forEach((el) => el.classList.add("is-in"));
    }, 1600);
  }

  document.querySelectorAll(".nav--drawer a").forEach((link) => {
    link.addEventListener("click", () => {
      const menu = link.closest("details");
      if (menu) menu.open = false;
    });
  });

  loadPerformance();

  document.querySelectorAll("button[data-copy]").forEach((button) => {
    const clipboard = navigator.clipboard;
    if (!clipboard || !clipboard.writeText) return;
    const status = button.parentElement.querySelector("[data-copy-status]");
    button.hidden = false;
    button.addEventListener("click", async () => {
      try {
        await clipboard.writeText(button.dataset.copy || "");
        if (status) status.textContent = "Copied";
      } catch {
        if (status) status.textContent = "Could not copy";
      }
      window.setTimeout(() => {
        if (status) status.textContent = "";
      }, 2000);
    });
  });


  /* ---------- Performance: one cumulative line ---------- */

  /* ---------- Activity: one cumulative line of settled trades ---------- */

  function loadPerformance() {
    const root = document.querySelector("[data-performance]");
    if (!root) return;
    const getJson = (url) => fetch(url, { credentials: "same-origin" }).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    Promise.all([getJson("/data/daily.json"), getJson("/data/meta.json")])
      .then(([payload, meta]) => {
        const metaObj = meta && typeof meta === "object" ? meta : null;
        try { bindAsof(metaObj); } catch (e) { /* keep the stamp hidden */ }
        const series = normalize(payload);
        if (!series.length) return;
        root.hidden = false;
        try { bindFigures(series, metaObj); } catch (e) { /* static text stays */ }
        mount(root, series);
      })
      .catch(() => {});
  }

  function normalize(payload) {
    if (!Array.isArray(payload)) return [];
    const rows = [];
    for (const row of payload) {
      if (!row || typeof row.date !== "string" || row.date.length !== 10 || !/^\d{4}-\d{2}-\d{2}/.test(row.date)) continue;
      const trades = Number(row.settled_trades);
      if (!Number.isFinite(trades)) continue;
      const contracts = row.contracts == null ? NaN : Number(row.contracts);
      rows.push({ date: row.date, settled_trades: trades, contracts: Number.isFinite(contracts) ? contracts : null });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return rows;
  }

  function withEquity(series) {
    let cum = 0;
    return series.map((row) => {
      cum += row.settled_trades;
      return { ...row, cum };
    });
  }

  function count(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  function pretty(iso) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const [y, m, d] = iso.split("-").map(Number);
    return d + " " + months[m - 1] + " " + y;
  }

  function short(iso) {
    return pretty(iso).slice(0, -5);
  }

  function axisCount(n) {
    if (n === 0) return "0";
    const abs = Math.abs(n);
    if (abs < 1000) return String(abs);
    const v = String(Math.round(abs / 100) / 10);
    return (v.endsWith(".0") ? v.slice(0, -2) : v) + "k";
  }

  const RANGES = { "1w": { rows: 7, label: "past 7 days" }, "1m": { rows: 30, label: "past 30 days" }, all: { rows: Infinity, label: "" } };

  function niceStep(raw) {
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  }


  function smoothPath(pts) {
    const n = pts.length;
    if (n < 2) return "M" + pts[0][0] + " " + pts[0][1];
    const dx = [];
    const m = [];
    for (let i = 0; i < n - 1; i++) {
      dx.push(pts[i + 1][0] - pts[i][0]);
      m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
    }
    const t = [m[0]];
    for (let i = 1; i < n - 1; i++) {
      t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
    }
    t.push(m[n - 2]);
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const k = 3 / Math.sqrt(s);
        t[i] = k * a * m[i];
        t[i + 1] = k * b * m[i];
      }
    }
    const f = (v) => Math.round(v * 100) / 100;
    let d = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += "C" + f(pts[i][0] + h) + " " + f(pts[i][1] + t[i] * h) + " " + f(pts[i + 1][0] - h) + " " + f(pts[i + 1][1] - t[i + 1] * h) + " " + f(pts[i + 1][0]) + " " + f(pts[i + 1][1]);
    }
    return d;
  }

  function svgEl(name, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const key in attrs) el.setAttribute(key, attrs[key]);
    return el;
  }

  /* ---------- Dates and the figures bound into the page ---------- */

  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MONTHS = MONTHS_LONG.map((m) => m.slice(0, 3));
  const dm = (iso) => { const [, m, d] = iso.split("-").map(Number); return { d, m: m - 1 }; };
  const sum = (rows, key) => rows.reduce((t, r) => t + (r[key] || 0), 0);

  function formatAsof(iso) {
    if (typeof iso !== "string") return null;
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
    if (!m) return null;
    return "Last updated " + Number(m[3]) + " " + MONTHS_LONG[Number(m[2]) - 1] + " " + m[1] + ", " + m[4] + " ET";
  }

  function bindAsof(meta) {
    const el = document.querySelector("[data-asof]");
    if (!el || !meta) return;
    const text = formatAsof(meta.as_of);
    if (!text) return;
    el.textContent = text;
    el.hidden = false;
  }

  function bindFigures(series, meta) {
    const first = series[0].date, last = series[series.length - 1].date;
    const f = dm(first), l = dm(last);
    const year = last.slice(0, 4);
    const trades = meta && Number.isFinite(Number(meta.settled_trades)) ? Number(meta.settled_trades) : sum(series, "settled_trades");
    const contracts = meta && Number.isFinite(Number(meta.contracts)) ? Number(meta.contracts) : sum(series, "contracts");
    const strategies = meta && Number.isFinite(Number(meta.strategies)) ? Number(meta.strategies) : null;
    let asofTime = "";
    let asofLong = f.d + " " + MONTHS_LONG[f.m] + "\u2013" + l.d + " " + MONTHS_LONG[l.m] + " " + year;
    const m = meta && typeof meta.as_of === "string" ? meta.as_of.match(/T(\d{2}:\d{2})/) : null;
    if (m) { asofTime = m[1]; asofLong += ", " + m[1] + " ET"; }
    const busiest = series.reduce((a, b) => (b.settled_trades > a.settled_trades ? b : a), series[0]);
    const withC = series.filter((r) => r.contracts != null);
    const vals = {
      trades: count(trades),
      contracts: count(contracts),
      strategies: strategies == null ? null : String(strategies),
      days: String(series.length),
      start_long: f.d + " " + MONTHS_LONG[f.m],
      end_long: l.d + " " + MONTHS_LONG[l.m] + " " + year,
      end_short: l.d + " " + MONTHS[l.m],
      window_short: f.d + " " + MONTHS[f.m] + " \u2013 " + l.d + " " + MONTHS[l.m] + " " + year,
      window_short2: f.d + " " + MONTHS[f.m] + "\u2013" + l.d + " " + MONTHS[l.m] + " " + year,
      asof_long: asofLong,
      asof_time: asofTime || null,
      avg_trades: count(trades / series.length),
      avg_contracts: withC.length ? count(sum(withC, "contracts") / withC.length) : null,
      busy_trades: count(busiest.settled_trades),
      busy_date: short(busiest.date),
      last7_trades: count(sum(series.slice(-7), "settled_trades"))
    };
    document.querySelectorAll("[data-bind]").forEach((el) => {
      const v = vals[el.getAttribute("data-bind")];
      if (v != null) el.textContent = v;
    });
  }


  function mount(root, series) {
    const all = withEquity(series);
    const host = root.querySelector("[data-equity]");
    const valueEl = root.querySelector("[data-perf-value]");
    const subEl = root.querySelector("[data-perf-period]");
    const liveEl = root.querySelector("[data-perf-live]");
    const buttons = root.querySelectorAll("[data-range]");
    const tableHost = root.querySelector("[data-table]");
    if (tableHost) tableHost.replaceChildren(dailyTable(all));
    if (!host) return;

    const tip = document.createElement("div");
    tip.className = "pf-tip";
    tip.hidden = true;
    const tipDate = document.createElement("span");
    const tipValue = document.createElement("strong");
    const tipCum = document.createElement("span");
    tip.append(tipDate, tipValue, tipCum);

    let mode = "all";
    let view = all;
    let base = 0;
    let geo = null;
    let width = 0;
    let index = -1;

    const rest = () => {
      const last = view[view.length - 1];
      valueEl.textContent = count(all[all.length - 1].cum);
      if (mode === "all") {
        subEl.textContent = pretty(view[0].date) + " \u2013 " + pretty(last.date);
      } else {
        const change = Math.round((last.cum - base) * 100) / 100;
        subEl.textContent = "+" + count(change) + " trades " + RANGES[mode].label;
      }
    };

    const hide = () => {
      index = -1;
      tip.hidden = true;
      if (geo) {
        geo.cross.setAttribute("visibility", "hidden");
        geo.dot.setAttribute("visibility", "hidden");
        if (geo.bars) geo.bars.forEach((b) => b.classList.remove("is-on"));
      }
      host.classList.remove("is-scrubbing");
      if (view.length) rest();
    };

    const focusPoint = (i, announce) => {
      if (!geo) return;
      i = Math.max(0, Math.min(view.length - 1, i));
      const p = view[i];
      const x = geo.x(i);
      const y = geo.y(p.cum);
      index = i;
      geo.cross.setAttribute("x1", x);
      geo.cross.setAttribute("x2", x);
      geo.cross.setAttribute("visibility", "visible");
      geo.dot.setAttribute("transform", "translate(" + x + " " + y + ")");
      geo.dot.setAttribute("visibility", "visible");
      if (geo.bars) geo.bars.forEach((b, j) => b.classList.toggle("is-on", j === i));
      host.classList.add("is-scrubbing");
      valueEl.textContent = count(p.cum);
      subEl.textContent = pretty(p.date);
      tipDate.textContent = pretty(p.date);
      tipValue.textContent = count(p.settled_trades) + " settled trades";
      tipCum.textContent = count(p.cum) + " cumulative";
      tip.hidden = false;
      const tw = tip.offsetWidth;
      const th = tip.offsetHeight;
      let left;
      let top;
      if (y - th - 16 >= 0) {
        left = x - tw / 2;
        top = y - th - 16;
      } else {
        left = x < width / 2 ? x + 16 : x - tw - 16;
        top = Math.max(0, Math.min(y - th / 2, geo.bottom - th));
      }
      tip.style.transform = "translate(" + Math.round(Math.max(0, Math.min(left, width - tw))) + "px," + Math.round(top) + "px)";
      if (announce && liveEl) liveEl.textContent = pretty(p.date) + ", " + count(p.settled_trades) + " settled trades, " + count(p.cum) + " cumulative";
    };

    const nearest = (clientX) => {
      const box = host.getBoundingClientRect();
      const px = clientX - box.left;
      const f = (px - geo.left) / (geo.right - geo.left);
      return Math.round(Math.max(0, Math.min(1, f)) * (view.length - 1));
    };

    const draw = (animate) => {
      width = Math.round(host.clientWidth);
      if (!width) return;
      const compact = width < 560;
      const height = compact ? 340 : 420;
      const left = compact ? 38 : 48;
      const right = 8;
      const top = 6;
      const midGap = compact ? 26 : 32;
      const bottom = 28;
      const barH = compact ? 96 : 118;
      const lineTop = top + barH + midGap;
      const lineH = height - lineTop - bottom;
      const pw = width - left - right;
      const vals = view.map((p) => p.cum);
      let lo = mode === "all" ? 0 : Math.min(...vals);
      let hi = Math.max(...vals);
      if (hi === lo) hi = lo + 1;
      const pad = (hi - lo) * (mode === "all" ? 0.06 : 0.1);
      hi += pad;
      if (mode !== "all") lo -= pad;
      const step = niceStep((hi - lo) / 4);
      const ticks = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
      const dailyRaw = Math.max.apply(null, view.map((p) => p.settled_trades).concat([1]));
      const dailyStep = niceStep(dailyRaw / 2);
      const dailyMax = Math.max(dailyRaw * 1.12, dailyStep);
      const dailyTicks = [];
      for (let v = 0; v <= dailyMax + 1e-9; v += dailyStep) dailyTicks.push(Math.round(v * 100) / 100);
      const yDaily = (v) => top + barH - (v / dailyMax) * barH;
      const y = (v) => lineTop + lineH - ((v - lo) / (hi - lo)) * lineH;
      const x = (i) => left + (view.length === 1 ? pw : (i / (view.length - 1)) * pw);
      const pts = view.map((p, i) => [x(i), y(p.cum)]);
      const line = smoothPath(pts);
      const floor = lineTop + lineH;
      const area = line + "L" + x(view.length - 1) + " " + floor + "L" + x(0) + " " + floor + "Z";
      const slot = view.length > 1 ? pw / (view.length - 1) : pw;
      const barW = Math.max(1.2, Math.min(16, slot * 0.62));

      const svg = svgEl("svg", { viewBox: "0 0 " + width + " " + height, width: width, height: height, "aria-hidden": "true", focusable: "false" });
      const defs = svgEl("defs", {});
      const grad = svgEl("linearGradient", { id: "pf-fill", x1: "0", y1: "0", x2: "0", y2: "1" });
      grad.append(svgEl("stop", { offset: "0", "stop-color": "#1E5E48", "stop-opacity": "0.2" }), svgEl("stop", { offset: "1", "stop-color": "#1E5E48", "stop-opacity": "0" }));
      defs.append(grad);
      svg.append(defs);
      const addTicks = (values, yFn, axisTop, axisBot) => {
        for (const v of values) {
          const gy = Math.round(yFn(v)) + 0.5;
          if (gy < axisTop - 1 || gy > axisBot + 1) continue;
          svg.append(svgEl("line", { class: "pf-grid", x1: left, x2: width - right, y1: gy, y2: gy }));
          const label = svgEl("text", { class: "pf-tick", x: left - 10, y: gy + 4, "text-anchor": "end" });
          label.textContent = axisCount(v);
          svg.append(label);
        }
      };
      addTicks(dailyTicks, yDaily, top, top + barH);
      addTicks(ticks, y, lineTop, floor);
      const startLabel = svgEl("text", { class: "pf-tick", x: left, y: height - 6, "text-anchor": "start" });
      startLabel.textContent = short(view[0].date);
      const endLabel = svgEl("text", { class: "pf-tick", x: width - right, y: height - 6, "text-anchor": "end" });
      endLabel.textContent = short(view[view.length - 1].date);
      svg.append(startLabel, endLabel);
      const areaEl = svgEl("path", { class: "pf-area", d: area, fill: "url(#pf-fill)" });
      const lineEl = svgEl("path", { class: "pf-line", d: line });
      const barGroup = svgEl("g", { class: "pf-bars" });
      const bars = [];
      const barFloor = top + barH;
      for (let i = 0; i < view.length; i++) {
        const bh = (view[i].settled_trades / dailyMax) * barH;
        const bx = Math.max(left, Math.min(x(i) - barW / 2, width - right - barW));
        const bar = svgEl("rect", {
          class: "pf-bar",
          x: String(Math.round(bx * 100) / 100),
          y: String(Math.round((barFloor - bh) * 100) / 100),
          width: String(Math.round(barW * 100) / 100),
          height: String(Math.round(Math.max(0, bh) * 100) / 100)
        });
        barGroup.append(bar);
        bars.push(bar);
      }
      const cross = svgEl("line", { class: "pf-cross", x1: 0, x2: 0, y1: top, y2: floor, visibility: "hidden" });
      const dot = svgEl("g", { class: "pf-dot", visibility: "hidden" });
      dot.append(svgEl("circle", { r: 9, class: "pf-halo" }), svgEl("circle", { r: 4.5, class: "pf-core" }));
      svg.append(barGroup, areaEl, lineEl, cross, dot);

      geo = { x, y, cross, dot, bars, left, right: width - right, bottom: height, floor };
      host.replaceChildren(svg, tip);
      host.style.height = height + "px";
      index = -1;
      tip.hidden = true;
      host.classList.remove("is-scrubbing");
      rest();

      if (animate && !reduce) {
        const len = lineEl.getTotalLength();
        lineEl.style.strokeDasharray = String(len);
        lineEl.style.strokeDashoffset = String(len);
        areaEl.style.opacity = "0";
        const go = () => {
          lineEl.style.transition = "stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1)";
          areaEl.style.transition = "opacity 0.9s ease 0.25s";
          lineEl.style.strokeDashoffset = "0";
          areaEl.style.opacity = "1";
          window.setTimeout(() => { lineEl.style.strokeDasharray = "none"; lineEl.style.transition = "none"; }, 1500);
        };
        if ("IntersectionObserver" in window) {
          const io = new IntersectionObserver((entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            io.disconnect();
            go();
          }, { threshold: 0.35 });
          io.observe(host);
          window.setTimeout(() => { io.disconnect(); go(); }, 6000);
        } else {
          go();
        }
      }
    };

    const setMode = (next, intro) => {
      mode = next;
      const n = RANGES[mode].rows;
      const startAt = Number.isFinite(n) ? Math.max(0, all.length - n) : 0;
      view = all.slice(startAt);
      base = startAt > 0 ? all[startAt - 1].cum : 0;
      buttons.forEach((b) => b.setAttribute("aria-pressed", b.dataset.range === mode ? "true" : "false"));
      draw(!!intro);
      if (intro) return;
      const line = host.querySelector(".pf-line");
      const area = host.querySelector(".pf-area");
      if (!reduce && line) {
        line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
        area.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
      }
    };

    buttons.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.range || "all")));

    let pending = 0;
    let lastX = 0;
    host.addEventListener("pointerdown", (e) => {
      if (!geo) return;
      lastX = e.clientX;
      if (e.pointerType === "mouse") return;
      focusPoint(nearest(e.clientX), false);
    });
    host.addEventListener("pointermove", (e) => {
      if (!geo) return;
      lastX = e.clientX;
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const i = nearest(lastX);
        if (i !== index) focusPoint(i, false);
      });
    });
    ["pointerleave", "pointercancel", "pointerup"].forEach((type) => {
      host.addEventListener(type, (e) => {
        if (type === "pointerup" && e.pointerType === "mouse") return;
        if (pending) { cancelAnimationFrame(pending); pending = 0; }
        hide();
      });
    });
    host.addEventListener("keydown", (e) => {
      if (!geo) return;
      const k = e.key;
      if (k !== "ArrowLeft" && k !== "ArrowRight" && k !== "Home" && k !== "End" && k !== "Escape") return;
      e.preventDefault();
      if (k === "Escape") { hide(); return; }
      const next = k === "Home" ? 0 : k === "End" ? view.length - 1 : (index < 0 ? view.length - 1 : index) + (k === "ArrowRight" ? 1 : -1);
      focusPoint(next, true);
    });
    host.addEventListener("blur", hide);

    let lastWidth = 0;
    let rz = 0;
    const onResize = () => {
      cancelAnimationFrame(rz);
      rz = requestAnimationFrame(() => {
        const w = Math.round(host.clientWidth);
        if (w && w !== lastWidth) { lastWidth = w; draw(false); }
      });
    };
    if ("ResizeObserver" in window) new ResizeObserver(onResize).observe(host);
    else window.addEventListener("resize", onResize);

    lastWidth = Math.round(host.clientWidth);
    setMode("all", true);
  }

  function dailyTable(points) {
    const table = document.createElement("table");
    table.className = "perf-table";
    const caption = document.createElement("caption");
    caption.textContent = "Settled live trades and contracts per day, with the running total of trades.";
    const head = document.createElement("thead");
    head.innerHTML = "<tr><th scope=\"col\">Date</th><th scope=\"col\">Settled trades</th><th scope=\"col\">Contracts</th><th scope=\"col\">Cumulative trades</th></tr>";
    const body = document.createElement("tbody");
    for (const point of points) {
      const tr = document.createElement("tr");
      const cells = [pretty(point.date), count(point.settled_trades), point.contracts == null ? "" : count(point.contracts), count(point.cum)];
      cells.forEach((text, i) => {
        const cell = document.createElement(i ? "td" : "th");
        if (!i) cell.scope = "row";
        cell.textContent = text;
        tr.append(cell);
      });
      body.append(tr);
    }
    table.append(caption, head, body);
    return table;
  }
})();
