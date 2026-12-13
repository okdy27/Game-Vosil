# Vosil Base — Catatan Rencana (dibuat 5 Des 2026)

Status: Fase 0–7 selesai (build 20261205g). Catatan di bawah adalah permintaan baru pemilik game, **dicatat dulu, dikerjakan bertahap**.

## Paket A — Jangkauan serang (range) semua bangunan pertahanan
Tujuan: pemain perlu *skill menyusun bangunan* (menempatkan pertahanan agar saling menutupi).
- Semua bangunan penahan perampas punya `range` (petak). Saat ini hanya Menara Pemanah (Lv1–3 = 9 / 9.5 / 10 petak). Jebakan memicu saat dilewati.
- Tampilkan **lingkaran range** saat bangunan dipilih / digeser (mode bangun), supaya pemain bisa menyusun tumpang-tindih.
- Spek di panel saat bangunan ditekan: Range, Damage/detik, HP, (area, bila ada).
- Aturan naik level: makin tinggi level, makin jauh range — tambah sedikit demi sedikit (usulan +0,5 petak per level; batas atas dibuat saat tabel level 100 final).
- Saat memilih posisi serang (war prep) lingkaran range pertahanan musuh bisa ditampilkan (opsional, ikon mata).
Dampak kode: `base-config.js` (range per level), `battle.js` (sudah memakai `b.range`), `base.js` (lingkaran + panel spek), `lang.js`.

## Paket B — Karakter baru "Penombak Api" + kerusakan area
- Pasukan baru (usul id `flame`, ikon 🔥): serangan jarak menengah, **kerusakan area (splash)** pada bangunan sekitar target + animasi api (partikel api, bekas bakar sebentar).
- Interpretasi yang perlu dikonfirmasi: (1) pasukan penyerang dengan serangan area, dan/atau (2) **bangunan pertahanan** berserangan area (mis. "Menara Api"/ tombak api) untuk bertahan. Rencana awal: kerjakan (1) dulu, lalu (2) memakai mekanik splash yang sama.
- Syarat usulan: Kamp Lv2, ruang 2 slot, biaya daging+kayu+batu; seimbangkan dengan Trike/Rex.
- Perlu: model 3D sederhana, animasi api ringan (sprite/partikel murah), suara (lewat pembatas suara 6 voice yang sudah ada), kartu pasukan + gambar wajah, lang 3 bahasa, tes `battle.js` (splash deterministik, server = klien).

## Paket C — Pondok Utama (TH) sampai Level 100
- Tabel level saat ini 1–3 (+ `LIMITS` hanya sampai indeks hall 3). Perlu **rumus/generator level** (bukan tabel tangan) untuk hall 1–100: HP, kapasitas gudang, jumlah maksimum tiap bangunan, kunci level bangunan.
- **Waktu upgrade TH**: minimal **1 hari**; di atas **TH 10 = 5 hari** (usulan: TH2–TH10 naik bertahap dari 1 hari, TH11+ tetap 5 hari atau naik pelan). Waktu bangunan lain disusun mengikuti TH.
- Biaya naik progresif (kurva kubik/eksponensial lembut) agar tidak cepat tamat; ekonomi panen harus diseimbangkan (kapasitas gudang & produksi).
- Matchmaking PvP sekarang `|selisih TH| ≤ 1` — tetap cocok; NPC perlu level lebih banyak (bisa dibuat generator).
- Kompatibilitas simpanan: level hanya bertambah, base v2 tetap valid; `normalize` perlu menerima TH > 3.
- Kerjakan bertahap: tahap 1 = TH sampai 10 (+ rombak waktu), tahap berikutnya 11–30, dst. sampai 100.

## Paket D — Percepat upgrade dengan VOS (opsional, berbayar)
- Pemain boleh membayar **10.000 VOS** untuk menyelesaikan upgrade seketika (menghambat pemain tidak sabar). Batas: **maks 3 kali** (usul: per hari/per periode — **perlu konfirmasi**: 3× per hari, per minggu, atau seumur hidup?).
- Verifikasi pembayaran harus **di server** (pola seperti alur revive `/api/pay/*`: transaksi on-chain terverifikasi, tidak bisa dipalsukan klien). Tidak ada kunci privat di repo/chat.
- **Syarat sebelum dibuat: cek legal/kebijakan** (pembayaran token untuk keuntungan dalam game, hadiah VOS) — ini sama dengan pemeriksaan yang sudah tertunda untuk Fase 8. Jangan dikerjakan sebelum ada keputusan.
- Pertimbangan ekonomi: 10.000 VOS terhadap harga token perlu ditinjau (bisa jadi terlalu murah/mahal); simpan nilai di konfigurasi server agar mudah diubah.

