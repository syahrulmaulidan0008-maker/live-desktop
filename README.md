# Live Desktop

Pemutar musik sinkron untuk TikTok Live di Windows: lirik tersinkron kata demi kata, vinyl berputar, latar warna dari sampul album, dan komentar live dalam kartu kaca.

## Pakai
1. Unduh `Live-Desktop-Setup-*.exe` (installer) atau `Live-Desktop-Portable-*.exe` dari halaman Releases.
2. Putar lagu di Spotify desktop atau YouTube Music (browser). Lagu terbaca otomatis.
3. Klik pil status di atas, isi @username yang sedang live, lalu Sambungkan. Ketik `demo` untuk tes dengan komentar palsu.
4. Tampilkan di live: tangkap jendela aplikasi, atau di OBS / TikTok Live Studio tambah sumber **Browser** dengan alamat yang tertera di Pengaturan (`http://127.0.0.1:8787/?obs=1`), ukuran 1080 × 1920.

## Cara kerja
- Lagu: System Media Transport Controls Windows (PowerShell), sama seperti kontrol media di taskbar.
- Lirik: LRCLIB, dengan cadangan pencarian bila judul memuat "(feat. ...)" atau "- Remastered".
- Komentar: `tiktok-live-connector` (tidak resmi, bisa rusak kapan saja). Jika kena rate limit, buat API key di eulerstream.com dan jalankan dengan variabel `SIGN_API_KEY`.
- Layar tidak dimatikan selama aplikasi terbuka.

## Pengembangan
```
npm install
npm start          # jalankan (Windows)
npm run dist       # bangun installer
```
