// Vosil Base - Base of Clans: tabel angka (Fase 0). Satu-satunya sumber angka; klien & server membaca dari sini.
// Semua waktu dalam detik, produksi per jam. Level 1-3 dulu; tambah level cukup menambah baris. Ubah angka di sini saja untuk keseimbangan.
export const RES = ['meat', 'wood', 'stone'];                    // Daging, Kayu, Batu
export const START_RES = { meat: 500, wood: 500, stone: 0 };
export const GRID = { w: 20, h: 20 };                            // ukuran tanah basis AKTIF (petak); dipakai tampilan & pertempuran, diatur lewat useGrid()
// lahan membesar mengikuti level Pondok Utama: TH1-9 = 20x20, TH10-19 = 22, TH20-39 = 24, TH40+ = 28
export const gridFor = (hl) => (hl >= 40 ? 28 : hl >= 20 ? 24 : hl >= 10 ? 22 : 20);
export const useGrid = (n) => { GRID.w = GRID.h = n; return n; };
// Poin Base (digabung ke poin Survival untuk penukaran VOS): maksimal yang boleh DIKUMPULKAN dari Base per hari (UTC). Poin dari: bangunan selesai (bukan pagar/jebakan), bintang perang.
export const BASE_PTS = { weekStart: Date.UTC(2026, 10, 30), weekMin: 20, day: 300, build: 1, hall: 10, starNpc: 2, starPlayer: 6 };
export const BUILDERS = 2;                                       // tukang awal (TH1-2); bertambah menurut level Pondok lewat builderCount()
export const builderCount = (hLv) => (hLv >= 30 ? 9 : hLv >= 20 ? 8 : hLv >= 16 ? 7 : hLv >= 12 ? 6 : hLv >= 8 ? 5 : hLv >= 5 ? 4 : hLv >= 3 ? 3 : BUILDERS);                                       // jumlah tukang: maksimal 2 bangunan dibangun / di-upgrade bersamaan
export const OFFLINE_CAP_H = 8;                                  // produksi menumpuk maksimal 8 jam (setelah itu berhenti sampai diklaim)

