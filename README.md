# DCA Simulator

Simulasi **Dollar-Cost Averaging (DCA)** untuk kripto dengan harga historis asli.
Coba berbagai strategi menabung rutin — harian, mingguan, atau bulanan — dan lihat
bagaimana hasilnya seandainya strategi itu dijalankan di masa lalu.

## Tampilan

![Hasil simulasi DCA](screenshot-results.png)

## Stack

### Frontend

![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)

### Data

![Gate.io](https://img.shields.io/badge/Gate.io-2354E6?logo=gate.io&logoColor=white)

### Hosting

![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?logo=githubpages&logoColor=white)

## Fitur

- **UI sidebar emerald** yang bisa diperluas/dikecilkan, dengan halaman Home, Simulator, Perbandingan, Skenario Tersimpan, dan Pengaturan; di mobile memakai top bar dan drawer rata tepi
- **Dwibahasa Indonesia/English**, termasuk format angka mengikuti bahasa; Home berisi How to Use dan About Us

- **15 koin**: SOL, BTC, ETH, XRP, DOGE, ADA, LINK, AVAX, LTC, DOT, ATOM, UNI, NEAR, SUI, BNB — semuanya terverifikasi tersedia sebagai pasangan USDT di Gate.io. Bila tanggal mulai mendahului data pertama koin (mis. SUI sebelum 2023), hasil menampilkan peringatan rentang efektif dan jumlah pembelian yang dilewati
- **Pengaturan lengkap**: jumlah per pembelian (USD), frekuensi (harian / mingguan / bulanan),
  rentang waktu (preset 6 bulan sampai 5 tahun, atau tanggal kustom), dan fee per pembelian (%)
- **Hasil simulasi**:
  - Total investasi, nilai akhir portofolio, profit/rugi, dan ROI
  - Jumlah koin terkumpul dan harga beli rata-rata
  - Grafik nilai portofolio vs total investasi
  - Perbandingan dengan strategi **lump sum** (beli sekaligus di awal dengan dana yang sama)
  - Tabel detail per pembelian, bisa diunduh sebagai **CSV** (dalam USD)
  - **Metrik risiko**: max drawdown, volatilitas tahunan, hari terbaik dan hari terburuk
  - **Perbandingan dengan koin pilihan**: jalankan koin kedua dengan pengaturan yang sama, lihat grafik dan hasilnya berdampingan (judul kartu dan label mengikuti koin pembanding yang dipilih)
  - **Unduh ringkasan & grafik**: ringkasan hasil sebagai CSV (`dca-summary-<koin>-<tanggal>.csv`, dalam USD) dan grafik sebagai PNG (`dca-chart-<koin>-<tanggal>.png`)
- **Mata uang tampilan USD / IDR**: toggle USD/IDR di form; jumlah per pembelian tetap dalam USD, semua nilai uang yang ditampilkan dikonversi ke IDR. Kurs USD/IDR diambil dari open.er-api.com, cadangan CoinGecko (USDT/IDR), lalu kurs terakhir yang tersimpan; kalau tidak ada kurs, tampilan tetap USD dengan catatan
- **Mode gelap**: tema terang/gelap dari sidebar atau Pengaturan, tersimpan di browser dan mengikuti pengaturan sistem saat pertama kali dibuka
- **Skenario tersimpan**: simpan konfigurasi beserta ringkasan hasilnya dari halaman Simulator, lalu muat ulang
  atau hapus kapan saja di halaman Skenario Tersimpan (tersimpan di localStorage browser)
- **Pengaturan**: bahasa, tema, mata uang bawaan, fee bawaan, dan hapus semua skenario

## Cara memakai

1. Buka `index.html` di browser (klik dua kali, atau jalankan server statis apa pun), lalu masuk ke halaman **Simulator**.
2. Pilih koin, jumlah per pembelian, frekuensi, rentang waktu, dan fee.
3. Klik **Jalankan Simulasi** dan tunggu data harga diambil.
4. Lihat hasilnya atau unduh detail pembelian sebagai CSV, ringkasan sebagai CSV, dan grafik sebagai PNG.
5. Buka halaman **Perbandingan** untuk membandingkan hasil terakhir dengan lump sum dan koin kedua.
6. Kalau strateginya menarik, beri nama di hasil Simulator lalu klik **Simpan Skenario Ini**; skenario dikelola di halaman **Skenario Tersimpan**.
7. Pakai tombol USD/IDR untuk mengganti mata uang tampilan, toggle ID/EN untuk bahasa, dan Pengaturan untuk tema serta nilai bawaan.

## Sumber data

Kurs USD/IDR untuk tampilan IDR diambil dari [open.er-api.com](https://open.er-api.com/v6/latest/USD)
dengan cadangan CoinGecko (harga `tether` dalam IDR — proksi, bisa sedikit berbeda dari kurs
valas resmi) dan kurs terakhir yang tersimpan di browser. Kurs tersimpan dianggap kedaluwarsa
setelah 24 jam; bila sudah kedaluwarsa, aplikasi menampilkan peringatan dan tetap memakai
kurs terakhir sampai kurs baru berhasil diambil.

Harga historis diambil langsung di browser dari
[Gate.io public API](https://www.gate.io/docs/developers/apiv4/en/#list-candlesticks)
(`GET /api/v4/spot/candlesticks?currency_pair={KOIN}_USDT&interval=1d`, tanpa API key).
Pasangan yang dipakai adalah USDT (diperlakukan setara USD). Rentang yang lebih
panjang dari 1.000 hari diambil bertahap (maksimum 1.000 candle per request)
lalu digabung. Harga valuasi akhir memakai harga penutupan candle harian
terakhir yang tersedia. Bila tanggal mulai lebih awal dari data pertama koin
di Gate.io, pembelian sebelum data tersedia dilewati dan aplikasi menampilkan
peringatan beserta rentang efektifnya.

## Catatan

- Semua perhitungan memakai harga penutupan harian; fee dihitung per pembelian
  dan mengurangi jumlah koin yang didapat.
- Aplikasi ini hanya alat edukasi — **bukan saran keuangan atau investasi**.
  Kinerja masa lalu tidak menjamin hasil di masa depan.
- Aplikasi berjalan sepenuhnya di sisi klien; tidak ada data yang dikirim ke
  server mana pun selain permintaan harga ke API publik Gate.io.

## Struktur file

| File | Isi |
| --- | --- |
| `index.html` | Struktur halaman |
| `styles.css` | Tampilan |
| `app.js` | Logika simulasi, grafik, CSV, dan skenario tersimpan |
| `README.md` | Dokumentasi ini |

## Contributors

Thanks to all contributors ❤

[![Contributors](https://contrib.rocks/image?repo=minaverse/dca-simulator)](https://github.com/minaverse/dca-simulator/graphs/contributors)
