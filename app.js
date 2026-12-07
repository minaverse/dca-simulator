/* DCA Simulator — standalone, vanilla JS.
   Harga historis diambil dari Coinbase Exchange public API (tanpa API key).
   Endpoint: GET /products/{PRODUCT}-USD/candles?start=&end=&granularity=86400
   Maksimum 300 candle per request, jadi rentang panjang dipecah jadi beberapa
   jendela (chunk) lalu digabung. */
'use strict';

const COINS = {
  SOL:  { name: 'Solana',   product: 'SOL-USD' },
  BTC:  { name: 'Bitcoin',  product: 'BTC-USD' },
  ETH:  { name: 'Ethereum', product: 'ETH-USD' },
  XRP:  { name: 'Ripple',   product: 'XRP-USD' },
  DOGE: { name: 'Dogecoin', product: 'DOGE-USD' },
  ADA:  { name: 'Cardano',  product: 'ADA-USD' },
  LINK: { name: 'Chainlink',product: 'LINK-USD' },
  AVAX: { name: 'Avalanche',product: 'AVAX-USD' },
  LTC:  { name: 'Litecoin', product: 'LTC-USD' },
};

const API_BASE = 'https://api.exchange.coinbase.com';
const CHUNK_DAYS = 290; // di bawah batas 300 candle per request
const STORAGE_KEY = 'dcaSimulator.scenarios.v1';
const MAX_CHART_POINTS = 400;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('simForm'), coin: $('coinSelect'), amount: $('amountInput'),
  frequency: $('frequencySelect'), fee: $('feeInput'),
  customDates: $('customDates'), startDate: $('startDate'), endDate: $('endDate'),
  simulateBtn: $('simulateBtn'), statusMsg: $('statusMsg'),
  results: $('resultsSection'), resultSummary: $('resultSummary'),
  priceNote: $('priceNote'),
  statTotalInvested: $('statTotalInvested'), statPurchases: $('statPurchases'),
  statFinalValue: $('statFinalValue'), statLastPrice: $('statLastPrice'),
  statProfit: $('statProfit'), statRoi: $('statRoi'),
  statCoins: $('statCoins'), statAvgPrice: $('statAvgPrice'),
  chart: $('chartCanvas'),
  lumpFinal: $('lumpFinal'), lumpProfit: $('lumpProfit'), lumpRoi: $('lumpRoi'),
  lumpDiff: $('lumpDiff'), lumpDiffNote: $('lumpDiffNote'),
  purchasesBody: $('purchasesBody'), purchasesCount: $('purchasesCount'),
  csvBtn: $('csvBtn'),
  scenarioName: $('scenarioName'), saveScenarioBtn: $('saveScenarioBtn'),
  scenariosList: $('scenariosList'), scenariosEmpty: $('scenariosEmpty'),
};

let currentResult = null;   // hasil simulasi terakhir (untuk simpan skenario & CSV)
let currentConfig = null;   // konfigurasi simulasi terakhir
let selectedRange = '2y';   // preset default

/* ---------- format ---------- */
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const dateShort = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });

function fmtUsd(n) { return usd.format(n); }
function fmtCoins(n) {
  if (n === 0) return '0';
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return n.toLocaleString('en-US', { maximumFractionDigits: 6 });
}
function fmtPct(n) { return (n >= 0 ? '+' : '') + n.toFixed(2) + '%'; }
function toISODate(d) { return d.toISOString().slice(0, 10); }
function parseDateInput(v) { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(d, n) { const c = new Date(d); c.setDate(c.getDate() + n); return c; }
function addMonths(d, n) {
  const c = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const day = Math.min(d.getDate(), new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate());
  return new Date(c.getFullYear(), c.getMonth(), day);
}

/* ---------- rentang waktu ---------- */
function resolveRange() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (selectedRange === 'custom') {
    if (!els.startDate.value || !els.endDate.value) return null;
    let start = parseDateInput(els.startDate.value);
    let end = parseDateInput(els.endDate.value);
    if (end > today) end = today;
    return { start, end };
  }
  const months = { '6m': 6, '1y': 12, '2y': 24, '3y': 36, '5y': 60 }[selectedRange];
  return { start: addMonths(today, -months), end: today };
}

