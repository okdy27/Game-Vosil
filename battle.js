// Vosil Base - simulasi pertempuran (Fase 5). Fungsi MURNI & deterministik: klien (untuk animasi) dan server (hasil resmi) menjalankan kode yang sama.
// Masukan: pasukan penyerang, id basis NPC, sisi masuk (0 utara, 1 timur, 2 selatan, 3 barat), seed. Keluaran: { result, frames }.
import { NPC_BASES, BUILDINGS, TROOPS, TROOP_ORDER, TROOP_SPEED, BATTLE, levelOf, GRID, gridFor, useGrid, troopLv, troopMul, PETS, petSpots, cleanPets } from './base-config.js';

const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hyp = (a, b) => Math.sqrt(a * a + b * b);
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
export function simulate(army, target, deploy, seed, opts) {
  const WF = !(opts && opts.noFrames);                                                       // noFrames: hanya hasil (server / pembukuan), tanpa rekaman animasi -> jauh lebih hemat CPU
  const npc = typeof target === 'string' ? npcById(target) : target; if (!npc) return null; const npcId = npc.id; useGrid(gridOfItems(npc.items));
  const R = rng(seed >>> 0), dt = BATTLE.dt;
  const B = npc.items.map((it, i) => { const L = levelOf(it.type, it.lv), S = BUILDINGS[it.type].size; return { i, type: it.type, lv: it.lv, x: it.x, y: it.y, s: S, cx: it.x + S / 2, cz: it.y + S / 2, hp: Math.round(L.hp * (it.type === 'trap' ? 1 : (npc.hpMul || 1))), max: Math.round(L.hp * (it.type === 'trap' ? 1 : (npc.hpMul || 1))), alive: true, dps: (L.dps || 0) * (npc.dpsMul || 1), range: L.range || 0, dmg: L.dmg || 0, splash: L.splash || 0, stun: L.stun || 0, area: L.area || 2.0 }; });
  const U = []; let id = 0;
  const order = ['rex', 'trike', 'flame', 'raptor', 'hunter', 'thiefm', 'thiefw', 'thiefs'].filter((k) => TROOPS[k]);
  const list = []; order.forEach((k) => { for (let i = 0; i < Math.max(0, Math.floor((army && army[k]) || 0)); i++) list.push(k); });
  const n = list.length, pts = (Array.isArray(deploy) ? deploy : sideToPts(deploy)).slice(0, 3).map((p) => edgePoint(p[0], p[1])); if (!pts.length) pts.push(edgePoint(MID(), EDGE.hi));
  const grp = pts.map(() => []); list.forEach((k, i) => grp[i % pts.length].push(i));
  list.forEach((k, i) => {
    const T = TROOPS[k], lv = troopLv(opts && opts.tl, k), mul = troopMul(lv), pi = i % pts.length, P = pts[pi], m = grp[pi].length, kk = grp[pi].indexOf(i), off = (kk - (m - 1) / 2) * Math.min(1.1, 20 / Math.max(1, m)), j = (R() - 0.5) * 0.3;
    U.push({ id: id++, t: k, x: P.x + P.tx * (off + j), z: P.z + P.tz * (off + j), hp: Math.round(T.hp * mul), max: Math.round(T.hp * mul), lv, dps: T.dmg * mul, range: T.range, splash: T.splash || 0, steal: T.steal || null, carry: 0, work: 0, flee: false, esc: false, speed: TROOP_SPEED[k] || 2, tgt: -1, re: 0, stun: 0, alive: true, yaw: 0, g: pi, n: 1, r: 0.35, pr: 1, rg: false, nb: [] });
  });
  const SEPR = { rex: 0.62, trike: 0.5, raptor: 0.32, hunter: 0.26, flame: 0.26, thiefm: 0.26, thiefw: 0.26, thiefs: 0.26 };
  for (const u of U) { u.r = SEPR[u.t] || 0.35; u.pr = ({ rex: 5, trike: 4, raptor: 3, flame: 2, hunter: 2 })[u.t] || 1; u.rg = u.t === 'hunter' || u.t === 'flame'; }
  // ---- hewan peliharaan pembela: menjaga di dekat Pondok, menyerang penyerbu yang masuk jangkauan waspada, kembali ke pos bila sepi ----
  const PL = []; { const hall = npc.items.find((i) => i.type === 'hall'), ks = cleanPets(npc.pets), sp = petSpots(npc.items, ks.length); ks.forEach((k, i) => { const D = PETS[k], c = sp[i] || sp[0]; if (!c) return; PL.push({ id: PL.length, k, x: c[0], z: c[1], hx: c[0], hz: c[1], hp: D.hp, max: D.hp, dps: D.dmg, range: D.range, speed: D.speed, r: D.r, splash: D.splash, alive: true, atk: false, yaw: 0, tu: null }); }); }
  const PET_AGGRO = 10, PET_LEASH = 14;
  const petHit = (u) => { if (!PL.length || !(u.pg > tick - 20)) return false; let bp = null, bd = 1e9; for (const p of PL) { if (!p.alive) continue; const dd = hyp(p.x - u.x, p.z - u.z); if (dd <= (u.range > 1.5 ? u.range + p.r : rad(u) + p.r + 0.2) && dd < bd) { bd = dd; bp = p; } } if (!bp) return false; bp.hp -= u.dps * dt; u.atk = true; u.wt = 1000 + bp.id; u.yaw = Math.atan2(bp.x - u.x, bp.z - u.z); if (bp.hp <= 0) bp.alive = false; return true; };   // membalas peliharaan yang menyerangnya (menggantikan serangan ke bangunan pada tick itu)
  const shots = new Map(), blasts = [], total = B.filter((b) => COUNTED(b.type)).length, frames = []; let t = 0, tick = 0, hallDown = false; const stolen = { meat: 0, wood: 0, stone: 0 }, claimed = { meat: 0, wood: 0, stone: 0 };
  const edgeDist = (u, b) => Math.max(0, hyp(Math.max(b.x - u.x, 0, u.x - (b.x + b.s)), Math.max(b.y - u.z, 0, u.z - (b.y + b.s))));
  const wallAt = (x, z) => B.find((b) => b.alive && b.type === 'wall' && x >= b.x && x < b.x + 1 && z >= b.y && z < b.y + 1);
  const DEF = B.filter((b) => b.type === 'tower' || b.type === 'fire' || b.type === 'trap');
  // ---- tempat mengelilingi bangunan: bangunan kecil hanya muat beberapa penyerang jarak dekat (bobot: raptor 1, trike 1,5, rex 2). Yang kelebihan memilih bangunan lain terdekat yang masih punya tempat (penembak mengikuti pembuka jalan). ----
  const SLOTW = { raptor: 1, trike: 1.5, rex: 2 }, slotCap = (b) => (b.type === 'hall' ? 4 * b.s + 2 : 8), occ = new Float32Array(B.length);
  const wOf = (u) => (SLOTW[u.t] || 0) * (1 + 0.6 * ((u.n || 1) - 1));          // pasukan yang menyatu memakan tempat lebih besar, tapi lebih hemat dari jumlah badan asal
  const PRIO = { rex: 5, trike: 4, raptor: 3, flame: 2, hunter: 2 }, prio = (u) => u.pr;                 // yang lebih besar/lebih depan didahulukan; yang lebih kecil memberi jalan
  const isR = (u) => u.rg;
  const rad = (u) => u.r;
  const pick = (u) => {                                                                     // sasaran: bangunan (bukan pagar) terdekat yang masih punya tempat; pagar ditangani oleh jalur gerak
    const w = wOf(u); let best = null, bd = 1e9, any = null, ad = 1e9;
    for (const b of B) { if (!b.alive || !COUNTED(b.type)) continue; const d = hyp(b.cx - u.x, b.cz - u.z); if (d < ad) { ad = d; any = b; } if (w && occ[b.i] - (u.tgt === b.i ? w : 0) + w > slotCap(b)) continue; if (d < bd) { bd = d; best = b; } }
    return best ? best.i : (w ? -1 : any ? any.i : -1);                                    // pasukan jarak dekat tanpa tempat kosong: -1 = menunggu antrean (tidak bimbang memilih sasaran)
  };
  const bc = new Int16Array(B.length), rc = new Int16Array(B.length);
  const fuseJam = (alive) => {                                                          // penumpukan pembuka jalan: dua badan sejenis yang berdesakan menyatu jadi satu badan lebih besar (lebih kuat & tahan)
    const jm = (u) => u.jam >= tick - 6 && ((u.blk || 0) > 0.4 || (u.wc || 0) > 0.5), L = alive.filter((u) => u.alive && (u.t === 'raptor' || u.t === 'trike' || u.t === 'rex') && (u.n || 1) < 4 && (jm(u) || u.atk));
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a.alive) continue; for (let j = i + 1; j < L.length; j++) { const c = L[j]; if (!c.alive || !a.alive || c.t !== a.t || (a.n || 1) + (c.n || 1) > 4 || !(jm(a) || jm(c))) continue; if (hyp(a.x - c.x, a.z - c.z) > (rad(a) + rad(c)) * 1.5) continue;
        let h = a, g = c; if (c.atk && !a.atk) { h = c; g = a; }          // yang sudah menyerang jadi induk (tetap di tempatnya)
        h.max = Math.round((h.max + g.max) * 1.15); h.hp = Math.min(h.max, Math.round((h.hp + g.hp) * 1.15)); h.dps = (h.dps + g.dps) * 1.05; h.n = (h.n || 1) + (g.n || 1); h.fz = tick; setTgt(g, -1); g.alive = false; g.esc = true; g.fz = h.id; fused.push([+t.toFixed(1), h.id, g.id, h.n]); if (h !== a) break; } }
  };
  const fused = [];
  const rebalance = (alive) => {                                                        // terhalang lama di dekat bangunan penuh tanpa bisa menyerang: pindah ke bangunan lain yang masih punya tempat
    for (const u of alive) { if (!u.alive || u.atk || !wOf(u) || u.tgt < 0 || (u.blk || 0) < 1.5) continue; const w = wOf(u); let best = null, bd = 1e9;
      for (const b of B) { if (!b.alive || !COUNTED(b.type) || b.i === u.tgt || occ[b.i] + w > slotCap(b)) continue; const d = hyp(b.cx - u.x, b.cz - u.z); if (d < bd) { bd = d; best = b; } }
      if (best) { setTgt(u, best.i); u.re = 0.5; } u.blk = 0; }
  };
  const nearestB = (u) => { let best = null, bd = 1e9; for (const b of B) { if (!b.alive || !COUNTED(b.type)) continue; const d = hyp(b.cx - u.x, b.cz - u.z); if (d < bd) { bd = d; best = b; } } return best; };
  const setTgt = (u, i) => { if (u.tgt === i) return; const w = wOf(u); if (w) { if (u.tgt >= 0) occ[u.tgt] = Math.max(0, occ[u.tgt] - w); if (i >= 0) occ[i] += w; } u.tgt = i; };
  // ---- jalur gerak: pagar memblokir SEMUA pasukan. Pasukan biasa boleh merobohkan pagar (biaya jalur tinggi = lebih suka lewat celah / pagar yang sudah roboh); pencuri tidak bisa merobohkan ----
  const PAD = 2, NN = GRID.w + 2 * PAD, WALLC = 100, INF = 1e9;
  const GWP = GRID.w + PAD, GHP = GRID.h + PAD, cellI = (cx, cz) => (cx >= -PAD && cx < GWP && cz >= -PAD && cz < GHP ? (cz + PAD) * NN + (cx + PAD) : -1);
  const wallIdx = new Int16Array(NN * NN).fill(-1); for (const b of B) if (b.type === 'wall') { const c = cellI(Math.floor(b.x), Math.floor(b.y)); if (c >= 0) wallIdx[c] = b.i; }
  // bangunan non-pagar juga PADAT: badan pasukan tidak boleh menembusnya (hanya sasarannya yang didekati sampai jarak serang)
  const solIdx = new Int16Array(NN * NN).fill(-1); for (const b of B) if (b.type !== 'wall' && b.type !== 'trap') for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.s); x++) for (let z = Math.floor(b.y); z < Math.ceil(b.y + b.s); z++) { const c = cellI(x, z); if (c >= 0) solIdx[c] = b.i; }
  const BLDC = 260, solid = (c) => c >= 0 && (wallIdx[c] >= 0 || (solIdx[c] >= 0 && B[solIdx[c]].alive)), idxAt = (c) => (wallIdx[c] >= 0 ? wallIdx[c] : solIdx[c]), scost = (c) => (wallIdx[c] >= 0 ? WALLC : BLDC);
  const wallCell = (x, z) => solid(cellI(Math.floor(x), Math.floor(z)));
  const SOLN = B.filter((b) => b.type !== 'wall' && b.type !== 'trap').length; let lastDead = 0;
  const nearM = new Uint8Array(NN * NN); for (let c = 0; c < NN * NN; c++) if (wallIdx[c] >= 0 || solIdx[c] >= 0) { const cx = (c % NN) - PAD, cz = ((c / NN) | 0) - PAD; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const n = cellI(cx + dx, cz + dz); if (n >= 0) nearM[n] = 1; } }          // peta "dekat pagar/bangunan": di tempat lapang tidak perlu cek tabrakan
  const blkM = (x, z, m) => { const c = cellI(Math.floor(x), Math.floor(z)); if (c >= 0 && !nearM[c]) return false; return blkM2(x, z, m); };
  const blkM2 = (x, z, m) => wallCell(x, z) || wallCell(x + m, z) || wallCell(x - m, z) || wallCell(x, z + m) || wallCell(x, z - m);
  let fcache = new Map(), wDirty = false; const breachG = {};
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const buildField = (srcs, breach) => {                                                   // jarak (Dijkstra) ke sumber; sel pagar = biaya tinggi (breach) atau tertutup
    const f = new Float32Array(NN * NN).fill(INF), hk = [], hv = [];
    const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const q = (i - 1) >> 1; if (hk[q] <= k) break; hk[i] = hk[q]; hv[i] = hv[q]; i = q; } hk[i] = k; hv[i] = v; };
    const pop = () => { const rk = hk[0], rv = hv[0], lk = hk.pop(), lv = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= lk) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = lk; hv[i] = lv; } return [rk, rv]; };
    const srcSet = new Set(); for (const c of srcs) if (c >= 0) { f[c] = 0; push(0, c); srcSet.add(c); }
    while (hk.length) {
      const [dk, c] = pop(); if (dk > f[c]) continue; const cx = (c % NN) - PAD, cz = ((c / NN) | 0) - PAD, wc = solid(c) && !srcSet.has(c);
      if (wc && !breach) continue;
      for (const [dx, dz] of NB) {
        const nx = cx + dx, nz = cz + dz, n = cellI(nx, nz); if (n < 0) continue; if (!breach && solid(n) && !srcSet.has(n)) continue;            // mode tertutup: pagar bukan jalan
        if (dx && dz && (solid(cellI(cx + dx, cz)) || solid(cellI(cx, cz + dz)))) continue;       // tidak boleh memotong sudut pagar / bangunan
        const nd = dk + (dx && dz ? 14 : 10) + (wc ? scost(c) : 0); if (nd < f[n]) { f[n] = nd; push(nd, n); }
      }
    }
    return f;
  };
  const fieldOf = (key, mk, breach) => { const k = (key === 'exit' ? -4 : key * 2) + (breach ? 1 : 0); let f = fcache.get(k); if (!f) { f = buildField(mk(), breach); fcache.set(k, f); } return f; };
  const bldField = (b, breach) => fieldOf(b.i, () => { const o = []; for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.s); x++) for (let z = Math.floor(b.y); z < Math.ceil(b.y + b.s); z++) o.push(cellI(x, z)); return o; }, breach);
  const exitField = () => fieldOf('exit', () => { const o = []; for (let z = -PAD; z < GRID.h + PAD; z++) for (let x = -PAD; x < GRID.w + PAD; x++) if (x < 0 || z < 0 || x >= GRID.w || z >= GRID.h) o.push(cellI(x, z)); return o; }, false);
  const stepTo = (f, x, z) => {                                                            // sel tetangga dengan jarak lebih kecil (null = buntu)
    const cx = Math.floor(x), cz = Math.floor(z), c = cellI(cx, cz); if (c < 0 || f[c] >= INF) return null; let bd = f[c], bn = null;
    for (const [dx, dz] of NB) { const n = cellI(cx + dx, cz + dz); if (n < 0) continue; if (dx && dz && (solid(cellI(cx + dx, cz)) || solid(cellI(cx, cz + dz)))) continue; const ev = f[n] + (solid(n) && f[n] > 0 ? scost(n) : 0);      /* masuk sel pagar dihitung mahal */  if (ev < bd - 0.01) { bd = ev; bn = { x: cx + dx, z: cz + dz, n }; } }
    return bn;
  };
  const clearLine = (x0, z0, x1, z1, ig) => { const dx = x1 - x0, dz = z1 - z0, len = hyp(dx, dz), st = Math.max(1, Math.ceil(len / 0.4)), px = len > 1e-6 ? -dz / len * 0.18 : 0, pz = len > 1e-6 ? dx / len * 0.18 : 0;
    const hit = (x, z) => { const c = cellI(Math.floor(x), Math.floor(z)); return c >= 0 && (wallIdx[c] >= 0 || solIdx[c] >= 0) && solid(c) && idxAt(c) !== ig; };
    for (let s = 1; s < st; s++) { const x = x0 + dx * s / st, z = z0 + dz * s / st; if (hit(x, z) || hit(x + px, z + pz) || hit(x - px, z - pz)) return false; } return true; };
  const anchorOf = (u) => { let a = null, bd = 1e9; for (const o of U) { if (!o.alive || (o.t !== 'raptor' && o.t !== 'trike' && o.t !== 'rex')) continue; const dd = hyp(o.x - u.x, o.z - u.z); if (dd < bd) { bd = dd; a = o; } } const k = u.an; if (k && k.alive && k !== a && hyp(k.x - u.x, k.z - u.z) <= bd + 2.5) return k; u.an = a; return a; };         // pengawal dipertahankan (tidak berpindah-pindah setiap tick)
  const hold = (u, b, a) => {                                                                // pemburu/penombak api mengikuti pembuka jalan terdekat & tidak boleh melewatinya (jarak ke sasaran harus lebih besar)
    if (!a) return false; const F = bldField(b, true), cu = cellI(Math.floor(u.x), Math.floor(u.z)), ca = cellI(Math.floor(a.x), Math.floor(a.z)); if (cu < 0 || ca < 0) return false;
    const ok = F[cu] <= F[ca] + (u.hd ? 26 : 15); u.hd = ok; return ok;          // histeresis: tidak berganti diam/jalan setiap tick
  };
  const clr = (u, b) => { return clearLine(u.x, u.z, b.cx, b.cz, b.i); };
  const ahead = (u, b, a) => { const F = bldField(b, true), cu = cellI(Math.floor(u.x), Math.floor(u.z)), ca = cellI(Math.floor(a.x), Math.floor(a.z)); if (cu < 0 || ca < 0) return false; return F[cu] < F[ca] - 10; };           // jelas lebih depan dari pembuka jalan?
  const moveTo = (u, tx, tz, spd) => { const dx = tx - u.x, dz = tz - u.z, l = hyp(dx, dz); if (l < 1e-6) return; const st = Math.min(spd * dt, l); let vx = dx / l * st, vz = dz / l * st; if (u.pvx !== undefined && l > st * 2) { vx = u.pvx * 0.55 + vx * 0.45; vz = u.pvz * 0.55 + vz * 0.45; const vl = hyp(vx, vz); if (vl > 1e-6) { vx *= st / vl; vz *= st / vl; } } u.pvx = vx; u.pvz = vz;
    if (u.fr > 0) u.fr -= dt; else if (U.length > 1) {                                                // antri & tidak bertumpuk: bergeser menyamping / berhenti bila akan menabrak pasukan di depan
      const v0 = hyp(vx, vz); if (u.blk > 1 && !(u.sd > 0)) u.sd = 1.2; if (u.sd > 0) { u.sd -= dt; const sg = (u.id % 2 ? 1 : -1) * 1.1, c = Math.cos(sg), sn = Math.sin(sg), rx = vx * c - vz * sn, rz = vx * sn + vz * c; vx = rx; vz = rz; }          // lama terhalang: menyamping mencari celah, bukan menembus
      for (let pass = 0; pass < 2; pass++) { let hit = false;
        for (const o of u.nb) { if (!o.alive || o.esc) continue; const ox = o.x - u.x, oz = o.z - u.z; if (Math.abs(ox) > 2.5 || Math.abs(oz) > 2.5) continue; if ((prio(o) < prio(u) && !o.atk) || (isR(u) && isR(o))) continue; const mn = rad(u) + rad(o), d0 = hyp(ox, oz); if (d0 > mn + 0.7) continue; if (d0 < mn * 0.97) { const rp = Math.min(0.12, (mn - d0) * 0.3) / (d0 || 1); vx -= ox * rp; vz -= oz * rp; if (d0 < 0.02) { vx += Math.cos(u.id * 2.4) * 0.05; vz += Math.sin(u.id * 2.4) * 0.05; } continue; }          // sudah terlanjur menempel: renggang pelan-pelan
          const nd = hyp(ox - vx, oz - vz); if (nd >= mn || nd >= d0) continue;
          const kx = ox / (d0 || 1), kz = oz / (d0 || 1), dp = vx * kx + vz * kz; if (dp > 0) { vx -= dp * kx; vz -= dp * kz; hit = true; } }
        if (!hit) break; if (pass === 1) { vx = 0; vz = 0; } }
      const v1 = hyp(vx, vz); if (v0 > 1e-6 && v1 < v0 * 0.3) { u.jam = tick; u.blk = (u.blk || 0) + dt; if (u.blk > 6) { u.fr = 0.8; u.blk = 0; } } else u.blk = 0;
    }
    if (u.ax !== undefined) { vx = u.ax * 0.45 + vx * 0.55; vz = u.az * 0.45 + vz * 0.55; }
    if (!(u.fr > 0)) for (const o of u.nb) { if (!o.alive || o.esc) continue; const ox = o.x - u.x, oz = o.z - u.z; if (Math.abs(ox) > 2.5 || Math.abs(oz) > 2.5) continue; if ((prio(o) < prio(u) && !o.atk) || (isR(u) && isR(o))) continue; const mn = rad(u) + rad(o), d0 = hyp(ox, oz); if (d0 >= mn || d0 < 1e-6) continue; const nd = hyp(ox - vx, oz - vz); if (nd >= d0) continue; const kx = ox / d0, kz = oz / d0, dp = vx * kx + vz * kz; if (dp > 0) { vx -= dp * kx; vz -= dp * kz; } }       // pengaman akhir: inersia tidak boleh menembus pasukan lain
    u.ax = vx; u.az = vz;
    const nx = u.x + vx, nz = u.z + vz; if (hyp(vx, vz) > 1e-3) u.yaw = Math.atan2(vx, vz);       // arah dihaluskan: tidak zig-zag / bergetar
   const mg = !blkM(u.x, u.z, 0.2) ? 0.2 : !blkM(u.x, u.z, 0.1) ? 0.1 : !blkM(u.x, u.z, 0.03) ? 0.03 : 0, okp = mg > 0 ? (x, z) => !blkM(x, z, mg) : (x, z) => !wallCell(x, z);         // badan tidak boleh menyentuh / menembus bangunan & pagar
   if (okp(nx, nz)) { u.x = nx; u.z = nz; } else if (okp(nx, u.z)) u.x = nx; else if (okp(u.x, nz)) u.z = nz; };   // menyusuri pagar/bangunan bila terhalang
  const sepL = [];
  const nearW = (x, z) => { const fx = x - Math.floor(x), fz = z - Math.floor(z); if (fx > 0.06 && fx < 0.94 && fz > 0.06 && fz < 0.94) return wallCell(x, z); return nearW2(x, z); };
  const nearW2 = (x, z) => wallCell(x, z) || wallCell(x + 0.06, z) || wallCell(x - 0.06, z) || wallCell(x, z + 0.06) || wallCell(x, z - 0.06);                 // sisakan jarak tipis dari pagar agar badan tidak menempel/masuk
  const nudge = (u, dx, dz) => { const nx = u.x + dx, nz = u.z + dz; if (!nearW(nx, nz)) { u.x = nx; u.z = nz; } else if (!nearW(nx, u.z)) u.x = nx; else if (!nearW(u.x, nz)) u.z = nz; };
  const snap = () => { if (!WF) { shots.clear(); blasts.length = 0; return; } frames.push({ t: +t.toFixed(2), u: U.map((u) => [u.id, +u.x.toFixed(2), +u.z.toFixed(2), Math.max(0, Math.round(u.hp)), u.esc ? 2 : u.alive ? 1 : 0, +u.yaw.toFixed(2), u.atk ? 1 : 0, u.wt >= 0 ? u.wt : u.tgt, u.n || 1, u.max]), b: B.map((b) => Math.max(0, Math.round(b.hp))), s: [...shots].map(([i, v]) => [i, v[0], v[1], v[2]]), x: blasts.splice(0), p: PL.length ? PL.map((p) => [p.id, +p.x.toFixed(2), +p.z.toFixed(2), Math.max(0, Math.round(p.hp)), p.alive ? 1 : 0, +p.yaw.toFixed(2), p.atk ? 1 : 0, p.tu && p.tu.alive ? p.tu.id : -1]) : undefined }); shots.clear(); };
  snap();
  while (t < BATTLE.maxSec) {
    const alive = U.filter((u) => u.alive); if (!alive.length) break; if (B.every((b) => !b.alive || !COUNTED(b.type))) break;
    if (alive.every((u) => u.steal && !u.flee && u.tgt < 0 && u.idle > 3)) break;                                    // tinggal pencuri yang terhalang pagar: tidak ada yang bisa dilakukan
    if (wDirty && tick % 10 === 0) { fcache = new Map(); wDirty = false; }
    /* bangunan roboh: sel-nya otomatis tidak padat lagi (dicek dinamis); medan lama tetap dipakai agar hemat CPU */          // bangunan roboh = jalan baru
    if (tick % 2 === 0) { for (const u of alive) u.nb.length = 0; for (let i = 0; i < alive.length; i++) { const p = alive[i]; for (let j = i + 1; j < alive.length; j++) { const q = alive[j]; const dx = p.x - q.x, dz = p.z - q.z; if (dx < 3 && dx > -3 && dz < 3 && dz > -3) { p.nb.push(q); q.nb.push(p); } } } }          // tetangga dekat dihitung tiap 2 tick
    const lead = alive.some((u) => u.t === 'raptor' || u.t === 'trike' || u.t === 'rex');                      // masih ada pembuka jalan?
    bc.fill(0); rc.fill(0); for (const u of alive) { if (u.tgt < 0) continue; if (u.t === 'raptor' || u.t === 'trike' || u.t === 'rex') bc[u.tgt]++; else if (u.t === 'hunter' || u.t === 'flame') rc[u.tgt]++; }
    occ.fill(0); for (const u of alive) { const w = wOf(u); if (w && u.tgt >= 0) occ[u.tgt] += w; }
    if (tick % 5 === 0) rebalance(alive);
    occ.fill(0); for (const u of alive) { const w = wOf(u); if (w && u.tgt >= 0) occ[u.tgt] += w; }       // isi tempat per bangunan dihitung ulang tiap tick (pasukan gugur membebaskan tempat)
    for (const u of alive) {
      if (!u.alive) continue; u.pa = u.atk; u.atk = false; if (u.tgt >= 0) u.wc = 0; u.wt = -1; if (u.stun > 0) { u.stun -= dt; continue; }
      if (u.steal) {                                                                         // pencuri: sasaran = bangunan penghasil bahannya (cadangan: gudang, lalu apa saja); TIDAK bisa menembus pagar
        u.re -= dt;
        if (u.flee) { if (hyp(u.ex - u.x, u.ez - u.z) < 0.35) { u.alive = false; u.esc = true; stolen[u.steal.res] += u.carry; continue; } if (!u.out && (u.x < 0 || u.z < 0 || u.x >= GRID.w || u.z >= GRID.h)) { u.out = true; const e = edgePoint(u.x, u.z); u.ex = e.x; u.ez = e.z; } if (u.out) { moveTo(u, u.ex, u.ez, u.speed * 1.15); continue; } const nx = stepTo(exitField(), u.x, u.z); if (nx) moveTo(u, nx.x + 0.5, nx.z + 0.5, u.speed * 1.15); else moveTo(u, u.ex, u.ez, u.speed * 1.15); continue; }
        if (u.re <= 0 || u.tgt < 0 || !B[u.tgt].alive) {
          u.re = 1; u.tgt = -1; const c0 = cellI(Math.floor(u.x), Math.floor(u.z));
          for (const pass of [u.steal.res, 'store', '*']) { const cand = []; for (const q of B) { if (!q.alive || (pass === '*' ? !COUNTED(q.type) : q.type !== pass)) continue; cand.push([hyp(q.cx - u.x, q.cz - u.z), q]); } cand.sort((a, b) => a[0] - b[0]); let bq = null; for (const [, q] of cand) if (c0 >= 0 && bldField(q, false)[c0] < INF) { bq = q; break; } if (bq) { u.tgt = bq.i; break; } }
        }
        if (u.tgt < 0) {                                                                      // terhalang pagar: berdiri di barisan pemburu (atau pasukan lain) menunggu pagar dijebol
          u.idle = (u.idle || 0) + dt; let ref = null, rd = 1e9; for (const o of U) { if (!o.alive || o.steal) continue; const dd = hyp(o.x - u.x, o.z - u.z) - (o.t === 'hunter' ? 5 : 0); if (dd < rd) { rd = dd; ref = o; } }
          if (ref && hyp(ref.x - u.x, ref.z - u.z) > 0.7 + (u.id % 4) * 0.25) moveTo(u, ref.x, ref.z, u.speed);
          continue;
        }
        u.idle = 0; const bt2 = B[u.tgt], d2 = edgeDist(u, bt2);
        if (d2 <= 0.7) { u.atk = true; u.yaw = Math.atan2(bt2.cx - u.x, bt2.cz - u.z); u.work += dt; if (u.work >= 1.5) { const avail = Math.max(0, Math.floor((npc.loot[u.steal.res] || 0) * 0.6) - claimed[u.steal.res]);   // total curian maks 60% simpanan sasaran
        u.carry = Math.min(u.steal.amt, avail); claimed[u.steal.res] += u.carry; const e = edgePoint(u.x, u.z); u.ex = e.x; u.ez = e.z; u.flee = true; u.tgt = -1; } }
        else if (clearLine(u.x, u.z, bt2.cx, bt2.cz, bt2.i)) moveTo(u, bt2.cx, bt2.cz, Math.min(u.speed, d2 / dt));
        else { const nx = stepTo(bldField(bt2, false), u.x, u.z); if (nx) moveTo(u, nx.x + 0.5, nx.z + 0.5, u.speed); }
        continue;
      }
      const ranged = u.t === 'hunter' || u.t === 'flame';
      u.re -= dt; const cur = u.tgt >= 0 ? B[u.tgt] : null; if (!cur || !cur.alive) { if (u.tgt >= 0 || u.re <= 0) { setTgt(u, pick(u)); u.re = 0.5; } }                  // sasaran dipertahankan sampai hancur (tidak gonta-ganti = tidak gedek)
      let anc = null;
      if (ranged && lead) {                                                                  // penembak dibagi rata ke bangunan yang sedang dikeroyok pembuka jalan (minimal 2 per bangunan bila cukup), lalu bertahan di sasaran itu
        const ct = u.tgt >= 0 ? B[u.tgt] : null;
        if (!ct || !ct.alive || !bc[u.tgt]) { let bi = -1, bs = 1e9; for (let i = 0; i < B.length; i++) { if (!bc[i] || !B[i].alive) continue; const sc = (rc[i] >= 2 ? 100 + rc[i] * 3 : rc[i] * 6) + hyp(B[i].cx - u.x, B[i].cz - u.z) * 0.15; if (sc < bs) { bs = sc; bi = i; } } if (bi >= 0) { setTgt(u, bi); rc[bi]++; } }
        if (u.an2 && u.an2.alive && u.an2.tgt === u.tgt && tick - u.an2t < 5) anc = u.an2; else { let bd2 = 1e9; for (const o of U) { if (!o.alive || o.tgt !== u.tgt || (o.t !== 'raptor' && o.t !== 'trike' && o.t !== 'rex')) continue; const dd = hyp(o.x - u.x, o.z - u.z); if (dd < bd2) { bd2 = dd; anc = o; } } if (!anc) anc = anchorOf(u); u.an2 = anc; u.an2t = tick; }
      }          // penembak menyerang sasaran yang sama dengan pembuka jalan di dekatnya
      if (ranged && (u.blk || 0) > 0.4) { let ob = null, od = 1e9; for (const q of B) { if (!q.alive || !COUNTED(q.type)) continue; const dd = edgeDist(u, q); if (dd <= u.range && dd < od) { od = dd; ob = q; } } if (ob) setTgt(u, ob.i); }          // terhalang antrean: tembak bangunan apa pun yang sudah dalam jangkauan
      const wait = u.tgt < 0 && wOf(u) > 0, b = u.tgt >= 0 ? B[u.tgt] : (wait ? nearestB(u) : null); if (!b) continue;
      const d = edgeDist(u, b), reach = u.range > 1.5 ? u.range : Math.max(0.6, rad(u) + 0.1);
      if (wait && d <= 3) { u.jam = tick; u.wait2 = tick; u.wc = (u.wc || 0) + dt; continue; }                                                         // tidak kebagian tempat: diam menunggu antrean di dekat bangunan
      if (d <= reach && ranged && lead && anc && ahead(u, b, anc)) { const da = hyp(anc.x - u.x, anc.z - u.z); if (da > 1.2) moveTo(u, anc.x, anc.z, u.speed * 0.8); }        // pemburu/penembak api tidak boleh di depan pembuka jalan: mundur dulu sampai dilindungi
      else if (d <= reach && !wait && petHit(u)) { /* sedang membalas peliharaan */ }
      else if (d <= reach && !wait) { b.hp -= u.dps * dt; u.atk = true;
        if (u.splash) for (const o of B) { if (o === b || !o.alive || o.type === 'trap') continue; if (hyp(o.cx - b.cx, o.cz - b.cz) <= u.splash + o.s / 2) { o.hp -= u.dps * dt * 0.5; if (o.hp <= 0) { o.alive = false; shots.delete(o.i); if (o.type === 'hall') hallDown = true; } } }                       // api: kerusakan area (50%) pada bangunan di sekitar sasaran
        u.yaw = Math.atan2(b.cx - u.x, b.cz - u.z); if (b.hp <= 0 && b.alive) { b.alive = false; shots.delete(b.i); if (b.type === 'hall') hallDown = true; } }
      else if (ranged && lead && hold(u, b, anc)) { /* penembak menunggu di belakang pembuka jalan */ }
      else if (clr(u, b)) moveTo(u, b.cx, b.cz, Math.min(u.speed, d / dt));
      else {                                                                               // pagar menghalangi: bila ADA jalan terbuka (celah / pagar yang sudah roboh) ikuti jalan itu, TIDAK memakan pagar lagi; bila benar-benar tertutup, robohkan satu pagar bersama
        const nx = stepTo(bldField(b, true), u.x, u.z);                                    // jalur termurah: lewat celah bila dekat, atau langsung menjebol pagar terdekat bila memutar terlalu jauh
        if (!nx) moveTo(u, b.cx, b.cz, u.speed);
        else if (solid(nx.n) && idxAt(nx.n) !== b.i) {
          if (ranged && lead) { const an = anchorOf(u); if (an && hyp(an.x - u.x, an.z - u.z) > 1.5) moveTo(u, an.x, an.z, u.speed * 0.8); continue; }            // pemburu / penombak api tidak merobohkan pagar selama ada pembuka jalan
          let w = B[idxAt(nx.n)]; const bg = breachG[u.g]; if (bg && bg.alive && bg !== w && hyp(bg.cx - w.cx, bg.cz - w.cz) <= 7 && (edgeDist(u, bg) <= 0.8 || clearLine(u.x, u.z, bg.cx, bg.cz))) { w = bg; if (edgeDist(u, w) > 0.8) { moveTo(u, w.cx, w.cz, u.speed); continue; } } else if (!bg || !bg.alive) breachG[u.g] = w;     // satu titik masuk per rombongan
          w.hp -= u.dps * dt; u.atk = true; u.wt = w.i; u.yaw = Math.atan2(w.cx - u.x, w.cz - u.z); if (w.hp <= 0 && w.alive) { w.alive = false; if (w.type === 'wall') wallIdx[cellI(Math.floor(w.x), Math.floor(w.y))] = -1; else if (w.type === 'hall') hallDown = true; fcache = new Map(); wDirty = false; shots.delete(w.i); }     // jalur langsung dihitung ulang: begitu celah terbuka, tak ada yang menggigit pagar lain
        }
        else moveTo(u, nx.x + 0.5, nx.z + 0.5, u.speed);
      }
    }
    if (tick % 2 === 0) for (const u of U) {                                                                       // yang lebih kecil/menunggu memberi jalan pada yang lebih besar (tidak menyumbat celah / jalan)
      if (!u.alive || u.esc || u.atk) continue; const pu = prio(u);
      for (const o of u.nb) { if (!o.alive || o.esc || (prio(o) <= pu && !(isR(u) && isR(o)))) continue; const ox = u.x - o.x, oz = u.z - o.z; if (Math.abs(ox) > 1.8 || Math.abs(oz) > 1.8) continue; const mn = (rad(u) + rad(o)) * 1.12, d = hyp(ox, oz); if (d >= mn) continue; const k = Math.min(0.2, (mn - d) * 0.5) / (d || 1), ax = d < 1e-6 ? Math.cos(u.id) : ox, az = d < 1e-6 ? Math.sin(u.id) : oz, nx2 = u.x + ax * k, nz2 = u.z + az * k; if (!blkM(nx2, nz2, 0.12)) { u.x = nx2; u.z = nz2; } }
    }
    if (tick % 10 === 0) for (const u of U) {                                                // penjaga macet: tidak menyerang & hampir tidak berpindah selama 3 dtk -> lepas dari penghindaran sementara dan menyamping
      if (!u.alive || u.esc || u.steal) continue; if (u.wxt === undefined || t - u.wxt >= 3) { if (u.wxt !== undefined && !u.atk && u.tgt >= 0 && hyp(u.x - u.wx, u.z - u.wz) < 0.3 && !(u.wait2 > tick - 12)) { let q = false; for (const o of U) if (o !== u && o.alive && !o.esc && o.atk && hyp(o.x - u.x, o.z - u.z) < 2.2) { q = true; break; } if (q) { u.blk = 2; } else { u.fr = 1.5; u.sd = 1.5; u.blk = 0; } } u.wx = u.x; u.wz = u.z; u.wxt = t; }
    }
    if (false) { /* (digantikan penghindaran di moveTo) tabrakan antar pasukan: tiap pasukan punya badan (radius); yang tidak muat TIDAK bertumpuk, melainkan saling dorong halus sehingga mengantri/berbaris. Yang sedang menyerang bertahan di tempat, yang masih berjalan mengalah. */
      const S = sepL; S.length = 0; for (const u of U) if (u.alive && !u.esc) S.push(u); for (let i = 1; i < S.length; i++) { const v = S[i]; let j = i - 1; while (j >= 0 && S[j].x > v.x) { S[j + 1] = S[j]; j--; } S[j + 1] = v; }
      for (let i = 0; i < S.length; i++) { const p = S[i], rp = SEPR[p.t] || 0.35;
        for (let j = i + 1; j < S.length; j++) { const q = S[j]; if (q.x - p.x > 1.6) break;
          const mn = rp + (SEPR[q.t] || 0.35); let dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz); if (d >= mn) continue; if (d < 0.02) { const a = (p.id * 2.399 + q.id * 1.7); dx = Math.cos(a); dz = Math.sin(a); d = 1; }
          const ov = (mn - d) * 0.7, pa = p.atk || p.stun > 0, qa = q.atk || q.stun > 0; let wp = 0.5, wq = 0.5; if (pa && !qa) { wp = 0.05; wq = 0.95; } else if (qa && !pa) { wp = 0.95; wq = 0.05; } else if (pa && qa) { wp = 0.15; wq = 0.15; }
          nudge(p, dx / d * ov * 2 * wp, dz / d * ov * 2 * wp); nudge(q, -dx / d * ov * 2 * wq, -dz / d * ov * 2 * wq); } } }
    for (const p of PL) {
      if (!p.alive) continue; p.atk = false; let tg = p.tu;
      if (!tg || !tg.alive || tg.esc || hyp(tg.x - p.hx, tg.z - p.hz) > PET_LEASH) { tg = null; let bd = 1e9; for (const u of U) { if (!u.alive || u.esc) continue; const d = hyp(u.x - p.x, u.z - p.z); if (d <= PET_AGGRO && d < bd && hyp(u.x - p.hx, u.z - p.hz) <= PET_LEASH) { bd = d; tg = u; } } p.tu = tg; }
      let gx = p.hx, gz = p.hz, sp = p.speed * 0.8;
      if (tg) {
        const d = hyp(tg.x - p.x, tg.z - p.z), reach = p.range > 0 ? p.range : p.r + rad(tg) + 0.15; p.yaw = Math.atan2(tg.x - p.x, tg.z - p.z);
        if (d <= reach) { tg.hp -= p.dps * dt; tg.pg = tick; p.atk = true; if (p.splash) for (const o of U) { if (o === tg || !o.alive || o.esc) continue; if (hyp(o.x - tg.x, o.z - tg.z) <= p.splash) { o.hp -= p.dps * dt * 0.5; o.pg = tick; if (o.hp <= 0) o.alive = false; } } if (tg.hp <= 0) tg.alive = false; continue; }
        gx = tg.x; gz = tg.z; sp = p.speed;
      }
      const dx = gx - p.x, dz = gz - p.z, dd = hyp(dx, dz); if (dd < 0.25) continue;
      const st = Math.min(sp * dt, dd), vx = dx / dd * st, vz = dz / dd * st; p.yaw = Math.atan2(vx, vz);
      const pb = (x, z) => { const c = cellI(Math.floor(x), Math.floor(z)); return c >= 0 && solIdx[c] >= 0 && B[solIdx[c]].alive; };
      if (!pb(p.x + vx, p.z + vz)) { p.x += vx; p.z += vz; } else if (!pb(p.x + vx, p.z)) p.x += vx; else if (!pb(p.x, p.z + vz)) p.z += vz; else { const sx = -vz * 1.5, sz = vx * 1.5; if (!pb(p.x + sx, p.z + sz)) { p.x += sx; p.z += sz; } }
    }
    for (const b of DEF) {
      if (!b.alive) continue;
      if (b.type === 'tower' || b.type === 'fire') { let tg = b.tg && b.tg.alive && tick - b.tgt0 < 3 && hyp(b.tg.x - b.cx, b.tg.z - b.cz) <= b.range ? b.tg : null; if (!tg) { let bd = 1e9; for (const u of U) { if (!u.alive) continue; const d = hyp(u.x - b.cx, u.z - b.cz); if (d <= b.range && d < bd) { bd = d; tg = u; } } b.tg = tg; b.tgt0 = tick; } if (tg) { tg.hp -= b.dps * dt; if (WF) shots.set(b.i, [tg.id, +tg.x.toFixed(2), +tg.z.toFixed(2)]); if (tg.hp <= 0) tg.alive = false; if (b.splash) for (const u of U) { if (u === tg || !u.alive) continue; if (hyp(u.x - tg.x, u.z - tg.z) <= b.splash) { u.hp -= b.dps * dt * 0.5; if (u.hp <= 0) u.alive = false; } } } }
      else if (b.type === 'trap') { const hit = U.filter((u) => u.alive && hyp(u.x - b.cx, u.z - b.cz) < (b.range || 1.0)); if (hit.length) { b.alive = false; blasts.push(b.i); for (const u of U) if (u.alive && hyp(u.x - b.cx, u.z - b.cz) < b.area) { u.hp -= b.dmg; u.stun = Math.max(u.stun, b.stun); if (u.hp <= 0) u.alive = false; } } }
    }
    if (tick % 5 === 0) for (const w of B) if (w.type === 'wall' && !w.alive) { const c = cellI(Math.floor(w.x), Math.floor(w.y)); if (c >= 0 && wallIdx[c] >= 0) { wallIdx[c] = -1; wDirty = true; } }   // pagar yang roboh karena percikan api
    t += dt; tick++; if (tick % BATTLE.frameEvery === 0) snap();
  }
  snap();
  const dead = B.filter((b) => COUNTED(b.type) && !b.alive).length, pct = total ? dead / total : 0, stars = (pct >= 0.5 ? 1 : 0) + (hallDown ? 1 : 0) + (pct >= 1 ? 1 : 0);
  const lost = {}; for (const u of U) if (!u.alive && !u.esc) lost[u.t] = (lost[u.t] || 0) + (u.n || 1);
  const loot = {}; for (const k of ['meat', 'wood', 'stone']) loot[k] = Math.min(npc.loot[k] || 0, Math.floor((npc.loot[k] || 0) * pct * BATTLE.loot) + stolen[k]);
  return { result: { npc: npcId, stars, pct: +pct.toFixed(3), hall: hallDown, lost, loot, stolen, sec: +t.toFixed(1), n, pts: pts.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) }, frames, buildings: B.map((b) => ({ type: b.type, lv: b.lv, x: b.x, y: b.y, s: b.s, max: b.max })), units: U.map((u) => ({ id: u.id, t: u.t, max: u.max, lv: u.lv })), pets: PL.map((p) => ({ k: p.k, max: p.max })) };
}
