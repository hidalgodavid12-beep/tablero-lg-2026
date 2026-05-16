let state = {
  data: null,
  month: "all",
  category: "TOTAL",
  summaryMode: "summary",
  search: "",
};

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 1 });

const colors = ["#1f7a4a", "#0d6f73", "#b77816", "#315b9f", "#b84738"];
const monthAliases = {
  enero: "Enero",
  febrero: "Febrero",
  marzo: "Marzo",
  abril: "Abril",
  mayo: "Mayo",
  junio: "Junio",
  julio: "Julio",
  agosto: "Agosto",
  septiembre: "Septiembre",
  setiembre: "Septiembre",
  octubre: "Octubre",
  noviembre: "Noviembre",
  diciembre: "Diciembre",
};

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function sum(rows, key) {
  return rows.reduce((acc, row) => acc + (finite(row[key]) ? row[key] : 0), 0);
}

function formatKg(value) {
  return `${number.format(value || 0)} kg`;
}

function chosenMonthForComparisons(collection) {
  if (state.month !== "all") return state.month;
  const rows = collection.filter((row) => finite(row.current) || finite(row.value));
  const latest = rows.reduce((best, row) => (row.monthNumber > best.monthNumber ? row : best), { monthNumber: 0, month: "Mayo" });
  return latest.month;
}

function trendClass(value) {
  return value >= 0 ? "positive" : "negative";
}

function monthFromText(value) {
  const normalized = value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return Object.entries(monthAliases).find(([key]) => normalized.includes(key))?.[1] || chosenMonthForComparisons(state.data.prices);
}

function filteredRows() {
  const rows = state.data.dailyRows.filter((row) => {
    const monthOk = state.month === "all" || row.month === state.month;
    const categoryOk = state.category === "all" || row.category === state.category;
    const searchOk = !state.search || `${row.date} ${row.category}`.toLowerCase().includes(state.search);
    return monthOk && categoryOk && searchOk;
  });
  return rows;
}

function metricRows() {
  const rows = filteredRows();
  return state.category === "all" ? rows.filter((row) => row.isTotal) : rows;
}

function populateFilters() {
  const months = [...new Set(state.data.dailyRows.map((row) => row.month))];
  const categories = [...new Set(state.data.dailyRows.map((row) => row.category))].sort((a, b) => {
    if (a === "TOTAL") return -1;
    if (b === "TOTAL") return 1;
    return a.localeCompare(b);
  });

  document.querySelector("#monthFilter").innerHTML = [
    `<option value="all">Todos los meses</option>`,
    ...months.map((month) => `<option value="${month}">${month}</option>`),
  ].join("");

  document.querySelector("#categoryFilter").innerHTML = [
    `<option value="all">Todos los rubros</option>`,
    ...categories.map((category) => `<option value="${category}">${category}</option>`),
  ].join("");

  document.querySelector("#monthFilter").value = "all";
  document.querySelector("#categoryFilter").value = "TOTAL";
}

function renderKpis(rows) {
  const totalKg = sum(rows, "totalKg") || sum(rows, "propanoKg") + sum(rows, "butanoKg") + sum(rows, "granelKg");
  const revenue = sum(rows, "revenue");
  const margin = sum(rows, "margin");
  const activeDays = new Set(rows.map((row) => row.date)).size;
  const avgPrice = totalKg ? revenue / totalKg : 0;

  const cards = [
    ["Volumen total", formatKg(totalKg), `${activeDays} días con registros`],
    ["Facturación", money.format(revenue), `Precio prom. ${money.format(avgPrice)}/kg`],
    ["Margen", money.format(margin), "Suma del filtro activo"],
    ["Mix granel", percent.format(totalKg ? sum(rows, "granelKg") / totalKg : 0), "Sobre volumen total"],
  ];

  document.querySelector("#kpiGrid").innerHTML = cards
    .map(
      ([label, value, sub]) => `
        <article class="kpi">
          <div class="label">${label}</div>
          <div class="value">${value}</div>
          <div class="sub">${sub}</div>
        </article>
      `,
    )
    .join("");
}

