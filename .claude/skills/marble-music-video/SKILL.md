---
name: marble-music-video
description: Membuat video "marble music" 3D vertikal 9:16 (gaya Shorts/Reels/TikTok) — kelereng kaca bergaris warna menggelinding di rel kawat biru zig-zag, lalu jatuh memantul dari papan ke papan yang MENYALA warna-warni (cyan, hijau, biru, pink, merah) TEPAT di setiap ketukan lagu, diakhiri masuk ke pipa merah. Semua dirender otomatis dari file audio/lagu milik pengguna (deteksi ketukan → fisika pantulan → render Three.js → MP4 dengan audio). Pakai saat pengguna minta "video marble music", "kelereng mantul ikut lagu", "bola jatuh ke papan menyala sesuai beat", "satisfying marble video", "video seperti referensi @MADUMEE", atau memanggil /marble-music-video.
---

# Marble Music Video (9:16, 3D, sinkron ketukan)

Skill ini membuat ulang gaya video referensi: **kelereng kaca** yang jatuh dan memantul
dari papan ke papan; **setiap pantulan = satu ketukan lagu**, papan yang terkena langsung
menyala gradasi warna dengan semburan cahaya. Hasilnya MP4 lengkap dengan audio.

## Anatomi video referensi (hasil analisis, 44,5 dtk, 360×640, 30 fps)

| Waktu | Yang terjadi |
|---|---|
| 0 – ~6,8 dtk | **INTRO**: kelereng menggelinding di rel kawat biru (2 kawat + bantalan & tiang hitam), rel zig-zag menurun bertingkat. Ada klip video kecil "menempel" di dunia 3D (opsional). |
| ~6,8 – 15 dtk | **JATUH & MANTUL**: kelereng jatuh, memantul dari papan putih ke papan putih, tiap pantulan pas di beat (~0,37 dtk sekali, ~161 BPM). Papan yang kena menyala cyan/hijau/biru/pink/merah + berkas cahaya. |
| ~15 – 17 dtk | **JEDA REL**: kelereng mendarat di rel pendek, menggelinding, lalu jatuh lagi. |
| 17 – ~41 dtk | Pantulan beruntun lagi, papan bekas kena tetap berwarna lalu memudar. |
| ~41 – akhir | **OUTRO**: mendarat di rel, menggelinding masuk **pipa merah** dan hilang. |

Gaya visual: latar biru-abu polos (dinding belakang yang menerima bayangan panjang),
kamera mengikuti kelereng dari atas-depan dengan sedikit miring, papan putih dengan titik
hitam dan tiang penyangga hitam, watermark kecil `@NAMA` di kanan atas.
Detail angka (warna, ukuran, kamera) ada di `references/style.md`.

## Alur kerja

1. **Minta bahan ke pengguna** (kalau belum ada):
   - File lagu/audio (mp3/wav/m4a) **atau** video yang audionya mau dipakai. Wajib.
     Ingatkan: pakai lagu yang boleh mereka pakai (milik sendiri / bebas royalti / berlisensi).
   - Teks watermark (mis. `@namakamu`), opsional.
   - Opsional: potongan lagu (`--trim 30-75`), klip kecil untuk intro (`--overlay`).
2. **Jalankan pipeline satu perintah** (otomatis install `three` bila belum ada):
   ```bash
   S=.claude/skills/marble-music-video/scripts
   $S/make_video.sh lagu.mp3 hasil.mp4 --watermark "@namakamu" --rail-at 15-17 --workers 3
   ```
   Lama render ≈ 4–6 menit untuk 45 dtk di 720×1280 (Chromium headless, CPU).
3. **WAJIB cek sinkron** sebelum mengirim:
   ```bash
   python3 $S/check_sync.py <work dir>/scene.json hasil.mp4
   ```
   Target: median lag ≤ ±15 ms. Kalau lebih, skrip menyarankan `--offset` → render ulang
   dengan offset itu. Lalu lihat beberapa frame di sekitar satu pantulan
   (`ffmpeg -ss 10 -i hasil.mp4 -frames:v 1 cek.png`): kelereng harus jatuh MENIMPA bagian atas
   papan dan papan menyala di frame yang sama. Baru kirim MP4 ke pengguna.
4. Kalau pengguna bilang "tidak sinkron": tanyakan/uji arah geser. Kelereng kena duluan →
   `--offset +0.03`; suara duluan → `--offset -0.03`. Bila pantulan mengikuti bunyi yang salah
   (mis. vokal, bukan drum), coba `--band low` (ikut kick) atau `--sensitivity 0.7`.

