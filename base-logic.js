// Vosil Base - logika basis (Fase 1-2): tata letak + ekonomi (biaya, timer bangun/upgrade, produksi, simpanan).
// SATU sumber aturan: dipakai server (otoritatif) DAN klien (pratinjau instan). Waktu selalu dalam ms, dari jam SERVER.
import { simulate, npcById } from './battle.js';
import { BUILDINGS, gridFor, START_RES, BUILDERS, builderCount, BASE_PTS, OFFLINE_CAP_H, limitFor, buyCost, levelOf, maxLevel, storageCap, canAfford, TROOPS, MAX_TRAIN, BATTLE, TROOP_MAXLV, troopLv, troopUpCost, PETS, petSlots, cleanPets, PET_REFUND } from './base-config.js';

export const MAX_ITEMS = 340;
export const sizeOf = (type) => (BUILDINGS[type] ? BUILDINGS[type].size : 0);
export const newBase = (t) => ({ v: 2, inv: [], lay: { a: 1, n: 3, p: {}, cd: 0 }, res: Object.assign({}, START_RES), army: {}, tl: {}, pets: [], tq: [], tqs: 0, sh: 0, log: [], pc: {}, seq: 2, items: [{ id: 1, type: 'hall', lv: 1, x: 8, y: 8, r: 0, up: 0, col: t, buf: 0 }] });
// pasukan yang dibawa perang: bagian dari pasukan di barak (a.use); tanpa a.use = seluruh pasukan. Dibatasi jumlah yang dimiliki.
export const useOf = (b, u) => { const o = {}; if (!u || typeof u !== 'object') { for (const k in b.army) if (b.army[k] > 0) o[k] = b.army[k]; return o; } for (const k of Object.keys(TROOPS)) { const n = Math.max(0, Math.min(b.army[k] || 0, Math.floor(Number(u[k])) || 0)); if (n) o[k] = n; } return o; };
export const hallLv = (b) => { const h = b.items.find((i) => i.type === 'hall'); return h ? Math.max(1, h.lv) : 1; };
export const capOf = (b) => storageCap(hallLv(b), b.items.filter((i) => i.type === 'store' && i.lv > 0).map((i) => i.lv));
export const busy = (b) => b.items.filter((i) => i.up).length;
const rateOf = (it) => { const L = it.lv > 0 ? levelOf(it.type, it.lv) : null; return L && L.rate ? L : null; };