// jumlah maksimal tiap bangunan menurut level Pondok Utama (TH 1..10)
export const HALL_MAX = 40;
const ext = (a, step, every) => { const o = a.slice(); for (let l = a.length; l < HALL_MAX; l++) o.push(a[a.length - 1] + Math.round(((l - a.length + 1) / every)) * step); return o; };   // TH11..20: naik pelan
export const LIMITS = {
  hall: ext([1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 0, 1),
  meat: ext([2, 2, 3, 3, 3, 4, 4, 4, 5, 5], 1, 6), wood: ext([2, 2, 3, 3, 3, 4, 4, 4, 5, 5], 1, 6), stone: ext([0, 1, 2, 2, 3, 3, 3, 4, 4, 4], 1, 6),
  store: ext([1, 2, 2, 3, 3, 3, 4, 4, 4, 5], 1, 8), fire: ext([0, 0, 1, 1, 1, 2, 2, 2, 2, 3], 1, 8), tower: ext([1, 2, 3, 3, 4, 4, 4, 4, 4, 5], 1, 8), wall: ext([10, 25, 50, 60, 70, 80, 90, 100, 110, 120], 3, 1), camp: ext([1, 1, 2, 2, 3, 3, 4, 4, 5, 5], 1, 6), trap: ext([0, 2, 4, 5, 6, 7, 8, 9, 10, 10], 1, 6),
};

// cost = bahan untuk naik KE level itu, time = detik pembangunan/upgrade, hp = nyawa bangunan.
// Level 1 = membangun baru. need = level Pondok Utama minimum.
// Pondok Utama (TH) 1..40: naik ke TH2..TH10 = 24 jam, TH11..TH20 = 5 hari tiap level. Biaya naik ~1.9x, nyawa ~1.4x, gudang ~1.75x per level.
function hallLevels() {
  const r5 = (v) => Math.round(v / 50) * 50, o = [{ cost: {}, time: 0, hp: 800, need: 1, cap: 1000 }, { cost: { wood: 2500, stone: 1250 }, time: 86400, hp: 1400, need: 1, cap: 2500 }, { cost: { wood: 4000, stone: 2000 }, time: 86400, hp: 2200, need: 2, cap: 6000 }];
  for (let l = 4; l <= 10; l++) { const k = l - 3; o.push({ cost: { wood: r5(4000 * Math.pow(1.6, k)), stone: r5(2000 * Math.pow(1.6, k)) }, time: 86400, hp: Math.round(2200 * Math.pow(1.4, k) / 10) * 10, need: l - 1, cap: r5(6000 * Math.pow(1.75, k)) }); }
  const t10 = o[9]; for (let l = 11; l <= Math.min(20, HALL_MAX); l++) { const k = l - 10;    // TH11+: 5 hari per naik; pertumbuhan lebih landai
    o.push({ cost: { wood: r5(t10.cost.wood * Math.pow(1.3, k)), stone: r5(t10.cost.stone * Math.pow(1.3, k)) }, time: 432000, hp: Math.round(t10.hp * Math.pow(1.15, k) / 10) * 10, need: l - 1, cap: r5(t10.cap * Math.pow(1.2, k)) }); }
  const t20 = o[19]; for (let l = 21; l <= Math.min(30, HALL_MAX); l++) { const k = l - 20;    // TH21+: biaya x1.18 per level (selalu < kapasitas yang tumbuh x1.2), nyawa x1.1
    o.push({ cost: { wood: r5(t20.cost.wood * Math.pow(1.18, k)), stone: r5(t20.cost.stone * Math.pow(1.18, k)) }, time: 432000, hp: Math.round(t20.hp * Math.pow(1.1, k) / 10) * 10, need: l - 1, cap: r5(t20.cap * Math.pow(1.2, k)) }); }
  const t30 = o[29]; for (let l = 31; l <= HALL_MAX; l++) { const k = l - 30;    // TH31+: biaya x1.15, nyawa x1.08, kapasitas x1.2
    o.push({ cost: { wood: r5(t30.cost.wood * Math.pow(1.15, k)), stone: r5(t30.cost.stone * Math.pow(1.15, k)) }, time: 432000, hp: Math.round(t30.hp * Math.pow(1.08, k) / 10) * 10, need: l - 1, cap: r5(t30.cap * Math.pow(1.2, k)) }); }
  return o;
}
export const BUILDINGS = {
  hall: { name: 'Pondok Utama', size: 4, kind: 'core', lv: hallLevels() },
  meat: { name: 'Pengumpul Daging', size: 1, kind: 'prod', res: 'meat', lv: [
    { cost: { wood: 80 }, time: 20, hp: 200, need: 1, rate: 80, buf: 800 },
    { cost: { wood: 250 }, time: 300, hp: 280, need: 1, rate: 120, buf: 1200 },
    { cost: { wood: 700, stone: 150 }, time: 1800, hp: 380, need: 2, rate: 175, buf: 1800 },
  ] },
  wood: { name: 'Penebang Kayu', size: 1, kind: 'prod', res: 'wood', lv: [
    { cost: { meat: 80 }, time: 20, hp: 200, need: 1, rate: 80, buf: 800 },
    { cost: { meat: 250 }, time: 300, hp: 280, need: 1, rate: 120, buf: 1200 },
    { cost: { meat: 700, stone: 150 }, time: 1800, hp: 380, need: 2, rate: 175, buf: 1800 },
  ] },
  stone: { name: 'Tambang Batu', size: 1, kind: 'prod', res: 'stone', lv: [
    { cost: { wood: 300, meat: 200 }, time: 900, hp: 260, need: 2, rate: 32, buf: 400 },
    { cost: { wood: 700, meat: 500 }, time: 3600, hp: 360, need: 2, rate: 54, buf: 700 },
    { cost: { wood: 1500, meat: 1100 }, time: 10800, hp: 480, need: 3, rate: 81, buf: 1000 },
  ] },
  store: { name: 'Gudang', size: 2, kind: 'store', lv: [
    { cost: { wood: 150 }, time: 60, hp: 300, need: 1, cap: 1500 },
    { cost: { wood: 500, stone: 100 }, time: 900, hp: 450, need: 2, cap: 3000 },
    { cost: { wood: 1200, stone: 400 }, time: 5400, hp: 650, need: 3, cap: 6000 },
  ] },
  tower: { name: 'Menara Pemanah', size: 2, kind: 'def', lv: [
    { cost: { wood: 200, stone: 0 }, time: 120, hp: 400, need: 1, dps: 9, range: 5 },
    { cost: { wood: 500, stone: 150 }, time: 1200, hp: 600, need: 2, dps: 13, range: 5.5 },
    { cost: { wood: 1100, stone: 500 }, time: 7200, hp: 900, need: 3, dps: 18, range: 6 },
  ] },
  fire: { name: 'Menara Api', size: 2, kind: 'def', lv: [
    { cost: { wood: 700, stone: 350 }, time: 1800, hp: 450, need: 3, dps: 4, range: 4, splash: 1.0 },
    { cost: { wood: 1400, stone: 800 }, time: 7200, hp: 650, need: 4, dps: 5.5, range: 4.5, splash: 1.1 },
    { cost: { wood: 2600, stone: 1600 }, time: 14400, hp: 950, need: 5, dps: 7, range: 5, splash: 1.2 },
  ] },
  wall: { name: 'Pagar Kayu', size: 1, kind: 'def', lv: [
    { cost: { wood: 20 }, time: 0, hp: 120, need: 1 },
    { cost: { wood: 60, stone: 10 }, time: 30, hp: 260, need: 2 },
    { cost: { wood: 150, stone: 50 }, time: 120, hp: 520, need: 3 },
  ] },
  camp: { name: 'Kamp Latihan', size: 3, kind: 'army', lv: [
    { cost: { wood: 250, meat: 100 }, time: 120, hp: 350, need: 1, troops: 10 },
    { cost: { wood: 700, meat: 300, stone: 100 }, time: 1800, hp: 500, need: 2, troops: 20 },
    { cost: { wood: 1500, meat: 800, stone: 400 }, time: 9000, hp: 700, need: 3, troops: 30 },
  ] },
  trap: { name: 'Jebakan Gua', size: 1, kind: 'def', lv: [
    { cost: { wood: 100, stone: 40 }, time: 60, hp: 1, need: 2, dmg: 25, stun: 1.2, range: 1.0, area: 2.0 },
    { cost: { wood: 250, stone: 120 }, time: 600, hp: 1, need: 3, dmg: 40, stun: 1.6, range: 1.1, area: 2.3 },
    { cost: { wood: 500, stone: 300 }, time: 3600, hp: 1, need: 3, dmg: 60, stun: 2.0, range: 1.2, area: 2.6 },
  ] },
};

// ---- Penyeimbangan ekonomi (build 20261205o) ----
// a) biaya level 1-3 semua bangunan (selain Pondok) dinaikkan 2,5x; b) bangunan boleh naik sampai Lv10 (pengumpul, gudang, kamp sampai Lv15),
// level 4+ dibuat rumus: biaya x1,45 / HP x1,2 / produksi x1,12 per level; syarat Pondok = level bangunan.
const r5 = (v) => Math.round(v / 5) * 5, scaleCost = (c, m) => { const o = {}; for (const k in c) o[k] = r5(c[k] * m); return o; };
for (const t in BUILDINGS) if (t !== 'hall') BUILDINGS[t].lv.forEach((L) => { L.cost = scaleCost(L.cost, 2.5); });
const grow = (type, to, f) => { const lv = BUILDINGS[type].lv; for (let l = lv.length + 1; l <= to; l++) { const p = lv[lv.length - 1], n = { cost: scaleCost(p.cost, 1.45), time: Math.min(172800, Math.round(p.time * 1.4)), hp: Math.round(p.hp * 1.2), need: Math.max(l, p.need) }; Object.assign(n, f(p, l - 3)); lv.push(n); } };
['meat', 'wood', 'stone'].forEach((t) => grow(t, 15, (p) => ({ rate: Math.round(p.rate * 1.12), buf: Math.round(p.buf * 1.12 / 50) * 50 })));
grow('store', 15, (p) => ({ cap: Math.round(p.cap * 1.4 / 100) * 100 }));
grow('camp', 15, (p) => ({ troops: p.troops + 5 }));
grow('tower', 10, (p) => ({ dps: Math.round(p.dps * 1.06 * 10) / 10, range: Math.round((p.range + 0.15) * 100) / 100 }));
grow('fire', 10, (p) => ({ dps: Math.round(p.dps * 1.06 * 10) / 10, range: Math.round((p.range + 0.1) * 100) / 100, splash: Math.round((p.splash + 0.05) * 100) / 100 }));
grow('wall', 10, (p) => ({ hp: Math.round(p.hp * 1.1) }));
grow('trap', 10, (p) => ({ dmg: Math.round(p.dmg * 1.2), stun: Math.round((p.stun + 0.1) * 10) / 10, range: Math.round((p.range + 0.02) * 100) / 100, area: Math.round((p.area + 0.1) * 100) / 100 }));

// Harga MEMBELI bangunan baru (level 1). Beberapa pertama murah (agar pemain baru bisa mulai); selebihnya SANGAT MAHAL & memakai ketiga bahan, naik tiap tambahan.
// Cara utama berkembang = menaikkan level bangunan, bukan menambah jumlah. Dibatasi 60% kapasitas simpanan Pondok agar tetap mungkin dibeli.
export const PREMIUM = { meat: { free: 2, ref: 800 }, wood: { free: 2, ref: 800 }, stone: { free: 1, ref: 800 }, tower: { free: 1, ref: 1500 } };
export function buyCost(type, owned, hLv) {
  const L = BUILDINGS[type].lv[0], P = PREMIUM[type]; if (!P || owned < P.free) return L.cost;
  const cap = BUILDINGS.hall.lv[Math.min(Math.max(1, hLv), HALL_MAX) - 1].cap, v = Math.round(Math.min(P.ref * Math.pow(1.7, owned - P.free), cap * 0.6) / 5) * 5;
  return { meat: v, wood: v, stone: Math.round(v * 0.4 / 5) * 5 };
}
export const maxLevel = (type) => BUILDINGS[type].lv.length;
export const levelOf = (type, lv) => BUILDINGS[type].lv[lv - 1] || null;
export const limitFor = (type, hallLv) => (LIMITS[type] || [0])[Math.min(hallLv, HALL_MAX) - 1] || 0;
// kapasitas total simpanan per sumber daya: Pondok Utama + semua Gudang
export function storageCap(hallLv, storeLevels) { return levelOf('hall', hallLv).cap + storeLevels.reduce((a, l) => a + levelOf('store', l).cap, 0); }
// produksi yang menumpuk di satu pengumpul sejak diklaim terakhir (dihitung dengan jam SERVER), dibatasi buffer & OFFLINE_CAP_H
export function produced(type, lv, sinceMs) {
  const L = levelOf(type, lv); if (!L || !L.rate) return 0;
  const h = Math.min(OFFLINE_CAP_H, Math.max(0, sinceMs) / 3600000);
  return Math.min(L.buf, Math.floor(L.rate * h));
}
export const canAfford = (res, cost) => Object.keys(cost).every((k) => (res[k] || 0) >= cost[k]);

// Jembatan Survival -> Basis (Fase 3): hasil satu run Survival diubah jadi bahan Vosil Base. Dihitung SERVER dari ringkasan run (dibatasi agar tidak bisa dibesar-besarkan).
export const BRIDGE = {
  minSec: 30,                                   // run kurang dari 30 detik tidak dihitung
  meatPerKill: 20, meatCap: 300,                // predator dikalahkan -> Daging
  woodPerMin: 15, woodCap: 200,                 // lama bertahan hidup -> Kayu
  stonePerCoin: 0.25, stoneCap: 100,            // koin dikumpulkan -> Batu
  dayCap: { meat: 900, wood: 600, stone: 300 }, // batas bahan dari Survival per hari per perangkat
  maxKillsPerMin: 12, maxCoinsPerSec: 6,        // batas kewajaran data run
};
// hasil (kumulatif) satu run -> bahan. Naik terus mengikuti angka run (monoton), sehingga run yang dilanjutkan setelah bangkit tidak dihitung dua kali.
export function bridgeYield(run) {
  const n = (v, m) => Math.max(0, Math.min(m, Math.floor(Number(v)) || 0));
  const sec = n(run && run.sec, 7200); if (sec < BRIDGE.minSec) return { meat: 0, wood: 0, stone: 0 };
  const kills = Math.min(n(run.kills, 500), Math.ceil(sec / 60 * BRIDGE.maxKillsPerMin)), coins = Math.min(n(run.coins, 1e7), sec * BRIDGE.maxCoinsPerSec);
  return { meat: Math.min(BRIDGE.meatCap, kills * BRIDGE.meatPerKill), wood: Math.min(BRIDGE.woodCap, Math.floor(sec / 60 * BRIDGE.woodPerMin)), stone: Math.min(BRIDGE.stoneCap, Math.floor(coins * BRIDGE.stonePerCoin)) };
}

// Pasukan (Fase 4): dilatih di Kamp Latihan dari Daging/Kayu/Batu. space = ruang di kapasitas pasukan Kamp; camp = level Kamp minimum.
export const TROOPS = {
  raptor: { icon: '🦎', space: 1, cost: { meat: 25 }, time: 15, camp: 1, hp: 55, dmg: 10, range: 1 },
  hunter: { icon: '🏹', space: 1, cost: { meat: 20, wood: 15 }, time: 20, camp: 1, hp: 45, dmg: 9, range: 4 },
  flame:  { icon: '🔥', space: 2, cost: { meat: 70, wood: 45 }, time: 35, camp: 2, hp: 75, dmg: 11, range: 3, splash: 1.6 },
  trike:  { icon: '🦏', space: 3, cost: { meat: 90, wood: 30 }, time: 50, camp: 2, hp: 260, dmg: 18, range: 1 },
  rex:    { icon: '🦖', space: 6, cost: { meat: 220, wood: 60, stone: 60 }, time: 120, camp: 3, hp: 520, dmg: 48, range: 1 },
  // pencuri sumber daya: tidak menghancurkan bangunan; menyelinap ke pengumpul/gudang, mengambil bahan, lalu kabur lewat tepi lahan (mati di jalan = bahan hilang)
  thiefm: { icon: '🐗', space: 1, cost: { meat: 30, wood: 10 }, time: 15, camp: 2, hp: 150, dmg: 3, range: 1, steal: { res: 'meat', amt: 120 } },
  thiefw: { icon: '🦫', space: 1, cost: { meat: 25, wood: 15 }, time: 15, camp: 2, hp: 150, dmg: 3, range: 1, steal: { res: 'wood', amt: 120 } },
  thiefs: { icon: '🦡', space: 1, cost: { meat: 30, wood: 15, stone: 5 }, time: 18, camp: 2, hp: 150, dmg: 3, range: 1, steal: { res: 'stone', amt: 60 } },
};
// Level pasukan: dinaikkan di halaman khusus dengan bahan (tidak terkait level Kamp; Kamp hanya menambah SLOT pasukan). Lv 1..TROOP_MAXLV, tiap level +12% HP & serangan.
export const TROOP_MAXLV = 10, TROOP_LV_STEP = 0.12;
const TUP_BASE = { raptor: { meat: 120, wood: 40 }, hunter: { meat: 100, wood: 80 }, flame: { meat: 220, wood: 160, stone: 30 }, trike: { meat: 260, wood: 120, stone: 30 }, rex: { meat: 500, wood: 200, stone: 150 }, thiefm: { meat: 100, wood: 50 }, thiefw: { meat: 100, wood: 50 }, thiefs: { meat: 100, wood: 50, stone: 20 } };
export const troopLv = (tl, k) => { const v = Math.floor(tl && tl[k]); return v >= 1 ? Math.min(TROOP_MAXLV, v) : 1; };
export const troopMul = (lv) => 1 + TROOP_LV_STEP * (Math.max(1, Math.min(TROOP_MAXLV, lv | 0)) - 1);
export const troopUpCost = (k, lv) => { const o = {}, B = TUP_BASE[k]; if (!B || lv >= TROOP_MAXLV) return null; for (const r in B) o[r] = Math.round(B[r] * Math.pow(lv, 1.4) / 5) * 5; return o; };
export const TROOP_ORDER = ['raptor', 'hunter', 'flame', 'trike', 'rex', 'thiefm', 'thiefw', 'thiefs'];
export const MAX_TRAIN = 10;                                     // paling banyak dilatih sekali ketuk

// ---- Hewan peliharaan (pertahanan): karakter Vosil Survival yang dibeli dengan bahan dan menjaga basis. Menyerang pasukan penyerbu, tidak pernah hilang permanen (hanya tumbang selama satu pertempuran). Jumlah menurut level Pondok. ----
export const PETS = {
  velo:    { icon: '🦎', cost: { meat: 250, wood: 80 },               hall: 1, hp: 180, dmg: 14, range: 0, speed: 3.5, r: 0.3, splash: 0 },
  vosil:   { icon: '🦖', cost: { meat: 300, wood: 100 },              hall: 1, hp: 220, dmg: 15, range: 0, speed: 3.0, r: 0.35, splash: 0 },
  lion:    { icon: '🦁', cost: { meat: 400, wood: 150 },              hall: 2, hp: 260, dmg: 17, range: 0, speed: 3.4, r: 0.35, splash: 0 },
  hunter:  { icon: '🏹', cost: { meat: 350, wood: 250 },              hall: 2, hp: 140, dmg: 10, range: 4.5, speed: 2.6, r: 0.28, splash: 0 },
  carno:   { icon: '🐲', cost: { meat: 700, wood: 300, stone: 100 },  hall: 4, hp: 420, dmg: 24, range: 0, speed: 2.8, r: 0.5, splash: 0 },
  spino:   { icon: '🐊', cost: { meat: 900, wood: 400, stone: 200 },  hall: 6, hp: 600, dmg: 22, range: 0, speed: 2.6, r: 0.55, splash: 0 },
  mammoth: { icon: '🐘', cost: { meat: 1400, wood: 600, stone: 400 }, hall: 9, hp: 950, dmg: 16, range: 0, speed: 1.9, r: 0.65, splash: 1.4 },
};
export const PET_ORDER = ['velo', 'vosil', 'lion', 'hunter', 'carno', 'spino', 'mammoth'];
export const petSlots = (hl) => (hl >= 15 ? 4 : hl >= 9 ? 3 : hl >= 4 ? 2 : 1);
export const PET_REFUND = 0.5;
// tempat berjaga peliharaan: petak kosong terdekat dari Pondok (BFS), tersebar; deterministik agar server & klien sama
export function petSpots(items, n) {
  const hall = (items || []).find((i) => i.type === 'hall'); if (!hall || n <= 0) return [];
  const W = gridFor(Math.max(1, hall.lv || 1)), occ = new Uint8Array(W * W);
  for (const it of items) { const B = BUILDINGS[it.type]; if (!B || it.type === 'trap' || it.type === 'wall') continue; for (let x = it.x; x < it.x + B.size; x++) for (let y = it.y; y < it.y + B.size; y++) if (x >= 0 && y >= 0 && x < W && y < W) occ[y * W + x] = 1; }
  const hs = BUILDINGS.hall.size, sx = hall.x + (hs >> 1), sy = hall.y + (hs >> 1), seen = new Uint8Array(W * W), q = [[sx, sy]], out = []; seen[sy * W + sx] = 1;
  for (let h = 0; h < q.length && out.length < n * 12; h++) { const [x, y] = q[h]; if (!occ[y * W + x]) out.push([x + 0.5, y + 0.5]); for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= W || seen[ny * W + nx]) continue; seen[ny * W + nx] = 1; q.push([nx, ny]); } }
  const pick = []; for (const c of out) { if (pick.length >= n) break; if (pick.every((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) >= 2.2)) pick.push(c); }
  for (const c of out) { if (pick.length >= n) break; if (!pick.includes(c)) pick.push(c); }
  return pick.slice(0, n);
}
// daftar peliharaan yang sah (tanda data / lawan): hanya jenis dikenal, maksimal sesuai slot
export const cleanPets = (a, hl) => (Array.isArray(a) ? a.filter((k) => PETS[k]).slice(0, hl ? petSlots(hl) : 6) : []);