## Urutan yang disarankan
1. Paket A (range + lingkaran + spek) — kecil, langsung terasa.
2. Paket B tahap (1): Penombak Api + splash + animasi api.
3. Paket C tahap 1: TH 1–10 dengan rumus dan waktu 1 hari+.
4. Paket B tahap (2): pertahanan berserangan area.
5. Paket C lanjutan (11–100).
6. Fase 8 (Musim & VOS) + Paket D, **setelah** cek legal.
7. Fase 9 (poles & rilis).

## KEPUTUSAN PEMILIK (5 Des 2026, 18:03)
1. **Serangan area (Penombak Api): untuk keduanya** — pasukan penyerang DAN bangunan pertahanan memiliki serangan area dengan animasi api.
2. **Biaya percepat upgrade VOS (bertingkat):** percepat ke-1 = **1.000 VOS**, ke-2 = **5.000 VOS**, ke-3 = **10.000 VOS**; maksimal 3 kali (periode hitung masih perlu ditegaskan: per upgrade / per hari / total). Tetap menunggu cek legal.
3. **Waktu upgrade TH:** TH2–TH10 naik, **waktu upgrade 24 jam**; **TH10 ke atas = 5 hari**. Tampilan: tiap level TH punya sedikit perbedaan visual + animasi berbeda (tanda sudah ter-upgrade); **TH20 ke atas tampilan Epic**.

## STATUS PAKET
- **Paket A (range): SELESAI build 20261205h** — lingkaran jangkauan, spek di panel, area ledakan jebakan per level.
- **Penyesuaian 20261205i:** jangkauan Menara diturunkan (9/9.5/10 → 5/5.5/6 petak) karena terlalu kuat di TH1–10; garis jangkauan = putih putus-putus tipis. Tambahan: daftar pemain + kunjungan basis (hanya lihat, serangan tetap acak lewat Cari lawan).
- **Paket B tahap 1: SELESAI build 20261205j** — Penombak Api 🔥 (Kamp Lv2, 2 slot, jangkauan 3, area api 1,6 petak = 50% ke bangunan sekitar, tertahan pagar) + animasi/suara api. Gudang diperkecil 3x3 → 2x2.
- **Paket C tahap 1: SELESAI build 20261205k** — Pondok Utama TH1–10 (generator di base-config.js), TH2–TH10 = 24 jam per naik, biaya ~1,9x, HP ~1,4x, gudang ~1,75x per level; batas jumlah bangunan sampai TH10; hiasan visual TH4–TH10 (obor menyala, panji, cincin batu, tulang, cincin emas, obor sudut, kristal berputar). Penebang Kayu diperkecil (1x1). Bangunan lain masih maks Lv3. TH11+ (5 hari) & tampilan Epic TH20+ belum.
- **Paket B tahap 2: SELESAI build 20261205l** — bangunan baru Menara Api 🔥 (2x2, Lv1–3, buka di TH3: 1 buah, TH5: 2, TH8: 3). Serangan api: kena target + 50% dps ke pasukan dalam radius area (1,0/1,1/1,2 petak), jangkauan 4/4,5/5 petak (lebih pendek dari Menara Pemanah). Animasi semburan + api di tanah, mangkuk api menyala.
- **Paket C tahap 2: SELESAI build 20261205m** — TH11–TH20: upgrade 5 hari per level, biaya ×1,3 / HP ×1,15 / gudang ×1,2 per level (lebih landai dari TH≤10). Batas jumlah bangunan naik sangat pelan (+1 per 5–10 level; pagar tetap 120) karena lahan 20×20 hampir penuh di TH10 (322 dari 400 petak; TH20 ±362). Detail visual baru tiap level TH11–19; **TH20 tampilan Epic** (halo emas, kolom api ungu-emas, cincin aura, obor api). MAX_ITEMS=220. Sisa: TH21–100 butuh lahan lebih luas (perubahan besar: grid/kamera/NPC) — perlu keputusan.
- **Lahan meluas, build 20261205n:** ukuran lahan mengikuti TH: TH1–9 = 20×20, TH10–19 = 22×22, TH20–39 = 24×24, TH40+ = 28×28 (`gridFor` di base-config.js). Server memvalidasi batas lewat level Pondok; simulasi perang memilih ukuran dari Pondok basis sasaran; klien membangun ulang tanah/pohon/cahaya & kamera saat ukuran berubah (juga saat melihat basis lawan yang ukurannya lain). Jumlah bangunan per TH belum dinaikkan untuk lahan baru (menunggu penyeimbangan ekonomi).
- **Catatan ekonomi (analisis 6 Des):** sumber daya terlalu longgar di awal (biaya kecil vs. produksi & rampasan NPC; waktu 24 jam yang jadi penghambat), dan terlalu seret di TH11+ (biaya ×1,3/level, tapi produksi berhenti di Lv3 dan buffer 1.800). Solusi diusulkan: level bangunan >3 dengan rate/buffer naik, biaya awal naik, rampasan NPC diturunkan. Belum diubah — menunggu persetujuan pemilik.
- **Build 20261205o — ekonomi, pencuri, halaman pasukan:**
  - Ekonomi: biaya level 1–3 semua bangunan ×2,5, Pondok TH2–10 mulai 2.500 kayu (×1,6/level); bangunan boleh naik Lv10 (pengumpul/gudang/kamp Lv15) dengan rumus (biaya ×1,45, HP ×1,2, produksi ×1,12 per level; Menara/Menara Api dps ×1,06); rampasan NPC −40%; batas jumlah bangunan naik untuk lahan baru (TH20 ±423 dari 576 petak). Tampilan model bangunan Lv4+ masih sama dengan Lv3. PERLU diuji main sungguhan lalu disetel ulang.
  - Pencuri: 🐗 Daging, 🦫 Kayu, 🦡 Batu (Kamp Lv2, 1 ruang). Tidak merusak bangunan; menyelinap ke pengumpul sejenis (cadangan Gudang → apa saja), ambil 120/120/60, lalu kabur lewat tepi lahan; mati di jalan = curian hilang; total curian maks 60% simpanan sasaran; melompati pagar. Frame `alive=2` = kabur.
  - Halaman pilih pasukan: tombol 🪖 membuka halaman penuh (jumlah dibawa per jenis, statistik, cara menyerang); panel latihan lewat tombol "Latih pasukan". Server menerima `use` (subset pasukan) pada attack/attackP; tanpa `use` = semua pasukan.
