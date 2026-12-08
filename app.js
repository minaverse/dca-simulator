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
  DOT:  { name: 'Polkadot', product: 'DOT-USD' },
  ATOM: { name: 'Cosmos',   product: 'ATOM-USD' },
  UNI:  { name: 'Uniswap',  product: 'UNI-USD' },
  NEAR: { name: 'NEAR Protocol', product: 'NEAR-USD' },
  SUI:  { name: 'Sui',      product: 'SUI-USD' },
  BNB:  { name: 'BNB',      product: 'BNB-USD' },
};

const API_BASE = 'https://api.exchange.coinbase.com';
const CHUNK_DAYS = 290; // di bawah batas 300 candle per request
const STORAGE_KEY = 'dcaSimulator.scenarios.v1';
const CURRENCY_KEY = 'dcaSimulator.currency.v1';
const RATE_KEY = 'dcaSimulator.usdIdr.v1';
const THEME_KEY = 'dcaSimulator.theme.v1';
const MAX_CHART_POINTS = 400;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('simForm'), coin: $('coinSelect'), compareCoin: $('compareCoinSelect'),
  btnUsd: $('btnUsd'), btnIdr: $('btnIdr'), idrNote: $('idrNote'), btnTheme: $('btnTheme'),
  amount: $('amountInput'),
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
  csvBtn: $('csvBtn'), summaryBtn: $('summaryBtn'), chartPngBtn: $('chartPngBtn'),
  statDrawdown: $('statDrawdown'), statVolatility: $('statVolatility'),
  statBestDay: $('statBestDay'), statWorstDay: $('statWorstDay'),
  compare2Card: $('compare2Card'), compare2Title: $('compare2Title'),
  compare2Desc: $('compare2Desc'), compare2Final: $('compare2Final'),
  compare2FinalLabel: $('compare2FinalLabel'), compare2Roi: $('compare2Roi'),
  compare2RoiLabel: $('compare2RoiLabel'), compare2Diff: $('compare2Diff'),
  legendCompare: $('legendCompare'), legendCompareText: $('legendCompareText'),
  scenarioName: $('scenarioName'), saveScenarioBtn: $('saveScenarioBtn'),
  scenariosList: $('scenariosList'), scenariosEmpty: $('scenariosEmpty'),
};

let currentResult = null;   // hasil simulasi terakhir (untuk simpan skenario & CSV)
let currentConfig = null;   // konfigurasi simulasi terakhir
let currentCompareResult = null; // hasil koin kedua, kalau ada
let currentCompareCoin = null;
let selectedRange = '2y';   // preset default
let currency = 'USD';
try { const c = localStorage.getItem(CURRENCY_KEY); if (c === 'IDR' || c === 'USD') currency = c; } catch (e) { /* abaikan */ }
const RATE_TTL_MS = 24 * 60 * 60 * 1000; // kurs tersimpan dianggap kedaluwarsa setelah 24 jam
let usdIdrRate = null;
let usdIdrRateAt = 0; // kapan kurs terakhir didapat (epoch ms, 0 = tidak diketahui)
try {
  const raw = localStorage.getItem(RATE_KEY);
  if (raw) {
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    if (typeof parsed === 'number' && parsed > 0) {
      // format lama: angka mentah tanpa stempel waktu — pakai sebagai kurs kedaluwarsa
      usdIdrRate = parsed; usdIdrRateAt = 0;
    } else if (parsed && Number(parsed.rate) > 0) {
      usdIdrRate = Number(parsed.rate); usdIdrRateAt = Number(parsed.at) || 0;
    } else {
      const r = Number(raw);
      if (r > 0) { usdIdrRate = r; usdIdrRateAt = 0; }
    }
  }
} catch (e) { /* abaikan */ }
function rateIsFresh() { return usdIdrRate != null && usdIdrRateAt > 0 && (Date.now() - usdIdrRateAt) < RATE_TTL_MS; }
function saveRate(rate) {
  usdIdrRate = rate;
  usdIdrRateAt = Date.now();
  try { localStorage.setItem(RATE_KEY, JSON.stringify({ rate, at: usdIdrRateAt })); } catch (e) { /* abaikan */ }
}

/* ---------- format ---------- */
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const idrCompact = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', notation: 'compact', maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const dateShort = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });

