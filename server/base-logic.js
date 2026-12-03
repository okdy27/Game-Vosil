// Vosil Base - aturan tata letak basis (Fase 1). Dipakai server (validasi) DAN klien (pratinjau) - satu sumber aturan.
import { BUILDINGS, GRID, limitFor } from './base-config.js';

export const HALL_LV_P1 = 1;                         // Fase 1: Pondok Utama level 1 (naik level baru di Fase 2)
export const MAX_ITEMS = 80;
export const defaultBase = () => ({ v: 1, hall: HALL_LV_P1, items: [{ type: 'hall', lv: 1, x: 8, y: 8 }] });
export const sizeOf = (type) => (BUILDINGS[type] ? BUILDINGS[type].size : 0);

const overlap = (a, sa, b, sb) => a.x < b.x + sb && b.x < a.x + sa && a.y < b.y + sb && b.y < a.y + sa;
// cek penempatan satu bangunan. skip = indeks item yang sedang dipindah (diabaikan). Mengembalikan null bila boleh, atau kode alasan.
export function whyNot(items, type, x, y, hallLv = HALL_LV_P1, skip = -1) {
  const S = sizeOf(type); if (!S) return 'type';
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'pos';
  if (x < 0 || y < 0 || x + S > GRID.w || y + S > GRID.h) return 'bounds';
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    if (i === skip) continue; const it = items[i];
    if (it.type === type) n++;
    if (overlap({ x, y }, S, it, sizeOf(it.type))) return 'overlap';
  }
  if (type === 'hall' ? n >= 1 : n >= limitFor(type, hallLv)) return limitFor(type, hallLv) === 0 && type !== 'hall' ? 'locked' : 'limit';
  return null;
}
// bersihkan & periksa tata letak dari klien. Mengembalikan { ok, base } atau { ok:false, error }.
export function validate(input) {
  const raw = input && Array.isArray(input.items) ? input.items : null;
  if (!raw || raw.length < 1 || raw.length > MAX_ITEMS) return { ok: false, error: 'bad_layout' };
  const items = [];
  for (const r of raw) {
    if (!r || typeof r.type !== 'string' || !BUILDINGS[r.type]) return { ok: false, error: 'bad_type' };
    const x = Number(r.x), y = Number(r.y);
    const why = whyNot(items, r.type, x, y, HALL_LV_P1);
    if (why) return { ok: false, error: 'bad_' + why };
    items.push({ type: r.type, lv: 1, x, y });
  }
  if (items.filter((i) => i.type === 'hall').length !== 1) return { ok: false, error: 'bad_hall' };
  return { ok: true, base: { v: 1, hall: HALL_LV_P1, items } };
}