- **Build 20261205p:** halaman pilih pasukan dibuat minimalis & bisa digulir (daftar vertikal + panel info cara menyerang di kanan); tombol "① Pilih pasukan perang · n" dan "② Serang Base" kini di sisi kiri layar (di bawah baris bahan).
- **Build 20261205q:** saat panel (Serang Base/Pasukan/Suku/Pemain) terbuka, bar bangunan bawah & petunjuk disembunyikan (layar HP landscape sempit); geser-gulir cadangan lewat sentuhan (`dragScroll`) untuk WebView mini app World yang tidak menggulir sendiri.
- **Build 20261205r:** Serang Base = halaman penuh (teks tidak terpotong, daftar NPC 2 kolom, bisa digulir). Pelindung tombol Kembali HP (`backguard.js`): usapan/kembali pertama = peringatan, kembali kedua dalam 2,5 dtk = keluar; bila panel/halaman terbuka, Kembali menutupnya dulu; di basis tanpa panel = kembali ke menu; saat perang berjalan diabaikan.
- **Build 20261205s (perbaikan):** semua tombol di panel/halaman tidak bisa diketuk karena kelas CSS `panel` yang saya tambahkan ke #basePage bentrok dengan `.panel` lama (pointer-events:none). Diganti `pnOpen`. Diverifikasi dengan Chromium + sentuhan (Playwright, tanpa 3D). PELAJARAN: nama kelas baru jangan umum (`panel`); uji UI dengan browser sungguhan, bukan hanya stub.
- **Build 20261205t — gambar karakter:** kartu/halaman pasukan memakai `img/troops/<id>.png` bila ada (id: raptor, hunter, flame, trike, rex, thiefm, thiefw, thiefs); bila file tidak ada otomatis memakai gambar bawaan. Disarankan PNG transparan persegi 256–512 px.
- **Build 20261205u:** bangunan Lv4+ (selain pagar, jebakan, Pondok) diberi panji tingkat di sudut depan: perunggu Lv4–6, perak 7–9, emas 10–12, ungu 13–15; bintik di puncak tiang = urutan dalam tingkat. Belum diuji di perangkat (Three.js tidak termuat di lingkungan uji).
- Daftar pekerjaan tersisa: penyetelan ekonomi setelah uji main; NPC pakai Menara Api/pencuri; TH21–100; Paket D & Fase 8 (tunggu cek legal); Fase 9 poles & rilis; musik war putus-putus (perlu info perangkat).
- **Build 20261205v — gambar menu pilih mode:** opsional `img/menu/survival.(webp|png|jpg)`, `img/menu/base.*` (kartu, saran 1200×600) dan `img/menu/bg.*` (latar, saran 1920×1080); bila tak ada, tampilan bawaan.
- **Build 20261205w:** ikon pasukan di UI (daftar latih, antrean, minta pasukan Suku, ringkasan kekalahan perang, panel info pilih pasukan) memakai gambar `img/troops/<id>.png` bila ada, emoji bila tidak. Ikon bangunan/bahan masih emoji (belum ada folder gambar; bisa ditambah `img/ui/`).
- **Build 20261205x/y:** tembakan menara memakai posisi musuh saat ditembak (bukan posisi lama); pemulihan audio WebView; kualitas grafis adaptif saat war (FPS<40 → piksel 1x & tanpa bayangan; lalu efek dikurangi) karena musik kresek di mini app World = beban CPU, bukan audio tertidur. Ikon bangunan `img/ui/b_<id>.png` & sumber daya `img/ui/r_<id>.png` (emoji bila tidak ada).
- **Build 20261206b/c:** NPC n3/n4/n5 punya Menara Api; ikon bar bangunan dari img/ui/b_*.png; petunjuk bar mengikuti tinggi bar. **Pondok Utama TH21–30** (biaya x1.18/level, kapasitas x1.2 sehingga selalu cukup; 5 hari/level; hiasan Legendary TH22/24/26/28/30). Berikutnya TH31–40 (lahan 28x28 di TH40).
- **Build 20261206d:** Pondok Utama TH31–40 (biaya x1.15, nyawa x1.08, kap x1.2; hiasan Mythic TH32/34/36/38/40). Lahan 28x28 mulai TH40. Berikutnya TH41–100 hanya bila pace sudah terbukti.
- **Build 20261206e:** (1) ekonomi: laju produksi pengumpul diturunkan ~73% (Lv1 daging/kayu 80/jam, batu 32/jam; buffer tetap; tetap maks 8 jam menumpuk) karena gudang penuh dalam sehari. (2) Halaman **Riwayat war** (serangan saya + basis saya diserang, termasuk curian pencuri & pasukan hilang; 20 entri) dan **Top Pemain** (skor = TH x100 + total level bangunan; serang basis mana pun lewat `/api/base/scout` dengan `tk`, tanpa batas selisih level, tetap hormati perisai 8 jam & jeda 6 jam; endpoint `/api/base/top`). (3) Nama pemain: kolom di layar Pilih Mode (sinkron dengan kolom di Pilih Dino), satu profil untuk dua mode; Base mengirim nama ke server saat dibuka.
- **Build 20261206f:** kolom nama di Pilih Mode hanya kolom kosong (placeholder "Nama pemain"), wajib diisi (min. 2 huruf, lolos filter) sebelum masuk Survival/Base; logo Vosil di Pilih Mode dihapus (latar sudah ada logo). Tombol ⚔ di Top Pemain selalu bisa diketuk & menampilkan alasan di dalam halaman (tanpa pasukan, berperisai + sisa waktu, jeda 6 jam, offline, jarahan nyaris kosong); `/api/base/top` kini mengirim `shT`/`cdT`.
- **Build 20261206h:** jumlah tukang bertambah menurut Pondok (TH1-2: 2, TH3-4: 3, TH5-7: 4, TH8-11: 5, TH12-15: 6, TH16-19: 7, TH20-29: 8, TH30+: 9) agar sumber daya tidak menumpuk; pencuri ~50% lebih murah & lebih cepat dilatih. Data main pemilik: sumber daya penuh sehari bila pagar tidak di-upgrade, hanya 2 tukang jadi bottleneck. **Usulan VOS dari Base belum dikerjakan** (butuh keputusan + cek legal; lihat jawaban).
- **Build 20261208a — Poin Base (keputusan pemilik: Base ikut menghasilkan poin yang digabung ke poin Survival untuk penukaran VOS; desain A):** poin dihitung SERVER di basis (`b.bp`): bangunan selesai (+Lv; bukan pagar/jebakan), Pondok (+10 x Lv), bintang perang NPC (+2/bintang) & pemain (+6/bintang); maks 300 poin Base/hari (`BASE_PTS` di base-config.js). Klaim lewat `POST /api/base/points` (perlu login dompet) -> masuk `credits`/`accounts.points` yang sama, tunduk pada jatah waktu main & batas harian bersama (1000 poin/hari, dinamis). Detak waktu main Base dikirim tiap menit hanya bila ada aktivitas 2 menit terakhir. Saklar darurat: variabel Cloudflare `BASE_POINTS=0`. **Catatan: cek legal/kebijakan hadiah VOS tetap belum dilakukan; saklar ini untuk mematikan cepat bila perlu.** Belum: hadiah mingguan Top Pemain.
- **Build 20261208b:** Panduan: ikon bangunan dari img/ui/b_*.png (emoji bila tidak ada), logo kembali 📖. **Hadiah mingguan Top Pemain (otomatis):** peringkat = poin Base yang dikumpulkan pekan itu (`b.bw`, pekan lalu di `b.bwp`; pekan mulai Senin 30 Nov 2026 UTC). Saat ada yang membuka Top/klaim setelah pekan berganti, server menyelesaikan pekan lalu SEKALI (tabel `base_weeks`): juara 1/2/3 = 500/300/200 poin (env `BASE_WEEK_PRIZES`, daftar dipisah koma, maks 10) masuk ke akun dompet lewat `credits` (req_id `bw:<pekan>:<rank>` unik -> tak bisa dobel), syarat: dompet tertaut (`base_links`, terisi otomatis saat Base dibuka & login dompet) & min. 20 poin pekan itu, akun tidak diblokir. Hadiah ini di luar batas harian 1000 (hadiah peringkat). Mati bersama saklar `BASE_POINTS=0`.
- **Build 20261208c (Fase 9):** Panduan diperbarui (tukang bertambah, pencuri, tombol kiri, poin Base & hadiah mingguan, ikon troops dari lib); cache 30 dtk untuk /api/base/top (hemat CPU paket gratis); RILIS-CHECKLIST.md (file aman dihapus, variabel, uji manual, pantauan, rollback). Fase 9 selesai kecuali uji manual di perangkat.
- (lama) Paket B tahap 2 (pertahanan berserangan area), C, D: menunggu giliran (lihat urutan di atas).