function rangeLabel() {
  if (selectedRange === 'custom') {
    return dateFmt.format(parseDateInput(els.startDate.value)) + ' – ' + dateFmt.format(parseDateInput(els.endDate.value));
  }
  return { '6m': '6 bulan terakhir', '1y': '1 tahun terakhir', '2y': '2 tahun terakhir', '3y': '3 tahun terakhir', '5y': '5 tahun terakhir' }[selectedRange];
}

/* ---------- ambil harga (Coinbase, chunked) ---------- */
async function fetchCandles(product, start, end) {
  const all = [];
  let chunkStart = new Date(start);
  const totalDays = Math.ceil((end - chunkStart) / 86400000) + 1;
  const totalChunks = Math.ceil(totalDays / CHUNK_DAYS);
  let chunkIdx = 0;

  while (chunkStart <= end) {
    chunkIdx += 1;
    const chunkEnd = addDays(chunkStart, CHUNK_DAYS - 1) > end ? end : addDays(chunkStart, CHUNK_DAYS - 1);
    setStatus(`Mengambil data harga… (${chunkIdx}/${totalChunks})`, 'loading');
    const url = `${API_BASE}/products/${product}/candles?start=${toISODate(chunkStart)}T00:00:00Z&end=${toISODate(addDays(chunkEnd, 1))}T00:00:00Z&granularity=86400`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Coinbase mengembalikan HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Respons API tidak dikenali');
    for (const row of data) {
      // [time, low, high, open, close, volume]
      all.push({ time: row[0] * 1000, close: row[4] });
    }
    chunkStart = addDays(chunkEnd, 1);
    if (chunkStart <= end) await new Promise((r) => setTimeout(r, 200));
  }

  all.sort((a, b) => a.time - b.time);
  // buang duplikat tanggal (batas chunk)
  const seen = new Set();
  return all.filter((c) => {
    const k = toISODate(new Date(c.time));
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---------- jadwal pembelian ---------- */
function purchaseDates(start, end, frequency) {
  const dates = [];
  if (frequency === 'daily') {
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) dates.push(new Date(d));
  } else if (frequency === 'weekly') {
    for (let d = new Date(start); d <= end; d = addDays(d, 7)) dates.push(new Date(d));
  } else {
    for (let d = new Date(start); d <= end; d = addMonths(d, 1)) dates.push(new Date(d));
  }
  return dates;
}

/* harga penutupan pada tanggal tertentu, atau candle terakhir sebelumnya */
function priceOn(candles, date) {
  const t = date.getTime();
  let lo = 0, hi = candles.length - 1, ans = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time <= t) { ans = candles[mid]; lo = mid + 1; }
    else hi = mid - 1;
  }
  return ans ? ans.close : null;
}

/* ---------- hitung DCA ---------- */
function computeDCA(candles, config) {
  const { amount, feePct, frequency, start, end } = config;
  const dates = purchaseDates(start, end, frequency);
  const purchases = [];
  let totalInvested = 0, totalCoins = 0, totalFees = 0;

  for (const date of dates) {
    const price = priceOn(candles, date);
    if (price == null || price <= 0) continue;
    const fee = amount * (feePct / 100);
    const coins = (amount - fee) / price;
    totalInvested += amount;
    totalFees += fee;
    totalCoins += coins;
    purchases.push({
      date: new Date(date), price, amount, fee, coins,
      cumCoins: totalCoins, cumInvested: totalInvested,
      valueAtDate: totalCoins * price,
    });
  }

  const lastCandle = candles[candles.length - 1];
  const lastPrice = lastCandle.close;
  const lastDate = new Date(lastCandle.time);
  const finalValue = totalCoins * lastPrice;
  const profit = finalValue - totalInvested;
  const roi = totalInvested > 0 ? (profit / totalInvested) * 100 : 0;
  const avgPrice = totalCoins > 0 ? totalInvested / totalCoins : 0;

  // Lump sum: seluruh dana dibelikan sekaligus di tanggal pembelian pertama
  let lump = null;
  if (purchases.length > 0) {
    const firstPrice = purchases[0].price;
    const lumpCoins = (totalInvested * (1 - feePct / 100)) / firstPrice;
    const lumpFinal = lumpCoins * lastPrice;
    const lumpProfit = lumpFinal - totalInvested;
    lump = {
      finalValue: lumpFinal, profit: lumpProfit,
      roi: totalInvested > 0 ? (lumpProfit / totalInvested) * 100 : 0,
    };
  }

  return {
    purchases, totalInvested, totalFees, totalCoins,
    finalValue, profit, roi, avgPrice, lastPrice, lastDate, lump,
  };
}

