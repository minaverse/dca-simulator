/* DCA Simulator — standalone, vanilla JS.
   Harga historis diambil dari Gate.io public API (tanpa API key), pasangan USDT.
   Endpoint: GET /api/v4/spot/candlesticks?currency_pair={KOIN}_USDT&interval=1d
   Maksimum 1.000 candle per request, jadi rentang panjang dipecah jadi beberapa
   jendela (chunk) lalu digabung. */
'use strict';

const COINS = {
  SOL:  { name: 'Solana',   product: 'SOL_USDT' },
  BTC:  { name: 'Bitcoin',  product: 'BTC_USDT' },
  ETH:  { name: 'Ethereum', product: 'ETH_USDT' },
  XRP:  { name: 'Ripple',   product: 'XRP_USDT' },
  DOGE: { name: 'Dogecoin', product: 'DOGE_USDT' },
  ADA:  { name: 'Cardano',  product: 'ADA_USDT' },
  LINK: { name: 'Chainlink',product: 'LINK_USDT' },
  AVAX: { name: 'Avalanche',product: 'AVAX_USDT' },
  LTC:  { name: 'Litecoin', product: 'LTC_USDT' },
  DOT:  { name: 'Polkadot', product: 'DOT_USDT' },
  ATOM: { name: 'Cosmos',   product: 'ATOM_USDT' },
  UNI:  { name: 'Uniswap',  product: 'UNI_USDT' },
  NEAR: { name: 'NEAR Protocol', product: 'NEAR_USDT' },
  SUI:  { name: 'Sui',      product: 'SUI_USDT' },
  BNB:  { name: 'BNB',      product: 'BNB_USDT' },
};

const API_BASE = 'https://api.gateio.ws/api/v4/spot/candlesticks';
const CHUNK_DAYS = 1000; // batas Gate.io: maksimum 1.000 candle per request
const STORAGE_KEY = 'dcaSimulator.scenarios.v1';
const CURRENCY_KEY = 'dcaSimulator.currency.v1';
const RATE_KEY = 'dcaSimulator.usdIdr.v1';
const THEME_KEY = 'dcaSimulator.theme.v1';
const LANGUAGE_KEY = 'dcaSimulator.language.v1';
const SIDEBAR_KEY = 'dcaSimulator.sidebar.v1';
const DEFAULT_FEE_KEY = 'dcaSimulator.defaultFee.v1';
const MAX_CHART_POINTS = 400;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('simForm'), coin: $('coinSelect'), compareCoin: $('compareCoinSelect'),
  btnUsd: $('btnUsd'), btnIdr: $('btnIdr'), idrNote: $('idrNote'),
  amount: $('amountInput'),
  frequency: $('frequencySelect'), fee: $('feeInput'),
  customDates: $('customDates'), startDate: $('startDate'), endDate: $('endDate'),
  simulateBtn: $('simulateBtn'), statusMsg: $('statusMsg'),
  results: $('resultsSection'), resultSummary: $('resultSummary'),
  priceNote: $('priceNote'), rangeWarning: $('rangeWarning'),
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
  compare2Desc: $('compare2Desc'), compareRangeWarning: $('compareRangeWarning'), compare2Final: $('compare2Final'),
  compare2FinalLabel: $('compare2FinalLabel'), compare2Roi: $('compare2Roi'),
  compare2RoiLabel: $('compare2RoiLabel'), compare2Diff: $('compare2Diff'),
  legendCompare: $('legendCompare'), legendCompareText: $('legendCompareText'),
  scenarioName: $('scenarioName'), saveScenarioBtn: $('saveScenarioBtn'),
  scenariosList: $('scenariosList'), scenariosEmpty: $('scenariosEmpty'),
  compareChart: $('compareChartCanvas'), compareEmpty: $('compareEmpty'),
  compareContent: $('compareContent'), compareContextSummary: $('compareContextSummary'),
  runCompareBtn: $('runCompareBtn'), compareStatus: $('compareStatus'),
  legendMainText: $('legendMainText'), defaultFee: $('defaultFeeInput'),
  deleteAllScenariosBtn: $('deleteAllScenariosBtn'), settingsStatus: $('settingsStatus'),
};

let currentResult = null;   // hasil simulasi terakhir (untuk simpan skenario & CSV)
let currentConfig = null;   // konfigurasi simulasi terakhir
let currentCompareResult = null; // hasil koin kedua, kalau ada
let currentCompareCoin = null;
let pendingCompareCoin = '';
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