## Pertanyaan terbuka
- Batas 3× percepat VOS: dihitung per upgrade yang sedang berjalan, per hari, atau total?

## Terjadi/terbuka lainnya
- Musik war kadang berhenti di fase memilih posisi serang: penyebab belum pasti, sudah ditambah penjaga (resume otomatis bila audio terputus/berhenti). Perlu info perangkat/peramban dan kapan terjadinya bila masih berulang.
- Gambar karakter asli di kartu pasukan (saat ini gambar wajah sederhana lewat kode).

## Perbaikan 2026-12-09
- Frame pertempuran: error di btUpdate kini ditampilkan di layar (pesan + file/baris); setelah 30 error beruntun, pertempuran otomatis diselesaikan dengan hasil simulasi.
- Chip ⭐: klien tidak lagi menghitung poin sendiri (setAward(false)); hanya server yang menghitung, sehingga angka tidak berubah-ubah.
- 2026-12-09b: bug serangan ke-2 macet: `S.q` dipakai ganda (antrean aksi & level kualitas) -> setelah penurun kualitas otomatis, antrean jadi string dan dispatch gagal. Level kualitas dipindah ke `S.ql`.
- 2026-12-09c: rebuild() dilewati bila bangunan/pasukan tak berubah (hemat CPU, memori); geometri/material efek perang dibuang setelah perang; anak panah menara hanya digambar ke musuh yang tampak hidup & dalam jangkauan; HP pencuri 40 -> 150.
- Usulan (belum dikerjakan): level pasukan mengikuti level Kamp (+HP/serangan per level) agar tidak rapuh melawan TH tinggi.
- 2026-12-09d: musik perang: file diganti (48 kHz, -6 dB agar tidak menekan kompresor/limiter master -> kresek); AudioContext latencyHint 'playback'.
- 2026-12-09e: suara panah diredam (maks 2 serentak, makin banyak pemanah makin samar); pasukan gugur memakai hunter_die.ogg (fallback sintesis).
- 2026-12-10a: file suara Base buatan pengguna: bv_<siapa>_<kejadian>.ogg (lihat daftar di balasan); fallback sintesis.
- 2026-12-10b: bv_rex/raptor/fire attack diputar sesekali (jeda 2-3 dtk); suara pasukan dikecilkan di bawah musik perang.
- 2026-12-10c: bv_thief_attack satu suara saja (jeda ~4 dtk, tidak menumpuk walau banyak pencuri).
- 2026-12-11a: Pengumpul Daging & Tambang Batu 1x1; batas bangunan diperlambat (fokus naik level); menara maks 4 sampai TH9 (TH5=4); membeli bangunan tambahan (pengumpul/menara) = 3 bahan, sangat mahal, naik tiap tambahan (buyCost, item.pc untuk refund).
- Pertempuran: pagar memblokir semua pasukan (jalur Dijkstra); pasukan merobohkan satu pagar bersama lalu lewat; pencuri tak bisa menembus pagar & menunggu di barisan pemburu; maks 3 menit; tombol Lewati dihapus.
- 2026-12-11b: jalan terbuka selalu dipakai (tidak memakan pagar lagi); pemburu & penombak api selalu di belakang pembuka jalan (raptor/trike/rex), jalan biasa bila tidak ada pembuka jalan.
- 2026-12-11c: perbaikan pasukan macet di depan pagar (jalur tertutup salah menganggap pagar sebagai jalan); penembak mengikuti pembuka jalan terdekat & sasarannya; import map agar modul bersarang (config/logic/battle) memakai versi yang sama di WebView (World app) -> ukuran bangunan 1x1 konsisten; mode cepat: pilih bangunan lalu ketuk petak tujuan.