// ---- Serang basis NPC (Fase 5) ----
export const BATTLE = { maxSec: 180, dt: 0.1, frameEvery: 5, loot: 1, cooldownSec: 1200 };
export const TROOP_SPEED = { raptor: 3.2, hunter: 2.4, flame: 2.3, trike: 2.0, rex: 2.1, thiefm: 3.6, thiefw: 3.6, thiefs: 3.6 };
// pagar persegi mengelilingi area [x0..x1] x [y0..y1], dengan celah (gap) berupa daftar "x,y"
const ring = (x0, y0, x1, y1, lv = 1, gap = []) => { const o = []; for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) o.push([x, y]); for (let y = y0 + 1; y < y1; y++) for (const x of [x0, x1]) o.push([x, y]); return o.filter(([x, y]) => !gap.includes(x + ',' + y)).map(([x, y]) => ({ type: 'wall', lv, x, y })); };
export const NPC_BASES = [
  { id: 'n1', hpMul: 1.5, dpsMul: 1, name: 'Gua Pemburu', hall: 1, loot: { meat: 120, wood: 120, stone: 0 }, items: [
    { type: 'hall', lv: 1, x: 8, y: 8 }, { type: 'meat', lv: 1, x: 4, y: 5 }, { type: 'wood', lv: 1, x: 14, y: 5 }, { type: 'tower', lv: 1, x: 9, y: 14 },
  ] },
  { id: 'n2', pets: ['velo'], hpMul: 2.0, dpsMul: 1.3, name: 'Perkemahan Liar', hall: 1, loot: { meat: 220, wood: 220, stone: 30 }, items: [
    { type: 'hall', lv: 1, x: 8, y: 8 }, { type: 'meat', lv: 1, x: 3, y: 3 }, { type: 'wood', lv: 1, x: 15, y: 3 }, { type: 'store', lv: 1, x: 3, y: 13 },
    { type: 'tower', lv: 1, x: 6, y: 14 }, { type: 'tower', lv: 1, x: 12, y: 14 }, ...ring(6, 6, 13, 13, 1, ['9,13', '10,13']),
  ] },
  { id: 'n3', pets: ['lion'], hpMul: 2.2, dpsMul: 1.5, name: 'Benteng Batu', hall: 2, loot: { meat: 380, wood: 380, stone: 110 }, items: [
    { type: 'hall', lv: 2, x: 8, y: 8 }, { type: 'meat', lv: 2, x: 3, y: 2 }, { type: 'wood', lv: 2, x: 15, y: 2 }, { type: 'stone', lv: 1, x: 3, y: 15 }, { type: 'store', lv: 1, x: 15, y: 14 },
    { type: 'tower', lv: 2, x: 6, y: 6 }, { type: 'tower', lv: 2, x: 12, y: 6 }, { type: 'tower', lv: 1, x: 9, y: 15 }, { type: 'fire', lv: 1, x: 12, y: 9 }, { type: 'trap', lv: 1, x: 10, y: 6 }, ...ring(5, 5, 14, 14, 2, ['9,14', '10,14']),
  ] },
  { id: 'n4', pets: ['carno', 'lion'], hpMul: 2.8, dpsMul: 1.8, name: 'Sarang Raja Hutan', hall: 2, loot: { meat: 650, wood: 650, stone: 220 }, items: [
    { type: 'hall', lv: 2, x: 8, y: 8 }, { type: 'meat', lv: 2, x: 2, y: 2 }, { type: 'wood', lv: 2, x: 16, y: 2 }, { type: 'stone', lv: 2, x: 2, y: 16 }, { type: 'store', lv: 2, x: 16, y: 16 }, { type: 'camp', lv: 1, x: 1, y: 9 },
    { type: 'tower', lv: 2, x: 5, y: 5 }, { type: 'tower', lv: 2, x: 13, y: 5 }, { type: 'tower', lv: 2, x: 5, y: 13 }, { type: 'tower', lv: 2, x: 13, y: 13 },
    { type: 'fire', lv: 1, x: 12, y: 9 }, { type: 'trap', lv: 2, x: 9, y: 4 }, { type: 'trap', lv: 2, x: 9, y: 14 }, ...ring(4, 4, 15, 15, 2, ['9,15', '10,15', '9,4']),
  ] },
  { id: 'n5', pets: ['spino', 'carno', 'hunter'], hpMul: 3, dpsMul: 2, name: 'Gunung Tengkorak', hall: 3, loot: { meat: 1100, wood: 1100, stone: 420 }, items: [
    { type: 'hall', lv: 3, x: 8, y: 8 }, { type: 'meat', lv: 3, x: 2, y: 2 }, { type: 'wood', lv: 3, x: 16, y: 2 }, { type: 'stone', lv: 3, x: 2, y: 16 }, { type: 'store', lv: 3, x: 16, y: 16 }, { type: 'camp', lv: 2, x: 1, y: 9 },
    { type: 'tower', lv: 3, x: 5, y: 5 }, { type: 'tower', lv: 3, x: 13, y: 5 }, { type: 'tower', lv: 3, x: 5, y: 13 }, { type: 'tower', lv: 3, x: 13, y: 13 }, { type: 'tower', lv: 3, x: 9, y: 1 },
    { type: 'fire', lv: 2, x: 12, y: 9 }, { type: 'fire', lv: 2, x: 6, y: 11 }, { type: 'trap', lv: 3, x: 9, y: 5 }, { type: 'trap', lv: 3, x: 9, y: 14 }, { type: 'trap', lv: 3, x: 6, y: 9 }, ...ring(4, 4, 15, 15, 3, ['9,15', '10,15']),
  ] },
];
NPC_BASES.forEach((n) => { for (const k in n.loot) n.loot[k] = Math.round(n.loot[k] * 0.6); });   // rampasan NPC -40% (penyeimbangan ekonomi)