function fmtUsd(n) { return usd.format(n); }
function fmtMoney(n) {
  if (currency === 'IDR' && usdIdrRate) return idr.format(n * usdIdrRate);
  return usd.format(n);
}
function fmtMoneyCompact(n) {
  if (currency === 'IDR' && usdIdrRate) return idrCompact.format(n * usdIdrRate);
  return usdCompact.format(n);
}
function fmtRisk(n) { return n === null || n === undefined || Number.isNaN(n) ? '—' : fmtPct(n); }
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

/* ---------- mata uang IDR ---------- */
async function fetchUsdIdrRate() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (res.ok) {
      const data = await res.json();
      const rate = data && data.rates && Number(data.rates.IDR);
      if (rate > 0) { saveRate(rate); return rate; }
    }
  } catch (e) { /* lanjut ke fallback */ }
  try {
    const res2 = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=idr');
    if (res2.ok) {
      const data2 = await res2.json();
      const rate2 = data2 && data2.tether && Number(data2.tether.idr);
      if (rate2 > 0) { saveRate(rate2); return rate2; }
    }
  } catch (e) { /* abaikan */ }
  return usdIdrRate;
}

function updateCurrencyUI() {
  if (els.btnUsd) els.btnUsd.setAttribute('aria-pressed', String(currency === 'USD'));
  if (els.btnIdr) els.btnIdr.setAttribute('aria-pressed', String(currency === 'IDR'));
  if (els.idrNote) {
    if (currency !== 'IDR') els.idrNote.hidden = true;
    else if (!usdIdrRate) { els.idrNote.hidden = false; els.idrNote.textContent = 'Kurs USD/IDR belum tersedia, tampilan tetap USD.'; }
    else if (!rateIsFresh()) {
      els.idrNote.hidden = false;
      els.idrNote.textContent = usdIdrRateAt > 0
        ? 'Kurs USD/IDR sudah lebih dari 24 jam — menampilkan dengan kurs terakhir yang tersimpan (' + dateFmt.format(new Date(usdIdrRateAt)) + ').'
        : 'Kurs USD/IDR sudah lebih dari 24 jam — menampilkan dengan kurs terakhir yang tersimpan.';
    }
    else els.idrNote.hidden = true;
  }
}

async function setCurrency(next) {
  currency = next;
  try { localStorage.setItem(CURRENCY_KEY, currency); } catch (e) { /* abaikan */ }
  if (currency === 'IDR' && !rateIsFresh()) await fetchUsdIdrRate();
  updateCurrencyUI();
  if (currentResult && currentConfig) renderResults(currentConfig, currentResult, currentCompareResult, { scroll: false });
  renderScenarios();
}

/* ---------- mode gelap ---------- */
const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  if (els.btnTheme) {
    // ikon menunjukkan mode yang akan diaktifkan: bulan di mode terang, matahari di mode gelap
    els.btnTheme.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
    els.btnTheme.setAttribute('aria-label', theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap');
  }
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* abaikan */ }
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* abaikan */ }
  if (saved === 'dark' || saved === 'light') applyTheme(saved);
  else applyTheme(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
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

  // Metrik risiko dari harga penutupan harian dan nilai portofolio
  let risk = { maxDrawdown: null, volatility: null, bestDay: null, worstDay: null };
  if (candles.length >= 2) {
    const rets = [];
    for (let i = 1; i < candles.length; i++) {
      const prev = candles[i - 1].close;
      if (prev > 0) rets.push((candles[i].close - prev) / prev);
    }
    if (rets.length > 0) {
      risk.bestDay = Math.max(...rets) * 100;
      risk.worstDay = Math.min(...rets) * 100;
      if (rets.length > 1) {
        const mean = rets.reduce((s, v) => s + v, 0) / rets.length;
        // varians sampel (N−1), standar untuk estimasi volatilitas
        const variance = rets.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (rets.length - 1);
        risk.volatility = Math.sqrt(variance) * Math.sqrt(365) * 100;
      }
    }
  }
  // Max drawdown dari nilai portofolio HARIAN (koin terkumpul x harga penutupan
  // tiap hari), bukan cuma di tanggal pembelian — penurunan di antara pembelian
  // ikut tertangkap.
  let peak = 0, maxDd = 0;
  let pi = 0;
  for (const c of candles) {
    while (pi < purchases.length && purchases[pi].date.getTime() <= c.time) pi++;
    const coinsHeld = pi > 0 ? purchases[pi - 1].cumCoins : 0;
    const val = coinsHeld * c.close;
    if (val > peak) peak = val;
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - val) / peak) * 100);
  }
  // pembelian terakhir (tanggalnya setelah candle terakhir) ikut dihitung pada
  // harga penutupan terakhir
  if (purchases.length > 0 && candles.length > 0) {
    const finalVal = purchases[purchases.length - 1].cumCoins * candles[candles.length - 1].close;
    if (finalVal > peak) peak = finalVal;
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - finalVal) / peak) * 100);
  }
  if (purchases.length > 0) risk.maxDrawdown = maxDd;

  return {
    purchases, totalInvested, totalFees, totalCoins,
    finalValue, profit, roi, avgPrice, lastPrice, lastDate, lump, risk,
  };
}