## 2026-12-12a — Persediaan, Advance, mode cepat "Selesai"
- Hapus = simpan ke persediaan (level tetap, pasang ulang gratis; tetap dihitung ke batas & harga beli).
- Mode cepat punya tombol "✔ Selesai"; model asli disembunyikan saat dipindah.
- Halaman Advance: 3 susunan; 1 aktif, sisanya tersembunyi (atur bebas, aktifkan dengan tukar, cooldown 30 mnt).
- Loader modul World app: no-cache + import map. server/app.js: body limit aksi base 16000.

## 2026-12-12b — Advance: kartu mini-map + "Copot semua"
- 3 susunan tampil sebagai kartu mini-map; ketuk kartu = masuk mengatur susunan itu (aktif = kembali ke base). Tombol "Aktifkan" di kartu.
- Mode atur: pindah/putar/copot/pasang ulang dari bar bawah; "Copot semua" mengembalikan semua bangunan ke menu (balai tetap). Tersimpan sebagai null di susunan; saat diaktifkan yang belum dipasang ditempatkan otomatis.
- server/app.js tidak berubah; base-logic.js (laySave null) wajib ikut diganti.

## 2026-12-13a — Animasi runtuh bangunan (war)
- Runtuh: bangunan bergetar lalu amblas (0,45 dtk), debu memudar, puing terlempar (gravitasi), cincin kejut, asap lama untuk bangunan besar, lalu tumpukan puing permanen (satu InstancedMesh, 1 draw call, maks 360 puing).
- Hemat: batas efek 80 (36 di kualitas rendah), puing & debu dikurangi di kualitas rendah, semua material klon dibuang saat selesai; dibungkus try/catch agar tak mengganggu war.