/* ---------- render hasil ---------- */
function setStatus(msg, kind) {
  els.statusMsg.textContent = msg || '';
  els.statusMsg.className = 'status-msg' + (kind ? ' ' + kind : '');
}

function renderResults(config, result) {
  const coin = config.coin;
  els.resultSummary.textContent = `— ${coin} · ${fmtUsd(config.amount)} / ${freqLabel(config.frequency)} · ${rangeLabel()}`;
  els.priceNote.textContent = `Harga valuasi: ${fmtUsd(result.lastPrice)} per ${coin} (penutupan ${dateFmt.format(result.lastDate)}).`;

  els.statTotalInvested.textContent = fmtUsd(result.totalInvested);
  els.statPurchases.textContent = `${result.purchases.length}× pembelian · fee total ${fmtUsd(result.totalFees)}`;
  els.statFinalValue.textContent = fmtUsd(result.finalValue);
  els.statLastPrice.textContent = `1 ${coin} = ${fmtUsd(result.lastPrice)}`;
  els.statProfit.textContent = (result.profit >= 0 ? '+' : '−') + fmtUsd(Math.abs(result.profit));
  els.statProfit.className = 'stat-value ' + (result.profit >= 0 ? 'positive' : 'negative');
  els.statRoi.textContent = 'ROI ' + fmtPct(result.roi);
  els.statRoi.className = 'stat-sub ' + (result.roi >= 0 ? 'positive' : 'negative');
  els.statCoins.textContent = `${fmtCoins(result.totalCoins)} ${coin}`;
  els.statAvgPrice.textContent = fmtUsd(result.avgPrice) + ` / ${coin}`;

  if (result.lump) {
    els.lumpFinal.textContent = fmtUsd(result.lump.finalValue);
    els.lumpProfit.textContent = (result.lump.profit >= 0 ? '+' : '−') + fmtUsd(Math.abs(result.lump.profit));
    els.lumpProfit.className = 'stat-value ' + (result.lump.profit >= 0 ? 'positive' : 'negative');
    els.lumpRoi.textContent = 'ROI ' + fmtPct(result.lump.roi);
    const diff = result.finalValue - result.lump.finalValue;
    els.lumpDiff.textContent = (diff >= 0 ? '+' : '−') + fmtUsd(Math.abs(diff));
    els.lumpDiff.className = 'stat-value ' + (diff >= 0 ? 'positive' : 'negative');
    els.lumpDiffNote.textContent = diff >= 0 ? 'DCA lebih baik dari lump sum' : 'Lump sum lebih baik dari DCA';
  }

  // tabel per pembelian
  els.purchasesCount.textContent = `(${result.purchases.length} pembelian)`;
  els.purchasesBody.innerHTML = result.purchases.map((p) => `
    <tr>
      <td>${dateFmt.format(p.date)}</td>
      <td>${fmtUsd(p.price)}</td>
      <td>${fmtUsd(p.amount)}</td>
      <td>${fmtUsd(p.fee)}</td>
      <td>${fmtCoins(p.coins)}</td>
      <td>${fmtCoins(p.cumCoins)}</td>
    </tr>`).join('');

  drawChart(result.purchases);
  els.results.hidden = false;
  els.saveScenarioBtn.disabled = false;
  els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function freqLabel(f) {
  return f === 'daily' ? 'harian' : f === 'weekly' ? 'mingguan' : 'bulanan';
}

/* ---------- grafik ---------- */
function drawChart(purchases) {
  const canvas = els.chart;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 900;
  const h = 340;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.height = h + 'px';
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  let pts = purchases;
  if (pts.length > MAX_CHART_POINTS) {
    const step = Math.ceil(pts.length / MAX_CHART_POINTS);
    pts = pts.filter((_, i) => i % step === 0);
    if (pts[pts.length - 1] !== purchases[purchases.length - 1]) pts.push(purchases[purchases.length - 1]);
  }
  if (pts.length === 0) return;

  const padL = 70, padR = 14, padT = 14, padB = 30;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const maxVal = Math.max(...pts.map((p) => p.valueAtDate), ...pts.map((p) => p.cumInvested)) * 1.05 || 1;
  const x = (i) => padL + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
  const y = (v) => padT + plotH - (v / maxVal) * plotH;

  // grid + label sumbu Y
  ctx.strokeStyle = '#e8ebf2'; ctx.fillStyle = '#5b6478';
  ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
  for (let g = 0; g <= 4; g++) {
    const val = (maxVal / 4) * g;
    const gy = y(val);
    ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
    ctx.fillText(usdCompact.format(val), padL - 8, gy + 4);
  }
  // label sumbu X
  ctx.textAlign = 'center';
  const labelIdx = [0, Math.floor(pts.length / 2), pts.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  for (const i of labelIdx) ctx.fillText(dateShort.format(pts[i].date), x(i), h - 10);

  // garis total investasi
  drawLine(ctx, pts, x, y, (p) => p.cumInvested, '#d97706');
  // garis nilai portofolio
  drawLine(ctx, pts, x, y, (p) => p.valueAtDate, '#4f46e5', true);
}

function drawLine(ctx, pts, x, y, getVal, color, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => { const px = x(i), py = y(getVal(p)); i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); });
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  if (fill) {
    ctx.lineTo(x(pts.length - 1), y(0)); ctx.lineTo(x(0), y(0)); ctx.closePath();
    ctx.fillStyle = 'rgba(79, 70, 229, 0.08)'; ctx.fill();
  }
}

