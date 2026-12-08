# Vosil Base — Checklist Rilis (build 20261208c)

## 1. File yang AMAN dihapus dari repo (tidak dirujuk oleh survival.html, wrangler.jsonc, server/*.js)
Sisa prototipe awal. Hapus lewat VS Code lalu Commit+Sync. Jangan hapus file lain.
- `game.js` — tidak dirujuk siapa pun
- `game3d.js` dan `index3d.html` — prototipe 3D lama (saling merujuk saja)
- `play.html` — halaman lama, tidak ada tautan masuk (manifest memakai survival.html)
- (opsional) `webgl-test.html` — halaman diagnosa WebGL; boleh disimpan kalau berguna
- Berkas cadangan `*.before_*` (kalau ada di repo) — tidak dipakai

**Jangan hapus:** survival.html, survival.js, base.js, base-config.js, base-logic.js, battle.js, lang.js, audio.js, backguard.js, wallet.js, wallet.html, arena-client.js, keluar.html, aturan.html, admin.html, index.html (pengalih ke survival.html), manifest.webmanifest, _headers, folder audio/, img/, server/.
Periksa juga: `three.min.js` (survival.html memuatnya sebagai cadangan jika CDN gagal) — pastikan ada di root repo.

## 2. Variabel / secret Cloudflare
Sudah ada: CHAIN_ID, TOKEN_ADDRESS, GAME_WALLET_ADDRESS, PAYOUT_ENABLED, PT_PER_VOS, EARN_CAP_DAY, … (lihat wrangler.jsonc).
Baru di Base (opsional, ada nilai bawaan):
- `BASE_POINTS` = `0` → MATIKAN klaim poin Base & hadiah mingguan seketika (saklar darurat). Bawaan: aktif.
- `BASE_WEEK_PRIZES` = `500,300,200` → poin hadiah juara 1,2,3… per pekan (maks 10 angka).
Secret tidak berubah (GAME_WALLET_KEY, SESSION_SECRET, ADMIN_KEY, TURNSTILE_SECRET, WORLD_API_KEY) — jangan masuk repo.

## 3. Uji manual di HP (yang tidak bisa diuji otomatis)
- [ ] Pilih Mode: nama wajib; peringatan muncul bila kosong; logo tidak dobel
- [ ] Base: bangun, upgrade, ambil hasil; tukang bertambah di TH3/TH5
- [ ] Pilih pasukan → Serang Base → NPC: pertempuran tampil, hasil muncul, Riwayat bertambah
- [ ] Top Pemain: ⚔ ke pemain (berperisai → alasan tampil); serang pemain tidak berperisai
- [ ] Menara memanah musuh nyata (bukan target kosong); Menara Api
- [ ] Musik war di mini app World tidak kresek (kualitas turun otomatis bila berat)
- [ ] Chip ⭐: klaim poin (login dompet); pesan bila jatah habis
- [ ] Tombol kembali HP: 2x untuk keluar; panel tertutup dulu
- [ ] Panduan 📖: ikon gambar tampil; teks tidak terpotong, bisa digulir
- [ ] Gambar img/troops/*.png dan img/ui/b_*.png tampil (emoji bila belum ada)

## 4. Pantau setelah rilis (pekan pertama)
- Pemain teratas (poin Base per pekan) — cek kewajaran, terutama dua akun yang saling serang
- Total poin yang masuk dari Base per hari vs anggaran DAILY_QUOTA_VOS
- Keluhan "gudang penuh / terlalu lambat" → setel ulang laju produksi di base-config.js
- Hadiah mingguan pertama otomatis dihitung saat ada yang membuka Top/klaim sesudah Senin 00:00 UTC; hasilnya terlihat di Top Pemain ("Pemenang minggu lalu")

## 5. Rollback cepat
- Poin/hadiah bermasalah: set `BASE_POINTS=0` (tanpa deploy ulang kode).
- Kode bermasalah: Cloudflare → Workers → Deployments → rollback ke versi sebelumnya.