/* ---------- bahasa EN/ID ---------- */
let language = 'id';
try { const savedLanguage = localStorage.getItem(LANGUAGE_KEY); if (savedLanguage === 'en' || savedLanguage === 'id') language = savedLanguage; } catch (e) { /* abaikan */ }
const I18N = {
  id: {
    brandTagline: 'Menabung rutin, terlihat hasilnya', closeMenu: 'Tutup menu', openMenu: 'Buka menu', collapseMenu: 'Kecilkan menu', expandMenu: 'Besarkan menu',
    navHome: 'Home', navSimulator: 'Simulator', navCompare: 'Perbandingan', navSaved: 'Skenario Tersimpan', navSettings: 'Pengaturan',
    homeTitle: 'Lihat hasil menabung rutin di kripto, sebelum kamu mulai.',
    homeIntro: 'Pilih koin, jumlah, dan jadwal pembelian — lihat nilai akhir dan risikonya dari harga masa lalu.',
    startSimulating: 'Mulai Simulasi', homeNote: '15 koin · USD/IDR · tanpa akun', exampleLabel: 'Contoh hasil', exampleBadge: 'Contoh', perWeek: 'per minggu', years: 'tahun',
    totalInvested: 'Total Investasi', finalValue: 'Nilai Akhir Portofolio',
    howTitle: 'How to Use',
    step1Title: 'Pilih koin dan jumlah', step1Text: 'Tentukan koin serta jumlah USD untuk setiap pembelian.',
    step2Title: 'Atur jadwalnya', step2Text: 'Pilih harian, mingguan, atau bulanan, lalu tentukan rentang waktu dan fee.',
    step3Title: 'Lihat dan bandingkan', step3Text: 'Jalankan simulasi, baca hasilnya, lalu bandingkan dengan lump sum atau koin lain.',
    aboutTitle: 'About Us',
    aboutText: 'DCA Simulator dibuat oleh minaverse (Karina) sebagai proyek open source, memakai data harga historis dari Gate.io (pasangan USDT).',
    socialGithub: 'GitHub minaverse', socialX: 'X @shillerchain',
    footerDisclaimer: 'Simulasi berdasarkan harga historis Gate.io (USDT) — bukan saran investasi.',
    dataBadge: 'Data harga: Gate.io (USDT)',
    simulationSettings: 'Pengaturan Simulasi', coin: 'Koin', displayCurrency: 'Mata Uang Tampilan', amountPerPurchase: 'Jumlah per pembelian (USD)',
    frequency: 'Frekuensi pembelian', daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', feePerPurchase: 'Fee per pembelian (%)',
    timeRange: 'Rentang waktu', rangePresets: 'Preset rentang waktu', range6m: '6 bulan', range1y: '1 tahun', range2y: '2 tahun', range3y: '3 tahun', range5y: '5 tahun', custom: 'Kustom',
    startDate: 'Tanggal mulai', endDate: 'Tanggal akhir', runSimulation: 'Jalankan Simulasi',
    simulationResults: 'Hasil Simulasi', profitLoss: 'Profit / Rugi', coinsCollected: 'Koin Terkumpul', averageBuyPrice: 'Harga beli rata-rata',
    riskMetrics: 'Metrik Risiko',
    largestDrop: 'Penurunan Terbesar', yearlyMovement: 'Naik-Turun per Tahun', bestDay: 'Hari Terbaik', worstDay: 'Hari Terburuk',
    chartTitle: 'Nilai Portofolio vs Total Investasi', portfolioValue: 'Nilai portofolio', chartAria: 'Grafik nilai portofolio terhadap total investasi',
    saveScenarioTitle: 'Simpan hasil ini',
    scenarioNamePlaceholder: 'Nama skenario, mis. SOL mingguan $100', scenarioName: 'Nama skenario', saveThisScenario: 'Simpan Skenario Ini',
    downloadResults: 'Unduh Hasil', downloadSummary: 'Unduh Ringkasan', downloadChartPng: 'Unduh Grafik PNG',
    purchaseDetails: 'Detail Per Pembelian', downloadCsv: 'Unduh CSV', date: 'Tanggal', priceUsd: 'Harga (USD)', investmentUsd: 'Investasi (USD)', feeUsd: 'Fee (USD)', coinsBought: 'Koin Dibeli', totalCoins: 'Total Koin',
    compareEmptyTitle: 'Belum ada hasil untuk dibandingkan', compareEmptyText: 'Jalankan simulasi dulu di Simulator.', goSimulator: 'Ke Simulator',
    comparisonBasis: 'Dasar perbandingan', changeInSimulator: 'Ubah di Simulator', compareLumpTitle: 'Bandingkan dengan Lump Sum',
    compareLumpDescription: 'Seluruh dana dibelikan sekaligus di tanggal pembelian pertama:',
    lumpFinalValue: 'Nilai akhir lump sum', lumpProfitLoss: 'Profit / rugi lump sum', differenceVsDca: 'Selisih vs DCA',
    compareCoinTitle: 'Perbandingan 2 Koin', compareCoinDescription: 'Jumlah, frekuensi, fee, dan rentang waktu yang sama.',
    secondCoin: 'Koin kedua', runComparison: 'Jalankan Perbandingan', differenceVsMainCoin: 'Selisih vs koin utama',
    compareChartTitle: 'Grafik Perbandingan', compareChartAria: 'Grafik perbandingan nilai portofolio',
    yourScenarios: 'Skenariomu', scenariosEmpty: 'Belum ada skenario. Jalankan simulasi, lalu simpan hasilnya.',
    scenariosStorageNote: 'Tersimpan hanya di browser ini.',
    language: 'Bahasa', theme: 'Tema',
    light: 'Terang', dark: 'Gelap', defaultCurrency: 'Mata uang bawaan',
    defaultFee: 'Fee bawaan (%)', savedData: 'Data tersimpan',
    deleteScenariosDescription: 'Tidak bisa dibatalkan.', deleteAllScenarios: 'Hapus Semua Skenario',
    idrUnavailable: 'Kurs USD/IDR belum tersedia, tampilan tetap USD.',
    idrStaleWithDate: 'Kurs USD/IDR lebih dari 24 jam — memakai kurs terakhir ({date}).',
    idrStale: 'Kurs USD/IDR lebih dari 24 jam — memakai kurs terakhir.',
    enableLight: 'Aktifkan mode terang', enableDark: 'Aktifkan mode gelap',
    rangeLast6m: '6 bulan terakhir', rangeLast1y: '1 tahun terakhir', rangeLast2y: '2 tahun terakhir', rangeLast3y: '3 tahun terakhir', rangeLast5y: '5 tahun terakhir',
    fetchingPrices: 'Mengambil data harga… ({current}/{total})', gateHttp: 'Gate.io mengembalikan HTTP {status}', unknownApi: 'Respons API tidak dikenali',
    rangeWarning: 'Data harga {coin} di Gate.io baru mulai {dataStart}. Rentang efektif {effStart} – {end}; {skipped} dari {total} pembelian terjadwal dilewati karena belum ada data.',
    valuationPrice: 'Harga terakhir: {price} per {coin} ({date}).', purchasesFee: '{count}× pembelian · fee total {fee}',
    dcaBetter: 'DCA lebih baik dari lump sum', lumpBetter: 'Lump sum lebih baik dari DCA', purchaseCount: '({count} pembelian)',
    compareWith: 'Perbandingan dengan {name} ({coin})', compareSameSettings: '{name} ({coin}) dengan pengaturan yang sama.',
    finalValueOf: 'Nilai akhir {coin}', roiOf: 'ROI {coin}', portfolioOf: 'Nilai portofolio {coin}',
    scenarioSaved: 'Skenario “{name}” tersimpan.', load: 'Muat', delete: 'Hapus', savedOn: 'disimpan {date}',
    chooseCustomDates: 'Pilih tanggal mulai dan tanggal akhir untuk rentang kustom.', startBeforeEnd: 'Tanggal mulai harus sebelum tanggal akhir.',
    amountPositive: 'Jumlah per pembelian harus lebih dari 0.', noPriceData: 'Tidak ada data harga untuk rentang ini.',
    noPurchases: 'Tidak ada pembelian yang terjadwal pada rentang ini.',
    compareSameCoin: 'Koin kedua sama dengan koin utama ({coin}) — perbandingan diabaikan.',
    compareNoPurchases: 'Koin kedua ({coin}) tidak punya pembelian pada rentang ini — perbandingan diabaikan.',
    compareNoData: 'Koin kedua ({coin}) tidak punya data harga pada rentang ini — perbandingan diabaikan.',
    compareLoadFailed: 'Koin kedua ({coin}) gagal dimuat: {message}',
    simulationDone: 'Simulasi selesai — {count} pembelian {name} ({coin}).',
    priceLoadFailed: 'Gagal mengambil data harga: {message} Coba lagi sebentar lagi.',
    compareReady: 'Pilih koin kedua lalu jalankan perbandingan.', compareDone: 'Perbandingan selesai — {name} ({coin}).',
    compareNeedsSimulation: 'Jalankan simulasi di Simulator dulu.', chooseSecondCoin: 'Pilih koin kedua dulu.',
    deleteAllConfirm: 'Hapus semua skenario tersimpan?', allScenariosDeleted: 'Semua skenario sudah dihapus.', noScenariosToDelete: 'Tidak ada skenario untuk dihapus.',
    settingsSaved: 'Pengaturan tersimpan.', pageTitle: 'DCA Simulator — Simulasi Dollar-Cost Averaging Kripto',
  },
  en: {
    brandTagline: 'Save regularly, see the result', closeMenu: 'Close menu', openMenu: 'Open menu', collapseMenu: 'Collapse menu', expandMenu: 'Expand menu',
    navHome: 'Home', navSimulator: 'Simulator', navCompare: 'Compare', navSaved: 'Saved Scenarios', navSettings: 'Settings',
    homeTitle: 'See how regular crypto saving would have performed, before you start.',
    homeIntro: 'Choose a coin, amount, and purchase schedule — see the final value and risk from past prices.',
    startSimulating: 'Start Simulating', homeNote: '15 coins · USD/IDR · no account', exampleLabel: 'Example result', exampleBadge: 'Example', perWeek: 'per week', years: 'years',
    totalInvested: 'Total Invested', finalValue: 'Final Portfolio Value',
    howTitle: 'How to Use',
    step1Title: 'Choose a coin and amount', step1Text: 'Pick a coin and the USD amount for each purchase.',
    step2Title: 'Set the schedule', step2Text: 'Choose daily, weekly, or monthly, then set the time range and fee.',
    step3Title: 'See and compare', step3Text: 'Run the simulation, read the result, then compare it with a lump sum or another coin.',
    aboutTitle: 'About Us',
    aboutText: 'DCA Simulator is made by minaverse (Karina) as an open-source project, using historical price data from Gate.io (USDT pairs).',
    socialGithub: 'GitHub minaverse', socialX: 'X @shillerchain',
    footerDisclaimer: 'Simulation based on Gate.io historical prices (USDT) — not investment advice.',
    dataBadge: 'Price data: Gate.io (USDT)',
    simulationSettings: 'Simulation Settings', coin: 'Coin', displayCurrency: 'Display Currency', amountPerPurchase: 'Amount per purchase (USD)',
    frequency: 'Purchase frequency', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', feePerPurchase: 'Fee per purchase (%)',
    timeRange: 'Time range', rangePresets: 'Time range presets', range6m: '6 months', range1y: '1 year', range2y: '2 years', range3y: '3 years', range5y: '5 years', custom: 'Custom',
    startDate: 'Start date', endDate: 'End date', runSimulation: 'Run Simulation',
    simulationResults: 'Simulation Results', profitLoss: 'Profit / Loss', coinsCollected: 'Coins Collected', averageBuyPrice: 'Average buy price',
    riskMetrics: 'Risk Metrics',
    largestDrop: 'Largest Drop', yearlyMovement: 'Yearly Ups and Downs', bestDay: 'Best Day', worstDay: 'Worst Day',
    chartTitle: 'Portfolio Value vs Total Invested', portfolioValue: 'Portfolio value', chartAria: 'Chart of portfolio value against total invested',
    saveScenarioTitle: 'Save this result',
    scenarioNamePlaceholder: 'Scenario name, e.g. SOL weekly $100', scenarioName: 'Scenario name', saveThisScenario: 'Save This Scenario',
    downloadResults: 'Download Results', downloadSummary: 'Download Summary', downloadChartPng: 'Download Chart PNG',
    purchaseDetails: 'Purchase Details', downloadCsv: 'Download CSV', date: 'Date', priceUsd: 'Price (USD)', investmentUsd: 'Investment (USD)', feeUsd: 'Fee (USD)', coinsBought: 'Coins Bought', totalCoins: 'Total Coins',
    compareEmptyTitle: 'No result to compare yet', compareEmptyText: 'Run a simulation in the Simulator first.', goSimulator: 'Go to Simulator',
    comparisonBasis: 'Comparison basis', changeInSimulator: 'Change in Simulator', compareLumpTitle: 'Compare with Lump Sum',
    compareLumpDescription: 'The same total funds bought all at once on the first purchase date:',
    lumpFinalValue: 'Lump sum final value', lumpProfitLoss: 'Lump sum profit / loss', differenceVsDca: 'Difference vs DCA',
    compareCoinTitle: 'Compare 2 Coins', compareCoinDescription: 'Same amount, frequency, fee, and time range.',
    secondCoin: 'Second coin', runComparison: 'Run Comparison', differenceVsMainCoin: 'Difference vs main coin',
    compareChartTitle: 'Comparison Chart', compareChartAria: 'Portfolio value comparison chart',
    yourScenarios: 'Your Scenarios', scenariosEmpty: 'No scenarios yet. Run a simulation, then save the result.',
    scenariosStorageNote: 'Stored only in this browser.',
    language: 'Language', theme: 'Theme',
    light: 'Light', dark: 'Dark', defaultCurrency: 'Default currency',
    defaultFee: 'Default fee (%)', savedData: 'Saved data',
    deleteScenariosDescription: 'This cannot be undone.', deleteAllScenarios: 'Delete All Scenarios',
    idrUnavailable: 'The USD/IDR rate is unavailable, so values remain in USD.',
    idrStaleWithDate: 'The USD/IDR rate is over 24 hours old — using the last saved rate ({date}).',
    idrStale: 'The USD/IDR rate is over 24 hours old — using the last saved rate.',
    enableLight: 'Enable light mode', enableDark: 'Enable dark mode',
    rangeLast6m: 'last 6 months', rangeLast1y: 'last 1 year', rangeLast2y: 'last 2 years', rangeLast3y: 'last 3 years', rangeLast5y: 'last 5 years',
    fetchingPrices: 'Fetching price data… ({current}/{total})', gateHttp: 'Gate.io returned HTTP {status}', unknownApi: 'Unrecognized API response',
    rangeWarning: '{coin} price data on Gate.io only starts {dataStart}. Effective range {effStart} – {end}; {skipped} of {total} scheduled purchases were skipped because no data exists yet.',
    valuationPrice: 'Latest price: {price} per {coin} ({date}).', purchasesFee: '{count} purchases · total fees {fee}',
    dcaBetter: 'DCA performed better than lump sum', lumpBetter: 'Lump sum performed better than DCA', purchaseCount: '({count} purchases)',
    compareWith: 'Comparison with {name} ({coin})', compareSameSettings: '{name} ({coin}) with the same settings.',
    finalValueOf: '{coin} final value', roiOf: '{coin} ROI', portfolioOf: '{coin} portfolio value',
    scenarioSaved: 'Scenario “{name}” saved.', load: 'Load', delete: 'Delete', savedOn: 'saved {date}',
    chooseCustomDates: 'Choose a start and end date for the custom range.', startBeforeEnd: 'The start date must be before the end date.',
    amountPositive: 'The amount per purchase must be greater than 0.', noPriceData: 'No price data is available for this range.',
    noPurchases: 'No purchases are scheduled in this range.',
    compareSameCoin: 'The second coin is the same as the main coin ({coin}) — comparison skipped.',
    compareNoPurchases: 'The second coin ({coin}) has no purchases in this range — comparison skipped.',
    compareNoData: 'The second coin ({coin}) has no price data in this range — comparison skipped.',
    compareLoadFailed: 'The second coin ({coin}) failed to load: {message}',
    simulationDone: 'Simulation complete — {count} {name} ({coin}) purchases.',
    priceLoadFailed: 'Failed to fetch price data: {message} Please try again shortly.',
    compareReady: 'Choose a second coin, then run the comparison.', compareDone: 'Comparison complete — {name} ({coin}).',
    compareNeedsSimulation: 'Run a simulation in the Simulator first.', chooseSecondCoin: 'Choose a second coin first.',
    deleteAllConfirm: 'Delete all saved scenarios?', allScenariosDeleted: 'All scenarios have been deleted.', noScenariosToDelete: 'There are no scenarios to delete.',
    settingsSaved: 'Settings saved.', pageTitle: 'DCA Simulator — Crypto Dollar-Cost Averaging Simulation',
  },
};
function t(key, vars = {}) {
  let text = (I18N[language] && I18N[language][key]) || I18N.id[key] || key;
  for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}