// basis lama (Fase 1: hanya tata letak) -> format baru
// riwayat serangan milik penyerang (maks 20): k = 'n' (NPC) | 'p' (pemain), who = nama lawan, got = jarahan diterima, st = bagian hasil curian pencuri, lost = jumlah pasukan hilang
// poin Base: dikumpulkan di b.bp (menunggu diklaim ke akun dompet lewat server); dibatasi BASE_PTS.day per hari
export const weekOf = (t) => Math.floor((t - BASE_PTS.weekStart) / (7 * 86400e3));
let AWARD_ON = true;                                                   // klien mematikan ini: poin hanya dihitung & disahkan SERVER (hindari angka ⭐ berubah-ubah akibat selisih jam klien-server)
export const setAward = (on) => { AWARD_ON = !!on; };
export function award(b, t, n) {
  if (!AWARD_ON) return 0; n = Math.floor(n); if (!(n > 0)) return 0; const d = Math.floor(t / 86400e3); if (!b.bpd || b.bpd.d !== d) b.bpd = { d, n: 0 };
  const add = Math.max(0, Math.min(n, BASE_PTS.day - b.bpd.n)); b.bpd.n += add; b.bp = (b.bp || 0) + add;
  if (add > 0) { const w = weekOf(t); if (!b.bw || b.bw.w !== w) { if (b.bw) b.bwp = b.bw; b.bw = { w, n: 0 }; } b.bw.n += add; }      // poin Base minggu ini (untuk hadiah peringkat mingguan); minggu lalu disimpan di bwp sampai dihitung server
  return add;
}
function pushHist(b, e) { if (!b.hist) b.hist = []; b.hist.unshift(e); if (b.hist.length > 20) b.hist.length = 20; }
const sumK = (o) => Object.keys(o || {}).reduce((a, k) => a + (o[k] | 0), 0);
export function normalize(raw, t) {
  if (!raw || !Array.isArray(raw.items) || !raw.items.length) return newBase(t);
  if (raw.v === 2) { if (!raw.army || typeof raw.army !== 'object') raw.army = {}; { const tl = {}; if (raw.tl && typeof raw.tl === 'object') for (const k in TROOPS) { const v = troopLv(raw.tl, k); if (v > 1) tl[k] = v; } raw.tl = tl; } raw.pets = cleanPets(raw.pets, hallLv(raw));  if (!Array.isArray(raw.inv)) raw.inv = []; if (!raw.lay || typeof raw.lay !== 'object') raw.lay = { a: 1, n: 3, p: {}, cd: 0 }; if (!Array.isArray(raw.tq)) raw.tq = []; if (!raw.tqs) raw.tqs = 0; if (!Array.isArray(raw.log)) raw.log = []; if (!Array.isArray(raw.hist)) raw.hist = []; if (!raw.pc || typeof raw.pc !== 'object') raw.pc = {}; if (!raw.sh) raw.sh = 0; return raw; }
  let id = 1; const items = raw.items.filter((i) => i && BUILDINGS[i.type]).map((i) => ({ id: id++, type: i.type, lv: 1, x: i.x | 0, y: i.y | 0, r: 0, up: 0, col: t, buf: 0 }));
  if (!items.some((i) => i.type === 'hall')) return newBase(t);
  return { v: 2, res: Object.assign({}, START_RES), army: {}, tq: [], tqs: 0, sh: 0, log: [], pc: {}, seq: id, items };
}
// produksi menumpuk di bangunan sampai buffer penuh; dihitung dari waktu terakhir (col)
function settle(it, t) {
  const L = rateOf(it); if (!L) { it.col = t; return; }
  const h = Math.min(OFFLINE_CAP_H, Math.max(0, t - it.col) / 3600000);
  it.buf = Math.min(L.buf, (it.buf || 0) + L.rate * h); it.col = t;
}
// majukan waktu: selesaikan bangunan/upgrade yang timer-nya habis, lalu hitung produksi. Mengembalikan true jika ada level yang berubah.
export const campLv = (b) => b.items.reduce((a, i) => (i.type === 'camp' && i.lv > 0 ? Math.max(a, i.lv) : a), 0);
export const armyCap = (b) => b.items.reduce((a, i) => (i.type === 'camp' && i.lv > 0 ? a + levelOf('camp', i.lv).troops : a), 0);
export const armyCount = (b) => Object.keys(b.army || {}).reduce((a, k) => a + (TROOPS[k] ? b.army[k] : 0), 0);
export const armyUsed = (b) => Object.keys(b.army || {}).reduce((a, k) => a + (TROOPS[k] ? TROOPS[k].space * b.army[k] : 0), 0) + (b.tq || []).reduce((a, q) => a + (TROOPS[q.t] ? TROOPS[q.t].space : 0), 0);
export function tick(b, t) {
  let changed = false;
  if (!b.army) b.army = {}; if (!b.tq) b.tq = []; if (!b.pc) b.pc = {}; if (!b.log) b.log = []; if (!b.hist) b.hist = []; if (!(b.bp > 0)) b.bp = 0;
  for (const k in b.pc) if (b.pc[k] <= t) delete b.pc[k];
  if (b.sc && b.sc.exp <= t) b.sc = null;
  while (b.tq.length) {                                                   // antrean latihan: satu per satu, berurutan (dihitung dari jam server, jalan juga saat offline)
    const q = b.tq[0], T = TROOPS[q.t]; if (!T) { b.tq.shift(); continue; }
    if (!b.tqs) b.tqs = t; const d = T.time * 1000; if (b.tqs + d > t) break;
    b.army[q.t] = (b.army[q.t] || 0) + 1; b.tqs += d; b.tq.shift(); changed = true;
  }
  if (!b.tq.length) b.tqs = 0;
  for (const it of b.items) {
    if (it.up && it.up.at <= t) { settle(it, it.up.at); it.lv = it.up.to; it.up = 0; changed = true; if (it.type === 'hall') award(b, t, BASE_PTS.hall * it.lv); else if (it.type !== 'wall' && it.type !== 'trap') award(b, t, BASE_PTS.build * it.lv); }
    settle(it, t);
  }
  return changed;
}
export const LAY_CD = 30 * 60 * 1000, MAX_INV = 200;
const ownedOf = (b, type) => b.items.filter((i) => i.type === type).length + (b.inv || []).filter((i) => i.type === type).length;       // yang sudah dimiliki = terpasang + di persediaan
const overlap = (a, sa, c, sc) => a.x < c.x + sc && c.x < a.x + sa && a.y < c.y + sc && c.y < a.y + sa;
// cek tempat: null = boleh, selain itu kode alasan. skip = indeks item yang sedang dipindah.
export function whyNot(items, type, x, y, hLv = 1, skip = -1) {
  const S = sizeOf(type); if (!S) return 'type';
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'pos';
  const N = gridFor(hLv); if (x < 0 || y < 0 || x + S > N || y + S > N) return 'bounds';
  let n = 0;
  for (let i = 0; i < items.length; i++) { if (i === skip) continue; const it = items[i]; if (it.type === type) n++; if (overlap({ x, y }, S, it, sizeOf(it.type))) return 'overlap'; }
  const lim = type === 'hall' ? 1 : limitFor(type, hLv);
  if (skip < 0 && n >= lim) return lim === 0 ? 'locked' : 'limit';                                                    // batas jumlah hanya untuk bangunan BARU (memindahkan tidak pernah ditolak karena batas)
  return null;
}
const pay = (res, cost) => { for (const k in cost) res[k] -= cost[k]; };
const intOf = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN);
const rot = (v) => (Number(v) === 1 ? 1 : 0);