## 2026-12-13b — Ledakan saat bangunan hancur
- Bola api (aditif) + inti terang membesar cepat lalu padam, percikan bara melesat (gravitasi). Pagar: ledakan kecil; bangunan besar: lebih banyak bara. Kualitas rendah: tanpa inti, bara sedikit. Batas efek 100 (40 rendah).

## 2026-12-13c — Peringkat bergaya podium
- Top Pemain & peringkat mingguan: podium 3 teratas (juara 1 di tengah, lebih tinggi, medali), daftar bulat mulai peringkat 4 (nomor, avatar inisial berwarna, nama, ⭐ skor dipisah spasi ribuan, tombol Serang). Baris sendiri disorot emas.

## 2026-12-14a — Profil pemain (foto + bio)
- Tabel baru `profiles` (dibuat otomatis oleh SCHEMA). Endpoint: GET/POST /api/base/profile, GET /api/base/photo?tk=&v= (foto JPEG 160x160 ≤20 KB, cache 1 hari per versi), admin POST /api/admin/profile-clear {tk} untuk moderasi.
- Ketuk avatar di peringkat -> profil pemain; tombol "👤 Profil" -> profil sendiri (ganti/hapus foto dari HP, bio maks 120 huruf). did tidak pernah dikirim ke pemain lain (hanya tk hash).
- Moderasi foto: BELUM ada pemeriksaan otomatis isi gambar; pantau lewat admin. Pertimbangkan tombol Lapor sebelum rilis publik.

## 2026-12-14b — Raungan saat bangunan hancur + perbaikan foto Top
- Efek runtuh ditambah gelombang cincin biru-putih (gaya skill Raungan Vosil, 2 lapis) + garis angin radial yang menghempas debu keluar. Pagar: gelombang kecil tanpa angin.
- Perbaikan: foto di peringkat tidak muncul saat pertama dibuka karena img loading=lazy yang belum masuk DOM tidak pernah dimuat. Atribut dihapus.