function locale() { return language === 'en' ? 'en-US' : 'id-ID'; }

/* ---------- format ---------- */
function moneyFormatter(compact = false) {
  const isIdr = currency === 'IDR' && usdIdrRate;
  return new Intl.NumberFormat(locale(), {
    style: 'currency', currency: isIdr ? 'IDR' : 'USD',
    ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
    ...(isIdr && !compact ? { maximumFractionDigits: 0 } : {}),
  });
}
const dateFmt = { format: (d) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(d) };
const dateShort = { format: (d) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(d) };

function fmtMoney(n) {
  const value = currency === 'IDR' && usdIdrRate ? n * usdIdrRate : n;
  return moneyFormatter().format(value);
}
function fmtMoneyCompact(n) {
  const value = currency === 'IDR' && usdIdrRate ? n * usdIdrRate : n;
  return moneyFormatter(true).format(value);
}
function fmtRisk(n) { return n === null || n === undefined || Number.isNaN(n) ? '—' : fmtPct(n); }
function fmtCoins(n) {
  if (n === 0) return '0';
  if (n >= 1000) return n.toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString(locale(), { maximumFractionDigits: 4 });
  return n.toLocaleString(locale(), { maximumFractionDigits: 6 });
}
function fmtPct(n) {
  const formatted = Math.abs(n).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n >= 0 ? '+' : '−') + formatted + '%';
}
function fmtDecimal(n, digits = 2) { return n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }); }
function toISODate(d) { return d.toISOString().slice(0, 10); }
// tanggal kalender lokal (toISODate menggeser -1 hari di zona UTC+ seperti WIB)
function localISODate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// harga satuan: desimal lebih banyak untuk koin murah agar tidak tampil 0,00
function fmtPrice(n) {
  const isIdr = currency === 'IDR' && usdIdrRate;
  const value = isIdr ? n * usdIdrRate : n;
  const digits = value >= 1 ? 2 : value >= 0.01 ? 4 : 6;
  return new Intl.NumberFormat(locale(), {
    style: 'currency', currency: isIdr ? 'IDR' : 'USD',
    minimumFractionDigits: isIdr ? 0 : 2,
    maximumFractionDigits: isIdr ? 0 : digits,
  }).format(value);
}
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
    else if (!usdIdrRate) { els.idrNote.hidden = false; els.idrNote.textContent = t('idrUnavailable'); }
    else if (!rateIsFresh()) {
      els.idrNote.hidden = false;
      els.idrNote.textContent = usdIdrRateAt > 0
        ? t('idrStaleWithDate', { date: dateFmt.format(new Date(usdIdrRateAt)) })
        : t('idrStale');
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
  // semua toggle tema (pojok kanan atas, top bar mobile, kaki sidebar) selalu sinkron;
  // ikon menunjukkan mode yang akan diaktifkan: bulan di mode terang, matahari di mode gelap
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
    btn.setAttribute('aria-label', theme === 'dark' ? t('enableLight') : t('enableDark'));
  });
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
  return { '6m': t('rangeLast6m'), '1y': t('rangeLast1y'), '2y': t('rangeLast2y'), '3y': t('rangeLast3y'), '5y': t('rangeLast5y') }[selectedRange];
}