export const MAX_LINE = 20;
// siap dipanen: bangunan penghasil sudah menumpuk cukup banyak (>= 25% buffer, minimal 10) / penuh
export const isReady = (it) => { const L = it.lv > 0 ? levelOf(it.type, it.lv) : null; return !!(L && L.rate && it.buf >= Math.max(10, L.buf * 0.25)); };
export const isFull = (it) => { const L = it.lv > 0 ? levelOf(it.type, it.lv) : null; return !!(L && L.rate && it.buf >= L.buf - 0.5); };
// masukkan bahan dari luar (jembatan Survival) ke simpanan, dibatasi kapasitas. Mengembalikan jumlah yang benar-benar masuk.
export function deposit(b, gain) {
  const cap = capOf(b), got = {}; for (const k of ['meat', 'wood', 'stone']) { const room = Math.max(0, cap - (b.res[k] || 0)), g = Math.min(room, Math.max(0, Math.floor(gain[k] || 0))); b.res[k] = (b.res[k] || 0) + g; got[k] = g; }
  return got;
}
// satu bangunan baru (dipakai build & buildLine)
function buildOne(b, type, x, y, r, t) {
  if (!BUILDINGS[type] || type === 'hall') return { ok: false, error: 'bad_type' };
  if (b.items.length >= MAX_ITEMS) return { ok: false, error: 'bad_limit' };
  const hLv = hallLv(b), L = levelOf(type, 1);
  if (L.need > hLv) return { ok: false, error: 'bad_locked' };
  const why = whyNot(b.items, type, x, y, hLv); if (why) return { ok: false, error: 'bad_' + why };
  if (ownedOf(b, type) >= (type === 'hall' ? 1 : limitFor(type, hLv))) return { ok: false, error: 'bad_limit' };
  const cost = buyCost(type, ownedOf(b, type), hLv);
  if (!canAfford(b.res, cost)) return { ok: false, error: 'no_res' };
  if (L.time > 0 && busy(b) >= builderCount(hLv)) return { ok: false, error: 'no_builder' };
  pay(b.res, cost);
  const ni = { id: b.seq++, type, lv: L.time > 0 ? 0 : 1, x, y, r: rot(r), up: L.time > 0 ? { to: 1, at: t + L.time * 1000 } : 0, col: t, buf: 0 }; if (cost !== L.cost) ni.pc = cost; b.items.push(ni);
  return { ok: true };
}
// pratinjau deretan: tiap petak berhasil/gagal (berurutan, bahan & tukang dihitung kumulatif). Tidak mengubah b.
export function planLine(b, type, x, y, dx, dy, n, t) {
  const c = JSON.parse(JSON.stringify(b)), S = sizeOf(type), out = []; let dead = false;
  for (let i = 0; i < n; i++) {
    const px = x + dx * S * i, py = y + dy * S * i; let err = dead ? 'stop' : null;
    if (!dead) { tick(c, t); const r = buildOne(c, type, px, py, type === 'wall' ? (dy !== 0 ? 1 : 0) : 0, t); if (!r.ok) { err = r.error; dead = true; } }
    out.push({ x: px, y: py, ok: !err, err });
  }
  return out;
}
// setelah susunan diterapkan: bangunan yang bertabrakan (mis. dibangun setelah susunan disimpan) dipindah ke petak kosong terdekat
function relocateOverlaps(b, hLv) {
  const N = gridFor(hLv), done = [], todo = [];
  const free = (x, y, S) => { if (x < 0 || y < 0 || x + S > N || y + S > N) return false; for (const o of done) if (overlap({ x, y }, S, o, sizeOf(o.type))) return false; return true; };
  for (const i of b.items) { if (free(i.x, i.y, sizeOf(i.type))) done.push(i); else todo.push(i); }
  for (const i of todo) { const S = sizeOf(i.type); let best = null, bd = 1e9; for (let y = 0; y + S <= N; y++) for (let x = 0; x + S <= N; x++) { const d = Math.abs(x - i.x) + Math.abs(y - i.y); if (d < bd && free(x, y, S)) { bd = d; best = [x, y]; } } if (best) { i.x = best[0]; i.y = best[1]; } done.push(i); }
}
// jalankan satu aksi pemain pada basis b pada waktu t. Mengubah b (kloning dulu bila perlu membatalkan). { ok:true } atau { ok:false, error }
export function apply(b, a, t) {
  tick(b, t);
  if (!a || typeof a.a !== 'string') return { ok: false, error: 'bad_action' };
  const hLv = hallLv(b), idx = a.id !== undefined ? b.items.findIndex((i) => i.id === a.id) : -1, it = idx >= 0 ? b.items[idx] : null;
  switch (a.a) {
    case 'build': { return buildOne(b, a.type, intOf(a.x), intOf(a.y), rot(a.r), t); }
    case 'buildLine': {                                                   // bangun berderet otomatis (pagar, menara, dll): berhenti di petak pertama yang gagal
      const n = intOf(a.n), dx = intOf(a.dx), dy = intOf(a.dy), type = String(a.type);
      if (!BUILDINGS[type] || !(n >= 1 && n <= MAX_LINE) || Math.abs(dx) + Math.abs(dy) !== 1 || Math.abs(dx) > 1 || Math.abs(dy) > 1) return { ok: false, error: 'bad_action' };
      const S = sizeOf(type), x0 = intOf(a.x), y0 = intOf(a.y); let built = 0, err = null;
      for (let i = 0; i < n; i++) {
        const r = buildOne(b, type, x0 + dx * S * i, y0 + dy * S * i, type === 'wall' ? (dy !== 0 ? 1 : 0) : 0, t);
        if (!r.ok) { err = r.error; break; } built++;
      }
      return built > 0 ? { ok: true, built } : { ok: false, error: err || 'bad_action' };
    }
    case 'move': {
      if (!it) return { ok: false, error: 'bad_item' };
      const x = intOf(a.x), y = intOf(a.y), why = whyNot(b.items, it.type, x, y, hLv, idx); if (why) return { ok: false, error: 'bad_' + why };
      it.x = x; it.y = y; if (it.type === 'wall' && a.r !== undefined) it.r = rot(a.r); return { ok: true };
    }
    case 'rot': { if (!it || it.type !== 'wall') return { ok: false, error: 'bad_item' }; it.r = it.r ? 0 : 1; return { ok: true }; }
    case 'remove': {                                                      // bangunan jadi TIDAK dihapus: masuk persediaan (bisa dipasang lagi tanpa biaya, level tetap). Batal membangun = bahan kembali.
      if (!it || it.type === 'hall') return { ok: false, error: 'bad_item' };
      if (it.type === 'camp' && it.lv > 0 && armyUsed(b) > armyCap(b) - levelOf('camp', it.lv).troops) return { ok: false, error: 'bad_army' };     // pasukan masih butuh Kamp ini
      if (it.lv === 0 && it.up) { const c = it.pc || levelOf(it.type, 1).cost; for (const k in c) b.res[k] = Math.min(capOf(b), (b.res[k] || 0) + c[k]); b.items.splice(idx, 1); return { ok: true }; }     // batal membangun: bahan kembali penuh
      if (it.up) return { ok: false, error: 'bad_busy' };                                                                                          // sedang di-upgrade: selesaikan dulu
      if (!b.inv) b.inv = []; if (b.inv.length >= MAX_INV) return { ok: false, error: 'bad_limit' };
      settle(it, t); const e = { type: it.type, lv: it.lv, buf: Math.floor(it.buf || 0) }; if (it.pc) e.pc = it.pc; b.inv.push(e); b.items.splice(idx, 1); return { ok: true };
    }
    case 'place': {                                                       // pasang bangunan dari persediaan (gratis, langsung jadi)
      const type = String(a.type), k = (b.inv || []).map((e, i) => [e, i]).filter(([e]) => e.type === type).sort((x, y) => y[0].lv - x[0].lv)[0]; if (!k) return { ok: false, error: 'bad_item' };
      if (b.items.length >= MAX_ITEMS) return { ok: false, error: 'bad_limit' };
      const x = intOf(a.x), y = intOf(a.y), why = whyNot(b.items, type, x, y, hLv); if (why) return { ok: false, error: 'bad_' + why };
      const e = k[0], ni = { id: b.seq++, type, lv: e.lv, x, y, r: rot(a.r), up: 0, col: t, buf: e.buf || 0 }; if (e.pc) ni.pc = e.pc; b.items.push(ni); b.inv.splice(k[1], 1); return { ok: true };
    }
    case 'layUse': {                                                      // ganti susunan base yang aktif (jeda 30 menit)
      const L = b.lay || (b.lay = { a: 1, n: 3, p: {}, cd: 0 }), sl = intOf(a.s); if (!(sl >= 1 && sl <= L.n) || sl === L.a) return { ok: false, error: 'bad_item' };
      if (L.cd > t) return { ok: false, error: 'bad_cd' };
      if (b.items.some((i) => i.up && i.lv === 0)) { /* bangunan baru yang sedang dibangun ikut dipindah juga: aman */ }
      L.p[L.a] = Object.fromEntries(b.items.map((i) => [i.id, [i.x, i.y, i.r || 0]]));
      const pos = L.p[sl] || null; if (pos) { for (const i of b.items) { const q = pos[i.id]; if (q) { i.x = q[0]; i.y = q[1]; if (i.type === 'wall') i.r = q[2] ? 1 : 0; } } }
      relocateOverlaps(b, hLv); delete L.p[sl]; L.a = sl; L.cd = t + LAY_CD; return { ok: true };
    }
    case 'laySave': {                                                     // simpan susunan base tersembunyi (slot tidak aktif); tidak terlihat penyerang & tidak mempengaruhi base aktif
      const L = b.lay || (b.lay = { a: 1, n: 3, p: {}, cd: 0 }), sl = intOf(a.s); if (!(sl >= 1 && sl <= L.n) || sl === L.a || !a.pos || typeof a.pos !== 'object') return { ok: false, error: 'bad_item' };
      const out = {}, N = gridFor(hLv), placed = [];
      for (const i of b.items) { const q = a.pos[i.id]; if (q === null && i.type !== 'hall') { out[i.id] = null; continue; }       // null = dicopot (belum dipasang) di susunan ini; saat diaktifkan otomatis ditempatkan
        const x = q ? intOf(q[0]) : i.x, y = q ? intOf(q[1]) : i.y, S = sizeOf(i.type); if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + S > N || y + S > N) return { ok: false, error: 'bad_bounds' };
        for (const o of placed) if (overlap({ x, y }, S, o, o.S)) return { ok: false, error: 'bad_overlap' };
        placed.push({ x, y, S }); out[i.id] = [x, y, q && q[2] ? 1 : 0]; }
      L.p[sl] = out; return { ok: true };
    }
    case 'upgrade': {
      if (!it || it.lv < 1 || it.up || it.lv >= maxLevel(it.type)) return { ok: false, error: 'bad_item' };
      const L = levelOf(it.type, it.lv + 1);
      if (L.need > hLv) return { ok: false, error: 'bad_locked' };
      if (!canAfford(b.res, L.cost)) return { ok: false, error: 'no_res' };
      if (L.time > 0 && busy(b) >= builderCount(hLv)) return { ok: false, error: 'no_builder' };
      pay(b.res, L.cost);
      if (L.time > 0) it.up = { to: it.lv + 1, at: t + L.time * 1000 }; else it.lv++;
      return { ok: true };
    }
    case 'collect': case 'collectAll': {
      const list = a.a === 'collect' ? (it ? [it] : []) : b.items; let got = 0, full = false;
      for (const p of list) {
        const L = rateOf(p); if (!L || p.buf < 1) continue;
        const room = Math.max(0, capOf(b) - (b.res[L.res || BUILDINGS[p.type].res] || 0)), take = Math.floor(Math.min(p.buf, room));
        if (take <= 0) { full = true; continue; }
        b.res[BUILDINGS[p.type].res] += take; p.buf -= take; got += take;
      }
      return got > 0 ? { ok: true, got } : { ok: false, error: full ? 'storage_full' : 'nothing' };
    }
    case 'train': {
      const T = TROOPS[a.type], n = intOf(a.n); if (!T || !(n >= 1 && n <= MAX_TRAIN)) return { ok: false, error: 'bad_troop' };
      const cl = campLv(b); if (cl < 1) return { ok: false, error: 'no_camp' }; if (T.camp > cl) return { ok: false, error: 'bad_camp_lvl' };
      if (armyUsed(b) + T.space * n > armyCap(b)) return { ok: false, error: 'army_full' };
      const cost = {}; for (const k in T.cost) cost[k] = T.cost[k] * n; if (!canAfford(b.res, cost)) return { ok: false, error: 'no_res' };
      pay(b.res, cost); if (!b.tq.length) b.tqs = t; for (let i = 0; i < n; i++) b.tq.push({ t: String(a.type) });
      return { ok: true };
    }
    case 'tup': {                                                         // naikkan level satu jenis pasukan dengan bahan (tidak tergantung level Kamp)
      const k = String(a.type), T = TROOPS[k]; if (!T) return { ok: false, error: 'bad_troop' };
      if (!b.tl) b.tl = {}; const lv = troopLv(b.tl, k); if (lv >= TROOP_MAXLV) return { ok: false, error: 'max_lv' };
      const cost = troopUpCost(k, lv); if (!canAfford(b.res, cost)) return { ok: false, error: 'no_res' };
      pay(b.res, cost); b.tl[k] = lv + 1; return { ok: true };
    }
    case 'petbuy': {                                                      // beli peliharaan penjaga (karakter Vosil Survival): butuh slot kosong & level Pondok
      const k = String(a.type), D = PETS[k]; if (!D) return { ok: false, error: 'bad_pet' };
      if (!Array.isArray(b.pets)) b.pets = []; if (hallLv(b) < D.hall) return { ok: false, error: 'pet_locked' };
      if (b.pets.length >= petSlots(hallLv(b))) return { ok: false, error: 'pet_full' };
      if (!canAfford(b.res, D.cost)) return { ok: false, error: 'no_res' };
      pay(b.res, D.cost); b.pets.push(k); return { ok: true };
    }
    case 'petrel': {                                                      // lepas peliharaan: bahan kembali 50%
      const i = intOf(a.i); if (!Array.isArray(b.pets) || !(i >= 0 && i < b.pets.length)) return { ok: false, error: 'bad_item' };
      const D = PETS[b.pets[i]]; b.pets.splice(i, 1); if (D) for (const r in D.cost) b.res[r] = Math.min(capOf(b), (b.res[r] || 0) + Math.floor(D.cost[r] * PET_REFUND)); return { ok: true };
    }
    case 'untrain': {                                                     // batalkan satu pasukan di antrean: bahan kembali penuh
      const i = intOf(a.i); if (!(i >= 0 && i < b.tq.length)) return { ok: false, error: 'bad_item' };
      const T = TROOPS[b.tq[i].t]; if (T) for (const k in T.cost) b.res[k] = Math.min(capOf(b), (b.res[k] || 0) + T.cost[k]);
      b.tq.splice(i, 1); if (i === 0) b.tqs = t; if (!b.tq.length) b.tqs = 0; return { ok: true };
    }
    case 'attack': {                                                      // serang basis NPC: hasil dihitung simulasi deterministik (sama di klien & server)
      const npc = npcById(String(a.npc)), side = intOf(a.side), seed = intOf(a.seed); if (!npc) return { ok: false, error: 'bad_npc' };
      let dep = side;                                                     // titik masuk: 1-3 titik [x,z] di tepi lahan (atau sisi 0-3 sebagai cadangan)
      if (Array.isArray(a.pts)) { if (a.pts.length < 1 || a.pts.length > 3 || a.pts.some((p) => !Array.isArray(p) || p.length !== 2 || !Number.isFinite(+p[0]) || !Number.isFinite(+p[1]) || Math.abs(p[0]) > 100 || Math.abs(p[1]) > 100)) return { ok: false, error: 'bad_action' }; dep = a.pts.map((p) => [+p[0], +p[1]]); }
      else if (!(side >= 0 && side <= 3)) return { ok: false, error: 'bad_action' };
      if (!Number.isFinite(seed)) return { ok: false, error: 'bad_action' };
      const use = useOf(b, a.use); if (!Object.keys(use).length) return { ok: false, error: 'no_army' };
      if (!b.nl) b.nl = {}; if ((b.nl[npc.id] || 0) > t) return { ok: false, error: 'cooldown' };
      const sim = simulate(use, npc.id, dep, seed, { noFrames: true, tl: b.tl }), r = sim.result;
      for (const k in r.lost) b.army[k] = Math.max(0, (b.army[k] || 0) - r.lost[k]);
      const got = deposit(b, r.loot); b.nl[npc.id] = t + BATTLE.cooldownSec * 1000; b.last = { npc: npc.id, stars: r.stars, t };
      award(b, t, (r.stars || 0) * BASE_PTS.starNpc);
      pushHist(b, { t, k: 'n', who: npc.name || npc.id, stars: r.stars, pct: Math.round((r.pct || 0) * 100), got, st: r.stolen || {}, lost: sumK(r.lost) });
      return { ok: true, result: Object.assign({}, r, { got }) };
    }
    case 'attackP': {                                                     // serang basis pemain lain (async): lawan = hasil pencarian di b.sc; basis lawan tidak berubah bentuknya
      const sc = b.sc, seed = intOf(a.seed); if (!sc || !(sc.exp > t)) return { ok: false, error: 'no_scout' };
      if (!Array.isArray(a.pts) || a.pts.length < 1 || a.pts.length > 3 || a.pts.some((p) => !Array.isArray(p) || p.length !== 2 || !Number.isFinite(+p[0]) || !Number.isFinite(+p[1]) || Math.abs(p[0]) > 100 || Math.abs(p[1]) > 100) || !Number.isFinite(seed)) return { ok: false, error: 'bad_action' };
      const use = useOf(b, a.use); if (!Object.keys(use).length) return { ok: false, error: 'no_army' };
      const sim = simulate(use, { id: 'p:' + sc.tk, items: sc.items, loot: sc.loot, hpMul: 1, dpsMul: 1, pets: sc.pets }, a.pts.map((p) => [+p[0], +p[1]]), seed, { noFrames: true, tl: b.tl }), r = sim.result;
      for (const k in r.lost) b.army[k] = Math.max(0, (b.army[k] || 0) - r.lost[k]);
      const got = deposit(b, r.loot); b.pc[sc.tk] = t + 6 * 3600e3; b.sh = 0; b.sc = null; b.last = { npc: 'p:' + sc.tk, stars: r.stars, t };   // menyerang pemain mengakhiri perisaimu sendiri
      award(b, t, (r.stars || 0) * BASE_PTS.starPlayer);
      pushHist(b, { t, k: 'p', who: sc.name, stars: r.stars, pct: Math.round((r.pct || 0) * 100), got, st: r.stolen || {}, lost: sumK(r.lost) });
      return { ok: true, result: Object.assign({}, r, { got, name: sc.name, tk: sc.tk }) };
    }
    default: return { ok: false, error: 'bad_action' };
  }
}