/* ---------- render hasil ---------- */
function setStatus(msg, kind) {
  els.statusMsg.textContent = msg || '';
  els.statusMsg.className = 'status-msg' + (kind ? ' ' + kind : '');
}

function renderResults(config, result, compareResult, options) {
  const coin = config.coin;
  els.resultSummary.textContent = `— ${coin} · ${fmtMoney(config.amount)} / ${freqLabel(config.frequency)} · ${rangeLabel()}`;
  els.priceNote.textContent = `Harga valuasi: ${fmtMoney(result.lastPrice)} per ${coin} (penutupan ${dateFmt.format(result.lastDate)}).`;

  els.statTotalInvested.textContent = fmtMoney(result.totalInvested);
  els.statPurchases.textContent = `${result.purchases.length}× pembelian · fee total ${fmtMoney(result.totalFees)}`;
  els.statFinalValue.textContent = fmtMoney(result.finalValue);
  els.statLastPrice.textContent = `1 ${coin} = ${fmtMoney(result.lastPrice)}`;
  els.statProfit.textContent = (result.profit >= 0 ? '+' : '−') + fmtMoney(Math.abs(result.profit));
  els.statProfit.className = 'stat-value ' + (result.profit >= 0 ? 'positive' : 'negative');
  els.statRoi.textContent = 'ROI ' + fmtPct(result.roi);
  els.statRoi.className = 'stat-sub ' + (result.roi >= 0 ? 'positive' : 'negative');
  els.statCoins.textContent = `${fmtCoins(result.totalCoins)} ${coin}`;
  els.statAvgPrice.textContent = fmtMoney(result.avgPrice) + ` / ${coin}`;

  // metrik risiko
  if (result.risk) {
    els.statDrawdown.textContent = result.risk.maxDrawdown === null ? '—' : '−' + result.risk.maxDrawdown.toFixed(2) + '%';
    els.statVolatility.textContent = result.risk.volatility === null ? '—' : result.risk.volatility.toFixed(2) + '%';
    els.statBestDay.textContent = fmtRisk(result.risk.bestDay);
    els.statWorstDay.textContent = fmtRisk(result.risk.worstDay);
  }

  if (result.lump) {
    els.lumpFinal.textContent = fmtMoney(result.lump.finalValue);
    els.lumpProfit.textContent = (result.lump.profit >= 0 ? '+' : '−') + fmtMoney(Math.abs(result.lump.profit));
    els.lumpProfit.className = 'stat-value ' + (result.lump.profit >= 0 ? 'positive' : 'negative');
    els.lumpRoi.textContent = 'ROI ' + fmtPct(result.lump.roi);
    const diff = result.finalValue - result.lump.finalValue;
    els.lumpDiff.textContent = (diff >= 0 ? '+' : '−') + fmtMoney(Math.abs(diff));
    els.lumpDiff.className = 'stat-value ' + (diff >= 0 ? 'positive' : 'negative');
    els.lumpDiffNote.textContent = diff >= 0 ? 'DCA lebih baik dari lump sum' : 'Lump sum lebih baik dari DCA';
  }

  // tabel per pembelian
  els.purchasesCount.textContent = `(${result.purchases.length} pembelian)`;
  els.purchasesBody.innerHTML = result.purchases.map((p) => `
    <tr>
      <td>${dateFmt.format(p.date)}</td>
      <td>${fmtMoney(p.price)}</td>
      <td>${fmtMoney(p.amount)}</td>
      <td>${fmtMoney(p.fee)}</td>
      <td>${fmtCoins(p.coins)}</td>
      <td>${fmtCoins(p.cumCoins)}</td>
    </tr>`).join('');

  // perbandingan koin kedua — judul dan label mengikuti koin pembanding yang dipilih
  if (compareResult && currentCompareCoin) {
    const cmpName = COINS[currentCompareCoin] ? COINS[currentCompareCoin].name : currentCompareCoin;
    els.compare2Title.textContent = `Perbandingan dengan ${cmpName} (${currentCompareCoin})`;
    els.compare2Desc.textContent = `${cmpName} (${currentCompareCoin}) dijalankan dengan jumlah, frekuensi, fee, dan rentang waktu yang sama.`;
    els.compare2FinalLabel.textContent = `Nilai akhir ${currentCompareCoin}`;
    els.compare2RoiLabel.textContent = `ROI ${currentCompareCoin}`;
    els.compare2Card.hidden = false;
    els.compare2Final.textContent = fmtMoney(compareResult.finalValue);
    els.compare2Roi.textContent = 'ROI ' + fmtPct(compareResult.roi);
    const diff2 = compareResult.finalValue - result.finalValue;
    els.compare2Diff.textContent = (diff2 >= 0 ? '+' : '−') + fmtMoney(Math.abs(diff2));
    els.legendCompare.hidden = false;
    els.legendCompareText.textContent = 'Nilai portofolio ' + currentCompareCoin;
  } else {
    els.compare2Card.hidden = true;
    els.legendCompare.hidden = true;
  }

  drawChart(result.purchases, compareResult ? compareResult.purchases : null, currentCompareCoin);
  els.results.hidden = false;
  els.saveScenarioBtn.disabled = false;
  if (!options || options.scroll !== false) els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function freqLabel(f) {
  return f === 'daily' ? 'harian' : f === 'weekly' ? 'mingguan' : 'bulanan';
}

/* ---------- grafik ---------- */
function drawChart(purchases, comparePurchases, compareCoin) {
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
  let maxVal = Math.max(...pts.map((p) => p.valueAtDate), ...pts.map((p) => p.cumInvested)) * 1.05 || 1;
  let comparePts = null;
  if (comparePurchases && comparePurchases.length > 0) {
    comparePts = comparePurchases;
    if (comparePts.length > MAX_CHART_POINTS) {
      const step = Math.ceil(comparePts.length / MAX_CHART_POINTS);
      comparePts = comparePts.filter((_, i) => i % step === 0);
      if (comparePts[comparePts.length - 1] !== comparePurchases[comparePurchases.length - 1]) comparePts.push(comparePurchases[comparePurchases.length - 1]);
    }
    maxVal = Math.max(maxVal, Math.max(...comparePts.map((cp) => cp.valueAtDate)) * 1.05);
  }
  const x = (i) => padL + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
  const y = (v) => padT + plotH - (v / maxVal) * plotH;

  // grid + label sumbu Y (mengikuti tema)
  const themeStyles = getComputedStyle(document.documentElement);
  const gridColor = (themeStyles.getPropertyValue('--border') || '#e8ebf2').trim() || '#e8ebf2';
  const textColor = (themeStyles.getPropertyValue('--muted') || '#5b6478').trim() || '#5b6478';
  const isDark = document.documentElement.dataset.theme === 'dark';
  ctx.strokeStyle = gridColor; ctx.fillStyle = textColor;
  ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
  for (let g = 0; g <= 4; g++) {
    const val = (maxVal / 4) * g;
    const gy = y(val);
    ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
    ctx.fillText(fmtMoneyCompact(val), padL - 8, gy + 4);
  }
  // label sumbu X
  ctx.textAlign = 'center';
  const labelIdx = [0, Math.floor(pts.length / 2), pts.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  for (const i of labelIdx) ctx.fillText(dateShort.format(pts[i].date), x(i), h - 10);

  // garis total investasi
  drawLine(ctx, pts, x, y, (p) => p.cumInvested, '#d97706');
  // garis nilai portofolio
  drawLine(ctx, pts, x, y, (p) => p.valueAtDate, isDark ? '#818cf8' : '#4f46e5', true);
  // garis koin kedua — tiap titik diposisikan berdasarkan TANGGALNYA pada sumbu
  // garis utama, bukan direntangkan mengikuti panjang datanya sendiri. Koin
  // yang lebih muda (mis. SUI di rentang 5 tahun) jadi mulai dari tanggal yang
  // benar, bukan dari awal grafik.
  if (comparePts) {
    const xForDate = (t) => {
      if (pts.length === 1) return padL + plotW / 2;
      let lo = 0, hi = pts.length - 1, ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid].date.getTime() <= t) { ans = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      return x(ans);
    };
    drawLine(ctx, comparePts, (i) => xForDate(comparePts[i].date.getTime()), y, (cp) => cp.valueAtDate, '#0ea5e9', false);
  }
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

/* ---------- unduh ringkasan & grafik ---------- */
function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportSummary() {
  if (!currentResult || !currentConfig) return;
  const coin = currentConfig.coin.toLowerCase();
  const date = toISODate(new Date());
  const r = currentResult;
  const rows = [
    ['DCA Simulator - Ringkasan'],
    ['Koin', currentConfig.coin],
    ['Jumlah per pembelian (USD)', currentConfig.amount.toFixed(2)],
    ['Frekuensi', freqLabel(currentConfig.frequency)],
    ['Rentang', rangeLabel()],
    ['Fee (%)', currentConfig.feePct],
    ['Mata uang tampilan', currency],
    [],
    ['Total Investasi (USD)', r.totalInvested.toFixed(2)],
    ['Nilai Akhir (USD)', r.finalValue.toFixed(2)],
    ['Profit/Rugi (USD)', r.profit.toFixed(2)],
    ['ROI (%)', r.roi.toFixed(2)],
    ['Koin Terkumpul', r.totalCoins.toFixed(6)],
    ['Harga Beli Rata-rata (USD)', r.avgPrice.toFixed(2)],
    ['Harga Terakhir (USD)', r.lastPrice.toFixed(2)],
    ['Jumlah Pembelian', r.purchases.length],
    ['Fee Total (USD)', r.totalFees.toFixed(2)],
  ];
  if (r.lump) {
    rows.push(['Lump Sum Nilai Akhir (USD)', r.lump.finalValue.toFixed(2)]);
    rows.push(['Lump Sum ROI (%)', r.lump.roi.toFixed(2)]);
  }
  if (r.risk) {
    rows.push(['Max Drawdown (%)', r.risk.maxDrawdown === null ? '' : r.risk.maxDrawdown.toFixed(2)]);
    rows.push(['Volatilitas Tahunan (%)', r.risk.volatility === null ? '' : r.risk.volatility.toFixed(2)]);
    rows.push(['Hari Terbaik (%)', r.risk.bestDay === null ? '' : r.risk.bestDay.toFixed(2)]);
    rows.push(['Hari Terburuk (%)', r.risk.worstDay === null ? '' : r.risk.worstDay.toFixed(2)]);
  }
  if (currentCompareResult && currentCompareCoin) {
    rows.push(['Koin Kedua', currentCompareCoin]);
    rows.push(['Nilai Akhir Koin Kedua (USD)', currentCompareResult.finalValue.toFixed(2)]);
    rows.push(['ROI Koin Kedua (%)', currentCompareResult.roi.toFixed(2)]);
  }
  rows.push(['Catatan', 'Semua nilai uang dalam ringkasan ini dalam USD.']);
  const csv = '\uFEFF' + rows.map((row) => row.map((v) => {
    const s = String(v === undefined || v === null ? '' : v);
    return s.includes(',') || s.includes('"') ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `dca-summary-${coin}-${date}.csv`);
}

function exportChartPng() {
  if (!currentResult || !currentConfig) return;
  const coin = currentConfig.coin.toLowerCase();
  const date = toISODate(new Date());
  els.chart.toBlob((blob) => {
    if (blob) downloadBlob(blob, `dca-chart-${coin}-${date}.png`);
  }, 'image/png');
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
        <small>${s.coin} · ${fmtMoney(s.amount)} / ${freqLabel(s.frequency)} · ${s.rangeLabel} · fee ${s.feePct}% — Nilai akhir ${fmtMoney(s.result.finalValue)} (ROI ${fmtPct(s.result.roi)}) · disimpan ${dateFmt.format(new Date(s.createdAt))}</small>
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
  const name = els.scenarioName.value.trim() || `${currentConfig.coin} ${freqLabel(currentConfig.frequency)} ${fmtMoney(currentConfig.amount)}`;
  const list = loadScenarios();
  list.unshift({
    id: Date.now().toString(36),
    name,
    coin: currentConfig.coin,
    compareCoin: currentCompareCoin || '',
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
  if (els.compareCoin) els.compareCoin.value = s.compareCoin || '';
  els.amount.value = s.amount;
  els.frequency.value = s.frequency;
  els.fee.value = s.feePct;
  // pakai tanggal kustom dari skenario
  selectedRange = 'custom';
  document.querySelectorAll('.range-btn[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === 'custom')));
  updateRangeUI();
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
    compareCoin: els.compareCoin ? els.compareCoin.value : '',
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
  currentCompareResult = null;
  currentCompareCoin = null;
  els.saveScenarioBtn.disabled = true;

  try {
    if (currency === 'IDR') await fetchUsdIdrRate();
    updateCurrencyUI();
    const candles = await fetchCandles(COINS[config.coin].product, config.start, config.end);
    if (candles.length === 0) throw new Error('Tidak ada data harga untuk rentang ini.');
    const result = computeDCA(candles, config);
    if (result.purchases.length === 0) throw new Error('Tidak ada pembelian yang terjadwal pada rentang ini.');
    currentResult = result;
    currentConfig = config;
    let compareWarning = null;
    // koin kedua (opsional, koin berbeda, jadwal sama)
    if (config.compareCoin && config.compareCoin === config.coin) {
      compareWarning = `Koin kedua sama dengan koin utama (${config.coin}) — perbandingan diabaikan.`;
    } else if (config.compareCoin && COINS[config.compareCoin]) {
      try {
        const candles2 = await fetchCandles(COINS[config.compareCoin].product, config.start, config.end);
        if (candles2.length > 0) {
          const result2 = computeDCA(candles2, { ...config, coin: config.compareCoin });
          if (result2.purchases.length > 0) {
            currentCompareResult = result2;
            currentCompareCoin = config.compareCoin;
          } else {
            compareWarning = `Koin kedua (${config.compareCoin}) tidak punya pembelian pada rentang ini — perbandingan diabaikan.`;
          }
        } else {
          compareWarning = `Koin kedua (${config.compareCoin}) tidak punya data harga pada rentang ini — perbandingan diabaikan.`;
        }
      } catch (e) {
        console.error(e);
        compareWarning = `Simulasi utama selesai, tapi koin kedua (${config.compareCoin}) gagal dimuat: ${e.message}`;
      }
    }
    if (compareWarning) setStatus(compareWarning, 'error');
    else setStatus(`Simulasi selesai — ${result.purchases.length} pembelian ${COINS[config.coin].name} (${config.coin}).`, '');
    renderResults(config, result, currentCompareResult);
  } catch (err) {
    console.error(err);
    setStatus('Gagal mengambil data harga: ' + err.message + ' Coba lagi sebentar lagi.', 'error');
  } finally {
    els.simulateBtn.disabled = false;
  }
}

/* ---------- wiring ---------- */
// Tanggal kustom hanya bisa diisi saat rentang "Kustom" dipilih.
// Catatan: tombol USD/IDR juga memakai class .range-btn, jadi selektor di sini
// dibatasi ke tombol yang punya data-range — kalau tidak, klik USD/IDR akan
// merusak selectedRange (dulu sempat membuat ringkasan menampilkan "undefined").
function updateRangeUI() {
  els.customDates.hidden = selectedRange !== 'custom';
  const disabled = selectedRange !== 'custom';
  els.startDate.disabled = disabled;
  els.endDate.disabled = disabled;
}
document.querySelectorAll('.range-btn[data-range]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedRange = btn.dataset.range;
    document.querySelectorAll('.range-btn[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    updateRangeUI();
    if (selectedRange === 'custom') {
      const today = new Date();
      if (!els.endDate.value) els.endDate.value = toISODate(today);
      if (!els.startDate.value) els.startDate.value = toISODate(addMonths(today, -24));
    }
  });
});

els.form.addEventListener('submit', runSimulation);
els.csvBtn.addEventListener('click', exportCSV);
if (els.summaryBtn) els.summaryBtn.addEventListener('click', exportSummary);
if (els.chartPngBtn) els.chartPngBtn.addEventListener('click', exportChartPng);
if (els.btnUsd) els.btnUsd.addEventListener('click', () => setCurrency('USD'));
if (els.btnIdr) els.btnIdr.addEventListener('click', () => setCurrency('IDR'));
if (els.btnTheme) els.btnTheme.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  if (currentResult) drawChart(currentResult.purchases, currentCompareResult ? currentCompareResult.purchases : null, currentCompareCoin);
});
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

window.addEventListener('resize', () => { if (currentResult) drawChart(currentResult.purchases, currentCompareResult ? currentCompareResult.purchases : null, currentCompareCoin); });

initTheme();
updateCurrencyUI();
updateRangeUI();
if (currency === 'IDR') fetchUsdIdrRate().then(() => { updateCurrencyUI(); if (currentResult && currentConfig) renderResults(currentConfig, currentResult, currentCompareResult, { scroll: false }); });
renderScenarios();