## 2026-12-15a — Survival: NPC solo = gaya NPC arena; poin arena = rumus solo
- survival.js (solo): wander berjalan-merumput-berjalan; saat mengejar: maju → serang → mundur selangkah → mengitari → maju (sama seperti `duel` NPC server). Mekanik serang (windup/strike) tetap.
- Poin arena = rumus solo: koin (pickup, zona, kupu-kupu, combo, lucky kill) kini masuk di arena; bunuh NPC arena memberi koin = reward solo x KILL_REWARD_MUL + trofi (ARENA_KILL di survival.js). Ditukar jadi poin lewat Tas seperti solo. Batas harian server (EARN_CAP_DAY) tetap berlaku. Kill-switch tak berubah.
- arena-client.js: pesan kill membawa `ch` (jenis NPC) untuk hadiah.

## 2026-12-15b — Satu mesin untuk semua mode Survival
- Logika arena dipindah ke folder utama: `arena-core.js` (ArenaCore, dulu di server/arena-room.js) dan `terrain.js`. server/arena-room.js & server/terrain.js kini hanya meneruskan (`export * from '../...'`) + pembungkus Durable Object. Server online dan mode offline memakai KODE YANG SAMA.
- Mode offline/solo = `Arena.joinLocal()` (arena-client.js): ArenaCore dijalankan di HP lewat WebSocket tiruan -> NPC natural, skill ulti, kawanan penyerbu, toko, level, poin sama persis dengan online. `startSolo()` di survival.js; gagal memuat -> mesin solo lama sebagai cadangan.
- Koin tumpah saat diserang kini juga di arena (pvpHurt memanggil spillCoins).
- Perbaikan: ikon karakter kecil di daftar kiri layar pilih karakter baru muncul setelah ketuk hero (cek `style.display` salah, seharusnya class `on`).

## 2026-12-16a — Semua pasukan war terlihat
- Penyebab: tiap pasukan memang punya model sendiri, tetapi mereka berjalan di jalur yang sama sehingga bertumpuk (jarak antar T-Rex ~0,01 petak) dan tampak satu.
- Perbaikan hanya TAMPILAN (base.js): pemisah visual per frame — pasukan yang menumpuk saling menggeser (maks 1,5 petak, kembali pelan ke posisi simulasi). Hasil perang tidak berubah; server tidak terlibat.

## 2026-12-17a — Tempat mengelilingi bangunan + pasukan berbaris di pagar
- battle.js (dipakai server & klien): penyerang jarak dekat punya BOBOT tempat (raptor 1, trike 1,5, rex 2); tiap bangunan muat `4*ukuran+2` bobot (bangunan 1 kotak = 6). Yang kelebihan memilih bangunan terdekat lain yang masih longgar; penembak/penombak api mengikuti pembuka jalan. Bila semua penuh -> terdekat (tetap menyerang). Hasil uji: rata-rata durasi & % hancur setara (55,2 vs 56,1 dtk; 69% vs 71%).
- base.js: pemisah visual tidak lagi menembus pagar (offset dipotong bila menimpa sel pagar) sehingga pasukan berbaris di sisinya; pasukan yang sedang menyerang dibatasi offset 0,6 agar menempel di bangunan.
- Catatan: server/app.js memakai ../battle.js -> hasil war server ikut aturan baru setelah deploy.

## 2026-12-18a — Gerak pasukan halus & mengantri
- battle.js: pasukan punya badan (radius rex 0,7 / trike 0,55 / raptor 0,36 / pemburu & api 0,28); yang tak muat saling dorong halus (tidak bertumpuk) dan mengantri; yang sedang menyerang bertahan. Kecepatan dihaluskan (anti gedek), histeresis pemburu/penembak api, jarak tipis dari pagar.
- base.js: pemisah visual dihapus; posisi tampilan diikuti dengan penghalus (low-pass) dan arah hadap mengikuti arah jalan.
- Catatan: hasil war rata-rata ~10% lebih lama (antrean); server ikut aturan baru lewat ../battle.js.

