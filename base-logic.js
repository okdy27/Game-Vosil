// Vosil Base - logika basis (Fase 1-2): tata letak + ekonomi (biaya, timer bangun/upgrade, produksi, simpanan).
// SATU sumber aturan: dipakai server (otoritatif) DAN klien (pratinjau instan). Waktu selalu dalam ms, dari jam SERVER.
import { BUILDINGS, GRID, START_RES, BUILDERS, OFFLINE_CAP_H, limitFor, levelOf, maxLevel, storageCap, canAfford } from './base-config.js';

export const MAX_ITEMS = 90;
export const sizeOf = (type) => (BUILDINGS[type] ? BUILDINGS[type].size : 0);
export const newBase = (t) => ({ v: 2, res: Object.assign({}, START_RES), seq: 2, items: [{ id: 1, type: 'hall', lv: 1, x: 8, y: 8, r: 0, up: 0, col: t, buf: 0 }] });
export const hallLv = (b) => { const h = b.items.find((i) => i.type === 'hall'); return h ? Math.max(1, h.lv) : 1; };
export const capOf = (b) => storageCap(hallLv(b), b.items.filter((i) => i.type === 'store' && i.lv > 0).map((i) => i.lv));
export const busy = (b) => b.items.filter((i) => i.up).length;
const rateOf = (it) => { const L = it.lv > 0 ? levelOf(it.type, it.lv) : null; return L && L.rate ? L : null; };

// basis lama (Fase 1: hanya tata letak) -> format baru
export function normalize(raw, t) {
  if (!raw || !Array.isArray(raw.items) || !raw.items.length) return newBase(t);
  if (raw.v === 2) return raw;
  let id = 1; const items = raw.items.filter((i) => i && BUILDINGS[i.type]).map((i) => ({ id: id++, type: i.type, lv: 1, x: i.x | 0, y: i.y | 0, r: 0, up: 0, col: t, buf: 0 }));
  if (!items.some((i) => i.type === 'hall')) return newBase(t);
  return { v: 2, res: Object.assign({}, START_RES), seq: id, items };
}
// produksi menumpuk di bangunan sampai buffer penuh; dihitung dari waktu terakhir (col)
function settle(it, t) {
  const L = rateOf(it); if (!L) { it.col = t; return; }
  const h = Math.min(OFFLINE_CAP_H, Math.max(0, t - it.col) / 3600000);
  it.buf = Math.min(L.buf, (it.buf || 0) + L.rate * h); it.col = t;
}
// majukan waktu: selesaikan bangunan/upgrade yang timer-nya habis, lalu hitung produksi. Mengembalikan true jika ada level yang berubah.
export function tick(b, t) {
  let changed = false;
  for (const it of b.items) {
    if (it.up && it.up.at <= t) { settle(it, it.up.at); it.lv = it.up.to; it.up = 0; changed = true; }
    settle(it, t);
  }
  return changed;
}
const overlap = (a, sa, c, sc) => a.x < c.x + sc && c.x < a.x + sa && a.y < c.y + sc && c.y < a.y + sa;
// cek tempat: null = boleh, selain itu kode alasan. skip = indeks item yang sedang dipindah.
export function whyNot(items, type, x, y, hLv = 1, skip = -1) {
  const S = sizeOf(type); if (!S) return 'type';
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'pos';
  if (x < 0 || y < 0 || x + S > GRID.w || y + S > GRID.h) return 'bounds';
  let n = 0;
  for (let i = 0; i < items.length; i++) { if (i === skip) continue; const it = items[i]; if (it.type === type) n++; if (overlap({ x, y }, S, it, sizeOf(it.type))) return 'overlap'; }
  const lim = type === 'hall' ? 1 : limitFor(type, hLv);
  if (n >= lim) return lim === 0 ? 'locked' : 'limit';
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
  if (!canAfford(b.res, L.cost)) return { ok: false, error: 'no_res' };
  if (L.time > 0 && busy(b) >= BUILDERS) return { ok: false, error: 'no_builder' };
  pay(b.res, L.cost);
  b.items.push({ id: b.seq++, type, lv: L.time > 0 ? 0 : 1, x, y, r: rot(r), up: L.time > 0 ? { to: 1, at: t + L.time * 1000 } : 0, col: t, buf: 0 });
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
    case 'remove': {
      if (!it || it.type === 'hall') return { ok: false, error: 'bad_item' };
      if (it.lv === 0 && it.up) { const c = levelOf(it.type, 1).cost; for (const k in c) b.res[k] = Math.min(capOf(b), (b.res[k] || 0) + c[k]); }     // batal membangun: bahan kembali penuh
      b.items.splice(idx, 1); return { ok: true };
    }
    case 'upgrade': {
      if (!it || it.lv < 1 || it.up || it.lv >= maxLevel(it.type)) return { ok: false, error: 'bad_item' };
      const L = levelOf(it.type, it.lv + 1);
      if (L.need > hLv) return { ok: false, error: 'bad_locked' };
      if (!canAfford(b.res, L.cost)) return { ok: false, error: 'no_res' };
      if (L.time > 0 && busy(b) >= BUILDERS) return { ok: false, error: 'no_builder' };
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
    default: return { ok: false, error: 'bad_action' };
  }
}