/* ---------- ambil harga (Gate.io, chunked) ---------- */
async function fetchCandles(pair, start, end, onStatus = setStatus) {
  // Candle harian Gate.io berstempel tengah malam UTC. Ambil mulai sehari
  // sebelum tanggal mulai (agar pembelian pertama punya harga penutupan)
  // sampai tanggal akhir; from/to inklusif, maksimum 1.000 candle/request.
  const fromSec = Math.floor(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate() - 1) / 1000);
  const toSec = Math.floor(Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) / 1000);
  const totalDays = Math.floor((toSec - fromSec) / 86400) + 1;
  const totalChunks = Math.max(1, Math.ceil(totalDays / CHUNK_DAYS));
  const all = [];
  let chunkIdx = 0;

  for (let f = fromSec; f <= toSec; f += CHUNK_DAYS * 86400) {
    chunkIdx += 1;
    const chunkEndSec = Math.min(f + (CHUNK_DAYS - 1) * 86400, toSec);
    onStatus(t('fetchingPrices', { current: chunkIdx, total: totalChunks }), 'loading');
    const url = `${API_BASE}?currency_pair=${pair}&interval=1d&from=${f}&to=${chunkEndSec}&limit=1000`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(t('gateHttp', { status: res.status }));
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error(t('unknownApi'));
    for (const row of data) {
      // [time, quoteVolume, close, high, low, open, baseVolume, windowClosed]
      const time = Number(row[0]) * 1000;
      const close = Number(row[2]);
      if (Number.isFinite(time) && close > 0) all.push({ time, close });
    }
    if (chunkEndSec < toSec) await new Promise((r) => setTimeout(r, 200));
  }

  all.sort((a, b) => a.time - b.time);
  // buang duplikat stempel waktu (batas chunk)
  const seen = new Set();
  return all.filter((c) => {
    if (seen.has(c.time)) return false;
    seen.add(c.time);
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
    // pembelian terjadwal yang dilewati karena tanggalnya mendahului data
    // pertama koin ini — ditampilkan sebagai peringatan, tidak diam-diam
    scheduledCount: dates.length,
    skippedCount: dates.length - purchases.length,
    firstCandleDate: candles.length > 0 ? new Date(candles[0].time) : null,
  };
}