function drawBars(canvas, labels, series) {
  const ctx = canvas.getContext("2d");
  const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const height = (canvas.height = Number(canvas.getAttribute("height")) * devicePixelRatio);
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const w = width / devicePixelRatio;
  const h = height / devicePixelRatio;
  ctx.clearRect(0, 0, w, h);
  const pad = { top: 18, right: 22, bottom: 54, left: 62 };
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => Math.abs(v || 0))));

  ctx.strokeStyle = "#dce3dd";
  ctx.lineWidth = 1;
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#66716b";
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + chartH - (chartH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(number.format((max * i) / 4), 8, y + 4);
  }

  const groupW = chartW / labels.length;
  const barW = Math.max(5, (groupW - 14) / series.length);
  labels.forEach((label, i) => {
    series.forEach((serie, j) => {
      const value = serie.values[i] || 0;
      const x = pad.left + i * groupW + 7 + j * barW;
      const barH = (Math.abs(value) / max) * chartH;
      const y = pad.top + chartH - barH;
      ctx.fillStyle = serie.color;
      ctx.fillRect(x, y, barW - 2, barH);
    });
    ctx.save();
    ctx.translate(pad.left + i * groupW + groupW / 2, h - 14);
    ctx.rotate(-0.55);
    ctx.fillStyle = "#66716b";
    ctx.textAlign = "right";
    ctx.fillText(label.slice(0, 10), 0, 0);
    ctx.restore();
  });

  series.forEach((serie, i) => {
    ctx.fillStyle = serie.color;
    ctx.fillRect(pad.left + i * 135, 2, 10, 10);
    ctx.fillStyle = "#4c5a52";
    ctx.fillText(serie.label, pad.left + 16 + i * 135, 12);
  });
}

function drawVariationChart(canvas, labels, series) {
  const ctx = canvas.getContext("2d");
  const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const height = (canvas.height = Number(canvas.getAttribute("height")) * devicePixelRatio);
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const w = width / devicePixelRatio;
  const h = height / devicePixelRatio;
  ctx.clearRect(0, 0, w, h);

  const pad = { top: 26, right: 26, bottom: 56, left: 58 };
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;
  const values = series.flatMap((s) => s.values).filter(finite);
  const rawMax = Math.max(0.1, ...values.map((v) => Math.abs(v)));
  const max = Math.ceil(rawMax * 10) / 10;
  const zeroY = pad.top + chartH / 2;

  ctx.strokeStyle = "#dce3dd";
  ctx.lineWidth = 1;
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#66716b";
  [-max, -max / 2, 0, max / 2, max].forEach((tick) => {
    const y = zeroY - (tick / max) * (chartH / 2);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(percent.format(tick), 8, y + 4);
  });

  const groupW = chartW / labels.length;
  const barW = Math.max(6, (groupW - 16) / series.length);
  labels.forEach((label, i) => {
    series.forEach((serie, j) => {
      const value = serie.values[i];
      if (!finite(value)) return;
      const x = pad.left + i * groupW + 8 + j * barW;
      const barH = Math.abs(value / max) * (chartH / 2);
      const y = value >= 0 ? zeroY - barH : zeroY;
      ctx.fillStyle = serie.color;
      ctx.fillRect(x, y, barW - 2, barH);
    });
    ctx.save();
    ctx.translate(pad.left + i * groupW + groupW / 2, h - 16);
    ctx.rotate(-0.55);
    ctx.fillStyle = "#66716b";
    ctx.textAlign = "right";
    ctx.fillText(label.slice(0, 10), 0, 0);
    ctx.restore();
  });

  series.forEach((serie, i) => {
    ctx.fillStyle = serie.color;
    ctx.fillRect(pad.left + i * 160, 4, 10, 10);
    ctx.fillStyle = "#4c5a52";
    ctx.fillText(serie.label, pad.left + 16 + i * 160, 14);
  });
}

