---
name: livedesktop
description: Konteks proyek "Live Desktop", versi Windows (Electron) dari Layar Live: pemutar musik sinkron untuk TikTok Live. Gunakan saat pengguna menyebut Live Desktop, versi desktop/laptop Layar Live, .exe, Electron, SMTC, atau meminta melanjutkan/memperbaiki/merilis proyek ini lewat GitHub Actions.
---
# Live Desktop
Bahasa dengan pengguna: Bahasa Indonesia, santai dan jelas. Setiap selesai mengubah sesuatu, tambahkan satu baris di "Catatan perubahan" dan commit.

Repo: `syahrulmaulidan0008-maker/live-desktop` (publik, `main`). Saudara: `layar-live` (APK Android).

## Arsitektur
```
main.js          # Electron: jendela tanpa bingkai, power save blocker, IPC
preload.js       # jembatan window.desktop
src/hub.js       # HTTP + WebSocket lokal (port 8787, cadangan 8788...), siaran ke jendela dan OBS
src/media.js     # PowerShell -> SMTC (lagu, posisi, sampul base64), polling 500 ms
src/lyrics.js    # LRCLIB: /api/get, versi judul dibersihkan, lalu /api/search (durasi terdekat)
src/relay.js     # tiktok-live-connector dalam proses; username "demo" = komentar palsu
renderer/        # index.html, style.css, app.js (satu halaman yang sama untuk jendela dan OBS ?obs=1)
.github/workflows/build.yml  # windows-latest, electron-builder (nsis + portable), rilis v1.<run>
```
Jendela aplikasi hanya memuat `http://127.0.0.1:PORT/?app=1`; semua data lewat WebSocket `/ws`.

## Aturan penting
- Panggung 9:16 memakai satuan `cqw`; jangan ganti ke px.
- `new TikTokLiveConnection(user, {})` wajib diberi objek opsi.
- Jangan pakai `pkill -f` di sandbox. Token GitHub jangan ditulis ke file: pakai `git -c http.extraheader=...`.
- Sandbox tanpa Windows dan tanpa tiktok.com: SMTC dan koneksi TikTok hanya teruji di laptop pengguna.

## Belum teruji di Windows
Semua. Yang sudah diuji di sandbox: server hub, tampilan (Chromium headless, data palsu), sintaks JS.

## Catatan perubahan
- v1.0: versi pertama (tampilan, SMTC, lirik, relay, build CI).
- v1.1: perbaikan crash ERR_REQUIRE_ESM: tiktok-live-connector dimuat dengan import() dinamis di src/relay.js (jangan kembali ke require).
- v1.3: vinyl selalu tampil di belakang sampul (gaya piringan hitam referensi), gelombang audio 28 batang (pola dari gambar referensi) menggantikan progress bar dan terisi menurut posisi lagu, ikon artis/album/play-pause/penghitung komentar, penyesuaian waktu lirik (+/- 0,5 dtk). Pembaca lagu (`src/media.js`) diperkuat: thumbnail dalam try/catch sendiri, nilai posisi/durasi dibatasi (cast [int] bisa overflow dan membuat seluruh pembacaan gagal), timeout 4 dtk, galat dikirim ke UI. Hub memakai stopwatch sendiri bila browser tidak mengirim waktu lagu. Status pembaca lagu terlihat di Pengaturan.
- Perbaikan sampul tidak sinkron dengan lagu: label piringan di-reset saat ganti lagu (sebelumnya membawa sampul lagu lama); `app.js` memeriksa `key` sampul dan mengabaikan sampul lagu lain, serta mengenali PNG/WebP; `hub.js` menerima sampul yang lebih baru untuk lagu yang sama (sebelumnya hanya yang pertama); `media.js` membaca ulang sampul tiap tick ~10 dtk setelah ganti lagu lalu tiap ~5 dtk, mengirim hanya bila hash berubah, dan menunda gambar yang sama dengan lagu sebelumnya selama ~3 dtk karena browser sering memperbarui sampul setelah judul. Vinyl tetap tampil dan berputar. Belum teruji di Windows (khusus `media.js`).
- Sampul cadangan dari internet (`src/cover.js`, Deezer lalu iTunes tanpa API key, artis hasil harus cocok): dipakai bila 2,5 dtk setelah ganti lagu Windows belum mengirim sampul; sampul dari pemutar menggantikannya bila datang belakangan. Diagnosis sampul di Pengaturan: "pemutar tidak mengirim sampul", "sampul dari pemutar gagal dibaca: <galat>", "sampul dicari dari internet". Bentuk respons Deezer/iTunes diuji dengan tiruan (sandbox tidak bisa menjangkau API itu); pencarian sungguhan baru teruji di laptop pengguna.