/* ---------- render hasil ---------- */
function setStatus(msg, kind) {
  els.statusMsg.textContent = msg || '';
  els.statusMsg.className = 'status-msg' + (kind ? ' ' + kind : '');
}

/* Rentang efektif bila sebagian pembelian terjadwal dilewati karena data
   koin belum ada; null bila seluruh rentang tercakup data. */
function effectiveRangeLabel(config, result) {
  if (result && result.skippedCount > 0 && result.purchases.length > 0) {
    return dateFmt.format(result.purchases[0].date) + ' – ' + dateFmt.format(config.end);
  }
  return null;
}
function rangeWarningText(coin, config, result) {
  if (!result || result.skippedCount <= 0 || result.purchases.length === 0) return '';
  return t('rangeWarning', {
    coin,
    dataStart: dateFmt.format(result.firstCandleDate),
    effStart: dateFmt.format(result.purchases[0].date),
    end: dateFmt.format(config.end),
    skipped: result.skippedCount,
    total: result.scheduledCount,
  });
}

function renderResults(config, result, compareResult, options) {
  const coin = config.coin;
  els.resultSummary.textContent = `— ${coin} · ${fmtMoney(config.amount)} / ${freqLabel(config.frequency)} · ${effectiveRangeLabel(config, result) || rangeLabel()}`;
  els.priceNote.textContent = t('valuationPrice', { price: fmtPrice(result.lastPrice), coin, date: dateFmt.format(result.lastDate) });
  if (els.rangeWarning) {
    const warning = rangeWarningText(coin, config, result);
    els.rangeWarning.hidden = !warning;
    els.rangeWarning.textContent = warning;
  }

  els.statTotalInvested.textContent = fmtMoney(result.totalInvested);
  els.statPurchases.textContent = t('purchasesFee', { count: result.purchases.length, fee: fmtMoney(result.totalFees) });
  els.statFinalValue.textContent = fmtMoney(result.finalValue);
  els.statLastPrice.textContent = `1 ${coin} = ${fmtPrice(result.lastPrice)}`;
  els.statProfit.textContent = (result.profit >= 0 ? '+' : '−') + fmtMoney(Math.abs(result.profit));
  els.statProfit.className = 'stat-value ' + (result.profit >= 0 ? 'positive' : 'negative');
  els.statRoi.textContent = 'ROI ' + fmtPct(result.roi);
  els.statRoi.className = 'stat-sub ' + (result.roi >= 0 ? 'positive' : 'negative');
  els.statCoins.textContent = `${fmtCoins(result.totalCoins)} ${coin}`;
  els.statAvgPrice.textContent = fmtPrice(result.avgPrice) + ` / ${coin}`;

  // metrik risiko
  if (result.risk) {
    els.statDrawdown.textContent = result.risk.maxDrawdown === null ? '—' : '−' + fmtDecimal(result.risk.maxDrawdown) + '%';
    els.statVolatility.textContent = result.risk.volatility === null ? '—' : fmtDecimal(result.risk.volatility) + '%';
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
    els.lumpDiffNote.textContent = diff >= 0 ? t('dcaBetter') : t('lumpBetter');
  }

  // tabel per pembelian
  els.purchasesCount.textContent = t('purchaseCount', { count: result.purchases.length });
  els.purchasesBody.innerHTML = result.purchases.map((p) => `
    <tr>
      <td>${dateFmt.format(p.date)}</td>
      <td>${fmtPrice(p.price)}</td>
      <td>${fmtMoney(p.amount)}</td>
      <td>${fmtMoney(p.fee)}</td>
      <td>${fmtCoins(p.coins)}</td>
      <td>${fmtCoins(p.cumCoins)}</td>
    </tr>`).join('');

  renderCompare();
  drawChart(els.chart, result.purchases, null, null);
  els.results.hidden = false;
  els.saveScenarioBtn.disabled = false;
  if (!options || options.scroll !== false) els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setCompareStatus(msg, kind) {
  if (!els.compareStatus) return;
  els.compareStatus.textContent = msg || '';
  els.compareStatus.className = 'status-msg' + (kind ? ' ' + kind : '');
}

function renderCompare() {
  const hasResult = Boolean(currentResult && currentConfig);
  els.compareEmpty.hidden = hasResult;
  els.compareContent.hidden = !hasResult;
  if (!hasResult) return;
  const config = currentConfig;
  const result = currentResult;
  els.compareContextSummary.textContent = `${config.coin} · ${fmtMoney(config.amount)} / ${freqLabel(config.frequency)} · ${effectiveRangeLabel(config, result) || rangeLabelFor(config)} · fee ${fmtDecimal(config.feePct)}%`;
  els.legendMainText.textContent = config.coin;
  if (result.lump) {
    els.lumpFinal.textContent = fmtMoney(result.lump.finalValue);
    els.lumpProfit.textContent = (result.lump.profit >= 0 ? '+' : '−') + fmtMoney(Math.abs(result.lump.profit));
    els.lumpProfit.className = 'stat-value ' + (result.lump.profit >= 0 ? 'positive' : 'negative');
    els.lumpRoi.textContent = 'ROI ' + fmtPct(result.lump.roi);
    const diff = result.finalValue - result.lump.finalValue;
    els.lumpDiff.textContent = (diff >= 0 ? '+' : '−') + fmtMoney(Math.abs(diff));
    els.lumpDiff.className = 'stat-value ' + (diff >= 0 ? 'positive' : 'negative');
    els.lumpDiffNote.textContent = diff >= 0 ? t('dcaBetter') : t('lumpBetter');
  }
  if (currentCompareResult && currentCompareCoin) {
    const cmpName = COINS[currentCompareCoin] ? COINS[currentCompareCoin].name : currentCompareCoin;
    els.compare2Title.textContent = t('compareWith', { name: cmpName, coin: currentCompareCoin });
    els.compare2Desc.textContent = t('compareSameSettings', { name: cmpName, coin: currentCompareCoin });
    if (els.compareRangeWarning) {
      const warning = rangeWarningText(currentCompareCoin, config, currentCompareResult);
      els.compareRangeWarning.hidden = !warning;
      els.compareRangeWarning.textContent = warning;
    }
    els.compare2FinalLabel.textContent = t('finalValueOf', { coin: currentCompareCoin });
    els.compare2RoiLabel.textContent = t('roiOf', { coin: currentCompareCoin });
    els.compare2Card.hidden = false;
    els.compare2Final.textContent = fmtMoney(currentCompareResult.finalValue);
    els.compare2Roi.textContent = 'ROI ' + fmtPct(currentCompareResult.roi);
    const diff2 = currentCompareResult.finalValue - result.finalValue;
    els.compare2Diff.textContent = (diff2 >= 0 ? '+' : '−') + fmtMoney(Math.abs(diff2));
    els.compare2Diff.className = 'stat-value ' + (diff2 >= 0 ? 'positive' : 'negative');
    els.legendCompare.hidden = false;
    els.legendCompareText.textContent = t('portfolioOf', { coin: currentCompareCoin });
  } else {
    els.compare2Card.hidden = true;
    els.legendCompare.hidden = true;
  }
  requestAnimationFrame(() => {
    if (!els.compareContent.hidden) drawChart(els.compareChart, result.purchases, currentCompareResult ? currentCompareResult.purchases : null, currentCompareCoin);
  });
}

async function runComparison() {
  if (!currentResult || !currentConfig) { setCompareStatus(t('compareNeedsSimulation'), 'error'); return; }
  const compareCoin = els.compareCoin.value;
  if (!compareCoin) { setCompareStatus(t('chooseSecondCoin'), 'error'); return; }
  if (compareCoin === currentConfig.coin) {
    currentCompareResult = null; currentCompareCoin = null; renderCompare();
    setCompareStatus(t('compareSameCoin', { coin: compareCoin }), 'error'); return;
  }
  els.runCompareBtn.disabled = true;
  try {
    const candles = await fetchCandles(COINS[compareCoin].product, currentConfig.start, currentConfig.end, setCompareStatus);
    if (candles.length === 0) throw new Error(t('compareNoData', { coin: compareCoin }));
    const result = computeDCA(candles, { ...currentConfig, coin: compareCoin });
    if (result.purchases.length === 0) throw new Error(t('compareNoPurchases', { coin: compareCoin }));
    currentCompareResult = result;
    currentCompareCoin = compareCoin;
    currentConfig.compareCoin = compareCoin;
    renderCompare();
    setCompareStatus(t('compareDone', { name: COINS[compareCoin].name, coin: compareCoin }), '');
  } catch (err) {
    console.error(err);
    currentCompareResult = null; currentCompareCoin = null; renderCompare();
    setCompareStatus(t('compareLoadFailed', { coin: compareCoin, message: err.message }), 'error');
  } finally {
    els.runCompareBtn.disabled = false;
  }
}

function freqLabel(f) {
  return t(f === 'daily' ? 'daily' : f === 'weekly' ? 'weekly' : 'monthly');
}
function rangeLabelFor(config) {
  if (!config) return rangeLabel();
  if (config.range && config.range !== 'custom') {
    return { '6m': t('rangeLast6m'), '1y': t('rangeLast1y'), '2y': t('rangeLast2y'), '3y': t('rangeLast3y'), '5y': t('rangeLast5y') }[config.range] || rangeLabel();
  }
  if (config.start && config.end) return dateFmt.format(new Date(config.start)) + ' – ' + dateFmt.format(new Date(config.end));
  return rangeLabel();
}

/* ---------- grafik ---------- */
function drawChart(canvas, purchases, comparePurchases, compareCoin) {
  if (!canvas || !purchases || purchases.length === 0) return;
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
  drawLine(ctx, pts, x, y, (p) => p.cumInvested, '#9fc9b8');
  // garis nilai portofolio
  drawLine(ctx, pts, x, y, (p) => p.valueAtDate, isDark ? '#34d399' : '#059669', true);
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
    drawLine(ctx, comparePts, (i) => xForDate(comparePts[i].date.getTime()), y, (cp) => cp.valueAtDate, '#d97706', false);
  }
}