function drawDonut(canvas, rows) {
  const ctx = canvas.getContext("2d");
  const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const height = (canvas.height = Number(canvas.getAttribute("height")) * devicePixelRatio);
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const w = width / devicePixelRatio;
  const h = height / devicePixelRatio;
  ctx.clearRect(0, 0, w, h);
  const parts = [
    ["Propano", sum(rows, "propanoKg")],
    ["Butano", sum(rows, "butanoKg")],
    ["Granel", sum(rows, "granelKg")],
  ].filter(([, value]) => value > 0);
  const total = parts.reduce((acc, [, value]) => acc + value, 0);
  const cx = w / 2;
  const cy = 108;
  const radius = 82;
  let start = -Math.PI / 2;
  if (!total) {
    ctx.fillStyle = "#66716b";
    ctx.textAlign = "center";
    ctx.fillText("Sin datos para el filtro", cx, cy);
    return;
  }
  parts.forEach(([label, value], i) => {
    const angle = (value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    start += angle;
  });
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.font = "13px system-ui";
  ctx.textAlign = "left";
  parts.forEach(([label, value], i) => {
    const y = 214 + i * 20;
    ctx.fillStyle = colors[i];
    ctx.fillRect(18, y - 10, 10, 10);
    ctx.fillStyle = "#4c5a52";
    ctx.fillText(`${label}: ${percent.format(value / total)}`, 34, y);
  });
}

function drawDonutParts(canvas, parts) {
  const ctx = canvas.getContext("2d");
  const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const height = (canvas.height = Number(canvas.getAttribute("height")) * devicePixelRatio);
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const w = width / devicePixelRatio;
  const h = height / devicePixelRatio;
  ctx.clearRect(0, 0, w, h);
  const cleanParts = parts.filter((part) => part.value > 0);
  const total = cleanParts.reduce((acc, part) => acc + part.value, 0);
  const cx = w / 2;
  const cy = 108;
  const radius = 82;
  let start = -Math.PI / 2;
  if (!total) {
    ctx.fillStyle = "#66716b";
    ctx.textAlign = "center";
    ctx.fillText("Sin datos para el filtro", cx, cy);
    return;
  }
  cleanParts.forEach((part, i) => {
    const angle = (part.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    start += angle;
  });
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.font = "13px system-ui";
  ctx.textAlign = "left";
  cleanParts.forEach((part, i) => {
    const y = 214 + i * 20;
    ctx.fillStyle = colors[i];
    ctx.fillRect(18, y - 10, 10, 10);
    ctx.fillStyle = "#4c5a52";
    ctx.fillText(`${part.label}: ${percent.format(part.value / total)}`, 34, y);
  });
}

function summaryMixParts() {
  const data = state.data[state.summaryMode];
  const products = [
    ["Propano", "Env. Propano"],
    ["Butano", "Env. Butano"],
    ["Granel", "Granel"],
  ];
  const month = state.month === "all" ? null : state.month;
  return products.map(([label, product]) => ({
    label,
    value: data
      .filter((row) => row.product === product && (!month || row.month === month))
      .reduce((acc, row) => acc + (finite(row.current) ? row.current : 0), 0),
  }));
}

function renderSummaryChart() {
  const data = state.data[state.summaryMode];
  const products = ["Env. Propano", "Env. Butano", "Granel"];
  const months = [...new Set(data.map((row) => row.month))];
  const selected = state.month === "all" ? months : [state.month];
  const series = products.map((product, i) => ({
    label: product,
    color: colors[i],
    values: selected.map((month) => {
      const row = data.find((item) => item.product === product && item.month === month);
      return row?.variation;
    }),
  }));
  drawVariationChart(document.querySelector("#summaryChart"), selected, series);
}

function renderMarginList() {
  const latestMonth = state.month === "all" ? "Mayo" : state.month;
  const items = state.data.contribution
    .filter((row) => row.serie === "2026" && row.month === latestMonth)
    .slice(0, 4);
  document.querySelector("#marginList").innerHTML = items.length
    ? items
        .map(
          (row) => `
        <div class="metricItem">
          <div><strong>${row.product}</strong><br><span>${row.month}</span></div>
          <b>${percent.format(row.value)}</b>
        </div>
      `,
        )
        .join("")
    : `<p>No hay contribución disponible para el mes filtrado.</p>`;
}

function renderYearCompare() {
  const data = state.data[state.summaryMode];
  const month = chosenMonthForComparisons(data);
  const order = ["Env. Propano", "Env. Butano", "Granel", "Total"];
  const rows = data
    .filter((row) => row.month === month && finite(row.current) && finite(row.previous))
    .sort((a, b) => order.indexOf(a.product) - order.indexOf(b.product));

  document.querySelector("#yearCompare").innerHTML = rows.length
    ? rows
        .map(
          (row) => `
        <div class="compareRow">
          <strong>${row.product}<br><span>${month}</span></strong>
          <span>2025<br><b>${number.format(row.previous)}</b></span>
          <span>2026<br><b>${number.format(row.current)}</b></span>
          <span>Var.<br><b class="${trendClass(row.variation || 0)}">${percent.format(row.variation || 0)}</b></span>
        </div>
      `,
        )
        .join("")
    : `<p>No hay comparación interanual disponible para este mes.</p>`;
}

function renderPriceMoves() {
  const month =
    state.month === "all"
      ? Object.entries(
          state.data.prices.reduce((acc, row) => {
            acc[row.month] = acc[row.month] || { count: 0, monthNumber: row.monthNumber };
            acc[row.month].count += 1;
            return acc;
          }, {}),
        )
          .filter(([, info]) => info.count >= 3)
          .sort((a, b) => b[1].monthNumber - a[1].monthNumber)[0]?.[0] || "Mayo"
      : state.month;
  const rows = state.data.prices
    .filter((row) => row.month === month && row.metric === "Suba $ por Tn")
    .filter((row) => finite(row.value))
    .sort((a, b) => a.product.localeCompare(b.product));

  document.querySelector("#priceMoves").innerHTML = rows.length
    ? rows
        .map(
          (row) => `
        <div class="compareRow">
          <strong>${row.product}<br><span>${month}</span></strong>
          <span>Precio<br><b>${money.format(row.price || 0)}</b></span>
          <span>Var.<br><b class="${trendClass(row.variation || 0)}">${percent.format(row.variation || 0)}</b></span>
          <span>Valor<br><b class="${trendClass(row.value)}">${money.format(row.value)}</b></span>
        </div>
      `,
        )
        .join("")
    : `<p>No hay datos de suba de precios disponibles para este mes.</p>`;
}

function renderPurchaseMoves() {
  const month =
    state.month === "all"
      ? Object.entries(
          state.data.prices
            .filter((row) => row.metric === "PPE compra")
            .reduce((acc, row) => {
              acc[row.month] = acc[row.month] || { count: 0, monthNumber: row.monthNumber };
              acc[row.month].count += 1;
              return acc;
            }, {}),
        )
          .filter(([, info]) => info.count >= 3)
          .sort((a, b) => b[1].monthNumber - a[1].monthNumber)[0]?.[0] || "Mayo"
      : state.month;
  const rows = state.data.prices
    .filter((row) => row.month === month && row.metric === "PPE compra")
    .filter((row) => finite(row.value))
    .sort((a, b) => a.product.localeCompare(b.product));

  document.querySelector("#purchaseMoves").innerHTML = rows.length
    ? rows
        .map(
          (row) => `
        <div class="compareRow">
          <strong>${row.product}<br><span>${row.ppe} · ${month}</span></strong>
          <span>Anterior<br><b>${money.format(row.previous || 0)}</b></span>
          <span>Actual<br><b>${money.format(row.price || 0)}</b></span>
          <span>Suba<br><b class="${trendClass(row.value)}">${money.format(row.value)}</b><br><b class="${trendClass(row.variation || 0)}">${percent.format(row.variation || 0)}</b></span>
        </div>
      `,
        )
        .join("")
    : `<p>No hay datos de PPE disponibles para este mes.</p>`;
}

function renderQuickAnswer() {
  const question = document.querySelector("#quickQuestion").value.trim();
  const output = document.querySelector("#quickAnswer");
  if (!question) {
    output.innerHTML = "";
    return;
  }
  const month = monthFromText(question);
  const sales = state.data.prices
    .filter((row) => row.month === month && row.metric === "Suba $ por Tn")
    .sort((a, b) => a.product.localeCompare(b.product));
  const purchases = state.data.prices
    .filter((row) => row.month === month && row.metric === "PPE compra")
    .sort((a, b) => a.product.localeCompare(b.product));
  const products = [...new Set([...sales, ...purchases].map((row) => row.product))].sort();

  output.innerHTML = products.length
    ? `
      <div class="comparisonRows">
        ${products
          .map((product) => {
            const sale = sales.find((row) => row.product === product);
            const purchase = purchases.find((row) => row.product === product);
            return `
              <div class="compareRow">
                <strong>${product}<br><span>${month}</span></strong>
                <span>Venta<br><b class="${trendClass(sale?.value || 0)}">${sale ? money.format(sale.value) : "s/d"}</b><br><b>${sale ? percent.format(sale.variation || 0) : ""}</b></span>
                <span>Compra PPE<br><b class="${trendClass(purchase?.value || 0)}">${purchase ? money.format(purchase.value) : "s/d"}</b><br><b>${purchase ? percent.format(purchase.variation || 0) : ""}</b></span>
                <span>Precio venta<br><b>${sale ? money.format(sale.price || 0) : "s/d"}</b></span>
              </div>
            `;
          })
          .join("")}
      </div>
    `
    : `<p>No encontré movimientos de precio para ${month}.</p>`;
}

function render() {
  const rows = filteredRows();
  const metrics = metricRows();
  renderKpis(metrics);
  renderSummaryChart();
  drawDonutParts(document.querySelector("#mixChart"), summaryMixParts());
  renderYearCompare();
  renderPriceMoves();
  renderPurchaseMoves();
  renderMarginList();
}

async function init() {
  if (window.APP_DATA) {
    state.data = window.APP_DATA;
  } else {
    const response = await fetch(`data.json?v=${Date.now()}`, { cache: "no-store" });
    state.data = await response.json();
  }
  document.querySelector("#sourceInfo").textContent = `${state.data.meta.source} · ${state.data.meta.generatedAt}`;
  populateFilters();
  document.querySelector("#monthFilter").addEventListener("change", (event) => {
    state.month = event.target.value;
    render();
  });
  document.querySelector("#categoryFilter").addEventListener("change", (event) => {
    state.category = event.target.value;
    render();
  });
  document.querySelector("#summaryMode").addEventListener("change", (event) => {
    state.summaryMode = event.target.value;
    render();
  });
  document.querySelector("#quickAskButton").addEventListener("click", renderQuickAnswer);
  document.querySelector("#quickQuestion").addEventListener("keydown", (event) => {
    if (event.key === "Enter") renderQuickAnswer();
  });
  addEventListener("resize", render);
  render();
}

init();
