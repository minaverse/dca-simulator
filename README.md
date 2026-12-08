# DCA Simulator

Simulasi **Dollar-Cost Averaging (DCA)** untuk kripto dengan harga historis asli.
Coba berbagai strategi menabung rutin — harian, mingguan, atau bulanan — dan lihat
bagaimana hasilnya seandainya strategi itu dijalankan di masa lalu.

## Tampilan

![Hasil simulasi DCA](screenshot-results.png)

## Stack

### Frontend

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

### Data

![Coinbase](https://img.shields.io/badge/Coinbase-0052FF?style=for-the-badge&logo=coinbase&logoColor=white)

### Hosting

![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?style=for-the-badge&logo=githubpages&logoColor=white)

## Fitur

- **9 koin**: SOL, BTC, ETH, XRP, DOGE, ADA, LINK, AVAX, LTC
- **Pengaturan lengkap**: jumlah per pembelian (USD), frekuensi (harian / mingguan / bulanan),
  rentang waktu (preset 6 bulan sampai 5 tahun, atau tanggal kustom), dan fee per pembelian (%)
- **Hasil simulasi**:
  - Total investasi, nilai akhir portofolio, profit/rugi, dan ROI
  - Jumlah koin terkumpul dan harga beli rata-rata
  - Grafik nilai portofolio vs total investasi
  - Perbandingan dengan strategi **lump sum** (beli sekaligus di awal dengan dana yang sama)
  - Tabel detail per pembelian, bisa diunduh sebagai **CSV**
- **Skenario tersimpan**: simpan konfigurasi beserta ringkasan hasilnya, muat ulang,
  atau hapus kapan saja (tersimpan di localStorage browser)

## Cara memakai

1. Buka `index.html` di browser (klik dua kali, atau jalankan server statis apa pun).
2. Pilih koin, jumlah per pembelian, frekuensi, rentang waktu, dan fee.
3. Klik **Jalankan Simulasi** dan tunggu data harga diambil.
4. Lihat hasilnya, bandingkan dengan lump sum, atau unduh detail pembelian sebagai CSV.
5. Kalau strateginya menarik, beri nama lalu klik **Simpan Skenario Ini**.

## Sumber data

Harga historis diambil langsung di browser dari
[Coinbase Exchange public API](https://docs.cloud.coinbase.com/exchange/reference/exchangerestapi_getproductcandles)
(`GET /products/{KOIN}-USD/candles`, granularity harian, tanpa API key).
Rentang yang lebih panjang dari 300 hari diambil bertahap (maksimum 300 candle
per request) lalu digabung. Harga valuasi akhir memakai harga penutupan candle
harian terakhir yang tersedia.

## Catatan

- Semua perhitungan memakai harga penutupan harian; fee dihitung per pembelian
  dan mengurangi jumlah koin yang didapat.
- Aplikasi ini hanya alat edukasi — **bukan saran keuangan atau investasi**.
  Kinerja masa lalu tidak menjamin hasil di masa depan.
- Aplikasi berjalan sepenuhnya di sisi klien; tidak ada data yang dikirim ke
  server mana pun selain permintaan harga ke API publik Coinbase.

## Struktur file

| File | Isi |
| --- | --- |
| `index.html` | Struktur halaman |
| `styles.css` | Tampilan |
| `app.js` | Logika simulasi, grafik, CSV, dan skenario tersimpan |
| `README.md` | Dokumentasi ini |
