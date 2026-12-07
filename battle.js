// Vosil Base - simulasi pertempuran (Fase 5). Fungsi MURNI & deterministik: klien (untuk animasi) dan server (hasil resmi) menjalankan kode yang sama.
// Masukan: pasukan penyerang, id basis NPC, sisi masuk (0 utara, 1 timur, 2 selatan, 3 barat), seed. Keluaran: { result, frames }.
import { NPC_BASES, BUILDINGS, TROOPS, TROOP_ORDER, TROOP_SPEED, BATTLE, levelOf, GRID, gridFor, useGrid } from './base-config.js';

const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const npcById = (id) => NPC_BASES.find((n) => n.id === id) || null;
export const COUNTED = (type) => type !== 'wall' && type !== 'trap';            // bangunan yang dihitung untuk persen kehancuran

// titik masuk: diproyeksikan ke tepi persegi di luar lahan (supaya pasukan selalu masuk dari pinggir). Mengembalikan posisi + arah sebar.
export const EDGE = { lo: -1.5, get hi() { return GRID.w + 1.5; } };          // tepi mengikuti ukuran lahan aktif
const MID = () => GRID.w / 2;
export function edgePoint(x, z) {
  x = Number.isFinite(+x) ? Math.max(EDGE.lo, Math.min(EDGE.hi, +x)) : MID(); z = Number.isFinite(+z) ? Math.max(EDGE.lo, Math.min(EDGE.hi, +z)) : MID();
  const lo = EDGE.lo, hi = EDGE.hi, d = [z - lo, hi - x, hi - z, x - lo], m = d.indexOf(Math.min(...d));
  if (m === 0) return { x, z: lo, tx: 1, tz: 0 }; if (m === 2) return { x, z: hi, tx: 1, tz: 0 }; if (m === 1) return { x: hi, z, tx: 0, tz: 1 }; return { x: lo, z, tx: 0, tz: 1 };
}
export const sideToPts = (side) => { const m = MID(), hi = EDGE.hi; return [[[m, EDGE.lo], [hi, m], [m, hi], [EDGE.lo, m]][side & 3]]; };
export const gridOfItems = (items) => { const h = (items || []).find((i) => i.type === 'hall'); return gridFor(h ? Math.max(1, h.lv) : 1); };
export function simulate(army, target, deploy, seed) {
  const npc = typeof target === 'string' ? npcById(target) : target; if (!npc) return null; const npcId = npc.id; useGrid(gridOfItems(npc.items));
  const R = rng(seed >>> 0), dt = BATTLE.dt;
  const B = npc.items.map((it, i) => { const L = levelOf(it.type, it.lv), S = BUILDINGS[it.type].size; return { i, type: it.type, lv: it.lv, x: it.x, y: it.y, s: S, cx: it.x + S / 2, cz: it.y + S / 2, hp: Math.round(L.hp * (it.type === 'trap' ? 1 : (npc.hpMul || 1))), max: Math.round(L.hp * (it.type === 'trap' ? 1 : (npc.hpMul || 1))), alive: true, dps: (L.dps || 0) * (npc.dpsMul || 1), range: L.range || 0, dmg: L.dmg || 0, splash: L.splash || 0, stun: L.stun || 0, area: L.area || 2.0 }; });
  const U = []; let id = 0;
  const order = ['rex', 'trike', 'flame', 'raptor', 'hunter', 'thiefm', 'thiefw', 'thiefs'].filter((k) => TROOPS[k]);
  const list = []; order.forEach((k) => { for (let i = 0; i < Math.max(0, Math.floor((army && army[k]) || 0)); i++) list.push(k); });
  const n = list.length, pts = (Array.isArray(deploy) ? deploy : sideToPts(deploy)).slice(0, 3).map((p) => edgePoint(p[0], p[1])); if (!pts.length) pts.push(edgePoint(MID(), EDGE.hi));
  const grp = pts.map(() => []); list.forEach((k, i) => grp[i % pts.length].push(i));
  list.forEach((k, i) => {
    const T = TROOPS[k], pi = i % pts.length, P = pts[pi], m = grp[pi].length, kk = grp[pi].indexOf(i), off = (kk - (m - 1) / 2) * Math.min(0.8, 8 / Math.max(1, m)), j = (R() - 0.5) * 0.3;
    U.push({ id: id++, t: k, x: P.x + P.tx * (off + j), z: P.z + P.tz * (off + j), hp: T.hp, max: T.hp, dps: T.dmg, range: T.range, splash: T.splash || 0, steal: T.steal || null, carry: 0, work: 0, flee: false, esc: false, speed: TROOP_SPEED[k] || 2, tgt: -1, re: 0, stun: 0, alive: true, yaw: 0 });
  });
  const shots = new Map(), blasts = [], total = B.filter((b) => COUNTED(b.type)).length, frames = []; let t = 0, tick = 0, hallDown = false; const stolen = { meat: 0, wood: 0, stone: 0 }, claimed = { meat: 0, wood: 0, stone: 0 };
  const edgeDist = (u, b) => Math.max(0, Math.hypot(Math.max(b.x - u.x, 0, u.x - (b.x + b.s)), Math.max(b.y - u.z, 0, u.z - (b.y + b.s))));
  const wallAt = (x, z) => B.find((b) => b.alive && b.type === 'wall' && x >= b.x && x < b.x + 1 && z >= b.y && z < b.y + 1);
  const pick = (u) => {                                                                     // sasaran: bangunan terdekat; pagar yang menghalangi garis lurus ikut diserang
    let best = null, bd = 1e9; for (const b of B) { if (!b.alive || !COUNTED(b.type)) continue; const d = Math.hypot(b.cx - u.x, b.cz - u.z); if (d < bd) { bd = d; best = b; } }
    if (!best) return -1; const dx = best.cx - u.x, dz = best.cz - u.z, len = Math.hypot(dx, dz), steps = Math.floor(len / 0.4);
    for (let s = 1; s < steps; s++) { const px = u.x + dx * s / steps, pz = u.z + dz * s / steps; if (u.range > 3.5 && Math.hypot(px - u.x, pz - u.z) > 0) { /* pemanah jarak jauh menembak melewati pagar; penombak api (jangkauan 3) tertahan pagar */ break; } const w = wallAt(px, pz); if (w) return w.i; }
    return best.i;
  };
  const snap = () => frames.push({ t: +t.toFixed(2), u: U.map((u) => [u.id, +u.x.toFixed(2), +u.z.toFixed(2), Math.max(0, Math.round(u.hp)), u.esc ? 2 : u.alive ? 1 : 0, +u.yaw.toFixed(2), u.atk ? 1 : 0, u.tgt]), b: B.map((b) => Math.max(0, Math.round(b.hp))), s: [...shots].map(([i, v]) => [i, v[0], v[1], v[2]]), x: blasts.splice(0) }); shots.clear();
  snap();
  while (t < BATTLE.maxSec) {
    const alive = U.filter((u) => u.alive); if (!alive.length) break; if (B.every((b) => !b.alive || !COUNTED(b.type))) break;
    for (const u of alive) {
      u.atk = false; if (u.stun > 0) { u.stun -= dt; continue; }
      if (u.steal) {                                                                         // pencuri: sasaran = bangunan penghasil bahannya (cadangan: gudang, lalu apa saja); pagar dilompati
        if (u.flee) { const dx = u.ex - u.x, dz = u.ez - u.z, l = Math.hypot(dx, dz); if (l < 0.35) { u.alive = false; u.esc = true; stolen[u.steal.res] += u.carry; continue; } const st = u.speed * 1.15 * dt; u.x += dx / l * Math.min(st, l); u.z += dz / l * Math.min(st, l); u.yaw = Math.atan2(dx, dz); continue; }
        let bt2 = null, bd2 = 1e9; for (const pass of [u.steal.res, 'store', '*']) { for (const q of B) { if (!q.alive || (pass === '*' ? !COUNTED(q.type) : q.type !== pass)) continue; const dd = Math.hypot(q.cx - u.x, q.cz - u.z); if (dd < bd2) { bd2 = dd; bt2 = q; } } if (bt2) break; }
        if (!bt2) continue; u.tgt = bt2.i; const d2 = edgeDist(u, bt2);
        if (d2 <= 0.7) { u.atk = true; u.yaw = Math.atan2(bt2.cx - u.x, bt2.cz - u.z); u.work += dt; if (u.work >= 1.5) { const avail = Math.max(0, Math.floor((npc.loot[u.steal.res] || 0) * 0.6) - claimed[u.steal.res]);   // total curian maks 60% simpanan sasaran
        u.carry = Math.min(u.steal.amt, avail); claimed[u.steal.res] += u.carry; const e = edgePoint(u.x, u.z); u.ex = e.x; u.ez = e.z; u.flee = true; u.tgt = -1; } }
        else { const dx = bt2.cx - u.x, dz = bt2.cz - u.z, l = Math.hypot(dx, dz) || 1, st = Math.min(u.speed * dt, d2); u.x += dx / l * st; u.z += dz / l * st; u.yaw = Math.atan2(dx, dz); }
        continue;
      }
      u.re -= dt; const cur = u.tgt >= 0 ? B[u.tgt] : null; if (!cur || !cur.alive || u.re <= 0) { u.tgt = pick(u); u.re = 1; }
      const b = u.tgt >= 0 ? B[u.tgt] : null; if (!b) continue;
      const d = edgeDist(u, b), reach = u.range > 1.5 ? u.range : 0.6;
      if (d <= reach) { b.hp -= u.dps * dt; u.atk = true;
        if (u.splash) for (const o of B) { if (o === b || !o.alive || o.type === 'trap') continue; if (Math.hypot(o.cx - b.cx, o.cz - b.cz) <= u.splash + o.s / 2) { o.hp -= u.dps * dt * 0.5; if (o.hp <= 0) { o.alive = false; shots.delete(o.i); if (o.type === 'hall') hallDown = true; } } }                       // api: kerusakan area (50%) pada bangunan di sekitar sasaran
        u.yaw = Math.atan2(b.cx - u.x, b.cz - u.z); if (b.hp <= 0 && b.alive) { b.alive = false; shots.delete(b.i); if (b.type === 'hall') hallDown = true; } }
      else { const dx = b.cx - u.x, dz = b.cz - u.z, l = Math.hypot(dx, dz) || 1, st = Math.min(u.speed * dt, d); u.x += dx / l * st; u.z += dz / l * st; u.yaw = Math.atan2(dx, dz); }
    }
    for (const b of B) {
      if (!b.alive) continue;
      if (b.type === 'tower' || b.type === 'fire') { let tg = null, bd = 1e9; for (const u of U) { if (!u.alive) continue; const d = Math.hypot(u.x - b.cx, u.z - b.cz); if (d <= b.range && d < bd) { bd = d; tg = u; } } if (tg) { tg.hp -= b.dps * dt; shots.set(b.i, [tg.id, +tg.x.toFixed(2), +tg.z.toFixed(2)]); if (tg.hp <= 0) tg.alive = false; if (b.splash) for (const u of U) { if (u === tg || !u.alive) continue; if (Math.hypot(u.x - tg.x, u.z - tg.z) <= b.splash) { u.hp -= b.dps * dt * 0.5; if (u.hp <= 0) u.alive = false; } } } }
      else if (b.type === 'trap') { const hit = U.filter((u) => u.alive && Math.hypot(u.x - b.cx, u.z - b.cz) < (b.range || 1.0)); if (hit.length) { b.alive = false; blasts.push(b.i); for (const u of U) if (u.alive && Math.hypot(u.x - b.cx, u.z - b.cz) < b.area) { u.hp -= b.dmg; u.stun = Math.max(u.stun, b.stun); if (u.hp <= 0) u.alive = false; } } }
    }
    t += dt; tick++; if (tick % BATTLE.frameEvery === 0) snap();
  }
  snap();
  const dead = B.filter((b) => COUNTED(b.type) && !b.alive).length, pct = total ? dead / total : 0, stars = (pct >= 0.5 ? 1 : 0) + (hallDown ? 1 : 0) + (pct >= 1 ? 1 : 0);
  const lost = {}; for (const u of U) if (!u.alive && !u.esc) lost[u.t] = (lost[u.t] || 0) + 1;
  const loot = {}; for (const k of ['meat', 'wood', 'stone']) loot[k] = Math.min(npc.loot[k] || 0, Math.floor((npc.loot[k] || 0) * pct * BATTLE.loot) + stolen[k]);
  return { result: { npc: npcId, stars, pct: +pct.toFixed(3), hall: hallDown, lost, loot, stolen, sec: +t.toFixed(1), n, pts: pts.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) }, frames, buildings: B.map((b) => ({ type: b.type, lv: b.lv, x: b.x, y: b.y, s: b.s, max: b.max })), units: U.map((u) => ({ id: u.id, t: u.t, max: u.max })) };
}