function drawLine(ctx, pts, x, y, getVal, color, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => { const px = x(i), py = y(getVal(p)); i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); });
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  if (fill) {
    ctx.lineTo(x(pts.length - 1), y(0)); ctx.lineTo(x(0), y(0)); ctx.closePath();
    ctx.fillStyle = 'rgba(5, 150, 105, 0.12)'; ctx.fill();
  }
}

/* ---------- CSV ---------- */
function exportCSV() {
  if (!currentResult) return;
  const rows = [['Tanggal', 'Harga (USD)', 'Investasi (USD)', 'Fee (USD)', 'Koin Dibeli', 'Total Koin']];
  for (const p of currentResult.purchases) {
    rows.push([
      localISODate(p.date), p.price < 0.01 ? p.price.toFixed(8) : p.price.toFixed(2), p.amount.toFixed(2),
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
    ['Sumber data harga', 'Gate.io (USDT)'],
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
  if (r.skippedCount > 0) {
    rows.push(['Pembelian dilewati (belum ada data)', `${r.skippedCount} dari ${r.scheduledCount}`]);
  }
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

function scenarioRangeLabel(s) {
  if (s.range && s.range !== 'custom') {
    return { '6m': t('rangeLast6m'), '1y': t('rangeLast1y'), '2y': t('rangeLast2y'), '3y': t('rangeLast3y'), '5y': t('rangeLast5y') }[s.range] || s.rangeLabel;
  }
  if (s.start && s.end) return dateFmt.format(parseDateInput(s.start)) + ' – ' + dateFmt.format(parseDateInput(s.end));
  return s.rangeLabel;
}
function renderScenarios() {
  const list = loadScenarios();
  els.scenariosEmpty.hidden = list.length > 0;
  els.scenariosList.innerHTML = list.map((s) => `
    <li>
      <div class="scenario-meta">
        <strong>${escapeHtml(s.name)}</strong>
        <small>${escapeHtml(s.coin)} · ${fmtMoney(s.amount)} / ${freqLabel(s.frequency)} · ${escapeHtml(scenarioRangeLabel(s))} · fee ${fmtDecimal(Number(s.feePct) || 0)}% — ${t('finalValue')} ${fmtMoney(s.result.finalValue)} (ROI ${fmtPct(s.result.roi)}) · ${t('savedOn', { date: dateFmt.format(new Date(s.createdAt)) })}</small>
      </div>
      <div class="scenario-actions">
        <button class="btn-mini" data-load="${s.id}" type="button">${t('load')}</button>
        <button class="btn-mini danger" data-delete="${s.id}" type="button">${t('delete')}</button>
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
    range: currentConfig.range || selectedRange,
    start: localISODate(currentConfig.start),
    end: localISODate(currentConfig.end),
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
  setStatus(t('scenarioSaved', { name }), '');
}

function applyScenario(s) {
  els.coin.value = s.coin;
  pendingCompareCoin = s.compareCoin || '';
  if (els.compareCoin) els.compareCoin.value = pendingCompareCoin;
  els.amount.value = s.amount;
  els.frequency.value = s.frequency;
  els.fee.value = s.feePct;
  // pakai tanggal kustom dari skenario
  selectedRange = 'custom';
  document.querySelectorAll('.range-btn[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === 'custom')));
  updateRangeUI();
  els.startDate.value = s.start;
  els.endDate.value = s.end;
  navigateTo('simulator');
  els.form.requestSubmit();
}

/* ---------- jalankan simulasi ---------- */
async function runSimulation(event) {
  event.preventDefault();
  const range = resolveRange();
  if (!range) { setStatus(t('chooseCustomDates'), 'error'); return; }
  if (range.start >= range.end) { setStatus(t('startBeforeEnd'), 'error'); return; }

  const config = {
    coin: els.coin.value,
    compareCoin: pendingCompareCoin || '',
    range: selectedRange,
    amount: Number(els.amount.value),
    frequency: els.frequency.value,
    feePct: Number(els.fee.value) || 0,
    start: range.start,
    end: range.end,
  };
  if (!(config.amount > 0)) { setStatus(t('amountPositive'), 'error'); return; }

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
    if (candles.length === 0) throw new Error(t('noPriceData'));
    const result = computeDCA(candles, config);
    if (result.purchases.length === 0) throw new Error(t('noPurchases'));
    currentResult = result;
    currentConfig = config;
    setStatus(t('simulationDone', { count: result.purchases.length, name: COINS[config.coin].name, coin: config.coin }), '');
    setCompareStatus(t('compareReady'), '');
    renderResults(config, result, currentCompareResult);
    if (config.compareCoin) {
      els.compareCoin.value = config.compareCoin;
      await runComparison();
    }
    pendingCompareCoin = '';
  } catch (err) {
    console.error(err);
    setStatus(t('priceLoadFailed', { message: err.message }), 'error');
  } finally {
    els.simulateBtn.disabled = false;
  }
}


/* ---------- UI: routing, sidebar, drawer, pengaturan, bahasa ---------- */
const ROUTES = ['home', 'simulator', 'compare', 'saved', 'settings'];
let currentRoute = 'home';
let savedScrollY = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
let savedBodyOverscroll = '';
let savedHtmlOverscroll = '';

function populateCoinSelects() {
  const options = Object.entries(COINS).map(([symbol, coin]) => `<option value="${symbol}">${symbol} — ${coin.name}</option>`).join('');
  els.coin.innerHTML = options;
  els.coin.value = 'SOL';
  els.compareCoin.innerHTML = options;
  els.compareCoin.value = 'BTC';
}

function closeDrawer(restoreFocus = false) {
  if (!document.body.classList.contains('drawer-open')) return;
  document.body.classList.remove('drawer-open');
  $('drawerOverlay').hidden = true;
  $('btnOpenDrawer').setAttribute('aria-expanded', 'false');
  document.body.style.overflow = savedBodyOverflow;
  document.documentElement.style.overflow = savedHtmlOverflow;
  document.body.style.overscrollBehavior = savedBodyOverscroll;
  document.documentElement.style.overscrollBehavior = savedHtmlOverscroll;
  window.scrollTo(0, savedScrollY);
  if (restoreFocus) $('btnOpenDrawer').focus();
}
function openDrawer() {
  if (document.body.classList.contains('drawer-open')) return;
  savedScrollY = window.scrollY;
  savedBodyOverflow = document.body.style.overflow;
  savedHtmlOverflow = document.documentElement.style.overflow;
  savedBodyOverscroll = document.body.style.overscrollBehavior;
  savedHtmlOverscroll = document.documentElement.style.overscrollBehavior;
  document.body.classList.add('drawer-open');
  $('drawerOverlay').hidden = false;
  $('btnOpenDrawer').setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overscrollBehavior = 'none';
  document.documentElement.style.overscrollBehavior = 'none';
  $('btnCloseDrawer').focus();
}

function navigateTo(route, options = {}) {
  if (!ROUTES.includes(route)) route = 'home';
  currentRoute = route;
  document.querySelectorAll('[data-page]').forEach((page) => {
    const active = page.dataset.page === route;
    page.hidden = !active;
    page.classList.toggle('is-active', active);
  });
  document.querySelectorAll('[data-route]').forEach((item) => {
    const active = item.dataset.route === route;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
  });
  closeDrawer();
  if (!options.keepHash && location.hash !== `#${route}`) history.pushState(null, '', `#${route}`);
  const scroller = $('contentScroll');
  if (scroller) scroller.scrollTop = 0;
  window.scrollTo(0, 0);
  if (route === 'compare') renderCompare();
  if (route === 'simulator' && currentResult) { const result = currentResult; requestAnimationFrame(() => drawChart(els.chart, result.purchases, null, null)); }
  if (route === 'saved') renderScenarios();
}
function routeFromHash() {
  const route = location.hash.replace('#', '');
  navigateTo(ROUTES.includes(route) ? route : 'home', { keepHash: true });
}

function syncSettingsUI() {
  document.querySelectorAll('[data-language]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.language === language)));
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === document.documentElement.dataset.theme)));
  document.querySelectorAll('[data-currency-choice]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.currencyChoice === currency)));
  const collapse = $('btnCollapse');
  if (collapse) {
    const collapsed = document.body.classList.contains('sidebar-collapsed');
    collapse.setAttribute('aria-expanded', String(!collapsed));
    collapse.setAttribute('aria-label', collapsed ? t('expandMenu') : t('collapseMenu'));
  }
}
function applyLanguage(next, options = {}) {
  language = next === 'en' ? 'en' : 'id';
  document.documentElement.lang = language;
  document.title = t('pageTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder)); });
  try { localStorage.setItem(LANGUAGE_KEY, language); } catch (e) { /* abaikan */ }
  updateCurrencyUI();
  applyTheme(document.documentElement.dataset.theme || 'light');
  renderScenarios();
  if (currentResult && currentConfig) renderResults(currentConfig, currentResult, currentCompareResult, { scroll: false });
  else renderCompare();
  syncSettingsUI();
  if (!options.silent && els.settingsStatus) els.settingsStatus.textContent = t('settingsSaved');
}
function initSidebar() {
  let collapsed = false;
  try { collapsed = localStorage.getItem(SIDEBAR_KEY) === 'collapsed'; } catch (e) { /* abaikan */ }
  document.body.classList.toggle('sidebar-collapsed', collapsed);
}
function initDefaultFee() {
  let fee = 0.1;
  try {
    const saved = Number(localStorage.getItem(DEFAULT_FEE_KEY));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 10 && localStorage.getItem(DEFAULT_FEE_KEY) !== null) fee = saved;
  } catch (e) { /* abaikan */ }
  els.fee.value = fee;
  els.defaultFee.value = fee;
}
function setSettingsStatus(msg) { if (els.settingsStatus) els.settingsStatus.textContent = msg || ''; }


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
      if (!els.endDate.value) els.endDate.value = localISODate(today);
      if (!els.startDate.value) els.startDate.value = localISODate(addMonths(today, -24));
    }
  });
});