/* ---------- CSV ---------- */
function exportCSV() {
  if (!currentResult) return;
  const rows = [['Tanggal', 'Harga (USD)', 'Investasi (USD)', 'Fee (USD)', 'Koin Dibeli', 'Total Koin']];
  for (const p of currentResult.purchases) {
    rows.push([
      toISODate(p.date), p.price.toFixed(2), p.amount.toFixed(2),
      p.fee.toFixed(2), p.coins.toFixed(6), p.cumCoins.toFixed(6),
    ]);
  }
  const csv = rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dca-${currentConfig.coin.toLowerCase()}-${toISODate(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- skenario tersimpan ---------- */
function loadScenarios() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function persistScenarios(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

function renderScenarios() {
  const list = loadScenarios();
  els.scenariosEmpty.hidden = list.length > 0;
  els.scenariosList.innerHTML = list.map((s) => `
    <li>
      <div class="scenario-meta">
        <strong>${escapeHtml(s.name)}</strong>
        <small>${s.coin} · ${fmtUsd(s.amount)} / ${freqLabel(s.frequency)} · ${s.rangeLabel} · fee ${s.feePct}% — Nilai akhir ${fmtUsd(s.result.finalValue)} (ROI ${fmtPct(s.result.roi)}) · disimpan ${dateFmt.format(new Date(s.createdAt))}</small>
      </div>
      <div class="scenario-actions">
        <button class="btn-mini" data-load="${s.id}" type="button">Muat</button>
        <button class="btn-mini danger" data-delete="${s.id}" type="button">Hapus</button>
      </div>
    </li>`).join('');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function saveScenario() {
  if (!currentResult || !currentConfig) return;
  const name = els.scenarioName.value.trim() || `${currentConfig.coin} ${freqLabel(currentConfig.frequency)} ${fmtUsd(currentConfig.amount)}`;
  const list = loadScenarios();
  list.unshift({
    id: Date.now().toString(36),
    name,
    coin: currentConfig.coin,
    amount: currentConfig.amount,
    frequency: currentConfig.frequency,
    feePct: currentConfig.feePct,
    rangeLabel: rangeLabel(),
    start: toISODate(currentConfig.start),
    end: toISODate(currentConfig.end),
    createdAt: new Date().toISOString(),
    result: {
      totalInvested: currentResult.totalInvested,
      finalValue: currentResult.finalValue,
      profit: currentResult.profit,
      roi: currentResult.roi,
      totalCoins: currentResult.totalCoins,
      avgPrice: currentResult.avgPrice,
      purchases: currentResult.purchases.length,
    },
  });
  persistScenarios(list);
  els.scenarioName.value = '';
  renderScenarios();
  setStatus(`Skenario “${name}” tersimpan.`, '');
}

function applyScenario(s) {
  els.coin.value = s.coin;
  els.amount.value = s.amount;
  els.frequency.value = s.frequency;
  els.fee.value = s.feePct;
  // pakai tanggal kustom dari skenario
  selectedRange = 'custom';
  document.querySelectorAll('.range-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === 'custom')));
  els.customDates.hidden = false;
  els.startDate.value = s.start;
  els.endDate.value = s.end;
  els.form.requestSubmit();
}

/* ---------- jalankan simulasi ---------- */
async function runSimulation(event) {
  event.preventDefault();
  const range = resolveRange();
  if (!range) { setStatus('Pilih tanggal mulai dan tanggal akhir untuk rentang kustom.', 'error'); return; }
  if (range.start >= range.end) { setStatus('Tanggal mulai harus sebelum tanggal akhir.', 'error'); return; }

  const config = {
    coin: els.coin.value,
    amount: Number(els.amount.value),
    frequency: els.frequency.value,
    feePct: Number(els.fee.value) || 0,
    start: range.start,
    end: range.end,
  };
  if (!(config.amount > 0)) { setStatus('Jumlah per pembelian harus lebih dari 0.', 'error'); return; }

  els.simulateBtn.disabled = true;
  els.results.hidden = true;
  currentResult = null;
  currentConfig = null;
  els.saveScenarioBtn.disabled = true;

  try {
    const candles = await fetchCandles(COINS[config.coin].product, config.start, config.end);
    if (candles.length === 0) throw new Error('Tidak ada data harga untuk rentang ini.');
    const result = computeDCA(candles, config);
    if (result.purchases.length === 0) throw new Error('Tidak ada pembelian yang terjadwal pada rentang ini.');
    currentResult = result;
    currentConfig = config;
    setStatus(`Simulasi selesai — ${result.purchases.length} pembelian ${COINS[config.coin].name} (${config.coin}).`, '');
    renderResults(config, result);
  } catch (err) {
    console.error(err);
    setStatus('Gagal mengambil data harga: ' + err.message + ' Coba lagi sebentar lagi.', 'error');
  } finally {
    els.simulateBtn.disabled = false;
  }
}

/* ---------- wiring ---------- */
document.querySelectorAll('.range-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedRange = btn.dataset.range;
    document.querySelectorAll('.range-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    els.customDates.hidden = selectedRange !== 'custom';
    if (selectedRange === 'custom') {
      const today = new Date();
      if (!els.endDate.value) els.endDate.value = toISODate(today);
      if (!els.startDate.value) els.startDate.value = toISODate(addMonths(today, -24));
    }
  });
});

els.form.addEventListener('submit', runSimulation);
els.csvBtn.addEventListener('click', exportCSV);
els.saveScenarioBtn.addEventListener('click', saveScenario);

els.scenariosList.addEventListener('click', (e) => {
  const loadId = e.target.dataset.load;
  const delId = e.target.dataset.delete;
  const list = loadScenarios();
  if (loadId) {
    const s = list.find((x) => x.id === loadId);
    if (s) applyScenario(s);
  } else if (delId) {
    persistScenarios(list.filter((x) => x.id !== delId));
    renderScenarios();
  }
});

window.addEventListener('resize', () => { if (currentResult) drawChart(currentResult.purchases); });

renderScenarios();