## 2026-12-19a — Pembuka jalan melindungi penembak, jebol pagar langsung, level pasukan
- battle.js: pemburu/penembak api tidak boleh lebih depan dari pembuka jalan (mundur bila terlalu maju, termasuk saat menyerang menara); jalur memakai biaya termurah: celah dekat dipakai, pagar rapat di sisi masuk langsung dijebol (satu titik masuk per rombongan titik serang) tanpa memutar jauh. Pasukan dengan level (opts.tl) memakai HP & serangan x(1+0,12*(lv-1)).
- base-config.js: TROOP_MAXLV 10, troopLv/troopMul/troopUpCost. base-logic.js: aksi `tup`, `b.tl` (dinormalkan), serangan NPC/PvP server memakai level. Kamp hanya menambah SLOT pasukan (syarat level Kamp untuk membuka jenis pasukan tetap).
- base.js + survival.html + lang.js: halaman "Level Pasukan" (tombol ⬆ Level di panel Pasukan), pasukan ber-level tampil dengan warna sedikit berbeda (Lv2-3 cyan, 4-5 ungu, 6-7 emas, 8-9 merah, 10 kuning pucat).

## 2026-12-20a — Perbaikan: pasukan tidak menggigit pagar bila ada celah
- battle.js (stepTo): memasuki sel pagar kini dihitung mahal saat memilih langkah (sebelumnya terlihat murah sehingga pagar digigit walau ada celah). Hasil: sisi dengan celah lewat celah; sisi tertutup menjebol satu pagar saja lalu masuk; satu titik jebol per rombongan (hanya bila terjangkau), jalur dihitung ulang seketika begitu pagar roboh.

## 2026-12-21a — Antre rapi tanpa gedek
- battle.js: gerak pasukan memakai penghindaran (bergeser menyamping / berhenti bila akan menabrak, bukan saling dorong yang membuat getar); kecepatan dihaluskan dengan inersia; sasaran dipertahankan sampai hancur; pasukan yang tak kebagian tempat di bangunan diam menunggu antrean dekat bangunan; pengawal penembak dipertahankan (tidak berpindah-pindah). Tempat per bangunan 5*ukuran+3.

## 2026-12-22a — Slot 4 T-Rex, penembak dibagi, pasukan menyatu
- battle.js: tiap bangunan muat 4 T-Rex (8 bobot; Town Hall lebih besar); penembak (pemburu/api) dibagi ke bangunan yang sedang dikeroyok pembuka jalan (minimal 2 per bangunan bila cukup) dan tetap menembak dari jarak; bug "mundur terus walau sudah dalam jangkauan" diperbaiki. Pembuka jalan sejenis yang berdesakan/menunggu >0,5 dtk MENYATU (maks ×4): HP +15%, serangan +5%, badan membesar; kerugian dihitung per badan asal. Frame unit kini memuat jumlah (idx 8) dan HP maks (idx 9).
- base.js: pasukan menyatu tampil lebih besar dengan label emas ×N, efek debu+ledakan kecil saat menyatu, HP bar memakai HP maks baru.

## 2026-12-23a — Badan tidak menembus bangunan, antre lebih lancar
- battle.js: semua bangunan (selain pagar & jebakan) kini PADAT: badan pasukan tidak bisa menembusnya (jarak aman 0,2; hanya sasaran yang didekati sampai jarak serang, memperhitungkan ukuran badan). Jalur (Dijkstra) memutar bangunan lain; bila benar-benar tertutup, bangunan penghalang dijebol seperti pagar. Pasukan yang terhalang lama di bangunan penuh pindah ke bangunan lain yang masih ada tempat; yang terjepit di belakang penyerang sejenis menyatu dengannya (induk = yang sudah menyerang).

## 2026-12-24a — Anti macet (tanpa penyatuan pasukan)
- battle.js: ide "penyatuan/mutasi" dihapus. Penyebab macet ditemukan: penembak (api/pemburu) yang menunggu menutup mulut celah sehingga pembuka jalan tak bisa lewat (saling menunggu). Solusi: prioritas lewat (T-Rex > Trike > Raptor > penembak); yang lebih kecil/menunggu memberi jalan (bergeser menjauh), penembak tidak saling menghalangi, pasukan jarak dekat tetap mengantri di belakang penyerang. Penjaga macet: bila 3 dtk tak berpindah & tak menyerang -> menyamping / pindah bangunan. Penembak yang terhalang menembak bangunan apa pun dalam jangkauan. Jarak aman ke bangunan bertingkat (tidak pernah mendekat lagi bila sudah terlalu dekat).
- Uji: 720+600 simulasi (semua basis NPC x 6 pasukan x banyak titik serang) tidak ada pasukan yang diam >30 dtk (sebelumnya 17 dari 300).
- Catatan CPU: simulasi server ±10 ms (hangat) / ±40 ms (dingin) per serangan NPC, lebih berat dari mesin lama (±2,6 / 10 ms).