### Opsi penting `make_video.sh`

| Opsi | Default | Fungsi |
|---|---|---|
| `--watermark "@X"` | kosong | teks kanan atas |
| `--intro 6.5` | 6.5 | detik rel zig-zag sebelum pantulan pertama |
| `--outro 2.6` | 2.6 | detik terakhir: rel → pipa merah |
| `--rail-at "15-17,30-31.5"` | – | jeda rel di tengah lagu (ketukan di rentang itu dilewati) |
| `--min-gap 0.22` | 0.22 | jarak minimum antar pantulan (naikkan bila terlalu rapat) |
| `--sensitivity 1.0` | 1.0 | >1 = lebih banyak pantulan, <1 = hanya ketukan kuat |
| `--band full` | full | `low` = ikut kick/bass, `mid` = ikut melodi/vokal, `high` = hi-hat |
| `--size 720x1280` | 720x1280 | pakai `1080x1920` untuk kualitas penuh (≈2× lebih lama) |
| `--seed 7` | 7 | ganti untuk tata letak papan yang berbeda |
| `--overlay klip.mp4 --overlay-start 0 --overlay-end 7` | – | klip kecil melayang di dunia 3D saat intro (seperti referensi) |
| `--trim 30-75` | – | hanya pakai potongan audio ini |
| `--hit-sound` | mati | tambah bunyi "tik" kaca di tiap pantulan |
| `--offset 0` | 0 | geser semua pantulan (detik): + = lebih lambat, − = lebih cepat |
| `--workers 3` | 2 | halaman render paralel (≈ jumlah core − 1) |

### Menyetel agar paling mirip referensi
- Lagu tempo sedang-cepat dengan ketukan jelas → `--band full`, `--min-gap 0.22`.
- Kalau pantulan terasa "kebanyakan"/acak: `--sensitivity 0.7` atau `--band low`.
- Kalau ada bagian lagu yang tenang/bridge: jadikan jeda rel dengan `--rail-at`.
- Cari jeda otomatis: lihat `onsets.json` di folder kerja (dicetak di awal) — celah > 1,6 dtk
  otomatis jadi rel.

## Cara kerjanya (untuk modifikasi)

- `scripts/onsets.py` — deteksi ketukan (spectral flux, numpy saja), lalu tiap ketukan
  dipresisikan ke serangan bunyi paling tajam (±3 ms) karena flux STFT ~25–45 ms terlalu awal
  → `onsets.json`.
- `scripts/plan.py` — merencanakan lintasan: busur balistik sungguhan (gravitasi) antar
  titik kontak; orientasi papan = normal pantulan `normalize(v_keluar − v_masuk)`, jadi
  setiap pantulan terlihat fisik dan **mendarat tepat di detik ketukan**. Gravitasi kuat
  (G=28), kelereng selalu memantul NAIK (`BOUNCE_UP`) dan papan dibatasi miring ≤ 32°
  (`MIN_NY`) supaya kelereng jelas jatuh menimpa papan, bukan menyerempet sisinya. Juga membangun rel
  intro zig-zag, jeda rel, dan rel + pipa merah di akhir → `scene.json`.
- `scripts/scene.html` — adegan Three.js (kelereng kaca shader fresnel + inti warna, papan
  emissive gradasi, sprite cahaya aditif, bayangan PCF lembut di dinding belakang, kamera
  follow yang dihaluskan). `renderAt(t)` murni fungsi waktu → deterministik.
- `scripts/render.mjs` — Playwright/Chromium merender frame demi frame, paralel per potongan,
  di-encode libx264 lalu digabung.
- `scripts/make_video.sh` — merangkai semuanya + mux audio AAC.
- `scripts/hits_audio.py` — (opsional) bunyi tik di tiap pantulan.
- `scripts/check_sync.py` — mengukur selisih waktu pantulan vs serangan bunyi di MP4 akhir.

Ubah tampilan di bagian atas `scene.html` (`BG_TOP`, `PALETTE`, `RAIL_COLOR`, dll.) dan
fisika/tata letak di konstanta atas `plan.py` (`G`, `R`, `ROLL_SPEED`, `DROP`).

## Batasan & etika
- Jangan menyalin watermark/nama kanal orang lain (mis. `@MADUMEE`) — pakai milik pengguna.
- Lagu dan klip overlay harus milik pengguna atau berlisensi; skill ini tidak menyertakan lagu.
- Render memakai CPU (SwiftShader); 1080×1920 untuk 60 dtk bisa ~10–15 menit.