els.form.addEventListener('submit', runSimulation);
els.csvBtn.addEventListener('click', exportCSV);
if (els.summaryBtn) els.summaryBtn.addEventListener('click', exportSummary);
if (els.chartPngBtn) els.chartPngBtn.addEventListener('click', exportChartPng);
if (els.btnUsd) els.btnUsd.addEventListener('click', async () => { await setCurrency('USD'); syncSettingsUI(); });
if (els.btnIdr) els.btnIdr.addEventListener('click', async () => { await setCurrency('IDR'); syncSettingsUI(); });
document.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); syncSettingsUI();
  if (currentResult) { drawChart(els.chart, currentResult.purchases, null, null); renderCompare(); }
}));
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


document.querySelectorAll('[data-route]').forEach((item) => item.addEventListener('click', () => navigateTo(item.dataset.route)));
document.querySelectorAll('[data-route-link]').forEach((link) => link.addEventListener('click', (e) => { e.preventDefault(); navigateTo(link.dataset.routeLink); }));
document.querySelectorAll('[data-go]').forEach((btn) => btn.addEventListener('click', () => navigateTo(btn.dataset.go)));
$('btnOpenDrawer').addEventListener('click', openDrawer);
$('btnCloseDrawer').addEventListener('click', () => closeDrawer(true));
$('drawerOverlay').addEventListener('click', () => closeDrawer(true));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(true); });
window.addEventListener('hashchange', routeFromHash);
$('btnCollapse').addEventListener('click', () => {
  const collapsed = document.body.classList.toggle('sidebar-collapsed');
  try { localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded'); } catch (e) { /* abaikan */ }
  syncSettingsUI();
  setTimeout(() => { if (currentResult) { drawChart(els.chart, currentResult.purchases, null, null); renderCompare(); } }, 320);
});
document.querySelectorAll('[data-language]').forEach((btn) => btn.addEventListener('click', () => applyLanguage(btn.dataset.language)));
document.querySelectorAll('[data-theme-choice]').forEach((btn) => btn.addEventListener('click', () => {
  applyTheme(btn.dataset.themeChoice); syncSettingsUI(); setSettingsStatus(t('settingsSaved'));
  if (currentResult) { drawChart(els.chart, currentResult.purchases, null, null); renderCompare(); }
}));
document.querySelectorAll('[data-currency-choice]').forEach((btn) => btn.addEventListener('click', async () => {
  await setCurrency(btn.dataset.currencyChoice); syncSettingsUI(); setSettingsStatus(t('settingsSaved'));
}));
els.defaultFee.addEventListener('change', () => {
  let fee = Number(els.defaultFee.value);
  if (!Number.isFinite(fee)) fee = 0.1;
  fee = Math.min(10, Math.max(0, fee));
  els.defaultFee.value = fee;
  els.fee.value = fee;
  try { localStorage.setItem(DEFAULT_FEE_KEY, String(fee)); } catch (e) { /* abaikan */ }
  setSettingsStatus(t('settingsSaved'));
});
els.deleteAllScenariosBtn.addEventListener('click', () => {
  if (loadScenarios().length === 0) { setSettingsStatus(t('noScenariosToDelete')); return; }
  if (!window.confirm(t('deleteAllConfirm'))) return;
  persistScenarios([]);
  renderScenarios();
  setSettingsStatus(t('allScenariosDeleted'));
});
if (els.runCompareBtn) els.runCompareBtn.addEventListener('click', runComparison);
if (els.compareCoin) els.compareCoin.addEventListener('change', () => {
  currentCompareResult = null; currentCompareCoin = null; renderCompare(); setCompareStatus(t('compareReady'), '');
});

window.addEventListener('resize', () => { if (currentResult) { drawChart(els.chart, currentResult.purchases, null, null); renderCompare(); } });

populateCoinSelects();
initTheme();
initSidebar();
initDefaultFee();
updateCurrencyUI();
updateRangeUI();
applyLanguage(language, { silent: true });
routeFromHash();
if (currency === 'IDR') fetchUsdIdrRate().then(() => { updateCurrencyUI(); if (currentResult && currentConfig) renderResults(currentConfig, currentResult, currentCompareResult, { scroll: false }); });
renderScenarios();
renderCompare();
