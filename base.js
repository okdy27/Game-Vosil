/* base.js - Vosil Base (Fase 1-2): basis pribadi di grid isometrik + ekonomi (bahan, timer bangun/upgrade, produksi offline).
 * Aturan dibaca dari base-config.js & base-logic.js (sama persis dengan yang dipakai server). Server otoritatif: klien mengirim AKSI, server membalas keadaan benar.
 * Klien menjalankan aksi yang sama secara lokal lebih dulu (instan), lalu menyelaraskan diri dengan jawaban server. */
const BaseView = (() => {
  'use strict';
  const V = (() => { try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch (e) { return ''; } })();
  const $ = (id) => document.getElementById(id);
  const tr = (k, p) => { try { return L.t(k, p); } catch (e) { return k; } };
  const ICON = { hall: '🛖', meat: '🍖', wood: '🪵', stone: '🪨', store: '📦', tower: '🏹', fire: '🔥', wall: '🚧', camp: '⛺', trap: '🕳️' };
  const RICON = { meat: '🍖', wood: '🪵', stone: '🪨' };
  const ORDER = ['meat', 'wood', 'stone', 'store', 'tower', 'fire', 'wall', 'camp', 'trap'];
  const LS = 'vosil_base_v2';
  const devId = () => { let a = ''; try { a = localStorage.getItem('vosil_did') || ''; } catch (e) { /* abaikan */ } if (!/^[a-f0-9]{24}$/.test(a)) { a = ''; for (let i = 0; i < 24; i++) a += Math.floor(Math.random() * 16).toString(16); try { localStorage.setItem('vosil_did', a); } catch (e) { /* abaikan */ } } return a; };

  let cfg = null, logic = null, battle = null, loading = null;
  const S = { ext: { n: 1, dx: 1, dy: 0 }, padMode: 'add', pk: 0, on: false, b: null, held: null, ghost: null, sel: -1, rot: 0, vw: { z: 1, yaw: 0, px: 0, pz: 0, tz: 1, tyaw: 0, tpx: 0, tpz: 0 }, ptrs: new Map(), shov: [], lastR: 0, status: 'loading', online: false, off: 0, q: [], inflight: false, msg: '', msgT: 0, r: null, cv: null, scene: null, cam: null, world: null, selG: null, gridG: null, marks: [], raf: 0, w: 0, h: 0, fail: false, tapDown: null, T: null, tm: 0, clock: 0, last: 0, sig: '' };
  const now = () => Date.now() + S.off;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const fmtT = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0') : m + ':' + String(x).padStart(2, '0'); };
  const costStr = (c) => Object.keys(c).filter((k) => c[k] > 0).map((k) => RICON[k] + c[k]).join(' ') || '🆓';

  function init() {
    if (loading) return loading;
    const viaBlob = async () => {                                                    // ambil modul TANPA cache basi (World app menyimpan file lama) & satukan satu salinan config/battle/logic
      const get = async (n) => { const r = await fetch(n + '?v=' + V, { cache: 'no-cache' }); if (!r.ok) throw new Error(n); return r.text(); };
      const url = (t) => URL.createObjectURL(new Blob([t], { type: 'text/javascript' })), sub = (t, from, to) => t.replace(new RegExp('([\'"])\\./' + from.replace('.', '\\.') + '\\1', 'g'), JSON.stringify(to));
      const cu = url(await get('base-config.js')), bu = url(sub(await get('battle.js'), 'base-config.js', cu)), lu = url(sub(sub(await get('base-logic.js'), 'base-config.js', cu), 'battle.js', bu));
      return await Promise.all([import(cu), import(lu), import(bu)]);
    };
    const viaUrl = () => Promise.all([import('./base-config.js?v=' + V), import('./base-logic.js?v=' + V), import('./battle.js?v=' + V)]);
    loading = viaBlob().catch(() => viaUrl()).then(([c, l, bt]) => { cfg = c; logic = l; battle = bt; try { l.setAward(false); } catch (e) { /* abaikan */ } });
    loading.catch(() => { loading = null; });
    return loading;
  }

  // ---------- model bangunan: gabungan bentuk dasar bertekstur warna, bayangan, detail kecil ----------
  const COL = { wood: 0x7a5636, woodL: 0x9a6f43, woodD: 0x4e3420, thatch: 0xcfa94f, thatchD: 0xa57f2f, stone: 0x8a9096, stoneD: 0x646a70, hide: 0xd2bd98, hideD: 0x9c8460, bone: 0xefe6d2, meat: 0xb3322a, meatD: 0x7d1f1a, fire: 0xff8f1f, flame: 0xffd54f, red: 0xc62828, dirt: 0x7b6244, leaf: 0x4f7f3f, dark: 0x1d130b, gold: 0xf2c14e };
  let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const jc = (c, a) => { const k = 1 + (rnd() - 0.5) * a, r = Math.min(255, ((c >> 16) & 255) * k), g = Math.min(255, ((c >> 8) & 255) * k), b = Math.min(255, (c & 255) * k); return (r << 16) | (g << 8) | (b | 0); };
  function mk(g) {
    const T = S.T;
    const part = (geo, c, x, y, z, o) => { o = o || {}; const m = new T.Mesh(geo, o.basic ? new T.MeshBasicMaterial({ color: c }) : new T.MeshLambertMaterial({ color: o.nj ? c : jc(c, 0.12) })); m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz; if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]); if (!o.basic) { m.castShadow = true; m.receiveShadow = true; } g.add(m); return m; };
    return { part, C: (a, b, h, n) => new T.CylinderGeometry(a, b, h, n || 8), B: (w, h, d) => new T.BoxGeometry(w, h, d), K: (r, h, n) => new T.ConeGeometry(r, h, n || 8), SP: (r) => new T.SphereGeometry(r, 10, 8), TOR: (r, t) => new T.TorusGeometry(r, t, 6, 20), DO: (r) => new T.DodecahedronGeometry(r) };
  }
  function fire(M, g, x, z, k) { const { part, K, DO } = M; k = k || 1; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; part(DO(0.1 * k), COL.stoneD, x + Math.sin(a) * 0.26 * k, 0.07 * k, z + Math.cos(a) * 0.26 * k); } part(K(0.14 * k, 0.42 * k, 5), COL.fire, x, 0.25 * k, z, { basic: true }); part(K(0.09 * k, 0.3 * k, 5), COL.flame, x + 0.04 * k, 0.28 * k, z, { basic: true }); part(K(0.16 * k, 0.04, 8), 0x2b2118, x, 0.02, z, { nj: true }); }
  // tanda tingkat bangunan Lv4+: panji di sudut depan; warna = tingkat (perunggu 4-6, perak 7-9, emas 10-12, ungu 13-15), jumlah bintik di puncak = urutan dalam tingkat
  function tierMark(M, size, lv) {
    const { part, C, B, SP } = M, tier = Math.min(3, Math.floor((lv - 4) / 3)), col = [0xcd7f32, 0xcfd8dc, 0xffc107, 0xab47bc][tier], pips = ((lv - 4) % 3) + 1, h = size / 2 - 0.18, x = h, z = h, top = Math.min(2.6, 1.3 + size * 0.25);
    part(C(0.035, 0.04, top, 6), COL.woodD, x, top / 2, z, { nj: true });
    part(B(0.5, 0.3, 0.03), col, x - 0.27, top - 0.2, z, { nj: true });
    for (let i = 0; i < pips; i++) part(SP(0.06), col, x, top + 0.07 + i * 0.13, z, { nj: true, basic: tier >= 2 });
    if (tier >= 3) part(SP(0.1), 0xe1bee7, x, top + 0.1 + pips * 0.13, z, { basic: true, an: 'sp' });
  }
  // hiasan Pondok Utama TH4..TH10: tiap level menambah sedikit detail; obor menyala & kristal berputar (animasi ringan)
  function hallEx(M, lv) {
    const { part, C, B, K, SP, TOR } = M, torch = (x, z) => { part(C(0.04, 0.05, 1.0, 6), COL.woodD, x, 0.5, z); part(K(0.11, 0.3, 5), COL.fire, x, 1.15, z, { basic: true, an: 'fl' }); };
    if (lv >= 4) { torch(-0.8, 1.65); torch(0.8, 1.65); }
    if (lv >= 5) [-1, 1].forEach((a) => { part(C(0.04, 0.05, 2.1, 6), COL.woodD, a * 1.25, 1.05, 1.75); part(B(0.42, 0.62, 0.03), a < 0 ? COL.red : COL.gold, a * 1.25 + a * 0.23, 1.75, 1.75, { nj: true }); });
    if (lv >= 6) { part(C(2.15, 2.25, 0.12, 20), COL.stone, 0, 0.07, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; part(B(0.34, 0.3, 0.34), COL.stoneD, Math.sin(a) * 2.2, 0.15, Math.cos(a) * 2.2, { ry: a }); } }
    if (lv >= 7) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; part(K(0.07, 0.5, 5), COL.bone, Math.sin(a) * 0.95, 3.15, Math.cos(a) * 0.95, { rx: Math.cos(a) * 0.55, rz: -Math.sin(a) * 0.55 }); }
    if (lv >= 8) part(TOR(1.15, 0.06), COL.gold, 0, 3.45, 0, { rx: Math.PI / 2, nj: true });
    if (lv >= 9) { torch(-1.9, 1.9); torch(1.9, 1.9); torch(-1.9, -1.9); torch(1.9, -1.9); }
    if (lv >= 10) { part(K(0.2, 0.46, 4), 0x4fc3f7, 0, 4.95, 0, { basic: true, an: 'sp' }); part(K(0.2, 0.46, 4), 0x4fc3f7, 0, 4.5, 0, { basic: true, rx: Math.PI, an: 'sp' }); part(TOR(0.42, 0.03), 0x81d4fa, 0, 4.72, 0, { basic: true, rx: Math.PI / 2, an: 'sp' }); }
    if (lv >= 11) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => part(K(0.09, 0.45, 5), COL.gold, a * 1.15, 2.7, c * 1.15, { nj: true }));
    if (lv >= 12) [-1, 1].forEach((a) => { part(C(0.04, 0.05, 3.0, 6), COL.woodD, a * 1.55, 1.5, -1.7); part(B(0.5, 0.8, 0.03), 0x4fc3f7, a * 1.55 + a * 0.27, 2.55, -1.7, { nj: true }); });
    if (lv >= 13) [-1, 1].forEach((a) => { part(B(0.34, 1.5, 0.34), COL.stone, a * 0.75, 0.75, 1.95); part(B(0.44, 0.12, 0.44), COL.stoneD, a * 0.75, 1.55, 1.95); });
    if (lv >= 14) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; part(SP(0.12), COL.bone, Math.sin(a) * 2.1, 0.14, Math.cos(a) * 2.1, { nj: true }); }
    if (lv >= 15) part(TOR(1.55, 0.07), COL.gold, 0, 1.0, 0, { rx: Math.PI / 2, nj: true });
    if (lv >= 16) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c], i) => part(K(0.13, 0.5, 4), 0x66bb6a, a * 1.85, 0.55, c * 1.85, { basic: true, an: 'sp' }));
    if (lv >= 17) part(TOR(2.0, 0.07), 0xff5722, 0, 0.08, 0, { rx: Math.PI / 2, basic: true });
    if (lv >= 18) [-1, 1].forEach((a) => part(K(0.16, 1.6, 6), COL.bone, a * 1.7, 2.7, 0, { rz: -a * 0.5, nj: true }));
    if (lv >= 19) [[0, 5.5, 0.8], [0.7, 5.2, -0.5], [-0.7, 5.0, -0.4]].forEach(([x, y, z]) => part(K(0.12, 0.34, 4), 0xce93d8, x, y, z, { basic: true, an: 'sp' }));
    if (lv >= 20) {                                                  // EPIC: halo emas besar, kolom api ungu-emas, cincin aura
      part(TOR(1.9, 0.1), COL.gold, 0, 6.2, 0, { rx: Math.PI / 2, basic: true });
      part(TOR(1.5, 0.05), 0xffeb3b, 0, 6.2, 0, { rx: Math.PI / 2, basic: true, an: 'sp' });
      part(K(0.42, 1.6, 7), 0x8e24aa, 0, 6.2, 0, { basic: true, an: 'fl' }); part(K(0.26, 1.2, 7), 0xffd54f, 0, 6.1, 0, { basic: true, an: 'fl' });
      part(TOR(2.25, 0.06), 0xab47bc, 0, 0.1, 0, { rx: Math.PI / 2, basic: true });
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => part(K(0.2, 0.7, 6), 0xff6f00, a * 1.95, 1.4, c * 1.95, { basic: true, an: 'fl' }));
    }
    if (lv >= 22) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, c]) => part(K(0.14, 1.3, 5), COL.gold, a * 1.95, 3.1, c * 1.95, { nj: true }));       // TH21-30: LEGENDARY, makin megah tiap tingkat
    if (lv >= 24) part(TOR(2.5, 0.09), 0xffd54f, 0, 6.9, 0, { rx: Math.PI / 2, basic: true, an: 'sp' });
    if (lv >= 26) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; part(K(0.16, 0.42, 4), 0xce93d8, Math.sin(a) * 1.4, 7.6, Math.cos(a) * 1.4, { basic: true, an: 'sp' }); }
    if (lv >= 28) part(TOR(2.7, 0.08), 0xff7043, 0, 0.12, 0, { rx: Math.PI / 2, basic: true, an: 'sp' });
    if (lv >= 30) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; part(K(0.1, 0.9, 5), COL.gold, Math.sin(a) * 0.8, 6.6, Math.cos(a) * 0.8, { rx: Math.cos(a) * 0.4, rz: -Math.sin(a) * 0.4, nj: true }); }
    if (lv >= 32) [-1, 1].forEach((a) => part(K(0.2, 2.2, 6), 0x4fc3f7, a * 2.3, 1.3, 0, { nj: true }));                       // TH31-40: MYTHIC
    if (lv >= 34) part(TOR(3.0, 0.08), 0x4fc3f7, 0, 7.4, 0, { rx: Math.PI / 2, basic: true, an: 'sp' });
    if (lv >= 36) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.4; part(K(0.14, 0.5, 4), 0x80deea, Math.sin(a) * 2.6, 1.2, Math.cos(a) * 2.6, { basic: true, an: 'sp' }); }
    if (lv >= 38) part(K(0.5, 2.0, 7), 0xffffff, 0, 8.0, 0, { basic: true, an: 'fl' });
    if (lv >= 40) { part(TOR(3.4, 0.12), COL.gold, 0, 8.6, 0, { rx: Math.PI / 2, basic: true }); part(TOR(3.9, 0.07), 0xab47bc, 0, 0.14, 0, { rx: Math.PI / 2, basic: true, an: 'sp' }); }
  }
  function scaffold(M, g, s) {
    const { part, C, B } = M, h = s / 2 - 0.15; part(C(s * 0.46, s * 0.46, 0.06, 16), COL.dirt, 0, 0.03, 0);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => part(C(0.07, 0.08, 1.3, 6), COL.wood, a * h, 0.65, b * h));
    [-1, 1].forEach((b) => { part(B(h * 2, 0.07, 0.07), COL.woodL, 0, 1.05, b * h); part(B(h * 2, 0.07, 0.07), COL.woodL, 0, 0.55, b * h); });
    [-1, 1].forEach((a) => part(B(0.07, 0.07, h * 2), COL.woodL, a * h, 1.2, 0));
    for (let i = 0; i < 4; i++) part(B(0.7, 0.07, 0.22), COL.woodL, -h * 0.3, 0.05 + i * 0.07, h * 0.35, { ry: 0.2 });
    part(B(0.5, 0.22, 0.4), COL.hideD, h * 0.4, 0.11, -h * 0.2);
  }
  const BUILD = {
    hall(M, g, lv) {
      const { part, C, B, K, SP, TOR, DO } = M;
      part(C(1.6, 1.7, 0.3, 18), COL.stoneD, 0, 0.15, 0);
      if (lv >= 2) part(C(1.75, 1.85, 0.22, 18), COL.stone, 0, 0.11, 0);
      part(C(1.3, 1.35, 1.5, 18), COL.wood, 0, 1.05, 0);
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; part(B(0.13, 1.5, 0.06), i % 2 ? COL.woodL : COL.wood, Math.sin(a) * 1.34, 1.05, Math.cos(a) * 1.34, { ry: a }); }
      part(TOR(1.34, 0.05), COL.woodD, 0, 0.6, 0, { rx: Math.PI / 2, nj: true }); part(TOR(1.34, 0.05), COL.woodD, 0, 1.5, 0, { rx: Math.PI / 2, nj: true });
      part(K(2.05, 1.25, 18), COL.thatch, 0, 2.35, 0); part(K(1.4, 1.1, 18), COL.thatchD, 0, 3.15, 0); part(TOR(1.95, 0.07), COL.thatchD, 0, 1.78, 0, { rx: Math.PI / 2, nj: true });
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; part(C(0.025, 0.03, 1.1, 4), COL.thatchD, Math.sin(a) * 1.0, 2.35, Math.cos(a) * 1.0, { rx: Math.cos(a) * 0.9, rz: -Math.sin(a) * 0.9, nj: true }); }
      part(C(0.04, 0.05, 0.8, 6), COL.woodD, 0, 3.95, 0); part(B(0.5, 0.3, 0.03), COL.red, 0.27, 4.15, 0, { nj: true });
      part(B(0.82, 1.2, 0.1), COL.woodD, 0, 0.9, 1.3); part(B(0.62, 1.0, 0.12), COL.dark, 0, 0.82, 1.32, { nj: true });
      part(SP(0.17), COL.bone, 0, 1.78, 1.36); part(K(0.06, 0.3, 5), COL.bone, -0.2, 1.9, 1.32, { rz: 1.0 }); part(K(0.06, 0.3, 5), COL.bone, 0.2, 1.9, 1.32, { rz: -1.0 });
      fire(M, g, 0, 1.78, 1);
      if (lv >= 2) [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const x = a * 1.72, z = b * 1.72; part(C(0.1, 0.13, 1.7, 7), COL.woodD, x, 0.85, z); part(B(0.26, 0.12, 0.26), i % 2 ? COL.red : COL.gold, x, 1.1, z); part(SP(0.14), COL.bone, x, 1.8, z); });
      if (lv >= 4) hallEx(M, lv);
      if (lv >= 3) { part(K(2.2, 0.35, 18), COL.thatch, 0, 1.95, 0); part(K(0.07, 0.6, 5), COL.bone, -0.22, 3.9, 0, { rz: 0.7 }); part(K(0.07, 0.6, 5), COL.bone, 0.22, 3.9, 0, { rz: -0.7 }); part(SP(0.12), COL.gold, 0, 4.4, 0); }
    },
    meat(M, g, lv) {
      const { part, C, B, K, SP, DO } = M;
      part(C(1.0, 1.0, 0.06, 16), COL.dirt, 0, 0.03, 0);
      const rows = lv >= 2 ? [-0.5, 0.0, 0.5] : [-0.4, 0.4];
      [-0.8, 0.8].forEach((x) => rows.forEach((z) => part(C(0.045, 0.055, 1.35, 6), COL.wood, x, 0.68, z)));
      rows.forEach((z) => { part(C(0.035, 0.035, 1.7, 6), COL.woodL, 0, 1.3, z, { rz: Math.PI / 2 }); for (let i = 0; i < 4; i++) { const x = -0.55 + i * 0.37; part(SP(0.13), i % 2 ? COL.meat : COL.meatD, x, 0.98, z, { s: [0.9, 1.9, 0.7] }); part(C(0.01, 0.01, 0.2, 4), COL.woodD, x, 1.22, z); } });
      fire(M, g, 0, 0.75, 0.9);
      part(B(0.75, 0.03, 0.5), COL.hide, -0.55, 0.04, 0.7, { ry: 0.3 }); for (let i = 0; i < 3; i++) part(C(0.035, 0.035, 0.3, 5), COL.bone, 0.65 + i * 0.05, 0.05 + i * 0.04, 0.55 - i * 0.1, { rz: Math.PI / 2, ry: i });
      part(SP(0.12), COL.bone, 0.8, 0.12, 0.75);
      if (lv >= 3) { part(K(0.8, 0.8, 6), COL.hide, -0.55, 0.4, -0.7); part(B(0.3, 0.45, 0.05), COL.dark, -0.55, 0.22, -0.28, { nj: true }); }
    },
    wood(M, g, lv) {
      const { part, C, B, K } = M;
      part(C(1.0, 1.0, 0.06, 16), COL.dirt, 0, 0.03, 0);
      [3, 2, 1].forEach((n, r) => { for (let i = 0; i < n; i++) part(C(0.17, 0.17, 1.3, 8), COL.wood, (i - (n - 1) / 2) * 0.35, 0.18 + r * 0.31, 0.55, { rz: Math.PI / 2 }); });
      [-0.65, 0.65].forEach((x) => part(B(0.06, 0.55, 0.06), COL.woodD, x, 0.3, 0.55));
      part(C(0.3, 0.33, 0.42, 10), COL.woodL, -0.55, 0.21, -0.35); part(C(0.03, 0.03, 0.75, 5), COL.woodD, -0.55, 0.75, -0.35, { rz: 0.45 }); part(B(0.22, 0.15, 0.05), COL.stone, -0.7, 1.05, -0.35, { rz: 0.45 });
      [-0.15, 0.15].forEach((z) => part(B(0.06, 0.6, 0.06), COL.woodD, 0.1, 0.3, -0.5 + z, { rz: z > 0 ? 0.4 : -0.4 })); part(C(0.12, 0.12, 1.0, 8), COL.wood, 0.1, 0.62, -0.5, { rz: Math.PI / 2 });
      for (let i = 0; i < 6; i++) part(B(0.8, 0.05, 0.28), COL.woodL, 0.55, 0.05 + i * 0.055, -0.45, { ry: i * 0.05 - 0.1 });
      for (let i = 0; i < 6; i++) part(B(0.1, 0.02, 0.05), COL.woodL, -0.1 + rnd() * 1.0, 0.04, -0.1 + rnd() * 0.5, { ry: rnd() * 3, nj: true });
      if (lv >= 2) { [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.0], [-0.9, 0.0]].forEach(([x, z]) => part(C(0.05, 0.06, 1.5, 6), COL.woodD, x, 0.75, z)); part(K(1.5, 0.6, 4), COL.thatch, 0, 1.75, -0.45, { ry: Math.PI / 4, s: [1, 1, 0.65] }); }
    },
    stone(M, g, lv) {
      const { part, C, B, K, DO } = M;
      part(C(1.0, 1.0, 0.05, 14), 0x6f6a60, 0, 0.025, 0);
      part(DO(0.75), 0x8b9197, -0.35, 0.55, -0.25, { s: [1.0, 0.95, 0.9] }); part(DO(0.55), 0x757b81, 0.25, 0.4, -0.55); part(DO(0.45), 0x9aa0a6, -0.75, 0.3, 0.2); part(K(0.45, 0.9, 5), 0x7d838a, 0.3, 0.55, -0.1);
      for (let i = 0; i < 4; i++) part(B(0.5, 0.12, 0.35), i % 2 ? 0x9ea4a9 : 0x8b9197, 0.65, 0.08 + i * 0.12, 0.55, { ry: i * 0.2 });
      part(C(0.03, 0.03, 0.8, 5), COL.woodD, -0.2, 0.4, 0.75, { rz: 0.5 }); part(B(0.34, 0.06, 0.05), COL.stoneD, -0.38, 0.72, 0.75, { rz: 0.5 });
      part(B(0.6, 0.28, 0.4), COL.wood, 0.1, 0.3, 0.7); [-0.2, 0.2].forEach((x) => part(C(0.12, 0.12, 0.06, 10), COL.woodD, 0.1 + x * 1.2, 0.14, 0.9, { rx: Math.PI / 2 }));
      for (let i = 0; i < 3; i++) part(DO(0.11), 0x9aa0a6, 0.0 + i * 0.12, 0.5, 0.68);
      if (lv >= 2) { part(B(0.8, 0.8, 0.12), COL.dark, 0.7, 0.45, -0.85, { nj: true }); part(B(0.1, 0.9, 0.12), COL.woodD, 0.3, 0.45, -0.85); part(B(0.1, 0.9, 0.12), COL.woodD, 1.1, 0.45, -0.85); part(B(1.0, 0.1, 0.14), COL.woodD, 0.7, 0.9, -0.85); }
      if (lv >= 3) { part(B(0.6, 0.28, 0.4), COL.wood, -0.6, 0.3, 0.85); for (let i = 0; i < 3; i++) part(DO(0.11), 0x9aa0a6, -0.6 + (i - 1) * 0.12, 0.5, 0.85); }
    },
    store(M, g, lv) {
      const { part, C, B, K, SP, TOR } = M;
      part(B(2.4, 0.1, 2.4), COL.stoneD, 0, 0.05, 0);
      [-0.85, 0, 0.85].forEach((x) => [-0.85, 0.85].forEach((z) => part(C(0.1, 0.12, 0.75, 7), COL.woodD, x, 0.43, z))); [-0.85, 0.85].forEach((x) => part(C(0.1, 0.12, 0.75, 7), COL.woodD, x, 0.43, 0));
      part(B(2.1, 0.12, 2.1), COL.woodL, 0, 0.84, 0); part(B(1.9, 0.95, 1.9), COL.wood, 0, 1.38, 0);
      for (let i = 0; i < 7; i++) part(B(0.1, 0.95, 0.04), i % 2 ? COL.woodL : COL.wood, -0.8 + i * 0.27, 1.38, 0.97);
      part(B(0.55, 0.75, 0.06), COL.dark, 0, 1.3, 1.0, { nj: true }); part(B(0.7, 0.1, 0.08), COL.woodD, 0, 1.7, 1.0);
      part(K(1.75, 1.1, 4), COL.thatch, 0, 2.4, 0, { ry: Math.PI / 4 }); part(K(1.75, 0.2, 4), COL.thatchD, 0, 1.92, 0, { ry: Math.PI / 4, s: [1.12, 1, 1.12] });
      [[-1.15, 1.2], [-0.8, 1.35], [-1.2, 0.8]].forEach(([x, z]) => part(SP(0.3), COL.hide, x, 0.22, z, { s: [1, 0.85, 1] }));
      part(C(0.24, 0.21, 0.45, 10), COL.wood, 1.1, 0.25, 1.2); part(TOR(0.225, 0.025), COL.woodD, 1.1, 0.14, 1.2, { rx: Math.PI / 2, nj: true }); part(TOR(0.225, 0.025), COL.woodD, 1.1, 0.36, 1.2, { rx: Math.PI / 2, nj: true });
      [-0.1, 0.1].forEach((x) => part(B(0.04, 1.0, 0.04), COL.woodD, 0.75 + x, 0.5, 1.0, { rx: -0.35 })); for (let i = 0; i < 4; i++) part(B(0.2, 0.03, 0.04), COL.woodD, 0.75, 0.2 + i * 0.2, 1.1 - i * 0.07);
      if (lv >= 2) { part(C(0.24, 0.21, 0.45, 10), COL.wood, 1.35, 0.25, 0.8); part(SP(0.3), COL.hide, -0.5, 0.22, 1.45, { s: [1, 0.85, 1] }); }
      if (lv >= 3) { part(B(2.6, 0.18, 2.6), COL.stone, 0, 0.09, 0); part(SP(0.1), COL.gold, 0, 3.05, 0); }
    },
    tower(M, g, lv) {
      const { part, C, B, K, SP } = M;
      part(B(1.5, 0.12, 1.5), COL.stoneD, 0, 0.06, 0);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => part(C(0.07, 0.1, 2.5, 6), COL.wood, a * 0.42, 1.35, b * 0.42, { rz: a * 0.06, rx: -b * 0.06 }));
      [0.7, 1.5].forEach((y, i) => [[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]].forEach(([a, b, q]) => { part(B(0.85, 0.05, 0.05), COL.woodL, a * 0.38, y, b * 0.38, { ry: q ? Math.PI / 2 : 0 }); part(B(1.0, 0.04, 0.04), COL.woodL, a * 0.38, y + 0.28, b * 0.38, { ry: q ? Math.PI / 2 : 0, rz: q ? 0 : (i ? 0.7 : -0.7), rx: q ? (i ? 0.7 : -0.7) : 0 }); }));
      part(B(1.25, 0.1, 1.25), COL.woodL, 0, 2.55, 0);
      [-1, 1].forEach((s) => { part(B(1.25, 0.34, 0.05), COL.wood, 0, 2.77, s * 0.6); part(B(0.05, 0.34, 1.25), COL.wood, s * 0.6, 2.77, 0); });
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => part(C(0.04, 0.04, 0.95, 5), COL.woodD, a * 0.58, 3.05, b * 0.58));
      part(K(1.0, 0.75, 4), COL.thatch, 0, 3.9, 0, { ry: Math.PI / 4 });
      part(SP(0.1), 0xe0b48c, 0.1, 2.75, 0.1); part(B(0.16, 0.26, 0.12), COL.hideD, 0.1, 2.57, 0.1);
      part(C(0.02, 0.02, 0.7, 4), COL.woodD, 0, 4.5, 0); part(B(0.34, 0.2, 0.02), COL.red, 0.18, 4.7, 0, { nj: true });
      part(C(0.025, 0.025, 1.0, 4), COL.woodD, 0.9, 0.35, 0.9, { rz: 0.5 }); part(SP(0.1), COL.bone, -0.8, 0.12, 0.85);
      if (lv >= 2) { [-1, 1].forEach((s) => part(B(1.4, 0.4, 0.05), COL.woodL, 0, 2.75, s * 0.66)); part(B(1.9, 0.14, 1.9), COL.stone, 0, 0.07, 0); }
      if (lv >= 3) { part(B(1.6, 0.1, 1.6), COL.wood, 0, 2.2, 0); part(C(0.025, 0.025, 0.6, 4), COL.woodD, -0.6, 3.75, -0.6); part(B(0.3, 0.18, 0.02), COL.gold, -0.45, 3.95, -0.6, { nj: true }); }
    },
    fire(M, g, lv) {                                                  // Menara Api: menara batu dengan mangkuk api menyala
      const { part, C, B, K, TOR } = M;
      part(B(1.5, 0.14, 1.5), COL.stoneD, 0, 0.07, 0);
      part(C(0.5, 0.72, 2.0, 8), COL.stone, 0, 1.1, 0); part(C(0.78, 0.55, 0.22, 8), COL.stoneD, 0, 2.2, 0);
      part(TOR(0.7, 0.07), COL.stoneD, 0, 1.2, 0, { rx: Math.PI / 2, nj: true });
      part(C(0.66, 0.4, 0.34, 10), COL.hideD, 0, 2.45, 0);
      part(K(0.38, 0.9, 6), COL.fire, 0, 3.0, 0, { basic: true, an: 'fl' }); part(K(0.2, 0.7, 6), COL.flame, 0, 3.0, 0, { basic: true, an: 'fl' });
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; part(B(0.12, 0.34, 0.12), COL.bone, Math.sin(a) * 0.62, 2.65, Math.cos(a) * 0.62, { ry: a }); }
      if (lv >= 2) [-1, 1].forEach((s) => part(K(0.13, 0.36, 5), COL.fire, s * 0.7, 0.6, 0.7, { basic: true, an: 'fl' }));
      if (lv >= 3) { part(TOR(0.9, 0.05), COL.gold, 0, 2.75, 0, { rx: Math.PI / 2, nj: true }); part(K(0.12, 0.5, 5), COL.red, 0, 3.95, 0, { basic: true, an: 'fl' }); }
    },
    wall(M, g, lv, cn, r) {
      // pagar menyambung otomatis dengan pagar tetangga (lurus, siku, T, persimpangan); tiang tengah menutup sambungan
      const { part, C, B, K } = M, hh = lv >= 2 ? 1.2 : 1.0, y0 = lv >= 2 ? 0.1 : 0, d = { e: !!cn.e, w: !!cn.w, n: !!cn.n, s: !!cn.s };
      const ex = d.e || d.w, ez = d.n || d.s;
      if (!ex && !ez) { if (r) { d.n = true; d.s = true; } else { d.e = true; d.w = true; } } else if (!(ex && ez)) { if (ex) { d.e = true; d.w = true; } else { d.n = true; d.s = true; } }
      const capC = lv >= 3 ? COL.stoneD : COL.woodL, ph = 1.18 * hh;
      if (lv >= 2) part(B(0.34, 0.16, 0.34), COL.stone, 0, 0.08, 0);
      part(C(0.12, 0.14, ph, 8), COL.wood, 0, ph / 2 + y0, 0); part(K(0.13, 0.24, 8), capC, 0, ph + 0.1 + y0, 0);
      const seg = (ax, s) => {
        if (lv >= 2) part(ax === 'x' ? B(0.59, 0.16, 0.34) : B(0.34, 0.16, 0.59), COL.stone, ax === 'x' ? s * 0.205 : 0, 0.08, ax === 'x' ? 0 : s * 0.205);
        [0.22, 0.4].forEach((dist, i) => {
          const h = (0.82 + ((i + (s > 0 ? 1 : 0)) % 3) * 0.1) * hh, px = ax === 'x' ? s * dist : 0, pz = ax === 'x' ? 0 : s * dist;
          part(C(0.085, 0.1, h, 7), COL.wood, px, h / 2 + y0, pz); part(K(0.095, 0.2, 7), capC, px, h + 0.08 + y0, pz);
        });
        [0.32, 0.65].forEach((yy) => part(ax === 'x' ? B(0.59, 0.06, 0.06) : B(0.06, 0.06, 0.59), COL.woodD, ax === 'x' ? s * 0.205 : 0.1, yy * hh + y0, ax === 'x' ? 0.1 : s * 0.205));
      };
      if (d.e) seg('x', 1); if (d.w) seg('x', -1); if (d.s) seg('z', 1); if (d.n) seg('z', -1);
    },
    camp(M, g, lv) {
      const { part, C, B, K, SP, TOR } = M;
      part(C(1.35, 1.4, 0.06, 18), COL.dirt, 0, 0.03, 0);
      part(K(1.3, 2.0, 12), COL.hide, 0, 1.0, 0, { ry: 0.2 }); part(TOR(0.97, 0.04), COL.hideD, 0, 0.65, 0, { rx: Math.PI / 2, nj: true }); part(TOR(0.62, 0.04), COL.hideD, 0, 1.2, 0, { rx: Math.PI / 2, nj: true });
      [0, 1, 2].forEach((i) => part(C(0.035, 0.04, 1.0, 5), COL.woodD, Math.sin(i * 2.1) * 0.09, 2.3, Math.cos(i * 2.1) * 0.09, { rz: Math.sin(i * 2.1) * 0.18, rx: -Math.cos(i * 2.1) * 0.18 }));
      part(B(0.52, 0.95, 0.05), COL.dark, 0, 0.47, 1.0, { nj: true, rx: -0.3 });
      part(SP(0.14), COL.bone, 0, 1.6, 0.58); part(K(0.05, 0.22, 5), COL.bone, -0.15, 1.7, 0.55, { rz: 1.0 }); part(K(0.05, 0.22, 5), COL.bone, 0.15, 1.7, 0.55, { rz: -1.0 });
      for (let i = 0; i < 3; i++) { part(C(0.018, 0.018, 1.3, 4), COL.woodD, 1.15 + i * 0.1, 0.65, 0.85, { rz: 0.15 - i * 0.12 }); part(K(0.04, 0.16, 4), COL.bone, 1.15 + i * 0.1 - (0.15 - i * 0.12) * 0.65, 1.37, 0.85, { rz: 0.15 - i * 0.12 }); }
      part(C(0.09, 0.11, 1.2, 7), COL.wood, -1.15, 0.6, 0.85); part(B(0.8, 0.12, 0.12), COL.wood, -1.15, 0.95, 0.85); part(SP(0.2), COL.hide, -1.15, 1.35, 0.85); part(B(0.3, 0.4, 0.15), COL.hideD, -1.15, 0.7, 0.85);
      fire(M, g, 1.05, -1.0, 0.9);
      if (lv >= 2) { part(K(0.7, 1.1, 8), COL.hideD, -0.95, 0.55, -0.9); part(B(0.28, 0.5, 0.04), COL.dark, -0.95, 0.25, -0.5, { nj: true }); }
      if (lv >= 3) { part(C(0.03, 0.03, 1.6, 4), COL.woodD, 0, 3.05, 0); part(B(0.4, 0.26, 0.02), COL.gold, 0.22, 3.55, 0, { nj: true }); }
    },
    trap(M, g, lv) {
      const { part, C, B, K, TOR } = M;
      part(C(0.46, 0.46, 0.05, 14), 0x241810, 0, 0.03, 0, { nj: true }); part(TOR(0.46, 0.06), COL.stoneD, 0, 0.05, 0, { rx: Math.PI / 2, nj: true });
      for (let i = 0; i < 6; i++) { const a = i * 1.05; part(K(0.045, 0.38 + (i % 2) * 0.08, 5), COL.bone, Math.sin(a) * 0.16, 0.2, Math.cos(a) * 0.16, { rz: Math.sin(a) * 0.15, rx: -Math.cos(a) * 0.15 }); }
      part(B(0.5, 0.025, 0.3), COL.leaf, 0.12, 0.07, 0.22, { ry: 0.5 }); part(B(0.3, 0.02, 0.2), 0x5f8f4a, -0.2, 0.08, -0.15, { ry: -0.3 });
      if (lv >= 2) part(K(0.04, 0.45, 5), COL.bone, 0, 0.25, 0);
    },
  };
  function model(type, lv, r, cn) {
    const T = S.T, M = mk(null), w = new T.Group(), g = new T.Group(), s = cfg.BUILDINGS[type].size;
    const mkM = (grp) => Object.assign({}, M, { part: (geo, c, x, y, z, o) => { o = o || {}; const m = new T.Mesh(geo, o.basic ? new T.MeshBasicMaterial({ color: c }) : new T.MeshLambertMaterial({ color: o.nj ? c : jc(c, 0.12) })); m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz; if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]); if (o.an) { m.userData.an = o.an; m.userData.y0 = y; m.userData.ph = Math.random() * 6; } if (!o.basic) { m.castShadow = true; m.receiveShadow = true; } grp.add(m); return m; } });
    seed = 777 + type.length * 31;
    const MM = mkM(g);
    if (lv < 1) scaffold(MM, g, s); else { BUILD[type](MM, g, lv, cn || {}, r); if (lv >= 4 && type !== 'wall' && type !== 'trap' && type !== 'hall') tierMark(MM, cfg.BUILDINGS[type].size, lv); if (type === 'store') g.scale.set(0.72, 0.72, 0.72); else if (type === 'wood' || type === 'meat' || type === 'stone') g.scale.set(0.56, 0.56, 0.56); }
    g.position.set(s / 2, 0, s / 2); w.add(g); return w;
  }

  // ---------- adegan ----------
  function ensure3d() {
    if (S.r) return true; if (S.fail) return false;
    try {
      const T = S.T = THREE, st = $('bvStage');
      S.cv = document.createElement('canvas'); S.cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none'; st.appendChild(S.cv);
      S.r = new T.WebGLRenderer({ canvas: S.cv, antialias: true }); S.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); S.r.setClearColor(0x2f5a33);
      try { S.r.shadowMap.enabled = true; S.r.shadowMap.type = T.PCFSoftShadowMap; } catch (e) { /* abaikan */ }
      S.scene = new T.Scene(); S.cam = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
      S.scene.add(new T.HemisphereLight(0xdff3ff, 0x4d6b3a, 0.75));
      const dl = new T.DirectionalLight(0xfff0cf, 0.85); dl.position.set(-2, 26, 22); dl.target.position.set(10, 0, 10); dl.castShadow = true; dl.shadow.mapSize.set(1024, 1024);
      const sc = dl.shadow.camera; sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 1; sc.far = 80; dl.shadow.bias = -0.0006; S.scene.add(dl); S.scene.add(dl.target);
      S.dl = dl; buildLand();
      S.world = new T.Group(); S.scene.add(S.world);
      S.selG = new T.Mesh(new T.BoxGeometry(1, 0.1, 1), new T.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.5, depthWrite: false })); S.selG.visible = false; S.scene.add(S.selG);
      return true;
    } catch (e) { S.fail = true; S.r = null; S.err3d = String(e && e.stack || e).slice(0, 400); try { $('bvHint').textContent = tr('bv_no3d'); } catch (x) { /* abaikan */ } return false; }
  }
  // tanah basis: dibuat ulang bila ukuran lahan berubah (naik level Pondok Utama / melihat basis lawan yang ukurannya lain)
  function buildLand() {
    const T = S.T; if (S.land) { S.scene.remove(S.land); disposeGroup(S.land); } S.land = new T.Group(); S.scene.add(S.land); S.landN = cfg.GRID.w;
    const vis = S.gridG ? S.gridG.visible : false;
      const W = cfg.GRID.w, H = cfg.GRID.h;
      const cvs = document.createElement('canvas'); cvs.width = cvs.height = 512; const g = cvs.getContext('2d');
      g.fillStyle = '#6aa557'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 420; i++) { const x = rnd() * 512, y = rnd() * 512, r = 6 + rnd() * 22; g.fillStyle = ['rgba(90,150,70,.35)', 'rgba(125,180,90,.3)', 'rgba(70,125,60,.3)', 'rgba(150,170,90,.22)'][i % 4]; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); }
      for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(40,90,40,.25)'; g.fillRect(rnd() * 512, rnd() * 512, 1.5, 3); }
      const tex = new T.CanvasTexture(cvs), ground = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ map: tex })); ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, H / 2); ground.receiveShadow = true; S.land.add(ground);
      const edge = new T.Mesh(new T.PlaneGeometry(W + 60, H + 60), new T.MeshLambertMaterial({ color: 0x4c7d43 })); edge.rotation.x = -Math.PI / 2; edge.position.set(W / 2, -0.04, H / 2); edge.receiveShadow = true; S.land.add(edge);
      const gl = document.createElement('canvas'); gl.width = gl.height = 512; const gg = gl.getContext('2d'); gg.strokeStyle = 'rgba(255,255,255,.35)'; gg.lineWidth = 1.5;
      for (let i = 0; i <= W; i++) { gg.beginPath(); gg.moveTo(i * 512 / W, 0); gg.lineTo(i * 512 / W, 512); gg.stroke(); gg.beginPath(); gg.moveTo(0, i * 512 / H); gg.lineTo(512, i * 512 / H); gg.stroke(); }
      S.gridG = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ map: new T.CanvasTexture(gl), transparent: true, depthWrite: false })); S.gridG.rotation.x = -Math.PI / 2; S.gridG.position.set(W / 2, 0.02, H / 2); S.gridG.visible = false; S.land.add(S.gridG);
      decor(S.land);
    if (S.gridG) S.gridG.visible = vis;
    if (S.dl) { const cx = W / 2, cz = H / 2, e = W * 0.85; S.dl.position.set(cx - 12, 26, cz + 12); S.dl.target.position.set(cx, 0, cz); const sc = S.dl.shadow.camera; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; if (sc.updateProjectionMatrix) sc.updateProjectionMatrix(); }
  }
  function landFor(n) { cfg.useGrid(n); if (S.scene && S.landN !== n) buildLand(); }
  function ownLand() { if (S.b) landFor(cfg.gridFor(logic.hallLv(S.b))); }
  function decor(into) {                                               // pohon, semak, batu di sekeliling lahan (hiasan, tidak bisa disentuh)
    const T = S.T, M = mk(null), W = cfg.GRID.w, H = cfg.GRID.h; seed = 4242;
    const grp = new T.Group(); const P = (geo, c, x, y, z, o) => { const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); if (o && o.s) m.scale.set(o.s[0], o.s[1], o.s[2]); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
    for (let i = 0; i < 70 + (W - 20) * 6; i++) {
      const side = i % 4, d = 1.2 + rnd() * 7, u = rnd() * (side % 2 ? H : W) + (rnd() - 0.5) * 4;
      const x = side === 0 ? u : side === 1 ? W + d : side === 2 ? u : -d, z = side === 0 ? -d : side === 1 ? u : side === 2 ? H + d : u, k = 0.8 + rnd() * 0.8;
      if (i % 7 === 6) { P(M.DO(0.5 * k), jc(0x8a9096, 0.2), x, 0.3 * k, z, { s: [1, 0.7, 0.9] }); continue; }
      if (i % 7 === 5) { P(M.SP(0.45 * k), jc(0x5a8f48, 0.3), x, 0.3 * k, z, { s: [1, 0.7, 1] }); continue; }
      P(M.C(0.14 * k, 0.2 * k, 1.1 * k, 7), COL.woodD, x, 0.55 * k, z); P(M.K(0.95 * k, 1.6 * k, 8), jc(0x3f7a3a, 0.25), x, 1.7 * k, z); P(M.K(0.7 * k, 1.2 * k, 8), jc(0x4d8f45, 0.25), x, 2.4 * k, z);
    }
    (into || S.scene).add(grp);
  }
  function disposeGroup(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }

  // ---------- penduduk suku (animasi ringan: jalan, diam, bekerja di bangunan penghasil) ----------
  const VC = { skin: [0xe0b48c, 0xc68642, 0xf1c27d, 0x8d5524], tunic: [0x8d6e63, 0xa1887f, 0x6d4c41, 0x9e7b4f, 0x7b8f5e], hair: [0x2b1b10, 0x4e342e, 0x1b1b1b, 0x6d4c41] };
  let vgeo = null, vseed = 11;
  const vr = () => { vseed = (vseed * 16807) % 2147483647; return vseed / 2147483647; };
  const vpick = (a) => a[Math.floor(vr() * a.length) % a.length];
  function vGeo(T) {
    return vgeo || (vgeo = { body: new T.CylinderGeometry(0.16, 0.21, 0.42, 8), belt: new T.CylinderGeometry(0.215, 0.215, 0.06, 8), head: new T.SphereGeometry(0.15, 10, 8), hair: new T.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), leg: new T.BoxGeometry(0.1, 0.34, 0.1), arm: new T.BoxGeometry(0.08, 0.32, 0.08), eye: new T.SphereGeometry(0.02, 5, 4), tool: new T.CylinderGeometry(0.025, 0.032, 0.44, 5), head2: new T.SphereGeometry(0.07, 6, 5) });
  }
  function mkVillager() {
    const T = S.T, G = vGeo(T), mat = (c) => new T.MeshLambertMaterial({ color: c }), skin = vpick(VC.skin), tun = vpick(VC.tunic), hair = vpick(VC.hair);
    const root = new T.Group(), body = new T.Group(); root.add(body);
    const add = (geo, c, x, y, z, par) => { const m = new T.Mesh(geo, mat(c)); m.position.set(x, y, z); m.castShadow = true; (par || body).add(m); return m; };
    add(G.body, tun, 0, 0.55, 0); add(G.belt, 0x4e342e, 0, 0.4, 0);
    const head = new T.Group(); head.position.set(0, 0.9, 0); body.add(head);
    add(G.head, skin, 0, 0, 0, head); add(G.hair, hair, 0, 0.02, -0.005, head); add(G.eye, 0x111111, -0.055, 0.0, 0.135, head); add(G.eye, 0x111111, 0.055, 0.0, 0.135, head);
    const band = add(new T.TorusGeometry(0.15, 0.018, 5, 14), 0xb71c1c, 0, 0.04, 0, head); band.rotation.x = Math.PI / 2;
    const pivot = (x, y) => { const p = new T.Group(); p.position.set(x, y, 0); return p; };
    const legL = pivot(-0.07, 0.36), legR = pivot(0.07, 0.36), armL = pivot(-0.23, 0.74), armR = pivot(0.23, 0.74);
    add(G.leg, skin, 0, -0.17, 0, legL); add(G.leg, skin, 0, -0.17, 0, legR); add(G.arm, skin, 0, -0.15, 0, armL); add(G.arm, skin, 0, -0.15, 0, armR);
    const tool = add(G.tool, 0x5d4037, 0, -0.3, 0.1, armR); tool.rotation.x = Math.PI / 2 - 0.4; add(G.head2, 0x90a4ae, 0, -0.52, 0.1, armR).position.set(0, -0.3, 0.3);
    [legL, legR, armL, armR].forEach((p) => body.add(p));
    root.scale.set(1.05, 1.05, 1.05);
    return { g: root, body, head, legL, legR, armL, armR, x: 0, z: 0, yaw: 0, path: [], mode: 'idle', wait: 0.5 + vr() * 2, ph: vr() * 6, job: null, t: 0 };
  }
  const occAt = (x, y) => x < 0 || y < 0 || x >= cfg.GRID.w || y >= cfg.GRID.h || S.occ[y * cfg.GRID.w + x];
  function reach(sx, sy) {                                           // semua petak kosong yang bisa dicapai dari (sx,sy) + jalur balik
    const W = cfg.GRID.w, prev = new Int16Array(W * cfg.GRID.h).fill(-2), q = [sy * W + sx]; prev[sy * W + sx] = -1;
    for (let h = 0; h < q.length; h++) { const c = q[h], x = c % W, y = (c / W) | 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const nx = x + dx, ny = y + dy; if (occAt(nx, ny) || prev[ny * W + nx] !== -2) return; prev[ny * W + nx] = c; q.push(ny * W + nx); }); }
    return { prev, cells: q, W };
  }
  const vpath = (R, goal) => { const p = []; for (let c = goal; R.prev[c] >= 0; c = R.prev[c]) p.push({ x: c % R.W, y: (c / R.W) | 0 }); return p.reverse(); };
  function vFree(v) {                                                 // pindahkan penduduk yang berdiri di atas bangunan ke petak kosong terdekat
    const W = cfg.GRID.w; let best = null, bd = 1e9; for (let y = 0; y < cfg.GRID.h; y++) for (let x = 0; x < W; x++) if (!occAt(x, y)) { const d = (x + 0.5 - v.x) ** 2 + (y + 0.5 - v.z) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
    if (best) { v.x = best.x + 0.5; v.z = best.y + 0.5; v.path = []; v.mode = 'idle'; v.job = null; }
  }
  function syncVil() {
    if (!S.T || !S.scene || !S.b) return; const W = cfg.GRID.w; S.occ = new Uint8Array(W * cfg.GRID.h);
    S.b.items.forEach((it) => { const s = cfg.BUILDINGS[it.type].size; for (let y = it.y; y < it.y + s; y++) for (let x = it.x; x < it.x + s; x++) if (x >= 0 && y >= 0 && x < W && y < cfg.GRID.h) S.occ[y * W + x] = 1; });
    if (!S.vg) { S.vg = new S.T.Group(); S.scene.add(S.vg); S.vil = []; }
    const want = Math.min(6, 2 + S.b.items.filter((i) => cfg.BUILDINGS[i.type].kind === 'prod' && i.lv > 0).length);
    while (S.vil.length > want) { const v = S.vil.pop(); S.vg.remove(v.g); disposeGroup(v.g); }
    while (S.vil.length < want) { const v = mkVillager(), hall = S.b.items.find((i) => i.type === 'hall'); v.x = (hall ? hall.x + 2 : 10) + (vr() - 0.5) * 3; v.z = (hall ? hall.y + 5 : 14) + vr() * 1.5; S.vg.add(v.g); S.vil.push(v); v.fresh = true; }
    S.vil.forEach((v) => { if (v.fresh || occAt(Math.floor(v.x), Math.floor(v.z))) { vFree(v); v.fresh = false; } v.path = []; if (v.mode === 'walk') v.mode = 'idle'; v.job = null; v.g.position.set(v.x, 0, v.z); });
  }
  function vThink(v) {
    const sx = Math.floor(v.x), sy = Math.floor(v.z); if (occAt(sx, sy)) { vFree(v); return; }
    const R = reach(sx, sy), W = R.W; v.job = null;
    const prods = S.b.items.filter((i) => cfg.BUILDINGS[i.type].kind === 'prod' && i.lv > 0);
    if (prods.length && vr() < 0.6) {                                  // pergi bekerja di bangunan penghasil
      const it = prods[Math.floor(vr() * prods.length) % prods.length], s = cfg.BUILDINGS[it.type].size, goals = [];
      for (let k = -0; k < s; k++) { goals.push([it.x + k, it.y - 1], [it.x + k, it.y + s], [it.x - 1, it.y + k], [it.x + s, it.y + k]); }
      const ok = goals.filter(([x, y]) => !occAt(x, y) && R.prev[y * W + x] !== -2);
      if (ok.length) { const [gx, gy] = ok[Math.floor(vr() * ok.length) % ok.length]; v.path = vpath(R, gy * W + gx); v.job = { cx: it.x + s / 2, cz: it.y + s / 2 }; v.mode = v.path.length ? 'walk' : 'work'; v.wait = 3 + vr() * 3; return; }
    }
    const c = R.cells[Math.floor(vr() * R.cells.length) % R.cells.length]; v.path = vpath(R, c); v.mode = v.path.length ? 'walk' : 'idle'; v.wait = 1 + vr() * 2.5;
  }
  function vUpdate(v, dt) {
    v.t += dt; const lerpA = (a, b, k) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * Math.min(1, k); };
    if (v.mode === 'idle') { v.wait -= dt; if (v.wait <= 0) vThink(v); }
    else if (v.mode === 'walk') {
      const n = v.path[0]; if (!n) { v.mode = v.job ? 'work' : 'idle'; v.wait = v.job ? 3 + vr() * 3 : 1.5 + vr() * 3; }
      else { const tx = n.x + 0.5, tz = n.y + 0.5, dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz), st = 1.15 * dt; if (d <= st) { v.x = tx; v.z = tz; v.path.shift(); } else { v.x += dx / d * st; v.z += dz / d * st; v.yaw = lerpA(v.yaw, Math.atan2(dx, dz), dt * 10); } }
    } else if (v.mode === 'work') {
      if (v.job) v.yaw = lerpA(v.yaw, Math.atan2(v.job.cx - v.x, v.job.cz - v.z), dt * 6);
      v.wait -= dt; if (v.wait <= 0) { v.mode = 'idle'; v.wait = 0.8 + vr() * 2; v.job = null; }
    }
    const m = v.mode, k = Math.sin; v.ph += dt * (m === 'walk' ? 9 : m === 'work' ? 7 : 1.8);
    if (m === 'walk') { v.legL.rotation.x = k(v.ph) * 0.7; v.legR.rotation.x = -k(v.ph) * 0.7; v.armL.rotation.x = -k(v.ph) * 0.6; v.armR.rotation.x = k(v.ph) * 0.6; v.body.position.y = Math.abs(k(v.ph)) * 0.035; v.body.rotation.x = 0.05; v.head.rotation.y = 0; }
    else if (m === 'work') { const c = k(v.ph) * 0.5 + 0.5; v.legL.rotation.x = v.legR.rotation.x = 0; v.armR.rotation.x = -0.5 - c * 1.5; v.armL.rotation.x = -0.3 - c * 0.5; v.body.rotation.x = 0.06 + c * 0.14; v.body.position.y = 0; v.head.rotation.y = 0; }
    else { v.legL.rotation.x = v.legR.rotation.x = 0; v.armL.rotation.x = k(v.ph) * 0.05; v.armR.rotation.x = -k(v.ph) * 0.05; v.body.position.y = k(v.ph) * 0.01; v.body.rotation.x = 0; v.head.rotation.y = k(v.t * 0.7 + v.ph) * 0.45; }
    v.g.position.set(v.x, 0, v.z); v.g.rotation.y = v.yaw;
  }

  // ---------- pasukan di sekitar Kamp (tampilan; animasi ringan) ----------
  function mkTroop(type) {
    const T = S.T;
    if (type === 'flame') {                                           // penombak api: penduduk berbaju merah + tombak berujung api
      const v = mkVillager(); v.mode = 'idle'; v.wait = 1e9; const sp = new T.Group(), sh = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 1.5, 6), new T.MeshLambertMaterial({ color: 0x5d4037 })), tip = new T.Mesh(new T.ConeGeometry(0.1, 0.32, 6), new T.MeshBasicMaterial({ color: 0xff7043 })), tip2 = new T.Mesh(new T.ConeGeometry(0.05, 0.2, 6), new T.MeshBasicMaterial({ color: 0xffeb3b })), cap = new T.Mesh(new T.SphereGeometry(0.2, 8, 6), new T.MeshLambertMaterial({ color: 0xc62828 }));
      sh.position.y = 0.75; tip.position.y = 1.62; tip2.position.y = 1.58; sp.add(sh); sp.add(tip); sp.add(tip2); sp.position.set(0.32, 0.05, 0.28); sp.rotation.x = 0.35; v.g.add(sp); cap.position.set(0, 1.5, 0); cap.scale.set(1, 0.55, 1); v.g.add(cap);
      return { g: v.g, v, ph: vr() * 6, tip, tip2 };
    }
    if (type.indexOf('thief') === 0) {                                // pencuri: penduduk kecil berkerudung + karung bahan di punggung
      const v = mkVillager(); v.mode = 'idle'; v.wait = 1e9; const col = { thiefm: 0xc62828, thiefw: 0x8d6e63, thiefs: 0x78909c }[type] || 0x8d6e63, mat = new T.MeshLambertMaterial({ color: col });
      const sack = new T.Mesh(new T.SphereGeometry(0.2, 8, 6), mat); sack.position.set(0, 0.5, -0.27); sack.scale.set(1, 1.15, 0.9); v.g.add(sack);
      const hood = new T.Mesh(new T.ConeGeometry(0.19, 0.34, 7), mat); hood.position.set(0, 1.5, 0); v.g.add(hood); v.g.scale.set(0.88, 0.88, 0.88);
      return { g: v.g, v, ph: vr() * 6 };
    }
    if (type === 'hunter') { const v = mkVillager(); v.mode = 'idle'; v.wait = 1e9; return { g: v.g, v, ph: vr() * 6 }; }
    const root = new T.Group(), body = new T.Group(); root.add(body);
    const sph = new T.SphereGeometry(0.5, 10, 8), box = new T.BoxGeometry(1, 1, 1), cone = new T.ConeGeometry(0.5, 1, 6);
    const add = (geo, c, x, y, z, par, sc, rot) => { const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); if (sc) m.scale.set(sc[0], sc[1], sc[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = true; (par || body).add(m); return m; };
    const head = new T.Group(); body.add(head);
    if (type === 'raptor') {
      add(sph, 0x66bb6a, 0, 0.38, 0, 0, [0.62, 0.5, 1.15]); add(cone, 0x558b2f, 0, 0.4, -0.62, 0, [0.2, 0.7, 0.2], [-Math.PI / 2, 0, 0]);
      head.position.set(0, 0.62, 0.34); add(sph, 0x66bb6a, 0, 0, 0.04, head, [0.36, 0.32, 0.55]); add(box, 0x558b2f, 0, -0.03, 0.2, head, [0.14, 0.1, 0.2]);
      add(sph, 0x111111, -0.09, 0.06, 0.1, head, [0.07, 0.07, 0.07]); add(sph, 0x111111, 0.09, 0.06, 0.1, head, [0.07, 0.07, 0.07]);
      [-0.12, 0.12].forEach((x) => add(box, 0x558b2f, x, 0.15, 0.05, 0, [0.08, 0.3, 0.1])); add(cone, 0xffffff, 0, 0.14, 0.12, 0, [0.04, 0.12, 0.04], [Math.PI, 0, 0]);
    } else if (type === 'trike') {
      add(sph, 0xa1887f, 0, 0.5, 0, 0, [1.0, 0.85, 1.7]);
      head.position.set(0, 0.52, 0.82); add(sph, 0xa1887f, 0, 0, 0.05, head, [0.55, 0.5, 0.7]); add(new T.CylinderGeometry(0.42, 0.42, 0.06, 12), 0xd84315, 0, 0.12, -0.2, head, null, [Math.PI / 2 - 0.35, 0, 0]);
      add(cone, 0xf5f5dc, 0, 0.08, 0.42, head, [0.1, 0.4, 0.1], [Math.PI / 2, 0, 0]); [-0.15, 0.15].forEach((x) => add(cone, 0xf5f5dc, x, 0.2, 0.32, head, [0.08, 0.34, 0.08], [Math.PI / 2 - 0.3, 0, 0]));
      add(sph, 0x111111, -0.18, 0.1, 0.25, head, [0.07, 0.07, 0.07]); add(sph, 0x111111, 0.18, 0.1, 0.25, head, [0.07, 0.07, 0.07]);
      [[-0.28, 0.5], [0.28, 0.5], [-0.28, -0.5], [0.28, -0.5]].forEach(([x, z]) => add(box, 0x8d6e63, x, 0.17, z, 0, [0.2, 0.34, 0.2]));
    } else {                                                           // rex
      add(sph, 0x8d4a32, 0, 0.95, 0, 0, [1.1, 1.2, 2.0]); add(cone, 0x6d3b27, 0, 0.95, -1.15, 0, [0.5, 1.5, 0.5], [-Math.PI / 2, 0, 0]);
      head.position.set(0, 1.45, 0.85); add(box, 0x8d4a32, 0, 0, 0.18, head, [0.5, 0.45, 0.8]); add(box, 0x6d3b27, 0, -0.2, 0.2, head, [0.4, 0.14, 0.7]);
      add(sph, 0xffeb3b, -0.26, 0.1, 0.2, head, [0.09, 0.09, 0.09]); add(sph, 0xffeb3b, 0.26, 0.1, 0.2, head, [0.09, 0.09, 0.09]);
      [-0.22, 0.22].forEach((x) => { add(box, 0x6d3b27, x, 0.7, 0.05, 0, [0.22, 0.8, 0.3]); add(box, 0x8d4a32, x * 1.5, 0.95, 0.9, 0, [0.07, 0.07, 0.3]); });
    }
    return { g: root, body, head, ph: vr() * 6, t: 0 };
  }
  function syncTroops() {
    if (!S.T || !S.scene || !S.b || !S.occ) return;
    if (!S.tg) { S.tg = new S.T.Group(); S.scene.add(S.tg); } while (S.tg.children.length) { const c = S.tg.children[0]; S.tg.remove(c); disposeGroup(c); } S.troops = [];
    const camp = S.b.items.find((i) => i.type === 'camp' && i.lv > 0); if (!camp) return;
    const sz = cfg.BUILDINGS.camp.size, cx = camp.x + sz / 2, cz = camp.y + sz / 2, W = cfg.GRID.w, cells = [];
    for (let y = 0; y < cfg.GRID.h; y++) for (let x = 0; x < W; x++) { if (S.occ[y * W + x]) continue; const dz = Math.max(camp.y - y, y - (camp.y + sz - 1), 0), dx2 = Math.max(camp.x - x, x - (camp.x + sz - 1), 0), d = Math.hypot(dx2, dz); if (d >= 1 && d <= 5) cells.push({ x, y, d: d + Math.atan2(y + 0.5 - cz, x + 0.5 - cx) * 0.01 }); }
    cells.sort((a, b) => a.d - b.d);
    const list = []; ['rex', 'trike', 'flame', 'raptor', 'hunter'].forEach((k) => { for (let i = 0; i < (S.b.army[k] || 0); i++) list.push(k); });
    list.slice(0, Math.min(14, cells.length)).forEach((k, i) => {
      const u = mkTroop(k), c = cells[i]; u.x = c.x + 0.5 + (vr() - 0.5) * 0.2; u.z = c.y + 0.5 + (vr() - 0.5) * 0.2; u.yaw = Math.atan2(cx - u.x, cz - u.z) + (vr() - 0.5) * 0.9;
      if (u.v) { u.v.x = u.x; u.v.z = u.z; u.v.yaw = u.yaw; } else { u.g.position.set(u.x, 0, u.z); u.g.rotation.y = u.yaw; }
      S.tg.add(u.g); S.troops.push(u);
    });
  }
  // ---------- hewan peliharaan: model karakter Vosil Survival (dipakai ulang lewat window.VosilPets) ----------
  const PET_SC = { velo: 0.42, vosil: 0.42, lion: 0.42, hunter: 0.42, carno: 0.46, spino: 0.5, mammoth: 0.55 };
  function mkPet(k) {
    const T = S.T, P = window.VosilPets; let c = null; try { c = P && P.make(k); } catch (e) { c = null; }
    if (!c || !c.root) { const g = new T.Group(), m = new T.Mesh(new T.BoxGeometry(0.5, 0.4, 0.8), new T.MeshLambertMaterial({ color: 0xff7043 })); m.position.y = 0.3; g.add(m); return { g, c: null, k }; }
    const g = new T.Group(); c.root.scale.setScalar(PET_SC[k] || 0.45); g.add(c.root); return { g, c, k };
  }
  function petPose(o, run, atk, dt) { if (!o.c || !window.VosilPets) return; o.t = (o.t || 0) + dt; o.ph = (o.ph || 0) + dt * (run ? 9 : 1.5); window.VosilPets.pose(o.c, o.ph, run ? 1 : 0, atk ? ((o.t * 2.8) % 1) : -1, o.t, dt); }
  function syncPets() {
    if (!S.T || !S.scene || !S.b) return;
    if (!S.pg) { S.pg = new S.T.Group(); S.scene.add(S.pg); } while (S.pg.children.length) S.pg.remove(S.pg.children[0]); S.pets = [];
    const ks = cfg.cleanPets(S.b.pets), sp = cfg.petSpots(S.b.items, ks.length);
    ks.forEach((k, i) => { const c = sp[i]; if (!c) return; const o = mkPet(k); o.x = c[0]; o.z = c[1]; o.yaw = vr() * 6.28; o.g.position.set(o.x, 0, o.z); o.g.rotation.y = o.yaw; o.t = vr() * 5; S.pg.add(o.g); S.pets.push(o); });
  }
  function petsUpdate(dt) { (S.pets || []).forEach((o) => { o.yaw += Math.sin((o.t || 0) * 0.5) * dt * 0.4; o.g.rotation.y = o.yaw; petPose(o, false, false, dt); }); }
  function troopsUpdate(dt) {
    (S.troops || []).forEach((u) => {
      u.ph += dt * 2; if (u.v) { BaseView_vUpdate(u.v, dt); return; }
      u.t += dt; u.body.position.y = Math.sin(u.ph) * 0.015; u.head.rotation.y = Math.sin(u.t * 0.7 + u.ph) * 0.45; u.head.rotation.x = Math.sin(u.t * 1.3 + u.ph) * 0.06;
    });
  }
  const BaseView_vUpdate = (v, dt) => vUpdate(v, dt);

  // ---------- serang basis NPC: pilih lawan, lalu putar ulang pertempuran (simulasi sama dengan server) ----------
  // musik latar: basis = vosilbase, saat serang (persiapan, pertempuran, hasil) = vosilbase_war
  function bgm(mode) { try { GameAudio.loop('vosilbase', mode === 'base'); GameAudio.loop('vosilbase_war', mode === 'war'); } catch (e) { /* abaikan */ } }
  function openWar(v) { if (S.held) cancel(); S.trOpen = false; S.sel = -1; S.armyOpen = false; S.clOpen = false; S.plOpen = S.pgOpen = false; S.warOpen = v !== false; placeSel(); ui(); }
  const qrot = () => S.rot + Math.round(S.vw.tyaw / (Math.PI / 2));                 // putaran kelipatan 90° terdekat (untuk tombol arah & sisi serangan)
  function sideFacing() {                                           // sisi lahan yang menghadap layar (putar ⟳ untuk mengganti)
    const a = Math.PI / 4 + qrot() * Math.PI / 2, cx = Math.cos(a), cz = Math.sin(a), n = [[0, -1], [1, 0], [0, 1], [-1, 0]]; let best = 2, bd = -9;
    n.forEach(([x, z], i) => { const d = x * cx + z * cz; if (d > bd) { bd = d; best = i; } }); return best;
  }
  function attackedToast() {                                         // pemain lain menyerang basismu saat kamu pergi
    try {
      const seen = +(localStorage.getItem('vosil_bv_logseen') || 0), L = (S.b.log || []).filter((e) => e.t > seen); if (!L.length) return;
      const sum = { meat: 0, wood: 0, stone: 0 }; L.forEach((e) => { for (const k in sum) sum[k] += (e.loot && e.loot[k]) || 0; });
      setTimeout(() => say('bv_attacked', { n: L.length, loot: costStr(sum) }), 1800); localStorage.setItem('vosil_bv_logseen', String(Math.max(...L.map((e) => e.t))));
    } catch (e) { /* abaikan */ }
  }
  async function scout(tk) {
    if (!S.online) { say('bv_need_online'); return; } if (S.scouting || S.inflight || S.q.length) return; S.scouting = true; ui();
    try {
      const r = await fetch('/api/base/scout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ did: devId(), tk: tk || undefined }) });
      if (r.status === 429) { say('bv_err_slow'); } else {
        const j = await r.json(); if (j && j.base) { S.off = j.now - Date.now(); S.b = j.base; keep(); }
        if (j && !j.ok && j.error) say('bv_err_' + j.error);
      }
    } catch (e) { say('bv_need_online'); }
    S.scouting = false; ui();
  }
  function renderWar() {
    const root = $('bvWarList'), army = logic.armyCount(S.b); $('bvWarArmy').textContent = tr('bv_war_army', { n: army });
    if (!root.firstChild) cfg.NPC_BASES.forEach((n) => {
      const r = document.createElement('div'); r.className = 'bvTr bvNpc'; r.dataset.k = n.id; r.innerHTML = '<i>🏚️</i><span class="nm"></span><span class="ds"></span><button type="button">🪓</button>';
      r.querySelector('button').addEventListener('click', () => prepBattle(n.id)); root.appendChild(r);
    });
    const sc = S.b.sc && S.b.sc.exp > now() ? S.b.sc : null, pv = $('bvPvp');
    pv.querySelector('.nm').textContent = sc ? sc.name + ' · Lv ' + sc.hall : tr('bv_pvp');
    pv.querySelector('.ds').textContent = sc ? tr('bv_loot') + ' ' + costStr(sc.loot) + ' · ⏳' + fmtT(sc.exp - now()) : tr('bv_pvp_hint');
    $('bvScoutBtn').disabled = !!S.scouting || !S.online || army < 1; $('bvScoutBtn').textContent = sc ? '🔄' : '🐾'; $('bvPvpGo').classList.toggle('hidden', !sc); $('bvPvpGo').disabled = army < 1 || !S.online;
    [...root.children].forEach((r) => {
      const n = cfg.NPC_BASES.find((x) => x.id === r.dataset.k), cd = ((S.b.nl || {})[n.id] || 0) - now();
      r.querySelector('.nm').textContent = n.name + ' · Lv ' + n.hall; r.querySelector('.ds').textContent = (cd > 0 ? '⏳ ' + fmtT(cd) + ' · ' : '') + tr('bv_loot') + ' ' + costStr(n.loot);
      r.querySelector('button').disabled = cd > 0 || army < 1 || !S.online;
    });
  }
  // siapkan: tampilkan basis NPC + tepi lahan; pemain mengetuk tepi untuk menentukan titik masuk (maks 3)
  function fillScene(g, list) {
    const wc = new Set(); list.forEach((q) => { if (q.type === 'wall') wc.add(q.x + ',' + q.y); }); const out = [];
    list.forEach((q) => {
      const cn = q.type === 'wall' ? { e: wc.has((q.x + 1) + ',' + q.y), w: wc.has((q.x - 1) + ',' + q.y), s: wc.has(q.x + ',' + (q.y + 1)), n: wc.has(q.x + ',' + (q.y - 1)) } : null;
      const m = model(q.type, q.lv, 0, cn); m.position.set(q.x, 0, q.y); g.add(m); const bar = mkBar(q.s); bar.position.set(q.x + q.s / 2, 2.6, q.y + q.s / 2); g.add(bar); let rg = null; const rr = cfg.BUILDINGS[q.type].kind === 'def' ? rangeOf(q.type, q.lv) : 0; if (rr > 0) { rg = mkRing(false); rg.visible = true; rg.position.set(q.x + q.s / 2, 0.09, q.y + q.s / 2); rg.scale.set(rr, 1, rr); g.add(rg); } out.push({ m, bar, q, rg });
    });
    return out;
  }
  function hideBase() { S.world.visible = false; if (S.vg) S.vg.visible = false; if (S.tg) S.tg.visible = false; if (S.selG) S.selG.visible = false; if (S.rg) { S.rg.visible = false; S.rgAll.forEach((q) => { q.visible = false; }); } }
  function prepBattle(id) {
    if (!S.online) { say('bv_need_online'); return; } if (logic.armyCount(S.b) < 1) { say('bv_err_no_army'); return; }
    const T = S.T, sc = id === 'player' ? S.b.sc : null; if (id === 'player' && !(sc && sc.exp > now())) { say('bv_err_no_scout'); return; }
    const npc = sc ? { id: 'p:' + sc.tk, items: sc.items, loot: sc.loot, hpMul: 1, dpsMul: 1, pets: sc.pets } : cfg.NPC_BASES.find((n) => n.id === id), g = new T.Group(), bt = { prep: true, id, npc, pts: [], flags: [], g };
    landFor(battle.gridOfItems(npc.items)); hideBase(); S.warOpen = false; S.bt = bt; bgm('war'); $('bvBtRes').classList.add('hidden');
    fillScene(g, npc.items.map((q) => ({ type: q.type, lv: q.lv, x: q.x, y: q.y, s: cfg.BUILDINGS[q.type].size, max: 1 })));
    const lo = battle.EDGE.lo, hi = battle.EDGE.hi, mat = new T.MeshBasicMaterial({ color: 0xffca28, transparent: true, opacity: 0.55 });
    [[(lo + hi) / 2, lo, hi - lo, 0.14], [(lo + hi) / 2, hi, hi - lo, 0.14], [lo, (lo + hi) / 2, 0.14, hi - lo], [hi, (lo + hi) / 2, 0.14, hi - lo]].forEach(([x, z, w, d]) => { const m = new T.Mesh(new T.BoxGeometry(w, 0.05, d), mat); m.position.set(x, 0.05, z); g.add(m); });
    S.scene.add(g); $('basePage').classList.add('bt', 'prep'); prepUi(); ui();
  }
  function prepUi() { const bt = S.bt; if (!bt || !bt.prep || bt.visit) return; $('bvPrepTxt').textContent = tr('bv_prep_txt', { n: bt.pts.length }); }
  function prepFlags() {
    const bt = S.bt, T = S.T; bt.flags.forEach((f) => { bt.g.remove(f); disposeGroup(f); }); bt.flags = [];
    bt.pts.forEach((p, i) => {
      const f = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.6, 6), new T.MeshLambertMaterial({ color: 0x5d4037 })), flag = new T.Mesh(new T.BoxGeometry(0.7, 0.4, 0.04), new T.MeshLambertMaterial({ color: [0xe53935, 0x1e88e5, 0x43a047][i] })), disc = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 0.05, 14), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
      pole.position.y = 0.8; flag.position.set(0.37, 1.4, 0); disc.position.y = 0.06; f.add(pole); f.add(flag); f.add(disc); f.position.set(p[0], 0, p[1]); bt.g.add(f); bt.flags.push(f);
    });
  }
  function prepTap(ev) {
    if (S.bt.visit) return;
    const bt = S.bt, p = groundAt(ev); if (!p) return; const e = battle.edgePoint(p.x, p.z), hit = bt.pts.findIndex((q) => Math.hypot(q[0] - e.x, q[1] - e.z) < 1.3);
    if (hit >= 0) bt.pts.splice(hit, 1); else if (bt.pts.length >= 3) { say('bv_prep_max'); return; } else bt.pts.push([+e.x.toFixed(2), +e.z.toFixed(2)]);
    prepFlags(); prepUi();
  }
  function prepGo() {
    const bt = S.bt; if (!bt || !bt.prep || bt.visit) return; const pts = bt.pts.length ? bt.pts.slice() : battle.sideToPts(sideFacing()), id = bt.id, seed = Math.floor(Math.random() * 2147483647), use = armyUse(); if (!useCount(use)) { say('tr_none'); return; } const sim = battle.simulate(use, bt.npc, pts, seed, { tl: S.b.tl });
    if (!sim || !dispatch(id === 'player' ? { a: 'attackP', pts, seed, use } : { a: 'attack', npc: id, pts, seed, use })) return;
    S.scene.remove(bt.g); disposeGroup(bt.g); S.bt = null; $('basePage').classList.remove('prep');
    try { enterBattle(sim); } catch (e) {                                     // gagal menampilkan pertempuran: jangan diam; beri tahu, pulihkan tampilan basis (serangan sudah tercatat)
      try { if (S.bt && S.bt.g) { S.scene.remove(S.bt.g); } } catch (x) { /* abaikan */ } S.bt = null; try { $('basePage').classList.remove('bt', 'prep'); } catch (x) { /* abaikan */ }
      try { ownLand(); rebuild(); ui(); } catch (x) { /* abaikan */ } say('bv_err_render', { m: String((e && e.message) || e).slice(0, 80) }); try { console.error(e); } catch (x) { /* abaikan */ }
    }
  }
  // Gambar karakter: bila file img/troops/<id>.png ada, dipakai; bila tidak ada, dipakai gambar bawaan (canvas) di bawah.
  const PIMG = {};
  function paintPortrait(c, im) {
    try {
      c.width = c.height = 128; const x = c.getContext('2d'); if (!x) return; const s = Math.max(128 / im.width, 128 / im.height), w = im.width * s, h = im.height * s;
      x.save(); x.beginPath(); if (x.roundRect) x.roundRect(0, 0, 128, 128, 26); else x.rect(0, 0, 128, 128); x.clip(); x.drawImage(im, (128 - w) / 2, (128 - h) / 2, w, h); x.restore();
    } catch (e) { /* abaikan */ }
  }
  function pimg(t) {                                                // muat gambar karakter sekali; status: new -> load -> ok / bad
    const E = PIMG[t] || (PIMG[t] = { st: 'new', cvs: [] });
    if (E.st === 'new' && typeof Image !== 'undefined') {
      E.st = 'load'; const im = new Image();
      im.onload = () => { E.st = 'ok'; E.img = im; E.cvs.forEach((q) => paintPortrait(q, im)); E.cvs = []; if (S.on) { try { ui(); } catch (e) { /* abaikan */ } } };
      im.onerror = () => { E.st = 'bad'; E.cvs = []; };
      im.src = (cfg.TROOPS[t] ? 'img/troops/' : 'img/ui/') + t + '.png?v=' + V;
    }
    return E;
  }
  function portrait(t) {
    const c = portraitDraw(t); if (!c || typeof Image === 'undefined') return c;
    const E = pimg(t); if (E.st === 'ok') paintPortrait(c, E.img); else if (E.st === 'load' && E.cvs.length < 30) E.cvs.push(c);
    return c;
  }
  // ikon pasukan untuk teks/tombol: gambar karakter bila ada di img/troops/, selain itu emoji bawaan
  const icoHtml = (t) => { const E = pimg(t); return E.st === 'ok' && E.img ? '<img class="tIco" alt="" src="' + E.img.src + '">' : cfg.TROOPS[t].icon; };
  // ikon bangunan (img/ui/b_<id>.png) & sumber daya (img/ui/r_<id>.png); emoji bila gambar belum ada
  const uiIco = (key, emo) => { const E = pimg(key); return E.st === 'ok' && E.img ? '<img class="tIco" alt="" src="' + E.img.src + '">' : emo; };
  const bIco = (t) => uiIco('b_' + t, ICON[t]), rIco = (k) => RICON[k];
  function icoEl(t, big) { const E = pimg(t); if (E.st === 'ok' && E.img) { const e = document.createElement('img'); e.className = 'tIco' + (big ? ' big' : ''); e.alt = ''; e.src = E.img.src; return e; } return clEl('span', '', cfg.TROOPS[t].icon); }
  function portraitDraw(t) {                                        // gambar wajah bawaan (canvas kecil, tanpa file gambar)
    try {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); if (!x || !x.arc) return null;
      const dot = (px, py, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }, poly = (col, pts) => { x.fillStyle = col; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach((p) => x.lineTo(p[0], p[1])); x.fill(); };
      dot(32, 32, 31, 'rgba(255,255,255,.16)');
      if (t === 'raptor') { poly('#558b2f', [[22, 18], [26, 4], [31, 18]]); poly('#558b2f', [[34, 18], [38, 4], [42, 18]]); dot(32, 34, 21, '#66bb6a'); poly('#558b2f', [[16, 38], [48, 38], [44, 52], [20, 52]]); dot(23, 29, 5, '#fff'); dot(41, 29, 5, '#fff'); dot(24, 30, 3, '#111'); dot(40, 30, 3, '#111'); poly('#fff', [[22, 40], [26, 47], [30, 40]]); poly('#fff', [[34, 40], [38, 47], [42, 40]]); }
      else if (t === 'hunter') { dot(32, 36, 17, '#ffcc80'); poly('#6d4c41', [[10, 26], [54, 26], [46, 22], [38, 8], [26, 8], [18, 22]]); poly('#4e342e', [[14, 27], [50, 27], [50, 31], [14, 31]]); dot(26, 38, 2.5, '#111'); dot(38, 38, 2.5, '#111'); poly('#8d6e63', [[24, 46], [40, 46], [36, 52], [28, 52]]); poly('#5d4037', [[52, 12], [54, 12], [54, 56], [52, 56]]); }
      else if (t === 'flame') { dot(32, 38, 17, '#ffcc80'); poly('#c62828', [[14, 30], [50, 30], [44, 12], [20, 12]]); dot(26, 40, 2.5, '#111'); dot(38, 40, 2.5, '#111'); poly('#8d6e63', [[24, 48], [40, 48], [36, 54], [28, 54]]); poly('#5d4037', [[50, 18], [53, 18], [53, 60], [50, 60]]); poly('#ff7043', [[46, 20], [51.5, 2], [57, 20]]); poly('#ffeb3b', [[49, 20], [51.5, 9], [54, 20]]); }
      else if (t === 'trike') { poly('#d84315', [[8, 30], [20, 6], [32, 2], [44, 6], [56, 30], [50, 50], [14, 50]]); dot(32, 38, 18, '#a1887f'); poly('#fff8e1', [[18, 28], [8, 8], [24, 24]]); poly('#fff8e1', [[46, 28], [56, 8], [40, 24]]); poly('#ffe082', [[28, 28], [32, 18], [36, 28]]); dot(24, 36, 3, '#111'); dot(40, 36, 3, '#111'); poly('#6d4c41', [[22, 48], [42, 48], [38, 54], [26, 54]]); }
      else if (t.indexOf('thief') === 0) { const hc = t === 'thiefm' ? '#c62828' : t === 'thiefw' ? '#8d6e63' : '#78909c'; dot(32, 38, 16, '#ffcc80'); poly(hc, [[12, 34], [52, 34], [46, 10], [18, 10]]); poly('#212121', [[18, 33], [46, 33], [46, 41], [18, 41]]); dot(26, 37, 2.6, '#fff'); dot(38, 37, 2.6, '#fff'); dot(50, 53, 9, hc); }
      else { dot(32, 34, 24, '#8d4a32'); poly('#6d3b27', [[8, 40], [56, 40], [52, 58], [12, 58]]); dot(23, 27, 5, '#ffeb3b'); dot(41, 27, 5, '#ffeb3b'); dot(23, 27, 2, '#111'); dot(41, 27, 2, '#111'); for (let i = 0; i < 5; i++) poly('#fff', [[14 + i * 9, 42], [18 + i * 9, 50], [22 + i * 9, 42]]); poly('#4e342e', [[22, 18], [32, 22], [42, 18], [32, 14]]); }
      return c;
    } catch (e) { return null; }
  }
  function mkCards(bt) {                                       // kartu pasukan di bar bawah: jumlah hidup per jenis
    const box = $('bvBtCards'); box.textContent = ''; bt.cards = {};
    cfg.TROOP_ORDER.forEach((t) => {
      const n = bt.sim.units.filter((u) => u.t === t).length; if (!n) return;
      const c = document.createElement('div'), ic = document.createElement('i'), nm = document.createElement('span'), ct = document.createElement('b');
      c.className = 'bvTc'; const pc = portrait(t); if (pc) { pc.className = 'bvPort'; c.appendChild(pc); ic.textContent = ''; } else ic.textContent = cfg.TROOPS[t].icon; nm.textContent = tr('tp_' + t); ct.textContent = n; if (!pc) c.appendChild(ic); c.appendChild(nm); c.appendChild(ct); box.appendChild(c); bt.cards[t] = { el: c, ct, n, max: n };
    });
    box.classList.add('on');
  }
  function updCards(bt, cnt) {
    for (const t of Object.keys(bt.cards)) { const k = bt.cards[t], v = cnt[t] || 0; if (v === k.n) continue; k.n = v; k.ct.textContent = v; k.el.classList.toggle('zero', v === 0); k.ct.classList.add('pop'); setTimeout(() => k.ct.classList.remove('pop'), 220); }
  }
  function fuseLabel(n) {                                                  // keterangan karakter yang menyatu: "×N" emas di atas bilah nyawa
    const T = S.T, c = document.createElement('canvas'); c.width = 96; c.height = 48; const x = c.getContext('2d'); x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 7; x.strokeStyle = '#3e2723'; x.strokeText('×' + n, 48, 25); x.fillStyle = '#ffd54f'; x.fillText('×' + n, 48, 25);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthTest: false })); sp.scale.set(0.8, 0.4, 1); sp.renderOrder = 10; return sp;
  }
  function mkBar(w) { const T = S.T, m = new T.Mesh(new T.BoxGeometry(1, 0.09, 0.03), new T.MeshBasicMaterial({ color: 0x66bb6a })); m.userData.w = w; m.visible = false; return m; }
  function enterBattle(sim) {
    const T = S.T, g = new T.Group(), bt = { sim, t: 0, i: 0, fi: -1, done: false, g, bld: [], un: [], fx: [] };
    hideBase(); S.bt = bt;
    bt.bld = fillScene(g, sim.buildings);
    bt.geo = { sp: new T.SphereGeometry(0.18, 6, 5), ar: new T.BoxGeometry(0.04, 0.04, 0.4), du: new T.SphereGeometry(0.25, 6, 5), bl: new T.SphereGeometry(0.4, 8, 6), ch: new T.BoxGeometry(0.2, 0.14, 0.2), rg: (() => { const rg = new T.RingGeometry(0.5, 0.66, 20); if (rg.rotateX) rg.rotateX(-Math.PI / 2); return rg; })(), ru: new T.BoxGeometry(1, 1, 1), rw: (() => { const g = new T.RingGeometry(0.86, 1, 40); if (g.rotateX) g.rotateX(-Math.PI / 2); return g; })(), gs: new T.BoxGeometry(0.05, 0.05, 1) }; bt.dbr = []; bt.rub = null;
    bt.mat = { flame: new T.MeshBasicMaterial({ color: 0xff9800, transparent: true, opacity: 0.85 }), flame2: new T.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.85 }), fire: new T.MeshBasicMaterial({ color: 0xff5722, transparent: true, opacity: 0.8 }), spark: new T.MeshBasicMaterial({ color: 0xffe082 }), arrow: new T.MeshBasicMaterial({ color: 0x6d4c41 }), dust: new T.MeshBasicMaterial({ color: 0xbcaaa4 }), blast: new T.MeshBasicMaterial({ color: 0xff7043 }), ru: new T.MeshLambertMaterial({ color: 0xffffff }), chA: new T.MeshLambertMaterial({ color: 0x9a948c }), chB: new T.MeshLambertMaterial({ color: 0x6d4c41 }), dustB: new T.MeshBasicMaterial({ color: 0xbcaaa4, transparent: true, opacity: 0.5, depthWrite: false }) };
    sim.units.forEach((u) => { const tp = mkTroop(u.t); tintTroop(tp.g, u.lv); g.add(tp.g); const bar = mkBar(0.6); g.add(bar); bt.un.push({ tp, bar, u, lx: null, lz: null, sp: Math.random() * 0.3, melee: cfg.TROOPS[u.t].range <= 1.5, flame: u.t === 'flame' }); });
    bt.pn = []; (sim.pets || []).forEach((q, i) => { const o = mkPet(q.k); o.max = q.max; o.bar = mkBar(0.6); o.g.visible = true; g.add(o.g); g.add(o.bar); bt.pn.push(o); });
    S.scene.add(g); $('basePage').classList.add('bt'); $('basePage').classList.remove('prep'); $('bvBtRes').classList.add('hidden'); mkCards(bt); snd('horn', null, null, 0.9); ui();
  }

  // ---------- panduan membangun basis ----------
  const GICON = { hall: '🛖', meat: '🍖', wood: '🪵', stone: '🪨', store: '📦', tower: '🏹', fire: '🔥', wall: '🧱', camp: '⛺', trap: '🕸️' };
  function renderGuide() {
    const root = $('bvGuideBody'), lg = (() => { try { return L.lang || ''; } catch (e) { return ''; } })(); const imgKey = lg + ORDER.map((k) => (bIco(k).charAt(0) === '<' ? 'i' : 'e')).join('') + cfg.TROOP_ORDER.map((k) => (icoHtml(k).charAt(0) === '<' ? 'i' : 'e')).join(''); if (root.dataset.l === imgKey && root.firstChild) return; root.innerHTML = ''; root.dataset.l = imgKey;
    const h = (t) => { const e = document.createElement('h4'); e.textContent = t; root.appendChild(e); }, p = (t) => { const e = document.createElement('p'); e.textContent = t; root.appendChild(e); }, li = (arr) => { const u = document.createElement('ol'); arr.forEach((t) => { const e = document.createElement('li'); e.textContent = t; u.appendChild(e); }); root.appendChild(u); };
    const withIco = (e, k, name, troop) => { const ic = troop ? icoHtml(k) : bIco(k); if (ic.charAt(0) === '<') { e.innerHTML = ic; e.appendChild(clEl('span', '', name)); } else e.textContent = ic + ' ' + name; };
    const row = (r, a, c, d) => { ['b', 'span', 'em'].forEach((tg, i) => { const e = document.createElement(tg); if (i === 0 && Array.isArray(a)) withIco(e, a[0], a[1], a[2]); else e.textContent = [a, c, d][i]; r.appendChild(e); }); };
    h(tr('gd_h1')); li([1, 2, 3, 4, 5, 6, 7].map((i) => tr('gd_s' + i)));
    h(tr('gd_h2')); p(tr('gd_unlock_intro'));
    const t = document.createElement('div'); t.className = 'gdTab';
    ['meat', 'wood', 'stone', 'store', 'tower', 'fire', 'wall', 'camp', 'trap'].forEach((k) => {
      const open = (cfg.LIMITS[k] || []).findIndex((v) => v > 0) + 1, lim = (cfg.LIMITS[k] || []).map((v, i) => 'Lv' + (i + 1) + ': ' + v).join(' · '), r = document.createElement('div'); r.className = 'gdRow' + (open > 1 ? ' lk' : '');
      row(r, [k, tr('bd_' + k)], open > 1 ? '🔒 ' + tr('gd_open_at', { n: open }) : '✅ ' + tr('gd_open_now'), tr('gd_limit') + ' ' + lim); t.appendChild(r);
    });
    root.appendChild(t);
    h(tr('gd_h3')); [1, 2].forEach((i) => { const L2 = cfg.BUILDINGS.hall.lv[i]; { const e = document.createElement('p'); withIco(e, 'hall', tr('gd_hall_up', { lv: i + 1, cost: costStr(L2.cost), time: fmtT(L2.time * 1000) })); root.appendChild(e); } });
    p(tr('gd_stone_note')); p(tr('gd_tools'));
    h(tr('gd_h4')); li([1, 2, 3, 4, 5, 6].map((i) => tr('gd_w' + i)));
    const tr2 = document.createElement('div'); tr2.className = 'gdTab'; cfg.TROOP_ORDER.forEach((k) => { const T = cfg.TROOPS[k], r = document.createElement('div'); r.className = 'gdRow' + (T.camp > 1 ? ' lk' : ''); row(r, [k, tr('tp_' + k), true], (T.camp > 1 ? '🔒 ' : '✅ ') + tr('bv_camp_lv', { n: T.camp }), costStr(T.cost) + ' · ⏱' + fmtT(T.time * 1000)); tr2.appendChild(r); });
    root.appendChild(tr2);
    h(tr('gd_h5')); li([1, 2, 3].map((i) => tr('gd_b' + i)));
    h(tr('gd_h6')); li([1, 2, 3].map((i) => tr('gd_p' + i)));
  }
  function openGuide(v) { S.guideOpen = v !== false; if (S.guideOpen) renderGuide(); $('bvGuide').classList.toggle('hidden', !S.guideOpen); try { localStorage.setItem('vosil_bv_guide', '1'); } catch (e) { /* abaikan */ } }

  // suara pertempuran: pan & volume mengikuti posisi di layar
  function snd(kind, x, z, vol, who) {
    try {
      let pan = 0, v = vol == null ? 1 : vol; if (x != null && S.cam && S.T.Vector3) { const p = new S.T.Vector3(x, 0, z).project(S.cam); if (Number.isFinite(p.x)) { pan = Math.max(-0.7, Math.min(0.7, p.x * 0.7)); if (Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) v *= 0.35; } }
      GameAudio.sfx.war(kind, v, pan, who);
    } catch (e) { /* abaikan */ }
  }
  // efek serangan ringan: bola kecil bersama yang diskalakan (tanpa partikel berat); maksimal 70 aktif
  function fxAdd(kind, x, y, z, o) {
    const bt = S.bt; if (!bt || bt.fx.length >= ((S.ql || 0) >= 2 ? 24 : 70)) return; const T = S.T, geo = { spark: bt.geo.sp, arrow: bt.geo.ar, dust: bt.geo.du, blast: bt.geo.bl, flame: bt.geo.sp, flame2: bt.geo.sp, fire: bt.geo.du }[kind], mesh = new T.Mesh(geo, bt.mat[kind]);
    mesh.position.set(x, y, z); bt.g.add(mesh); bt.fx.push(Object.assign({ mesh, kind, t: 0, life: kind === 'blast' ? 0.5 : kind === 'dust' ? 0.7 : kind === 'arrow' ? 0.32 : kind === 'fire' ? 0.75 : kind === 'flame' || kind === 'flame2' ? 0.34 : 0.22 }, o || {}));
  }
  function arrow(fx, fy, fz, tx, ty, tz, life) { fxAdd('arrow', fx, fy, fz, { fx, fy, fz, tx, ty, tz, life, arc: 0.5 }); }
  function fxUpdate(dt) {
    const bt = S.bt; for (let i = bt.fx.length - 1; i >= 0; i--) {
      const f = bt.fx[i]; f.t += dt; const k = f.t / f.life, m = f.mesh;
      if (k >= 1) { bt.g.remove(m); bt.fx.splice(i, 1); if (f.kind === 'arrow') { fxAdd('spark', f.tx, f.ty, f.tz); snd('land', f.tx, f.tz, 0.5); } continue; }
      if (f.kind === 'spark') { const s = Math.sin(k * Math.PI) * 1.1 + 0.05; m.scale.set(s, s, s); }
      else if (f.kind === 'dust') { const s = (0.5 + k) * (1 - k * k); m.scale.set(s, s, s); m.position.y += dt * 0.9; }
      else if (f.kind === 'flame' || f.kind === 'flame2') { m.position.set(f.fx + (f.tx - f.fx) * k, f.fy + (f.ty - f.fy) * k + k * 0.25, f.fz + (f.tz - f.fz) * k); const s = (0.35 + k * 0.9) * (1 - k * 0.85); m.scale.set(s, s, s); }
      else if (f.kind === 'fire') { const s = (0.4 + Math.sin(k * 3.14) * 0.9) * (1 - k * 0.5); m.scale.set(s, s * 1.4, s); m.position.y = f.y0 + k * 0.7; }
      else if (f.kind === 'blast') { const s = (0.3 + k * 3.2) * (1 - k); m.scale.set(s, s, s); }
      else { m.position.set(f.fx + (f.tx - f.fx) * k, f.fy + (f.ty - f.fy) * k + Math.sin(k * Math.PI) * f.arc, f.fz + (f.tz - f.fz) * k); if (m.lookAt) m.lookAt(f.tx, f.ty, f.tz); }
    }
  }
  // ---------- efek runtuh bangunan (ringan): debu yang memudar, puing terlempar, cincin kejut, lalu tumpukan puing permanen ----------
  const RUBC = { wall: [0x8a8478, 0x6f695e], wood: [0x8d6e63, 0x6d4c41], meat: [0x8d5a4a, 0x6d4c41], stone: [0x9e9e9e, 0x757575], store: [0x8d6e63, 0x9e9e9e], camp: [0x8d6e63, 0x6d4c41], tower: [0x9e9e9e, 0x616161], fire: [0x5d4037, 0x3e2723], hall: [0xa1887f, 0x9e9e9e] };
  const rubC = (t) => RUBC[t] || [0x9e9e9e, 0x757575];
  function dbrAdd(f) { const bt = S.bt; if (bt.dbr.length >= ((S.ql || 0) >= 2 ? 40 : 100)) { if (f.mat) f.mat.dispose(); return; } bt.g.add(f.mesh); bt.dbr.push(f); }
  function collapseFx(o) {
    const bt = S.bt, T = S.T, q = o.q, s = q.s, cx = q.x + s / 2, cz = q.y + s / 2, low = (S.ql || 0) >= 2, wall = q.type === 'wall', big = q.type === 'hall' || q.type === 'tower' || s >= 3, cols = rubC(q.type), R = Math.random;
    const nd = wall ? 2 : (low ? 3 : 5) + (big ? 2 : 0), nc = wall ? 3 : low ? 4 : 8, base = new T.Color(cols[0]).lerp(new T.Color(0xd7ccc8), 0.55);
    { /* ledakan: bola api oranye + inti putih-kuning yang membesar cepat lalu padam, dan percikan bara yang melesat */
      const fs = wall ? 0.7 : 1 + Math.sqrt(s) * 0.55;
      [[0xff7a1a, 1.0, 0.34, 0.85], [0xfff1b0, 0.55, 0.22, 0.95]].forEach(([col, k, life, op], j) => {
        if (j === 1 && low) return; const mat = bt.mat.dustB.clone(); mat.color.setHex(col); mat.opacity = op; if (T.AdditiveBlending) mat.blending = T.AdditiveBlending;
        const m = new T.Mesh(bt.geo.bl, mat); m.position.set(cx, 0.5 + s * 0.15, cz); m.scale.setScalar(0.2); dbrAdd({ mesh: m, mat, kind: 'flash', t: 0, life, s0: fs * k * 2.4, op });
      });
      const ne = wall ? 2 : low ? 3 : big ? 12 : 7;
      for (let i = 0; i < ne; i++) { const m = new T.Mesh(bt.geo.sp, bt.mat.spark), a = R() * 6.283, v = 1.5 + R() * 2.6; m.position.set(cx, 0.5, cz); m.scale.setScalar(0.35 + R() * 0.35); dbrAdd({ mesh: m, kind: 'ember', t: 0, life: 0.55 + R() * 0.45, vx: Math.cos(a) * v, vy: 3 + R() * 3.5, vz: Math.sin(a) * v, s0: m.scale.x }); }
    }
    for (let i = 0; i < nd; i++) {
      const mat = bt.mat.dustB.clone(); mat.color.copy(base); const m = new T.Mesh(bt.geo.du, mat), a = R() * 6.283, r = R() * s * 0.4;
      m.position.set(cx + Math.cos(a) * r, 0.25 + R() * 0.3, cz + Math.sin(a) * r); const sc0 = 0.7 + Math.sqrt(s) * 0.45; m.scale.setScalar(sc0 * 0.5);
      dbrAdd({ mesh: m, mat, kind: 'dust', t: -R() * 0.12, life: 0.9 + R() * 0.6, vx: Math.cos(a) * (1.2 + R() * 1.6), vy: 0.5 + R() * 0.7, vz: Math.sin(a) * (1.2 + R() * 1.6), s0: sc0, op: 0.5 });
    }
    for (let i = 0; i < nc; i++) {
      const mat = i % 2 ? bt.mat.chA : bt.mat.chB; if (!mat) break; const m = new T.Mesh(bt.geo.ch, mat), a = R() * 6.283, v = 1.2 + R() * 1.6 + s * 0.25;
      m.position.set(cx + Math.cos(a) * s * 0.25, 0.4 + R() * s * 0.5, cz + Math.sin(a) * s * 0.25); m.scale.setScalar((0.6 + R() * 0.9) * (0.7 + Math.sqrt(s) * 0.3)); m.rotation.set(R() * 3, R() * 3, R() * 3);
      dbrAdd({ mesh: m, kind: 'chunk', t: 0, life: 1.4, vx: Math.cos(a) * v, vy: 2.2 + R() * 2.4, vz: Math.sin(a) * v, sx: (R() - 0.5) * 12, sz: (R() - 0.5) * 12 });
    }
    { /* RAUNGAN (gaya skill Vosil): gelombang cincin biru-putih melebar + angin yang menghempas debu keluar */
      const WR = wall ? 1.6 : s * 1.3 + 2;
      [[WR, 0.55, 0, 0.7], [WR * 0.62, 0.42, 0.09, 0.55]].forEach(([r, life, dl, op], j) => {
        if ((wall || low) && j === 1) return; const mat = bt.mat.dustB.clone(); mat.color.setHex(j ? 0xe3f4f7 : 0xa9d9e6); mat.opacity = op; if (T.AdditiveBlending) mat.blending = T.AdditiveBlending;
        const m = new T.Mesh(bt.geo.rw, mat); m.position.set(cx, 0.1, cz); m.scale.setScalar(0.3); dbrAdd({ mesh: m, mat, kind: 'wave', t: -dl, life, s0: r, op });
      });
      const ng = wall ? 0 : low ? 6 : big ? 16 : 10;
      for (let i = 0; i < ng; i++) {
        const mat = bt.mat.dustB.clone(); mat.color.setHex(0xd9f1f7); mat.opacity = 0.55; if (T.AdditiveBlending) mat.blending = T.AdditiveBlending;
        const a = (i / ng) * 6.283 + R() * 0.3, v = 6 + R() * 5, m = new T.Mesh(bt.geo.gs, mat), r0 = s * 0.35 + R() * 0.4; m.position.set(cx + Math.cos(a) * r0, 0.25 + R() * 0.9, cz + Math.sin(a) * r0); m.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); m.scale.set(1, 1, 0.8);
        dbrAdd({ mesh: m, mat, kind: 'gust', t: -R() * 0.08, life: 0.45 + R() * 0.2, vx: Math.cos(a) * v, vz: Math.sin(a) * v, op: 0.55 });
      }
    }
    if (big) { const mat = bt.mat.dustB.clone(); mat.color.setHex(0x8d8680); const m = new T.Mesh(bt.geo.du, mat); m.position.set(cx, 0.6, cz); m.scale.setScalar(s * 0.5); dbrAdd({ mesh: m, mat, kind: 'smoke', t: 0, life: 2.6, vx: 0.08, vy: 0.55, vz: 0.05, s0: s * 0.55, op: 0.4 }); }
  }
  function dbrUpdate(dt) {
    const bt = S.bt; if (!bt || !bt.dbr) return;
    for (let i = bt.dbr.length - 1; i >= 0; i--) {
      const f = bt.dbr[i], m = f.mesh; f.t += dt; if (f.t < 0) { m.visible = false; continue; } m.visible = true; const k = f.t / f.life;
      if (k >= 1 || ((f.kind === 'chunk' || f.kind === 'ember') && m.position.y <= 0.05)) { bt.g.remove(m); if (f.mat) f.mat.dispose(); bt.dbr.splice(i, 1); continue; }
      if (f.kind === 'wave') { const e = 1 - Math.pow(1 - k, 2.4); m.scale.setScalar(0.3 + f.s0 * e); f.mat.opacity = f.op * (1 - k); }
      else if (f.kind === 'gust') { m.position.x += f.vx * dt; m.position.z += f.vz * dt; m.scale.z = 0.8 + k * 1.6; f.mat.opacity = f.op * (1 - k); }
      else if (f.kind === 'flash') { const e = 1 - Math.pow(1 - k, 3); m.scale.setScalar(0.2 + f.s0 * e); f.mat.opacity = f.op * (1 - k * k); }
      else if (f.kind === 'ember') { f.vy -= 8 * dt; m.position.x += f.vx * dt; m.position.y += f.vy * dt; m.position.z += f.vz * dt; m.scale.setScalar(f.s0 * (1 - k * 0.8)); }
      else if (f.kind === 'chunk') { f.vy -= 9.5 * dt; m.position.x += f.vx * dt; m.position.y += f.vy * dt; m.position.z += f.vz * dt; m.rotation.x += f.sx * dt; m.rotation.z += f.sz * dt; }
      else if (f.kind === 'ring') { m.scale.setScalar((0.6 + k * 1.9) * f.s0); f.mat.opacity = f.op * (1 - k); }
      else { const d = 1 - Math.min(1, dt * 1.4); f.vx *= d; f.vz *= d; m.position.x += f.vx * dt; m.position.y += f.vy * dt; m.position.z += f.vz * dt; m.scale.setScalar(f.s0 * (0.55 + 1.2 * Math.sqrt(k))); f.mat.opacity = f.op * Math.pow(1 - k, 1.3); }
    }
  }
  function addRubble(o) {
    const bt = S.bt, T = S.T, q = o.q, s = q.s, R = Math.random; if (!T.InstancedMesh) return;
    if (!bt.rub) { const im = new T.InstancedMesh(bt.geo.ru, bt.mat.ru, 360); im.count = 0; im.frustumCulled = false; bt.rub = im; bt.rubN = 0; bt.g.add(im); try { const c = new T.Color(0x9e9e9e); im.setColorAt(0, c); } catch (e) { /* tanpa warna per-instans */ } }
    const low = (S.ql || 0) >= 2, n0 = q.type === 'wall' ? 2 : s <= 1 ? 3 : s <= 2 ? 5 : 9, n = low ? Math.ceil(n0 * 0.6) : n0; if (bt.rubN + n > 360) return;
    const cols = rubC(q.type), d = new T.Object3D(), c = new T.Color();
    for (let i = 0; i < n; i++) {
      const h = 0.05 + R() * 0.1, w = (0.16 + R() * 0.3) * Math.min(1.3, 0.7 + s * 0.2), z = (0.12 + R() * 0.3) * Math.min(1.3, 0.7 + s * 0.2);
      d.position.set(q.x + s * (0.1 + R() * 0.8), h / 2, q.y + s * (0.1 + R() * 0.8)); d.rotation.set(0, R() * 3.14, 0); d.scale.set(w, h, z); d.updateMatrix();
      bt.rub.setMatrixAt(bt.rubN, d.matrix); try { c.setHex(cols[i % cols.length]).multiplyScalar(0.75 + R() * 0.3); bt.rub.setColorAt(bt.rubN, c); } catch (e) { /* abaikan */ } bt.rubN++;
    }
    bt.rub.count = bt.rubN; bt.rub.instanceMatrix.needsUpdate = true; if (bt.rub.instanceColor) bt.rub.instanceColor.needsUpdate = true;
  }
  function exitBattle(rb) {
    const bt = S.bt; if (!bt) return; S.scene.remove(bt.g); disposeGroup(bt.g); try { if (bt.geo) Object.keys(bt.geo).forEach((k) => bt.geo[k].dispose()); if (bt.mat) Object.keys(bt.mat).forEach((k) => bt.mat[k].dispose()); } catch (e) { /* abaikan */ } S.bt = null; S.rsig = null; try { ownLand(); } catch (e) { /* abaikan */ } S.world.visible = true; if (S.vg) S.vg.visible = true; if (S.tg) S.tg.visible = true;
    $('basePage').classList.remove('bt', 'prep', 'visit'); $('bvBtRes').classList.add('hidden'); $('bvBtCards').classList.remove('on'); bgm(S.on ? 'base' : 'off'); if (rb !== false) { rebuild(); ui(); }
  }
  function starsAnim(n) {                                           // bintang keluar dari tengah layar lalu meluncur ke slotnya satu per satu
    const box = $('bvBtStarsBig'); box.textContent = '';
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('span'), on = i < n; s.textContent = on ? '⭐' : '☆'; s.className = 'bvStar' + (on ? ' on' : ''); s.style.cssText = '--dx:' + (1 - i) * 1.4 + 'em;' + (on ? 'animation-delay:' + (0.25 + i * 0.5) + 's;' : '');
      if (on) { setTimeout(() => snd('land', null, null, 0.9), 250 + i * 500 + 450); }
      box.appendChild(s);
    }
  }
  function showResult() {
    const r = S.bt.sim.result, lost = Object.keys(r.lost).map((k) => icoHtml(k) + '×' + r.lost[k]).join(' ') || '—';
    $('bvBtTitle').textContent = tr(r.stars > 0 ? 'bv_bt_win' : 'bv_bt_lose'); starsAnim(r.stars);
    $('bvBtLoot').textContent = tr('bv_loot') + ' ' + costStr(r.loot) + ' · ' + Math.round(r.pct * 100) + '%'; $('bvBtLost').innerHTML = tr('bv_bt_lost') + ': ' + lost; $('bvBtRes').classList.remove('hidden'); snd(r.stars > 0 ? 'win' : 'lose', null, null, 0.9);
  }
  const lerpAng = (a, b, k) => { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
  function btUpdate(dt) {
    const bt = S.bt, F = bt.sim.frames, end = F[F.length - 1].t; if (!bt.done) bt.t += dt;
    if (bt.t >= end) { bt.t = end; if (!bt.ended) { bt.ended = true; bt.hold = 0; } }
    if (bt.ended && !bt.done) { bt.hold += dt; if (bt.hold >= (bt.sim.result.pct >= 1 ? 1.6 : 0.8)) { bt.done = true; showResult(); } }      // tahan sebentar: bangunan terakhir runtuh & pasukan berhenti dulu, baru bintang muncul
    let i = bt.i; while (i < F.length - 2 && F[i + 1].t <= bt.t) i++; bt.i = i; const a = F[i], c = F[Math.min(F.length - 1, i + 1)], k = c.t > a.t ? Math.min(1, (bt.t - a.t) / (c.t - a.t)) : 0;
    const face = Math.atan2(S.cam.position.x - cfg.GRID.w / 2, S.cam.position.z - cfg.GRID.h / 2);
    if (i !== bt.fi) { const fresh = bt.fi >= 0 && i - bt.fi <= 2 && !bt.done; bt.fi = i; if (fresh) { (a.s || []).forEach(([bi, uid, sx, sz]) => { const bo = bt.bld[bi], q = bo && bo.dead === undefined && a.b[bi] > 0 ? bo.q : null, u = bt.un[uid]; const ua2 = a.u[uid]; if (q && u && ua2 && (ua2[4] === 1 || (u.dying > 0 && u.dying < 0.3 + 1e-6)) && u.tp.g.visible) { const p = u.tp.g.position; if (Math.hypot(p.x - (q.x + q.s / 2), p.z - (q.y + q.s / 2)) > (rangeOf(q.type, q.lv) || 99) + 1.5) return; /* menara hanya menembak musuh yang tampak hidup & dalam jangkauan */ if (q.type === 'fire') { const R = cfg.levelOf('fire', q.lv).splash || 1.2, cx3 = q.x + q.s / 2, cz3 = q.y + q.s / 2; for (let k3 = 0; k3 < 3; k3++) fxAdd(k3 % 2 ? 'flame2' : 'flame', cx3, 3.0, cz3, { fx: cx3, fy: 3.0, fz: cz3, tx: p.x, ty: 0.7, tz: p.z, life: 0.3 + k3 * 0.08 }); for (let k3 = 0; k3 < 5; k3++) { const aa = Math.random() * 6.28, rr = Math.random() * R, ex = p.x + Math.cos(aa) * rr, ez = p.z + Math.sin(aa) * rr; fxAdd('fire', ex, 0.4, ez, { y0: 0.4 + Math.random() * 0.4 }); } snd('flame', p.x, p.z, 0.6, 'fire'); } else { arrow(q.x + q.s / 2, 2.3, q.y + q.s / 2, p.x, 0.7, p.z, 0.35); snd('arrow', q.x + q.s / 2, q.y + q.s / 2, 0.7, 'tower'); } } }); (a.x || []).forEach((bi) => { const q = bt.bld[bi] && bt.bld[bi].q; if (q) { fxAdd('blast', q.x + 0.5, 0.35, q.y + 0.5); snd('blast', q.x + 0.5, q.y + 0.5, 1, 'trap'); } }); } }
    fxUpdate(dt); dbrUpdate(dt);
    const cnt = {};
    /* pemisahan/antrean pasukan kini dihitung di simulasi (battle.js), jadi tampilan cukup mengikuti posisi simulasi: halus & tidak bertumpuk */
    bt.un.forEach((o, j) => {
      const ua = a.u[j], ub = c.u[j], x = ua[1] + (ub[1] - ua[1]) * k , z = ua[2] + (ub[2] - ua[2]) * k, alive = ub[4] === 1 || (ua[4] === 1 && k < 0.5), g = o.tp.g, mv = o.lx !== null && Math.hypot(x - o.lx, z - o.lz) > 0.002; if (alive) cnt[o.u.t] = (cnt[o.u.t] || 0) + (ub[8] || 1); const atk = bt.ended ? 0 : ua[6]; o.atkNow = !!atk;
      if (ub[4] === 2) { g.visible = false; o.bar.visible = false; return; }                                // pencuri yang sudah kabur membawa bahan
      if (!alive && o.dying === undefined) { o.dying = 0.3; fxAdd('dust', g.position.x, 0.4, g.position.z); snd('die', g.position.x, g.position.z, 0.7, o.u.t); }
      if (!alive && o.dying > 0) { o.dying -= dt; const s = Math.max(0.01, o.dying / 0.3); g.scale.set(s, s, s); g.visible = true; o.bar.visible = false; return; }
      const nn = ub[8] || 1, mx = ub[9] || o.u.max; g.visible = !!alive; o.bar.visible = !!alive && ua[3] < mx; if (o.lb) o.lb.visible = !!alive && nn > 1; if (!alive) return;
      if (nn !== (o.nn || 1)) { if (nn > (o.nn || 1)) { try { for (let k4 = 0; k4 < 4; k4++) fxAdd('dust', x + (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.8); fxAdd('blast', x, 0.5, z); snd('hit', x, z, 0.9, o.u.t); } catch (e) { /* efek saja */ } o.pop = 0.35; } o.nn = nn; }
      { const tsc = 1 + 0.22 * (nn - 1); o.scl = o.scl === undefined ? tsc : o.scl + (tsc - o.scl) * Math.min(1, dt * 5); if (o.pop > 0) o.pop -= dt; const sc = o.scl * (1 + (o.pop > 0 ? Math.sin(o.pop / 0.35 * Math.PI) * 0.25 : 0)); g.scale.set(sc, sc, sc); o.sc = sc; }
      if (o.sx === undefined || Math.hypot(x - o.sx, z - o.sz) > 2) { o.sx = x; o.sz = z; o.vx = 0; o.vz = 0; } else { const ek = Math.min(1, dt * 12), px = o.sx, pz = o.sz; o.sx += (x - o.sx) * ek; o.sz += (z - o.sz) * ek; if (dt > 0) { o.vx = (o.vx || 0) * 0.8 + (o.sx - px) / dt * 0.2; o.vz = (o.vz || 0) * 0.8 + (o.sz - pz) / dt * 0.2; } }
      const sp2 = Math.hypot(o.vx || 0, o.vz || 0), wy = atk || sp2 < 0.25 ? ua[5] : Math.atan2(o.vx, o.vz);
      g.position.set(o.sx, 0, o.sz); o.yaw = o.yaw === undefined ? wy : lerpAng(o.yaw, wy, Math.min(1, dt * 7)); g.rotation.y = o.yaw; o.lx = o.sx; o.lz = o.sz; o.ph = (o.ph || 0) + dt * (mv ? 11 : 3);
      if (o.tp.tip) { const fl = 1 + Math.sin(bt.t * 25 + o.sp * 9) * 0.25; o.tp.tip.scale.set(fl, 1 + (fl - 1) * 1.5, fl); }
      const v = o.tp.v; if (v) { const s = mv ? Math.sin(o.ph) * 0.7 : 0; v.legL.rotation.x = s; v.legR.rotation.x = -s; v.armL.rotation.x = -s * 0.8; v.armR.rotation.x = atk ? -1.2 + Math.sin(o.ph * 1.4) * 0.5 : s * 0.8; }
      else { o.tp.body.position.y = mv ? Math.abs(Math.sin(o.ph)) * 0.07 : 0; o.tp.body.rotation.x = atk ? 0.12 + Math.sin(o.ph * 1.6) * 0.1 : 0; o.tp.head.rotation.x = atk ? Math.sin(o.ph * 1.6) * 0.25 : 0; }
      if (atk && ua[7] >= 0 && bt.bld[ua[7]]) {                                   // efek serangan: percikan (jarak dekat) / panah (jarak jauh)
        o.sp -= dt; const q = bt.bld[ua[7]].q, tx = q.x + q.s / 2, tz = q.y + q.s / 2;
        if (o.sp <= 0 && o.flame) {                                      // semburan api + api membara di bangunan sekitar sasaran
          const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
          for (let n = 0; n < 3; n++) fxAdd(n % 2 ? 'flame' : 'flame2', x + ux * 0.6, 0.85, z + uz * 0.6, { fx: x + ux * 0.6, fy: 0.85, fz: z + uz * 0.6, tx: tx + (Math.random() - 0.5) * 1.2, ty: 0.7 + Math.random() * 0.6, tz: tz + (Math.random() - 0.5) * 1.2, life: 0.28 + Math.random() * 0.12 });
          o.fr = (o.fr || 0) + 1; if (o.fr % 3 === 1) { const R = cfg.TROOPS.flame.splash; bt.bld.forEach((B2) => { const q2 = B2.q, cx2 = q2.x + q2.s / 2, cz2 = q2.y + q2.s / 2; if (B2.dead === undefined && Math.hypot(cx2 - tx, cz2 - tz) <= R + q2.s / 2 && q2.type !== 'trap') fxAdd('fire', cx2 + (Math.random() - 0.5) * q2.s * 0.7, 0.5, cz2 + (Math.random() - 0.5) * q2.s * 0.7, { y0: 0.5 + Math.random() * 0.5 }); }); snd('flame', x, z, 0.6, 'flame'); }
          o.sp = 0.22;
        } else if (o.sp <= 0) { if (o.melee) { const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz) || 1; fxAdd('spark', x + dx / l * 0.7, 0.55 + Math.random() * 0.3, z + dz / l * 0.7); snd('hit', x, z, 0.8, o.u.t); o.sp = 0.28 + Math.random() * 0.1; } else { arrow(x, 0.9, z, tx, 1.0, tz, 0.3); snd('arrow', x, z, 0.6, o.u.t); o.sp = 0.6; } }
      }
      const f = Math.max(0, ua[3]) / mx, sc2 = o.sc || 1; o.bar.position.set(x, 1.7 * sc2, z); if (nn > 1) { try { if (!o.lb) { o.lb = fuseLabel(nn); bt.g.add(o.lb); o.lbn = nn; } else if (o.lbn !== nn) { bt.g.remove(o.lb); o.lb = fuseLabel(nn); bt.g.add(o.lb); o.lbn = nn; } o.lb.visible = true; o.lb.position.set(x, 1.7 * sc2 + 0.32, z); } catch (e) { /* label saja */ } } o.bar.scale.x = 0.6 * Math.max(0.02, f); o.bar.material.color.setHex(f > 0.5 ? 0x66bb6a : f > 0.25 ? 0xffca28 : 0xe53935); o.bar.rotation.y = face;
    });
    if (a.p && bt.pn) bt.pn.forEach((o, j) => {                                                                  // hewan peliharaan pembela
      const pa = a.p[j], pb = (c.p || a.p)[j]; if (!pa) return; const x = pa[1] + (pb[1] - pa[1]) * k, z = pa[2] + (pb[2] - pa[2]) * k, alive = pb[4] === 1 || (pa[4] === 1 && k < 0.5), g = o.g;
      if (!alive && o.dying === undefined) { o.dying = 0.35; fxAdd('dust', g.position.x, 0.4, g.position.z); snd('die', g.position.x, g.position.z, 0.8, 'rex'); }
      if (!alive) { if (o.dying > 0) { o.dying -= dt; const s2 = Math.max(0.01, o.dying / 0.35); g.scale.set(s2, s2, s2); } else g.visible = false; o.bar.visible = false; return; }
      const mv = o.lx !== undefined && Math.hypot(x - o.lx, z - o.lz) > 0.004, atk = !bt.ended && pa[6] === 1; o.lx = x; o.lz = z; g.visible = true; g.position.set(x, 0, z); o.yaw = o.yaw === undefined ? pa[5] : lerpAng(o.yaw, atk || !mv ? pa[5] : Math.atan2(x - (o.px === undefined ? x : o.px), z - (o.pz === undefined ? z : o.pz)) || pa[5], Math.min(1, dt * 8)); o.px = x; o.pz = z; g.rotation.y = o.yaw;
      petPose(o, mv, atk, dt);
      if (atk) { o.sp = (o.sp || 0) - dt; if (o.sp <= 0) { o.sp = 0.3; const tu = bt.un[pa[7]]; if (tu && tu.sx !== undefined) { if (cfg.PETS[o.k].range > 0) { arrow(x, 0.7, z, tu.sx, 0.7, tu.sz, 0.25); snd('arrow', x, z, 0.6, 'hunter'); } else { fxAdd('spark', tu.sx, 0.5, tu.sz); snd('hit', x, z, 0.8, 'rex'); } } } }
      o.bar.visible = pa[3] < o.max; o.bar.position.set(x, 1.2, z); o.bar.scale.x = 0.6 * Math.max(0.02, pa[3] / o.max); o.bar.material.color.setHex(0x42a5f5);
    });
    if (bt.cards) updCards(bt, cnt);
    let dead = 0, tot = 0, hall = false;
    bt.bld.forEach((o, j) => {
      const hp = a.b[j] + (c.b[j] - a.b[j]) * k, f = hp / o.q.max, counted = o.q.type !== 'wall' && o.q.type !== 'trap'; if (counted) { tot++; if (hp <= 0) { dead++; if (o.q.type === 'hall') hall = true; } }
      if (hp <= 0 && o.dead === undefined) { o.dead = bt.t; if (o.rg) o.rg.visible = false; snd('collapse', o.q.x + o.q.s / 2, o.q.y + o.q.s / 2, o.q.type === 'wall' ? 0.4 : 1, o.q.type); try { collapseFx(o); } catch (e) { S.lastErr = e; } }
      let dy = 0, shk = 0; if (o.dead !== undefined) { const ag = bt.t - o.dead, kk = Math.min(1, ag / 0.45), e = kk * kk; o.m.scale.y = Math.max(0.05, 1 - e * 0.95); dy = -e * 0.3; shk = (1 - kk) * 0.06 * Math.sin(bt.t * 90); if (ag >= 0.45 && !o.rub) { o.rub = true; o.m.visible = false; try { addRubble(o); } catch (e) { S.lastErr = e; } } } else o.m.scale.y = 1;
      const hit = hp > 0 && a.b[j] > c.b[j]; o.m.position.set(o.q.x + shk + (hit ? Math.sin(bt.t * 70) * 0.03 : 0), dy, o.q.y + (hit ? Math.cos(bt.t * 63) * 0.03 : 0)); o.bar.visible = hp > 0 && f < 1 && counted; o.bar.scale.x = o.q.s * 0.9 * Math.max(0.02, f); o.bar.material.color.setHex(f > 0.5 ? 0x66bb6a : f > 0.25 ? 0xffca28 : 0xe53935); o.bar.rotation.y = face;
    });
    const pct = tot ? dead / tot : 0, stars = (pct >= 0.5 ? 1 : 0) + (hall ? 1 : 0) + (pct >= 1 ? 1 : 0);
    $('bvBtTime').textContent = '⏱ ' + fmtT(Math.max(0, cfg.BATTLE.maxSec - bt.t) * 1000); $('bvBtStars').textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars) + ' · ' + Math.round(pct * 100) + '%';
  }

  const posOf = (b) => Object.fromEntries(b.items.map((i) => [i.id, [i.x, i.y, i.r || 0]]));
  function applyPos(b, pos) { for (const i of b.items) { const q = pos[i.id]; if (q) { i.x = q[0]; i.y = q[1]; if (i.type === 'wall') i.r = q[2] ? 1 : 0; } } }
  function rebuild(force) {
    if (!S.world || !S.b) return;
    const sig = S.b.items.map((i) => i.id + ':' + i.type + ':' + i.lv + ':' + i.x + ':' + i.y + ':' + (i.r || 0) + ':' + (i.up ? 1 : 0)).join('|') + '#' + cfg.GRID.w + 'x' + cfg.GRID.h + '#' + JSON.stringify(S.b.army || {}) + '#' + (S.b.pets || []).join(',');
    if (!force && S.rsig === sig && S.world.children.length) return;       // tidak ada perubahan bangunan: jangan bangun ulang seluruh model (hemat CPU/GPU & memori)
    S.rsig = sig;
    while (S.world.children.length) { const c = S.world.children[0]; S.world.remove(c); disposeGroup(c); }
    ownLand(); cfg.TROOP_ORDER.forEach(pimg); ORDER.forEach((k) => pimg('b_' + k)); S.marks = []; S.shov = []; S.anim = []; S.mod = {}; S.hideId = null;
    const wc = new Set(); S.b.items.forEach((i) => { if (i.type === 'wall') wc.add(i.x + ',' + i.y); });
    S.b.items.forEach((it) => {
      const cn = it.type === 'wall' ? { e: wc.has((it.x + 1) + ',' + it.y), w: wc.has((it.x - 1) + ',' + it.y), s: wc.has(it.x + ',' + (it.y + 1)), n: wc.has(it.x + ',' + (it.y - 1)) } : null;
      const m = model(it.type, it.lv, it.r, cn); m.position.set(it.x, 0, it.y); S.world.add(m); S.mod[it.id] = m;
      const B = cfg.BUILDINGS[it.type], sy = it.type === 'wall' ? 1.9 : 3.6, sk = shovel(); if (sk) { sk.position.set(it.x + B.size / 2, sy, it.y + B.size / 2); sk.visible = false; S.world.add(sk); S.shov.push({ k: sk, id: it.id, base: sy }); }
      if (B.kind === 'prod') {
        const k = new S.T.Mesh(new S.T.SphereGeometry(0.3, 10, 8), new S.T.MeshBasicMaterial({ color: it.type === 'meat' ? 0xe53935 : it.type === 'wood' ? 0x8d6e63 : 0x90a4ae })); k.position.set(it.x + B.size / 2, 3.3, it.y + B.size / 2); k.visible = false; S.world.add(k); S.marks.push({ k, id: it.id, base: 3.3 });
      }
    });
    try { S.world.traverse((n) => { if (n.userData && n.userData.an) S.anim.push(n); }); } catch (e) {}
    placeSel(); markers(); try { syncVil(); syncTroops(); syncPets(); } catch (e) { S.vErr = String(e && e.stack || e); }
  }
  function shovel() {                                               // ikon sekop (sprite menghadap kamera) di atas bangunan yang sedang dibangun / di-upgrade
    const T = S.T; try {
      if (!S.shTex) {
        const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
        x.fillStyle = '#ff8f00'; x.beginPath(); x.arc(32, 32, 29, 0, 7); x.fill(); x.strokeStyle = '#3e2723'; x.lineWidth = 3; x.stroke();
        x.strokeStyle = '#5d4037'; x.lineWidth = 6; x.beginPath(); x.moveTo(44, 14); x.lineTo(28, 38); x.stroke();
        x.fillStyle = '#eceff1'; x.beginPath(); x.moveTo(20, 34); x.lineTo(34, 30); x.lineTo(38, 40); x.lineTo(30, 52); x.lineTo(16, 46); x.fill(); x.strokeStyle = '#37474f'; x.lineWidth = 2; x.stroke();
        x.strokeStyle = '#5d4037'; x.lineWidth = 6; x.beginPath(); x.moveTo(40, 12); x.lineTo(50, 18); x.stroke();
        S.shTex = new T.CanvasTexture(c);
      }
      const sp = new T.Sprite(new T.SpriteMaterial({ map: S.shTex, depthTest: false, transparent: true })); sp.scale.set(1.5, 1.5, 1.5); sp.renderOrder = 10; return sp;
    } catch (e) { return null; }
  }
  function markers() {
    const rdy = [];
    S.shov.forEach((m) => { const it = S.b.items.find((i) => i.id === m.id); m.k.visible = !!(it && it.up); });
    S.marks.forEach((m) => { const it = S.b.items.find((i) => i.id === m.id); const on = !!(it && logic.isReady(it)); m.full = !!(it && logic.isFull(it)); m.k.visible = on; if (on) rdy.push(it.id); });
    // toast bila ada produsen yang BARU siap dipanen (bukan saat pertama memuat)
    if (S.rdy) { const fresh = rdy.filter((id) => !S.rdy.has(id)); if (fresh.length && !S.held) say('bv_ready_n', { n: rdy.length }); }
    S.rdy = new Set(rdy); S.nReady = rdy.length;
  }
  // lingkaran jangkauan bangunan pertahanan (menara = jarak tembak, jebakan = area ledakan)
  const rangeOf = (type, lv) => { const L = lv > 0 && cfg.BUILDINGS[type] ? cfg.levelOf(type, lv) : null; return !L ? 0 : (type === 'trap' ? (L.area || 0) : (L.range || 0)); };
  function mkRing(strong) {                                          // garis putus-putus putih tipis transparan
    const T = S.T, g = new T.Group(), op = strong ? 0.85 : 0.4;
    try {
      const pts = []; for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a), 0, Math.sin(a))); }
      const ln = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: 0xffffff, dashSize: 0.07, gapSize: 0.07, transparent: true, opacity: op, depthWrite: false })); ln.computeLineDistances(); g.add(ln);
    } catch (e) {
      const r = new T.Mesh(new T.RingGeometry(0.985, 1, 56), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op * 0.7, depthWrite: false, side: T.DoubleSide })); r.rotation.x = -Math.PI / 2; g.add(r);
    }
    g.visible = false; return g;
  }
  function placeRange() {                                           // tampilkan jangkauan bangunan terpilih / yang sedang dipasang; pertahanan lain diberi lingkaran samar sebagai bantuan menyusun
    if (!S.scene || !S.b) return; const T = S.T;
    if (!S.rg) { S.rg = mkRing(true); S.scene.add(S.rg); S.rgAll = []; }
    const it = S.b.items[S.sel], h = S.held; let tp = null, lv = 0, cx = 0, cz = 0, skip = -1;
    if (h && S.ghost && cfg.BUILDINGS[h.type].kind === 'def') { tp = h.type; lv = h.idx >= 0 ? S.b.items[h.idx].lv : 1; const sz = cfg.BUILDINGS[h.type].size; cx = S.ghost.x + sz / 2; cz = S.ghost.y + sz / 2; skip = h.idx; }
    else if (!h && it && cfg.BUILDINGS[it.type].kind === 'def' && it.lv > 0) { tp = it.type; lv = it.lv; const sz = cfg.BUILDINGS[it.type].size; cx = it.x + sz / 2; cz = it.y + sz / 2; skip = S.sel; }
    const r = tp ? rangeOf(tp, lv) : 0; S.rg.visible = r > 0; if (r > 0) { S.rg.position.set(cx, 0.1, cz); S.rg.scale.set(r, 1, r); }
    let n = 0; if (r > 0) S.b.items.forEach((o, i) => { if (i === skip || o.lv < 1 || cfg.BUILDINGS[o.type].kind !== 'def') return; const rr = rangeOf(o.type, o.lv); if (rr <= 0) return; if (!S.rgAll[n]) { S.rgAll[n] = mkRing(false); S.scene.add(S.rgAll[n]); } const q = S.rgAll[n++], sz = cfg.BUILDINGS[o.type].size; q.position.set(o.x + sz / 2, 0.09, o.y + sz / 2); q.scale.set(rr, 1, rr); q.visible = true; });
    for (let i = n; i < (S.rgAll || []).length; i++) S.rgAll[i].visible = false;
  }
  function placeSel() {
    try { const hid = S.held && S.held.idx >= 0 && S.b.items[S.held.idx] ? S.b.items[S.held.idx].id : null; if (S.hideId !== hid) { if (S.hideId && S.mod && S.mod[S.hideId]) S.mod[S.hideId].visible = true; if (hid && S.mod && S.mod[hid]) S.mod[hid].visible = false; S.hideId = hid; } } catch (e) { /* abaikan */ }     // saat dipindah, bangunan asli disembunyikan (tidak tampak dobel)
    placeRange();
    if (!S.selG) return;
    const it = S.b && S.b.items[S.sel]; if (!it || S.held) { S.selG.visible = false; return; }
    const sz = cfg.BUILDINGS[it.type].size, s = sz + 0.3; S.selG.scale.set(s, 1, s); S.selG.position.set(it.x + sz / 2, 0.08, it.y + sz / 2); S.selG.visible = true;
  }
  function clearGhost() { if (S.ghostG) { S.scene.remove(S.ghostG); disposeGroup(S.ghostG); S.ghostG = null; } S.ghost = null; placeRange(); }
  function probe(act) { if (S.draft && act.a === 'place') { const w = logic.whyNot(S.b.items, act.type, act.x, act.y, logic.hallLv(S.b)); return w ? 'bad_' + w : null; } const t = clone(S.b); const r = logic.apply(t, act, now()); return r.ok ? null : r.error; }
  // bayangan: satu bangunan, atau deretan (n petak ke arah dx,dy) bila membangun baru
  function setGhost(x, y) {
    const h = S.held, sz = cfg.BUILDINGS[h.type].size, T = S.T;
    let cells, err;
    if (h.idx >= 0) { err = probe({ a: 'move', id: S.b.items[h.idx].id, x, y, r: h.r }); cells = [{ x, y, ok: !err, err }]; }
    else if (h.stock) { err = probe({ a: 'place', type: h.type, x, y, r: h.r }); cells = [{ x, y, ok: !err, err }]; }
    else {
      const e = S.ext; cells = logic.planLine(S.b, h.type, x, y, e.dx, e.dy, e.n, now()); err = cells[0].err;
      if (h.type === 'wall' && e.n > 1) h.r = e.dy !== 0 ? 1 : 0;
    }
    clearGhost(); const g = new T.Group(); const r = h.type === 'wall' ? h.r : 0;
    cells.forEach((c) => {
      const cn = h.type === 'wall' ? ghostConn(c, cells) : null;
      const m = model(h.type, h.idx >= 0 ? S.b.items[h.idx].lv : h.stock ? Math.max(1, ...(S.b.inv || []).filter((e) => e.type === h.type).map((e) => e.lv)) : 1, r, cn); m.position.set(c.x, 0, c.y); m.traverse((o) => { if (o.material) { o.material.transparent = true; o.material.opacity = c.ok ? 0.75 : 0.35; } }); g.add(m);
      const pl = new T.Mesh(new T.BoxGeometry(sz, 0.1, sz), new T.MeshBasicMaterial({ color: c.ok ? 0x66bb6a : 0xe53935, transparent: true, opacity: 0.55, depthWrite: false })); pl.position.set(c.x + sz / 2, 0.06, c.y + sz / 2); g.add(pl);
    });
    S.scene.add(g); S.ghostG = g;
    const okN = cells.filter((c) => c.ok).length; let lead = 0; while (lead < cells.length && cells[lead].ok) lead++;
    S.ghost = { x, y, ok: !err, why: err, n: cells.length, lead, okN, cells }; placeRange(); ui();
  }
  function ghostConn(c, cells) {                                     // sambungan pratinjau pagar: dengan pagar yang ada + petak lain di deretan
    const has = (x, y) => S.b.items.some((i, k) => i.type === 'wall' && i.x === x && i.y === y && !(S.held && S.held.idx === k)) || cells.some((q) => q.ok && q.x === x && q.y === y);
    return { e: has(c.x + 1, c.y), w: has(c.x - 1, c.y), s: has(c.x, c.y + 1), n: has(c.x, c.y - 1) };
  }
  function dirPress(dx, dy) {                                         // tombol arah: tambah / kurangi / belok
    if (!S.held || S.held.idx >= 0 || S.held.stock || !S.ghost) return; const e = S.ext;
    if (e.n === 1) { e.dx = dx; e.dy = dy; e.n = 2; }
    else if (e.dx === dx && e.dy === dy) e.n = Math.min(logic.MAX_LINE, e.n + 1);
    else if (e.dx === -dx && e.dy === -dy) e.n = Math.max(1, e.n - 1);
    else { e.dx = dx; e.dy = dy; }
    setGhost(S.ghost.x, S.ghost.y);
  }
  function fillLine() {                                               // isi otomatis sejauh mungkin ke arah terakhir
    if (!S.held || S.held.idx >= 0 || !S.ghost) return; const e = S.ext; if (e.n === 1 && !e.dx && !e.dy) e.dx = 1;
    const cells = logic.planLine(S.b, S.held.type, S.ghost.x, S.ghost.y, e.dx, e.dy, logic.MAX_LINE, now()); let k = 0; while (k < cells.length && cells[k].ok) k++;
    e.n = Math.max(1, k); setGhost(S.ghost.x, S.ghost.y);
  }
  function nudge(dx, dy) {                                           // geser bayangan 1 petak (tetap di dalam lahan)
    if (!S.held || !S.ghost) return; const sz = cfg.BUILDINGS[S.held.type].size;
    setGhost(Math.max(0, Math.min(cfg.GRID.w - sz, S.ghost.x + dx)), Math.max(0, Math.min(cfg.GRID.h - sz, S.ghost.y + dy)));
  }
  function padPress(dx, dy) {                                         // tombol + : menambah (deretan) atau menggeser, tergantung mode
    if (!S.held) { const it = S.b.items[S.sel]; if (!it) return; move(); nudge(dx, dy); return; }      // bangunan terpilih: langsung geser
    if (S.held.idx < 0 && S.padMode === 'add') dirPress(dx, dy); else nudge(dx, dy);
  }
  function setPadMode(m) { S.padMode = m; if (S.held && S.held.idx < 0 && S.ghost) { if (m === 'move') { resetExt(); setGhost(S.ghost.x, S.ghost.y); } else ui(); } else ui(); }
  const resetExt = () => { S.ext = { n: 1, dx: S.ext.dx || 1, dy: S.ext.dy || 0 }; };

  // ---------- kamera & gambar ----------
  // beban grafis turun bertahap saat perang terasa berat (WebView mini app): 1 = piksel 1x & tanpa bayangan, 2 = efek serangan dikurangi
  function qualityStep(fps) {
    try {
      const q = S.ql || 0; if (fps >= 40 || q >= 2) return;
      S.ql = q + 1; if (S.ql === 1) { S.r.setPixelRatio(1); S.w = 0; if (S.dl) S.dl.castShadow = false; }
    } catch (e) { /* abaikan */ }
  }
  { const mk = () => { S.scT = performance.now(); }; document.addEventListener('scroll', mk, true); document.addEventListener('touchmove', (e) => { const t = e.target; if (t && t.closest && t.closest('#basePage') && !t.closest('#bvStage')) mk(); }, { passive: true, capture: true }); }
  function frame(ts) {
    S.raf = 0; if (!S.on) return;
    const dt = Math.min(0.1, (ts - (S.last || ts)) / 1000); S.last = ts; S.clock += dt;
    { const raw = (ts - (S.lastRaw || ts)) / 1000; S.lastRaw = ts; if (S.bt && !document.hidden && raw > 0 && raw < 1) { S.qa = (S.qa || 0) + raw; S.qn = (S.qn || 0) + 1; if (S.qa >= 2) { const fps = S.qn / S.qa; S.qa = 0; S.qn = 0; qualityStep(fps); } } }   // kualitas adaptif: HP lambat -> beban grafis turun, agar audio tidak kresek
    if (ensure3d()) {
      const st = $('bvStage'), r = st.getBoundingClientRect(), w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height));
      if (w !== S.w || h !== S.h) { S.w = w; S.h = h; S.r.setSize(w, h, false); }
      const V = S.vw, ek = Math.min(1, dt * 9); V.z += (V.tz - V.z) * ek; V.yaw += (V.tyaw - V.yaw) * ek; V.px += (V.tpx - V.px) * ek; V.pz += (V.tpz - V.pz) * ek;
      const asp = w / h, HH = 12.5 * (cfg.GRID.w / 20) / V.z, cx = cfg.GRID.w / 2 + V.px, cz = cfg.GRID.h / 2 + V.pz, a = Math.PI / 4 + S.rot * Math.PI / 2 + V.yaw;
      S.cam.left = -HH * asp; S.cam.right = HH * asp; S.cam.top = HH; S.cam.bottom = -HH; S.cam.updateProjectionMatrix();
      const want = (S.held || S.armyOpen || S.warOpen || (S.b && S.b.items[S.sel])) ? 1 : 0; S.pk += (want - S.pk) * Math.min(1, dt * 8); const sh = 3.4 * S.pk, ox = Math.sin(a) * sh, oz = -Math.cos(a) * sh;   // saat panel terbuka, basis bergeser ke kiri supaya tetap terlihat
      S.cam.position.set(cx + ox + Math.cos(a) * 34, 28, cz + oz + Math.sin(a) * 34); S.cam.lookAt(cx + ox, 0.5, cz + oz);
      S.marks.forEach((m) => { if (m.k.visible) { m.k.position.y = m.base + Math.sin(S.clock * 3 + m.id) * 0.18; const s = (m.full ? 1.7 : 1.2) + Math.sin(S.clock * 6 + m.id) * 0.18; m.k.scale.set(s, s, s); m.k.material.opacity = 1; } });
      if (S.anim) S.anim.forEach((n) => { const u = n.userData; if (u.an === 'fl') { const k = 0.85 + Math.sin(S.clock * 11 + u.ph) * 0.18 + Math.sin(S.clock * 17 + u.ph * 2) * 0.1; n.scale.set(k, 0.9 + (k - 0.85) * 1.6, k); } else { n.rotation.y = S.clock * 1.6 + u.ph; n.position.y = u.y0 + Math.sin(S.clock * 2 + u.ph) * 0.08; } });
      S.shov.forEach((m) => { if (m.k.visible) { m.k.position.y = m.base + Math.abs(Math.sin(S.clock * 4 + m.id)) * 0.3; } });
      if (S.vil) S.vil.forEach((v) => vUpdate(v, dt));
      try { troopsUpdate(dt); } catch (e) { /* abaikan */ } try { if (S.on && !S.bt) petsUpdate(dt); } catch (e) { /* abaikan */ }
      if (S.bt) {
        try { btUpdate(dt); S.bt.errN = 0; } catch (e) {
          S.btErr = String(e && e.stack || e); const bt = S.bt; if (bt) {                  // jangan macet diam-diam: tampilkan galat; bila terus berulang, selesaikan pertempuran dengan hasil simulasi
            bt.errN = (bt.errN || 0) + 1; if (!bt.errShown) { bt.errShown = true; try { say('bv_err_render', { m: String((e && e.message) || e).slice(0, 70) + ' @' + String((e && e.stack || '').split('\n')[1] || '').trim().replace(/^at /, '').slice(-60) }); console.error(e); } catch (x) { /* abaikan */ } }
            if (bt.errN > 30 && !bt.done && !bt.prep) { bt.ended = true; bt.done = true; try { showResult(); } catch (x) { /* abaikan */ } }
          } } }
      if (S.gridG) S.gridG.visible = !!S.held;
      {                                                                  // hemat GPU agar menu & gulir ringan: halaman penuh menutupi dunia 3D -> jarang digambar; saat menggulir daftar -> ~12 fps
        const now = performance.now(), covered = !S.bt && (S.tupOpen || S.petOpen || S.pgOpen || S.warOpen), scrolling = !S.bt && now - (S.scT || 0) < 300, gap = covered ? 400 : scrolling ? 80 : 0;
        if (!gap || now - (S.lastR || 0) >= gap) { S.lastR = now; try { S.r.render(S.scene, S.cam); } catch (e) { S.fail = true; } }
      }
    }
    S.raf = requestAnimationFrame(frame);
  }
  function groundAt(ev) {                                           // titik di tanah (koordinat petak, boleh di luar lahan)
    const r = S.cv.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    const T = S.T, rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(x, y), S.cam);
    const p = new T.Vector3(); if (!rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) return null; return { x: p.x, z: p.z };
  }
  function cellAt(ev) {
    const p = groundAt(ev); if (!p) return null;
    const cx = Math.floor(p.x), cy = Math.floor(p.z); return cx < 0 || cy < 0 || cx >= cfg.GRID.w || cy >= cfg.GRID.h ? null : { x: cx, y: cy };
  }
  const itemAt = (cx, cy) => S.b.items.findIndex((it) => { const s = cfg.BUILDINGS[it.type].size; return cx >= it.x && cx < it.x + s && cy >= it.y && cy < it.y + s; });

  // ---------- aksi (instan di klien, lalu dikirim ke server) ----------
  function say(k, p) { S.msg = tr(k, p); S.msgT = performance.now() + 2800; ui(); }
  function dispatch(act) {
    if (S.draft) {                                                                         // susunan tersembunyi: hanya pindah / putar / copot / pasang kembali, dihitung lokal, belum dikirim
      const d = S.draft;
      if (act.a === 'remove') { const i = S.b.items.findIndex((o) => o.id === act.id); if (i < 0 || S.b.items[i].type === 'hall') return false; d.stash.push(S.b.items.splice(i, 1)[0]); S.sel = -1; S.rsig = null; try { rebuild(true); ui(); } catch (e) { S.lastErr = e; } return true; }
      if (act.a === 'place') {
        const k = d.stash.map((e, i) => [e, i]).filter(([e]) => e.type === act.type).sort((x, y) => y[0].lv - x[0].lv)[0]; if (!k) { say('bv_err_bad_item'); return false; }
        const w = logic.whyNot(S.b.items, act.type, act.x, act.y, logic.hallLv(S.b)); if (w) { say('bv_err_bad_' + w); return false; }
        const e = k[0]; e.x = act.x; e.y = act.y; e.r = act.type === 'wall' && act.r ? 1 : 0; d.stash.splice(k[1], 1); S.b.items.push(e); S.rsig = null; try { rebuild(true); ui(); } catch (er) { S.lastErr = er; } return true;
      }
      if (act.a !== 'move' && act.a !== 'rot') { say('adv_only_move'); return false; }
      const t = clone(S.b), r = logic.apply(t, act, now()); if (!r.ok) { say('bv_err_' + r.error); return false; }
      S.b = t; try { rebuild(); ui(); } catch (e) { S.lastErr = e; } return true;
    }
    if (!S.online) { say('bv_need_online'); return false; }
    const t = clone(S.b), r = logic.apply(t, act, now());
    if (!r.ok) { say('bv_err_' + r.error); return false; }
    S.b = t; if (r.got) say('bv_got', { n: r.got });
    S.lastAct = performance.now(); S.q.push(act); S.status = 'saving'; try { rebuild(); ui(); } catch (e) { S.lastErr = e; } pump(); return true;      // pump selalu jalan: aksi tidak boleh tertahan di antrean walau tampilan gagal
  }
  // ---------- poin Base -> akun dompet (digabung dengan poin Survival untuk penukaran VOS) ----------
  async function linkWallet() {
    try { if (!(window.Wallet && Wallet.loggedIn) || S.linked) return; S.linked = true; await fetch('/api/base/points', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + Wallet.st.session.token }, body: JSON.stringify({ did: devId(), link: true }) }); } catch (e) { S.linked = false; }
  }
  async function claimPts() {
    if (!(window.Wallet && Wallet.loggedIn)) { say('bp_wallet'); return; } if (S.claiming) return;
    if (!(S.b.bp > 0)) { say('bp_none'); return; }
    S.claiming = true;
    try {
      const r = await fetch('/api/base/points', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + Wallet.st.session.token }, body: JSON.stringify({ did: devId() }) });
      const j = await r.json().catch(() => null);
      if (j && j.base) { S.b = j.base; keep(); }
      if (!j || j.ok === false) say(j && j.error === 'base_points_off' ? 'bp_off' : 'bp_fail'); else if (j.credited > 0) { say('bp_got', { n: j.credited }); try { Wallet.refresh(); } catch (e) { /* abaikan */ } } else if (j.wait) say('bp_wait');
    } catch (e) { say('bp_fail'); }
    S.claiming = false; ui();
  }
  setInterval(() => { try { if (S.on && !document.hidden && window.Wallet && Wallet.loggedIn && S.lastAct && performance.now() - S.lastAct < 120e3) Wallet.beat(); } catch (e) { /* abaikan */ } }, 60e3);   // waktu main Base tercatat server (jatah poin harian) - hanya bila ada aktivitas 2 menit terakhir

  async function pump() {
    if (S.inflight || !S.q.length) return; S.inflight = true; const act = S.q[0];
    try {
      const r = await fetch('/api/base/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ did: devId(), act }) });
      if (r.status === 429) { S.inflight = false; setTimeout(pump, 200); return; }
      const j = await r.json(); S.q.shift();
      if (j && j.base) { S.off = j.now - Date.now(); let nb = j.base; for (const a of S.q) { const t = clone(nb); if (logic.apply(t, a, now()).ok) nb = t; } S.b = nb; keep(); if (S.sel >= S.b.items.length) S.sel = -1; rebuild(); }
      if (j && j.result && S.bt && S.bt.done && j.result.got) $('bvBtLoot').textContent = tr('bv_loot') + ' ' + costStr(j.result.got) + ' · ' + Math.round(j.result.pct * 100) + '%';
      if (j && !j.ok && j.error) say('bv_err_' + j.error);
      S.status = S.q.length ? 'saving' : 'saved';
    } catch (e) { S.q = []; S.online = false; S.status = 'offline'; say('bv_need_online'); }
    S.inflight = false; ui(); if (S.q.length) pump();
  }
  function keep() { try { localStorage.setItem(LS, JSON.stringify({ b: S.b, at: Date.now() + S.off })); } catch (e) { /* abaikan */ } }

  // ---------- sentuhan ----------
  function tap(ev) {
    if (S.bt) { if (S.bt.prep) prepTap(ev); return; }
    if (!S.cv || !S.b) return; const c = cellAt(ev); if (!c) return;
    if (S.held) {
      const s = cfg.BUILDINGS[S.held.type].size, x = Math.max(0, Math.min(cfg.GRID.w - s, c.x - Math.floor(s / 2))), y = Math.max(0, Math.min(cfg.GRID.h - s, c.y - Math.floor(s / 2)));
      if (S.ghost && S.ghost.ok && S.ghost.x === x && S.ghost.y === y) confirm(); else setGhost(x, y);
    } else {
      const hit = itemAt(c.x, c.y), cur = S.b.items[S.sel];
      if (S.quick && hit < 0 && cur && !S.draftLock) {                                    // mode cepat: bangunan terpilih + ketuk petak tujuan = langsung pindah (tetap terpilih; tekan Selesai untuk berhenti)
        const sz = cfg.BUILDINGS[cur.type].size, x = Math.max(0, Math.min(cfg.GRID.w - sz, c.x - Math.floor(sz / 2))), y = Math.max(0, Math.min(cfg.GRID.h - sz, c.y - Math.floor(sz / 2)));
        const act = { a: 'move', id: cur.id, x, y, r: cur.r || 0 }, err = probe(act); if (err) say('bv_err_' + err); else { const id = cur.id; dispatch(act); S.sel = S.b.items.findIndex((i) => i.id === id); placeSel(); ui(); }
        return;
      }
      S.sel = hit; placeSel(); ui();
    }
  }
  function confirm() {
    if (!S.held || !S.ghost || !S.ghost.ok) return;
    const g = S.ghost, h = S.held;
    if (h.idx >= 0) { const id = S.b.items[h.idx].id; clearGhost(); S.held = null; S.sel = h.idx; dispatch({ a: 'move', id, x: g.x, y: g.y, r: h.r }); }
    else {
      const e = S.ext, n = g.lead; clearGhost();
      const ok = h.stock ? dispatch({ a: 'place', type: h.type, x: g.x, y: g.y, r: h.r }) : n > 1 ? dispatch({ a: 'buildLine', type: h.type, x: g.x, y: g.y, dx: e.dx, dy: e.dy, n }) : dispatch({ a: 'build', type: h.type, x: g.x, y: g.y, r: h.r });
      S.sel = -1; if (n < g.n) say('bv_line_part', { n: g.n, k: n });
      resetExt();
      if (ok && h.stock) { S.lastR = h.r || 0; if (stockOf(h.type) < 1) S.held = null; } else if (ok) { S.lastR = h.r || 0; const nx = probe({ a: 'build', type: h.type, x: 0, y: 0 }); if (nx === 'bad_limit' || nx === 'no_res' || nx === 'no_builder') S.held = null; } else S.held = null;
    }
    placeSel(); ui();
  }
  // mode cepat: ketuk / seret langsung membangun, tanpa bayangan & tombol Pasang
  function qPlace(c, dir, quiet) {
    const h = S.held; if (!h || h.idx >= 0) return false; const s = cfg.BUILDINGS[h.type].size;
    const x = Math.max(0, Math.min(cfg.GRID.w - s, c.x - Math.floor(s / 2))), y = Math.max(0, Math.min(cfg.GRID.h - s, c.y - Math.floor(s / 2)));
    if (h.type === 'wall' && dir) { h.r = dir.dy !== 0 && dir.dx === 0 ? 1 : 0; S.lastR = h.r; }
    const act = h.stock ? { a: 'place', type: h.type, x, y, r: h.type === 'wall' ? h.r : 0 } : { a: 'build', type: h.type, x, y, r: h.type === 'wall' ? h.r : 0 }, err = probe(act);
    if (err) { if (!quiet || err === 'bad_limit' || err === 'no_res' || err === 'no_builder') say('bv_err_' + err); if (err === 'bad_limit' || err === 'no_res' || err === 'no_builder') { S.held = null; S.drag = null; ui(); } return false; }
    dispatch(act); if (h.stock && stockOf(h.type) < 1) { S.held = null; S.drag = null; ui(); return true; }
    const nx = h.stock ? null : probe({ a: 'build', type: h.type, x: 0, y: 0 }); if (nx === 'bad_limit' || nx === 'no_res' || nx === 'no_builder') { S.held = null; S.drag = null; say('bv_err_' + nx); }
    ui(); return true;
  }
  function toggleQuick() { S.quick = !S.quick; try { localStorage.setItem('vosil_bv_quick', S.quick ? '1' : '0'); } catch (e) { /* abaikan */ } if (S.held && S.held.idx < 0) { clearGhost(); resetExt(); } say(S.quick ? 'bv_quick_on' : 'bv_quick_off'); }
  function cancel() { S.held = null; clearGhost(); resetExt(); placeSel(); ui(); }
  const stockOf = (type) => (S.draft ? S.draft.stash : (S.b.inv || [])).filter((e) => e.type === type).length;
  function arm(type) { if (S.draft && !stockOf(type)) { say('adv_need_stock'); return; } if (S.held && S.held.type === type && S.held.idx < 0) { cancel(); return; } clearGhost(); resetExt(); S.padMode = 'add'; S.sel = -1; S.held = { type, idx: -1, r: type === 'wall' ? S.lastR : 0, stock: stockOf(type) > 0 }; placeSel(); ui(); }
  function move() { const it = S.b.items[S.sel]; if (!it) return; clearGhost(); S.held = { type: it.type, idx: S.sel, r: it.r || 0 }; placeSel(); setGhost(it.x, it.y); }
  function del() { const it = S.b.items[S.sel]; if (!it || it.type === 'hall') return; const id = it.id, stored = it.lv > 0; if (dispatch({ a: 'remove', id })) { S.sel = -1; if (stored) say('bv_stored'); } placeSel(); ui(); }
  function upgrade() { const it = S.b.items[S.sel]; if (it) dispatch({ a: 'upgrade', id: it.id }); }
  function collect() { const it = S.b.items[S.sel]; if (it) dispatch({ a: 'collect', id: it.id }); }
  function collectAll() { dispatch({ a: 'collectAll' }); }
  function rotItem() {
    if (S.held && S.held.type === 'wall') { S.held.r = S.held.r ? 0 : 1; const g = S.ghost; clearGhost(); if (g) setGhost(g.x, g.y); else ui(); return; }
    const it = S.b.items[S.sel]; if (it && it.type === 'wall') dispatch({ a: 'rot', id: it.id });
  }
  // ---------- halaman Riwayat war & Top Pemain (satu halaman penuh, S.pgOpen = 'hist' | 'top') ----------
  // ---------- Advance: susunan base (aktif / tersembunyi) ----------
  const layOf = () => (S.b && S.b.lay) || { a: 1, n: 3, p: {}, cd: 0 };
  const copyIt = (i) => JSON.parse(JSON.stringify(i));
  /* posisi tiap bangunan di susunan slot k (null = dicopot); k aktif = kondisi sekarang */
  function slotPos(k) { const L = layOf(); if (k === L.a) return posOf(S.b); const s = (L.p && L.p[k]) || {}; const o = {}; S.b.items.forEach((i) => { o[i.id] = s[i.id] === undefined ? [i.x, i.y, i.r || 0] : s[i.id]; }); return o; }
  function enterDraft(slot) {
    if (!S.online) { pgSay(tr('bv_need_online')); return; } if (S.q.length || S.inflight) { pgSay(tr('top_why_busy')); return; }
    const L = layOf(); if (slot === L.a) return;
    const pos = slotPos(slot), orig = S.b.items.map(copyIt), stash = [];
    S.b.items = S.b.items.filter((i) => { const q = pos[i.id]; if (q === null && i.type !== 'hall') { stash.push(i); return false; } if (q) { i.x = q[0]; i.y = q[1]; if (i.type === 'wall') i.r = q[2] ? 1 : 0; } return true; });
    S.draft = { s: slot, orig, stash }; S.pgOpen = false; S.sel = -1; S.held = null; clearGhost(); S.rsig = null; rebuild(true); placeSel(); ui();
  }
  function draftPos() { const d = S.draft, o = posOf(S.b); d.stash.forEach((i) => { o[i.id] = null; }); return o; }
  function leaveDraft() { const d = S.draft; if (!d) return null; S.b.items = d.orig; S.draft = null; S.held = null; clearGhost(); S.sel = -1; S.rsig = null; rebuild(true); placeSel(); ui(); return d; }
  function draftClear() { const d = S.draft; if (!d) return; S.held = null; clearGhost(); S.b.items = S.b.items.filter((i) => { if (i.type === 'hall') return true; d.stash.push(i); return false; }); S.sel = -1; S.rsig = null; rebuild(true); placeSel(); ui(); say('adv_cleared'); }
  function saveDraft() {
    const d = S.draft; if (!d) return; const pos = draftPos(), t = clone(S.b); t.items = t.items.concat(d.stash.map(copyIt)); const r = logic.apply(t, { a: 'laySave', s: d.s, pos }, now());
    if (!r.ok) { say('bv_err_' + r.error); return; }
    const s = d.s; leaveDraft(); if (dispatch({ a: 'laySave', s, pos })) say('adv_saved', { n: s });
  }
  function useLayout(slot) {
    if (dispatch({ a: 'layUse', s: slot })) { S.rsig = null; rebuild(true); say('adv_used', { n: slot }); renderPg(); }
    else pgSay(S.msg || tr('bv_err_bad_cd'));
  }
  const MM = { hall: '#ffd54f', meat: '#e57373', wood: '#a1887f', stone: '#90a4ae', store: '#4fc3f7', camp: '#81c784', tower: '#ba68c8', fire: '#ff8a65', wall: '#cfd8dc' };
  function miniMap(k) {                                                    /* gambar kecil susunan: kotak berwarna per jenis bangunan */
    const c = document.createElement('canvas'), Z = 4, W = cfg.GRID.w, H = cfg.GRID.h; c.width = W * Z; c.height = H * Z; c.className = 'mm';
    const g = c.getContext('2d'); if (!g) return c; g.fillStyle = '#2e5b2e'; g.fillRect(0, 0, c.width, c.height); const pos = slotPos(k);
    S.b.items.forEach((i) => { const q = pos[i.id]; if (!q) return; const s = cfg.BUILDINGS[i.type].size; g.fillStyle = MM[i.type] || '#fff'; g.fillRect(q[0] * Z, q[1] * Z, s * Z, s * Z); if (s > 1) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.strokeRect(q[0] * Z + .5, q[1] * Z + .5, s * Z - 1, s * Z - 1); } });
    return c;
  }
  function renderAdv(root, el) {
    $('bvPgT').textContent = tr('adv_title'); $('bvPgS').textContent = '';
    const L = layOf(); root.appendChild(el('pgN', tr('adv_hint')));
    for (let k = 1; k <= L.n; k++) {
      const act = k === L.a, card = el('advCard' + (act ? ' me' : '')); 
      card.appendChild(miniMap(k)); const tx = el('tx', ''); tx.appendChild(clEl('b', '', tr('adv_slot', { n: k }) + ' · ' + tr(act ? 'adv_active' : 'adv_hidden')));
      const left = (L.cd || 0) - now(); const pos = slotPos(k), nOut = S.b.items.filter((i) => pos[i.id] === null).length; if (nOut) tx.appendChild(clEl('small', '', tr('adv_out', { n: nOut })));
      if (!act && left > 0) tx.appendChild(clEl('small', '', tr('adv_cd', { t: fmtT(left) }))); card.appendChild(tx);
      const go = () => { if (act) { openPg(false); say('adv_is_active'); } else enterDraft(k); };
      card.addEventListener('click', go);
      if (!act) { const u = clBtn(tr('adv_use'), (ev) => { ev.stopPropagation(); useLayout(k); }); if (left > 0) u.classList.add('dim'); card.appendChild(u); }
      root.appendChild(card);
    }
    root.appendChild(el('pgH', tr('adv_inv'))); const inv = S.b.inv || [];
    if (!inv.length) root.appendChild(el('pgN', tr('adv_inv_empty')));
    else { const g = {}; inv.forEach((e) => { const k = e.type + ':' + e.lv; g[k] = (g[k] || 0) + 1; }); Object.keys(g).forEach((k) => { const [t, lv] = k.split(':'), r = el('pgRow'); r.appendChild(el('rk', '📦')); const tx = el('tx', ''); tx.appendChild(clEl('span', '', tr('bd_' + t) + ' · Lv ' + lv + ' ×' + g[k])); r.appendChild(tx); root.appendChild(r); }); }
  }
  function openPg(kind) {
    if (S.held) cancel(); S.trOpen = S.warOpen = S.armyOpen = S.clOpen = S.plOpen = false; S.sel = -1; placeSel(); S.pgOpen = kind || false; ui(); if (!S.pgOpen) return;
    if (kind === 'top') { S.topList = undefined; renderPg(); fetch('/api/base/top?did=' + devId(), { cache: 'no-store' }).then((r) => r.json()).then((j) => { S.topList = j && j.ok ? j : null; S.topAt = now(); renderPg(); }).catch(() => { S.topList = null; renderPg(); }); } else renderPg();
  }
  function pgSay(txt, good) { const m = $('bvPgMsg'); if (!m) return; clearTimeout(S.pgMt); m.textContent = txt; m.classList.toggle('ok', !!good); m.classList.remove('hidden'); S.pgMt = setTimeout(() => m.classList.add('hidden'), 6000); }
  async function attackTop(p) {
    // alasan jelas bila belum bisa menyerang (tampil di dalam halaman, bukan di balik halaman)
    if (!S.online) return pgSay(tr('top_why_off'));
    if (logic.armyCount(S.b) < 1) return pgSay(tr('top_why_army'));
    if (p.sh) return pgSay(tr('top_why_shield', { t: fmtT(Math.max(0, (p.shT || 0) - (now() - (S.topAt || now()))) ) }));
    if (p.cd) return pgSay(tr('top_why_cd', { t: fmtT(Math.max(0, (p.cdT || 0) - (now() - (S.topAt || now()))) ) }));
    if (S.scouting || S.inflight || S.q.length) return pgSay(tr('top_why_busy'));
    S.scouting = true; let err = null;
    try {
      const r = await fetch('/api/base/scout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ did: devId(), tk: p.tk }) });
      if (r.status === 429) err = 'busy'; else { const j = await r.json(); if (j && j.base) { S.off = j.now - Date.now(); S.b = j.base; keep(); } if (j && !j.ok) err = j.error || 'busy'; }
    } catch (e) { err = 'off'; }
    S.scouting = false; const sc = S.b && S.b.sc;
    if (!err && sc && sc.tk === p.tk && sc.exp > now()) { S.pgOpen = false; openWar(true); return; }
    const map = { shielded: 'top_why_shield', cooldown: 'top_why_cd', no_loot: 'top_why_loot', no_army: 'top_why_army', off: 'top_why_off', busy: 'top_why_busy' };
    pgSay(tr(map[err] || 'top_why_busy', { t: (p.shT || p.cdT) ? fmtT(p.shT || p.cdT) : '…' }));
    if (err === 'shielded' || err === 'cooldown') fetch('/api/base/top?did=' + devId(), { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j && j.ok && S.pgOpen === 'top') { S.topList = j; S.topAt = now(); renderPg(); } }).catch(() => {});   // segarkan status perisai
  }
  // ---------- Profil pemain: foto + bio (disimpan di server; foto dikecilkan jadi 160x160 JPEG di HP) ----------
  function photoFromFile(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => { try { const N = 160, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), s = Math.min(im.naturalWidth, im.naturalHeight), sx = (im.naturalWidth - s) / 2, sy = (im.naturalHeight - s) / 2; g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.drawImage(im, sx, sy, s, s, 0, 0, N, N); let q = 0.85, d = c.toDataURL('image/jpeg', q); while (d.length > 26000 && q > 0.35) { q -= 0.1; d = c.toDataURL('image/jpeg', q); } URL.revokeObjectURL(url); d.length > 26000 ? rej(new Error('big')) : res(d); } catch (e) { rej(e); } };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); }; im.src = url;
    });
  }
  async function profPost(body) {
    const r = await fetch('/api/base/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ did: devId() }, body)) }); let j = null; try { j = await r.json(); } catch (e) { /* abaikan */ }
    return r.status === 429 ? { ok: false, error: 'slow' } : j || { ok: false, error: 'net' };
  }
  async function openProf(tk) {
    S.prof = undefined; S.profTk = tk || null; openPg('prof');
    try { const r = await fetch('/api/base/profile?did=' + devId() + (tk ? '&tk=' + tk : ''), { cache: 'no-store' }), j = await r.json(); S.prof = j && j.ok ? j : null; } catch (e) { S.prof = null; }
    if (S.pgOpen === 'prof') renderPg();
  }
  function renderProf(root, el) {
    $('bvPgT').textContent = tr('prof_title'); $('bvPgS').textContent = '';
    const P = S.prof; if (P === undefined) { root.appendChild(el('pgN', '…')); return; } if (!P) { root.appendChild(el('pgN', tr('bv_need_online'))); root.appendChild(clBtn(tr('prof_back'), () => openPg('top'))); return; }
    const box = el('profBox'), av = rkAvatar({ name: P.name, tk: null }, 'huge'); av.classList.remove('tap');
    if (P.ph) { const im = document.createElement('img'); im.alt = ''; im.onload = () => { av.textContent = ''; av.appendChild(im); av.style.background = '#222'; }; im.src = photoUrl(P.tk, P.ph); }
    const pick = () => {
      if (!S.online) { pgSay(tr('bv_need_online')); return; } const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.addEventListener('change', async () => { const fl = inp.files && inp.files[0]; if (!fl) return; pgSay(tr('prof_uploading'), true); let d; try { d = await photoFromFile(fl); } catch (e) { pgSay(tr('prof_bad_photo')); return; }
        const j = await profPost({ photo: d }); if (j.ok) { P.ph = j.ph; S.topList = undefined; pgSay(tr('prof_saved'), true); renderPg(); } else pgSay(j.error === 'slow' ? tr('prof_slow') : tr('prof_bad_photo')); });
      inp.click();
    };
    box.appendChild(av); if (P.me) av.addEventListener('click', pick);
    box.appendChild(el('profNm', P.name + (P.me ? ' ' + tr('top_me') : '')));
    const ch = el('profChips', ''); ch.appendChild(clEl('span', '', tr('pl_th', { n: P.hall }))); ch.appendChild(clEl('span', '', '⭐ ' + fmtN(P.score))); if (P.rank) ch.appendChild(clEl('span', '', '🏆 #' + P.rank)); ch.appendChild(clEl('span', '', P.built + ' 🏗')); box.appendChild(ch);
    if (P.me) {
      box.appendChild(el('profLb', tr('prof_bio'))); const ta = document.createElement('textarea'); ta.maxLength = 120; ta.rows = 3; ta.value = P.bio || ''; ta.placeholder = tr('prof_bio_ph'); ta.className = 'profTa'; box.appendChild(ta);
      const cnt = el('profCnt', ta.value.length + '/120'); ta.addEventListener('input', () => { cnt.textContent = ta.value.length + '/120'; }); box.appendChild(cnt);
      const row = el('profBtns', ''); row.appendChild(clBtn('📷 ' + tr('prof_photo'), pick));
      if (P.ph) row.appendChild(clBtn('🗑 ' + tr('prof_photo_del'), async () => { const j = await profPost({ photo: null }); if (j.ok) { P.ph = 0; S.topList = undefined; renderPg(); pgSay(tr('prof_saved'), true); } else pgSay(j.error === 'slow' ? tr('prof_slow') : tr('bv_need_online')); }));
      row.appendChild(clBtn('💾 ' + tr('prof_save'), async () => { const j = await profPost({ bio: ta.value }); if (j.ok) { P.bio = j.bio; ta.value = j.bio; cnt.textContent = j.bio.length + '/120'; pgSay(tr('prof_saved'), true); } else pgSay(j.error === 'slow' ? tr('prof_slow') : tr('bv_need_online')); })); box.appendChild(row);
      box.appendChild(el('pgN', tr('prof_rules')));
    } else { box.appendChild(el('profBio', P.bio || tr('prof_empty_bio'))); }
    box.appendChild(clBtn('⬅ ' + tr('prof_back'), () => openPg('top'))); root.appendChild(box);
  }
  /* papan peringkat: podium 3 teratas (juara 1 di tengah, lebih tinggi) + daftar rapi mulai peringkat 4 */
  const rkHue = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };
  const fmtN = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const photoUrl = (tk, v) => '/api/base/photo?tk=' + tk + '&v=' + v;
  function rkAvatar(p, cls) {
    const a = clEl('div', 'rkAv ' + (cls || '') + (p.tk ? ' tap' : ''), (String(p.name || '?').trim().charAt(0) || '?').toUpperCase()); a.style.background = 'linear-gradient(145deg,hsl(' + rkHue(p.name || '') + ',60%,52%),hsl(' + ((rkHue(p.name || '') + 40) % 360) + ',55%,30%))';
    if (p.tk && p.ph) { const im = document.createElement('img'); im.alt = ''; im.onload = () => { a.textContent = ''; a.appendChild(im); a.style.background = '#222'; }; im.src = photoUrl(p.tk, p.ph); }
    if (p.tk) a.addEventListener('click', (ev) => { ev.stopPropagation(); openProf(p.tk); });
    return a;
  }
  function rankBoard(list) {
    const box = clEl('div', 'rkBoard'), top = list.slice(0, 3), rest = list.slice(3), medal = ['🥇', '🥈', '🥉'];
    if (top.length) {
      const pod = clEl('div', 'rkPod'); [1, 0, 2].forEach((i) => {
        const p = top[i]; if (!p) { pod.appendChild(clEl('div', 'rkSlot empty')); return; }
        const c = clEl('div', 'rkTop r' + (i + 1) + (p.me ? ' me' : '')); c.appendChild(clEl('div', 'rkMedal', medal[i])); c.appendChild(rkAvatar(p, 'big')); c.appendChild(clEl('div', 'rkNm', p.name + (p.me ? ' ' + tr('top_me') : ''))); c.appendChild(clEl('div', 'rkSc', p.unit + ' ' + fmtN(p.score)));
        if (p.sub) c.appendChild(clEl('small', '', p.sub)); if (p.atk) { const b = clBtn(tr('top_atk'), p.atk.fn); if (p.atk.dim) b.classList.add('dim'); c.appendChild(b); } pod.appendChild(c);
      }); box.appendChild(pod);
    }
    rest.forEach((p) => {
      const r = clEl('div', 'rkRow' + (p.me ? ' me' : '')); r.appendChild(clEl('div', 'rkNo', String(p.rank))); r.appendChild(rkAvatar(p)); const tx = clEl('div', 'rkTx', ''); tx.appendChild(clEl('b', '', p.name + (p.me ? ' ' + tr('top_me') : ''))); if (p.sub) tx.appendChild(clEl('small', '', p.sub)); r.appendChild(tx);
      r.appendChild(clEl('div', 'rkSc', p.unit + ' ' + fmtN(p.score))); if (p.atk) { const b = clBtn(tr('top_atk'), p.atk.fn); if (p.atk.dim) b.classList.add('dim'); r.appendChild(b); } box.appendChild(r);
    });
    return box;
  }
  function renderPg() {
    const root = $('bvPgBody'); if (!root || !S.pgOpen) return; root.textContent = ''; const el = (c, t) => clEl('div', c, t);
    if (S.pgOpen === 'adv') { renderAdv(root, el); return; }
    if (S.pgOpen === 'prof') { renderProf(root, el); return; }
    $('bvPgT').textContent = tr(S.pgOpen === 'top' ? 'top_title' : 'hs_title'); $('bvPgS').textContent = '';
    if (S.pgOpen === 'hist') {
      const row = (e, att) => {
        const r = el('pgRow'), stars = e.stars > 0 ? '⭐'.repeat(Math.min(3, e.stars)) : '☆', got = att ? e.got : e.loot, stl = e.st && (e.st.meat || e.st.wood || e.st.stone) ? e.st : null;
        r.appendChild(el('rk', (att && e.k === 'n' ? '🏚️' : att ? '👤' : '🛡')));
        const tx = el('tx', ''); tx.appendChild(clEl('span', '', (e.who || '?') + ' · ' + stars + (e.pct != null ? ' ' + e.pct + '%' : '')));
        const sm = document.createElement('small'); sm.textContent = tr('hs_ago', { t: fmtT(now() - e.t) }) + ' · ' + tr('hs_loot') + ' ' + costStr(got || {}) + (stl ? ' · ' + tr('hs_steal') + ' ' + costStr(stl) : '') + (att && e.lost ? ' · ' + tr('hs_lost', { n: e.lost }) : ''); tx.appendChild(sm); r.appendChild(tx); return r;
      };
      root.appendChild(el('pgH', tr('hs_att'))); const H = S.b.hist || [], L = S.b.log || [];
      if (!H.length) root.appendChild(el('pgN', tr('hs_empty'))); H.forEach((e) => root.appendChild(row(e, true)));
      root.appendChild(el('pgH', tr('hs_def'))); if (!L.length) root.appendChild(el('pgN', tr('hs_empty'))); L.forEach((e) => root.appendChild(row(e, false)));
      return;
    }
    const T = S.topList; if (T === undefined) { root.appendChild(el('pgN', '…')); return; } if (!T) { root.appendChild(el('pgN', tr('bv_need_online'))); return; }
    $('bvPgS').textContent = tr('top_total', { n: T.total });
    const W = T.week; if (W) {
      root.appendChild(el('pgH', tr('wk_title', { t: fmtT(Math.max(0, W.leftMs - (now() - (S.topAt || now())))) })));
      root.appendChild(el('pgN', tr('wk_hint', { p: W.prizes.join(' / '), m: W.min })));
      if (!W.list.length) root.appendChild(el('pgN', tr('hs_empty')));
      if (W.list.length) root.appendChild(rankBoard(W.list.map((p) => ({ tk: p.tk, ph: p.ph, rank: p.rank, name: p.name, me: p.me, score: p.n, unit: '🏆', sub: W.prizes[p.rank - 1] ? '🎁 ' + W.prizes[p.rank - 1] : '' }))));
      if (W.mine && W.mine.rank > 10) root.appendChild(el('pgN', tr('wk_me', { r: W.mine.rank, n: W.mine.n })));
      if (W.last && W.last.length) root.appendChild(el('pgN', tr('wk_last', { w: W.last.map((x) => '#' + x.rank + ' ' + x.name + ' (+' + x.prize + ')').join(' · ') })));
      root.appendChild(el('pgH', tr('top_title')));
    }
    root.appendChild(el('pgN', tr('top_hint')));
    root.appendChild(rankBoard(T.list.map((p) => ({ tk: p.tk, ph: p.ph, rank: p.rank, name: p.name, me: p.me, score: p.score, unit: '⭐', sub: tr('pl_th', { n: p.hall }) + ' · ' + p.n + '🏗' + (p.sh ? ' · ' + tr('top_shield') : '') + (p.cd ? ' · ' + tr('top_cd') : ''), atk: p.me ? null : { dim: !!(p.sh || p.cd), fn: () => attackTop(p) } }))));
  }
  // ---------- kunjungi basis pemain lain (hanya lihat desain) ----------
  async function openPlayers(v) {
    S.plOpen = v !== false; if (!S.plOpen) { ui(); return; }
    S.warOpen = false; S.clOpen = false; S.armyOpen = false; S.sel = -1; placeSel(); S.plList = undefined; renderPlayers(); ui();
    try { const r = await fetch('/api/base/players?did=' + devId(), { cache: 'no-store' }), j = await r.json(); S.plList = j && j.ok ? j.list : null; } catch (e) { S.plList = null; }
    renderPlayers();
  }
  function renderPlayers() {
    const root = $('bvPlayersBody'); if (!root) return; root.textContent = '';
    if (S.plList === undefined) { root.appendChild(clEl('div', 'bvNote', '…')); return; }
    if (!S.plList) { root.appendChild(clEl('div', 'bvNote', tr('bv_need_online'))); return; }
    if (!S.plList.length) { root.appendChild(clEl('div', 'bvNote', tr('pl_empty'))); return; }
    root.appendChild(clEl('div', 'bvNote', tr('pl_hint')));
    S.plList.forEach((p) => { const r = clEl('div', 'clRow'); r.appendChild(clEl('span', 'nm', p.name + ' · ' + tr('pl_th', { n: p.hall }))); r.appendChild(clEl('em', '', '⏱ ' + fmtT(p.ago))); r.appendChild(clBtn('👁', () => visitBase(p.tk))); root.appendChild(r); });
  }
  async function visitBase(tk) {
    if (S.visiting) return; S.visiting = true;
    try {
      const r = await fetch('/api/base/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ did: devId(), tk }) }), j = await r.json();
      if (!j || !j.ok) { say('pl_err'); S.visiting = false; return; }
      const T = S.T, g = new T.Group(), bt = { prep: true, visit: true, id: 'visit', npc: null, pts: [], flags: [], g };
      landFor(battle.gridOfItems(j.items)); hideBase(); S.warOpen = false; S.plOpen = S.pgOpen = false; S.bt = bt; $('bvBtRes').classList.add('hidden');
      fillScene(g, j.items.filter((q) => cfg.BUILDINGS[q.type]).map((q) => ({ type: q.type, lv: q.lv, x: q.x, y: q.y, s: cfg.BUILDINGS[q.type].size, max: 1 })));
      S.scene.add(g); $('basePage').classList.add('bt', 'prep', 'visit'); $('bvPrepTxt').textContent = tr('pl_visit', { n: j.name, l: j.hall }); ui();
    } catch (e) { say('bv_need_online'); }
    S.visiting = false;
  }
  // ---------- Suku (klan): maks 10 anggota, donasi pasukan ----------
  const clEl = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clBtn = (txt, fn, dis) => { const e = clEl('button', '', txt); e.type = 'button'; e.disabled = !!dis; e.addEventListener('click', fn); return e; };
  function adoptBase(j) { if (!j.base) return; if (j.now) S.off = j.now - Date.now(); let nb = j.base; for (const a of S.q) { const t = clone(nb); if (logic.apply(t, a, now()).ok) nb = t; } S.b = nb; keep(); rebuild(); ui(); }
  async function clanCall(body) {
    if (S.clBusy) return null; S.clBusy = true;
    try {
      const r = await fetch('/api/clan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ did: devId() }, body)) }), j = await r.json();
      if (j) { if (j.clan !== undefined) S.cl = j.clan; if (j.list) S.clList = j.list; if (j.base) adoptBase(j); if (j.error) say('cl_err_' + j.error); }
      S.clBusy = false; renderClan(); return j;
    } catch (e) { S.clBusy = false; say('bv_need_online'); renderClan(); return null; }
  }
  function openClan(v) {
    if (S.held) cancel(); S.clOpen = v !== false; S.plOpen = S.pgOpen = false; clearInterval(S.clTm);
    if (S.clOpen) {
      S.sel = -1; S.warOpen = false; S.armyOpen = false; placeSel(); renderClan();
      clanCall({ a: 'me' }).then(() => { if (S.cl === null) clanCall({ a: 'list', q: '' }); });
      S.clTm = setInterval(() => { if (S.clOpen && !S.clBusy && S.cl) clanCall({ a: 'me' }); }, 20000);
    }
    ui();
  }
  const EMB = ['🦕', '🦖', '🦴', '🌋', '🥚', '🐾', '🪨', '🌿', '🪓', '🔥'];
  const emblem = (id) => EMB[parseInt(String(id).slice(0, 4), 16) % EMB.length] || '🦕';          // logo suku (tetap, dari id suku)
  function renderClan() {
    const root = $('bvClanBody'); if (!root) return; root.textContent = '';
    const c = S.cl, sub = $('bvClanSub'); sub.textContent = c ? emblem(c.id) + ' ' + c.name + ' · ' + tr('cl_members', { n: c.members.length, m: c.max }) : '';
    if (!S.online) { root.appendChild(clEl('div', 'bvNote', tr('bv_need_online'))); return; }
    if (c === undefined) { root.appendChild(clEl('div', 'bvNote', '…')); return; }
    if (!c) {
      root.appendChild(clEl('div', 'bvNote', tr('cl_none')));
      const r1 = clEl('div', 'clRow'), n = clEl('input'); n.maxLength = 16; n.placeholder = tr('cl_name_ph'); n.id = 'bvClName'; r1.appendChild(n); r1.appendChild(clBtn(tr('cl_create'), () => clanCall({ a: 'create', name: n.value }))); root.appendChild(r1);
      const r2 = clEl('div', 'clRow'), k = clEl('input'); k.maxLength = 6; k.placeholder = tr('cl_code_ph'); k.id = 'bvClCode'; r2.appendChild(k); r2.appendChild(clBtn(tr('cl_join'), () => clanCall({ a: 'join', code: k.value }))); root.appendChild(r2);
      const r3 = clEl('div', 'clRow'), q = clEl('input'); q.maxLength = 16; q.placeholder = tr('cl_search_ph'); q.id = 'bvClQ'; r3.appendChild(q); r3.appendChild(clBtn('🐾', () => clanCall({ a: 'list', q: q.value }))); root.appendChild(r3);
      if (S.clList && !S.clList.length) root.appendChild(clEl('div', 'bvNote', tr('cl_list_empty')));
      (S.clList || []).forEach((x) => { const r = clEl('div', 'clRow'); r.appendChild(clEl('span', 'nm', x.name + ' · ' + x.n + '/' + x.max)); r.appendChild(clBtn(tr('cl_join'), () => clanCall({ a: 'join', id: x.id }))); root.appendChild(r); });
      return;
    }
    const lead = c.role === 'leader', h = clEl('div', 'clRow'); h.appendChild(clEl('span', 'nm', tr('cl_code', { c: c.code }) + ' · ' + tr(c.open ? 'cl_open' : 'cl_closed')));
    if (lead) h.appendChild(clBtn(c.open ? '🪨' : '🌿', () => clanCall({ a: 'open', v: c.open ? 0 : 1 }))); root.appendChild(h);
    c.members.forEach((m) => {
      const r = clEl('div', 'clRow' + (m.me ? ' me' : '')); r.appendChild(clEl('span', 'nm', (m.role === 'leader' ? '🦖 ' : '') + m.name));
      const q = m.req, T = q && cfg.TROOPS[q.type];
      if (T) { const em = clEl('em'); em.appendChild(icoEl(q.type)); em.appendChild(clEl('span', '', ' ' + q.filled + '/' + q.slots)); r.appendChild(em); }
      if (m.me) {
        if (q && q.filled > 0) r.appendChild(clBtn(tr('cl_claim'), () => clanCall({ a: 'claim' }).then((j) => { if (j && j.ok) say('cl_took', { n: j.took }); })));
        if (!q) { if (c.askIn > 0) r.appendChild(clEl('em', '', tr('cl_wait', { t: fmtT(c.askIn) }))); else cfg.TROOP_ORDER.forEach((t) => { const ic3 = icoEl(t), bt3 = clBtn(ic3.tagName === 'IMG' ? '' : cfg.TROOPS[t].icon, () => clanCall({ a: 'ask', type: t })); if (ic3.tagName === 'IMG') bt3.appendChild(ic3); r.appendChild(bt3); }); }
      } else {
        if (q && q.left > 0 && !q.gave) { const have = (S.b.army || {})[q.type] || 0, n = Math.min(3, q.left, have); r.appendChild(clBtn(tr('cl_give') + ' ×' + Math.max(1, n), () => clanCall({ a: 'give', tk: m.tk, n }).then((j) => { if (j && j.ok) say('cl_given'); }), have < 1)); }
        else if (q && q.gave) r.appendChild(clEl('em', '', '✔'));
        if (lead) r.appendChild(clBtn('✕', () => { if (typeof confirm !== 'function' || confirm(tr('cl_confirm_kick', { n: m.name }))) clanCall({ a: 'kick', tk: m.tk }); }));
      }
      root.appendChild(r);
    });
    root.appendChild(clEl('div', 'bvNote', tr('cl_hint')));
    (c.log || []).slice(0, 5).forEach((e) => root.appendChild(clEl('div', 'bvNote', '• ' + tr('cl_ev_' + e.k, { a: e.a || '', n: e.n || 0, i: e.ty && cfg.TROOPS[e.ty] ? cfg.TROOPS[e.ty].icon : '' }))));
    root.appendChild(clBtn(tr('cl_leave'), () => { if (typeof confirm !== 'function' || confirm(tr('cl_confirm_leave'))) clanCall({ a: 'leave' }); }));
  }
  // geser-gulir cadangan lewat sentuhan (WebView mini app kadang tidak menggulir sendiri): jari menggeser = isi panel ikut bergulir; ketukan biasa tetap menekan tombol
  function dragScroll(el) {
    if (!el || !el.addEventListener) return; let y0 = 0, s0 = 0, id = -1, moved = false;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; id = e.pointerId; y0 = e.clientY; s0 = el.scrollTop; moved = false; });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dy = e.clientY - y0; if (!moved && Math.abs(dy) > 8) moved = true; if (moved) el.scrollTop = s0 - dy; });
    const end = (e) => { if (e.pointerId === id) id = -1; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
  // ---------- halaman pilih pasukan perang ----------
  const armyUse = () => { const a = S.b ? S.b.army || {} : {}, o = {}; cfg.TROOP_ORDER.forEach((k) => { const have = a[k] || 0, w = S.use && S.use[k] !== undefined ? S.use[k] : have, n = Math.max(0, Math.min(have, Math.floor(w) || 0)); if (n) o[k] = n; }); return o; };
  const useCount = (o) => Object.keys(o).reduce((s, k) => s + o[k], 0);
  function openTroops(v) { if (S.held) cancel(); S.trOpen = v !== false; if (S.trOpen) { S.sel = -1; S.warOpen = false; S.armyOpen = false; S.clOpen = false; S.plOpen = S.pgOpen = false; placeSel(); } ui(); }
  function setUse(k, n) { S.use = Object.assign({}, armyUse()); S.use[k] = Math.max(0, n); renderPick(); }
  function renderPick() {
    const root = $('pkList'); if (!root || !S.b) return; const sl = root.scrollTop, a = S.b.army || {}, cur = armyUse(), cl = logic.campLv(S.b); root.textContent = '';
    if (!S.pkFocus || !cfg.TROOPS[S.pkFocus]) S.pkFocus = cfg.TROOP_ORDER.find((k) => (a[k] || 0) > 0) || cfg.TROOP_ORDER[0];
    let sp = 0; cfg.TROOP_ORDER.forEach((k) => {
      const T = cfg.TROOPS[k], have = a[k] || 0, n = cur[k] || 0; sp += n * T.space;
      const row = clEl('div', 'pkRow' + (S.pkFocus === k ? ' focus' : '') + (have ? '' : ' off')), pc = portrait(k); if (pc) row.appendChild(pc);
      const mid = clEl('div', 'pkMid'); mid.appendChild(clEl('div', 'pkNm', tr('tp_' + k))); mid.appendChild(clEl('div', 'pkOw', tr('tr_owned', { n: have }) + (T.camp > cl ? ' · 🔒' + T.camp : ''))); row.appendChild(mid);
      mid.addEventListener('click', () => { S.pkFocus = k; renderPick(); }); if (pc) pc.addEventListener('click', () => { S.pkFocus = k; renderPick(); });
      const q = clEl('div', 'pkQty'); q.appendChild(clBtn('−', () => { S.pkFocus = k; setUse(k, n - 1); }, n < 1)); q.appendChild(clEl('b', '', String(n))); q.appendChild(clBtn('+', () => { S.pkFocus = k; setUse(k, n + 1); }, n >= have)); row.appendChild(q);
      root.appendChild(row);
    });
    root.scrollTop = sl;
    const f = S.pkFocus, F = cfg.TROOPS[f], info = $('pkInfo'); if (info) { info.textContent = ''; { const hd = clEl('div', 'pkNm'); hd.appendChild(icoEl(f, true)); hd.appendChild(clEl('span', '', ' ' + tr('tp_' + f))); info.appendChild(hd); } info.appendChild(clEl('div', 'pkSt', tr('tr_stats', { h: Math.round(F.hp * cfg.troopMul(cfg.troopLv(S.b.tl, f))), d: F.steal ? '—' : +(F.dmg * cfg.troopMul(cfg.troopLv(S.b.tl, f))).toFixed(1) + (F.splash ? ' 💥' : ''), r: F.range, s: F.space }))); info.appendChild(clEl('b', '', tr('tr_how'))); info.appendChild(clEl('span', '', tr('ta_' + f, { a: F.steal ? F.steal.amt : '' }))); }
    $('pkSum').textContent = tr('tr_sum', { n: useCount(cur), s: sp });
  }
  function openArmy(v) { if (S.held) cancel(); S.trOpen = false; S.sel = -1; S.warOpen = false; S.clOpen = false; S.plOpen = S.pgOpen = false; S.armyOpen = v !== false; placeSel(); ui(); }
  function trainTroop(type, n) { dispatch({ a: 'train', type, n }); }
  // ---------- level pasukan (halaman khusus, memakai bahan; Kamp hanya menambah slot) ----------
  const LV_COL = ['#90a4ae', '#26c6da', '#26c6da', '#ab47bc', '#ab47bc', '#ffca28', '#ffca28', '#ef5350', '#ef5350', '#fff59d'];
  const lvCol = (lv) => LV_COL[Math.max(1, Math.min(10, lv)) - 1];
  const LV_TINT = [0, 0x26c6da, 0x26c6da, 0xab47bc, 0xab47bc, 0xffca28, 0xffca28, 0xef5350, 0xef5350, 0xfff59d];
  function tintTroop(g, lv) {                                              // perbedaan level hanya lewat sedikit perubahan warna (bahan digandakan agar tidak memengaruhi pasukan lain)
    try { lv = Math.max(1, Math.min(10, lv | 0)); if (lv < 2 || !g || !g.traverse) return; const col = LV_TINT[lv - 1], amt = Math.min(0.55, 0.16 + 0.04 * (lv - 2)), seen = new Map();
      g.traverse((m) => { if (!m.isMesh || !m.material || !m.material.color) return; let nm = seen.get(m.material); if (!nm) { nm = m.material.clone(); if (nm.color && nm.color.lerp) nm.color.lerp(new S.T.Color(col), amt); seen.set(m.material, nm); } m.material = nm; });
    } catch (e) { /* warna saja: tidak boleh mengganggu perang */ }
  }
  function openTup(v) { if (S.held) cancel(); S.trOpen = false; S.sel = -1; S.warOpen = false; S.clOpen = false; S.plOpen = S.pgOpen = false; S.armyOpen = false; S.petOpen = false; S.tupOpen = v !== false; placeSel(); ui(); }
  function openPet(v) { if (S.held) cancel(); S.trOpen = false; S.sel = -1; S.warOpen = false; S.clOpen = false; S.plOpen = S.pgOpen = false; S.armyOpen = false; S.tupOpen = false; S.petOpen = v !== false; placeSel(); ui(); }
  function renderPet() {
    const b = S.b, root = $('bvPetList'), own = $('bvPetOwn'); if (!root || !own) return; const hl = logic.hallLv(b), slots = cfg.petSlots(hl), mine = Array.isArray(b.pets) ? b.pets : [];
    $('bvPetSub').textContent = tr('pet_sub') + ' · ' + tr('pet_slots', { n: mine.length, m: slots });
    own.textContent = ''; for (let i = 0; i < slots; i++) { const w = document.createElement('div'); w.className = 'pw' + (mine[i] ? '' : ' empty'); if (mine[i]) { const sp = document.createElement('span'); sp.textContent = cfg.PETS[mine[i]].icon + ' ' + tr('pt_' + mine[i]); w.appendChild(sp); const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = tr('pet_rel'); bt.addEventListener('click', () => { const k0 = mine[i]; if (dispatch({ a: 'petrel', i })) say('pet_released', { t: tr('pt_' + k0) }); }); w.appendChild(bt); } else w.textContent = '🐾 ' + tr('pet_empty'); own.appendChild(w); }
    if (!root.firstChild) cfg.PET_ORDER.forEach((k) => { const r = document.createElement('div'); r.className = 'tuRow'; r.dataset.k = k; r.innerHTML = '<i></i><span class="nm"></span><span class="st"></span><span class="co"></span><button type="button"></button>'; r.querySelector('i').textContent = cfg.PETS[k].icon; r.querySelector('button').addEventListener('click', () => { if (dispatch({ a: 'petbuy', type: k })) say('pet_bought', { t: tr('pt_' + k) }); }); root.appendChild(r); });
    [...root.children].forEach((r) => {
      const k = r.dataset.k, D = cfg.PETS[k], lock = hl < D.hall, full = mine.length >= slots; r.style.setProperty('--lc', lock ? '#546e7a' : '#43a047');
      r.querySelector('.nm').textContent = tr('pt_' + k); r.querySelector('.st').textContent = '❤ ' + D.hp + '  ⚔ ' + D.dmg + (D.range ? '  🎯 ' + D.range : '') + (D.splash ? '  💥' : '');
      r.querySelector('.co').textContent = lock ? tr('pet_need', { n: D.hall }) : costStr(D.cost); const bt = r.querySelector('button'); bt.textContent = tr('pet_buy'); bt.disabled = lock || full || !cfg.canAfford(b.res, D.cost);
    });
  }
  function renderTup() {
    const b = S.b, root = $('bvTupList'); if (!root) return; $('bvTupSub').textContent = tr('tup_sub');
    if (!root.firstChild) cfg.TROOP_ORDER.forEach((k) => { const r = document.createElement('div'); r.className = 'tuRow'; r.dataset.k = k; r.innerHTML = '<i>' + icoHtml(k) + '</i><span class="nm"></span><span class="st"></span><span class="co"></span><button type="button"></button>'; r.querySelector('button').addEventListener('click', () => { const lv0 = cfg.troopLv(S.b.tl, k); if (dispatch({ a: 'tup', type: k })) say('tup_done', { t: tr('tp_' + k), l: lv0 + 1 }); }); root.appendChild(r); });
    [...root.children].forEach((r) => {
      const k = r.dataset.k, T = cfg.TROOPS[k], lv = cfg.troopLv(b.tl, k), max = lv >= cfg.TROOP_MAXLV, c = max ? null : cfg.troopUpCost(k, lv), m0 = cfg.troopMul(lv), m1 = cfg.troopMul(lv + 1);
      r.style.setProperty('--lc', lvCol(lv)); r.classList.toggle('max', max);
      { const nm = r.querySelector('.nm'); nm.textContent = tr('tp_' + k) + ' '; const em = document.createElement('em'); em.textContent = tr('tup_lv', { n: lv }) + '/' + cfg.TROOP_MAXLV; nm.appendChild(em); }
      const hp0 = Math.round(T.hp * m0), hp1 = Math.round(T.hp * m1), d0 = +(T.dmg * m0).toFixed(1), d1 = +(T.dmg * m1).toFixed(1);
      r.querySelector('.st').textContent = max ? tr('tup_hp', { a: hp0, b: hp0 }).replace('→' + hp0, ' ' + hp0) + (T.steal ? '' : '  ' + tr('tup_dm', { a: d0, b: d0 }).replace('→' + d0, ' ' + d0)) : tr('tup_hp', { a: hp0, b: hp1 }) + (T.steal ? '' : '  ' + tr('tup_dm', { a: d0, b: d1 }));
      r.querySelector('.co').textContent = max ? tr('tup_max') : costStr(c);
      const bt = r.querySelector('button'); bt.textContent = max ? '★' : tr('tup_up'); bt.disabled = max || !cfg.canAfford(b.res, c);
    });
  }
  function renderArmy() {
    const b = S.b, root = $('bvTroops'), cl = logic.campLv(b), used = logic.armyUsed(b), cap = logic.armyCap(b);
    $('bvArmyCap').textContent = tr('bv_army_cap', { a: used, b: cap });
    if (!root.firstChild) cfg.TROOP_ORDER.forEach((k) => {
      const r = document.createElement('div'); r.className = 'bvTr'; r.dataset.k = k; r.innerHTML = '<i>' + icoHtml(k) + '</i><span class="nm"></span><span class="ds"></span><button type="button" data-n="1">+1</button><button type="button" data-n="5">+5</button>';
      r.querySelectorAll('button').forEach((x) => x.addEventListener('click', () => trainTroop(k, +x.dataset.n))); root.appendChild(r);
    });
    [...root.children].forEach((r) => {
      const k = r.dataset.k, T = cfg.TROOPS[k], lock = T.camp > cl;
      r.querySelector('.nm').textContent = tr('tp_' + k) + ' ×' + (b.army[k] || 0);
      r.querySelector('.ds').textContent = lock ? '🔒 ' + tr('bv_camp_lv', { n: T.camp }) : costStr(T.cost) + ' · ⏱' + fmtT(T.time * 1000) + ' · ' + tr('bv_space', { n: T.space });
      r.querySelectorAll('button').forEach((x) => { const n = +x.dataset.n, c = {}; for (const q in T.cost) c[q] = T.cost[q] * n; x.disabled = lock || used + T.space * n > cap || !cfg.canAfford(b.res, c); });
      r.classList.toggle('lock', lock);
    });
    const q = $('bvQueue'); q.innerHTML = ''; const runs = [];
    b.tq.forEach((e, i) => { const l = runs[runs.length - 1]; if (l && l.t === e.t) { l.n++; l.last = i; } else runs.push({ t: e.t, n: 1, last: i, first: i }); });
    if (!runs.length) { q.textContent = tr('bv_q_empty'); return; }
    runs.forEach((r, ri) => {
      const d = document.createElement('div'); d.className = 'bvQ'; const left = ri === 0 ? ' ⏳ ' + fmtT(b.tqs + cfg.TROOPS[r.t].time * 1000 - now()) : '';
      d.innerHTML = '<span>' + icoHtml(r.t) + ' ×' + r.n + left + '</span>'; const x = document.createElement('button'); x.type = 'button'; x.textContent = '✖'; x.addEventListener('click', () => dispatch({ a: 'untrain', i: r.last })); d.appendChild(x); q.appendChild(d);
    });
  }
  function rotate() { S.rot = (S.rot + 1) % 4; }

  // ---------- panel ----------
  function ui() {
    const bar = $('bvBar'); if (!bar || !S.b) return;
    const b = S.b, hLv = logic.hallLv(b), cap = logic.capOf(b);
    if (!bar.firstChild) {
      ORDER.forEach((t) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'bvB'; x.dataset.t = t; x.innerHTML = '<i>' + bIco(t) + '</i><span class="n"></span><em></em><u></u>'; x.addEventListener('click', () => { if (x.classList.contains('lock') && !stockOf(t)) { const o = (cfg.LIMITS[t] || []).findIndex((v) => v > 0) + 1; say('bv_locked_hint', { n: o || 2 }); return; } arm(t); }); bar.appendChild(x); });
    }
    try { const bh = bar.offsetHeight; if (bh > 0) $('basePage').style.setProperty('--barh', bh + 'px'); } catch (e) { /* abaikan */ }
    [...bar.children].forEach((x) => {
      { const ie = x.firstChild, ic = bIco(x.dataset.t); if (ie && ie.dataset && ie.dataset.k !== (ic.charAt(0) === '<' ? 'i' : 'e')) { ie.dataset.k = ic.charAt(0) === '<' ? 'i' : 'e'; ie.innerHTML = ic; } }   // gambar baru selesai dimuat -> ganti emoji di bar
      const t = x.dataset.t, lim = cfg.limitFor(t, hLv), n = b.items.filter((i) => i.type === t).length, L = cfg.levelOf(t, 1), bc = cfg.buyCost(t, n, hLv), poor = !cfg.canAfford(b.res, bc);
      x.querySelector('.n').textContent = tr('bd_' + t); const sk = stockOf(t); x.querySelector('em').textContent = lim ? (n + sk) + '/' + lim + (sk ? ' · ' + tr('bv_stock', { n: sk }) : '') : '🔒'; x.querySelector('u').textContent = sk ? '🆓' : costStr(bc);
      x.classList.toggle('lock', !lim && !sk); x.classList.toggle('full', !!lim && n + sk >= lim && !sk); x.classList.toggle('poor', !!lim && !sk && n < lim && poor); x.classList.toggle('on', !!S.held && S.held.type === t && S.held.idx < 0);
    });
    ['meat', 'wood', 'stone'].forEach((k) => { const e = $('bvR_' + k); if (e) { { const ic = rIco(k), tx = ' ' + Math.floor(b.res[k]) + '/' + cap; if (ic.charAt(0) === '<') e.innerHTML = ic + tx; else e.textContent = ic + tx; } e.classList.toggle('full', b.res[k] >= cap); } });
    { const nb = logic.busy(b); $('bvBuilders').textContent = nb ? tr('bv_building', { n: nb, m: cfg.builderCount(logic.hallLv(b)) }) : '🦴 ' + cfg.builderCount(logic.hallLv(b)) + '/' + cfg.builderCount(logic.hallLv(b)); $('bvBuilders').classList.toggle('busy', nb > 0); }
    { const bp = Math.floor(b.bp || 0), pe = $('bvPts'); if (pe) { pe.classList.toggle('hidden', bp <= 0 && !(window.Wallet && Wallet.loggedIn)); pe.textContent = '⭐ ' + bp; pe.title = tr('bp_tip'); } }
    const any = b.items.some((i) => i.buf >= 1 && i.lv > 0 && cfg.levelOf(i.type, i.lv).rate); $('bvAll').classList.toggle('hidden', !any || !S.online);
    const sel = $('bvSel'), it = b.items[S.sel], held = S.held, hide = (id, v) => $(id).classList.toggle('hidden', !!v);
    const qk = !!(held && S.quick && held.idx < 0); sel.classList.toggle('hidden', (!held && !it) || qk); $('bvHint').classList.toggle('hidden', (!!held && !qk) || !!it); bar.classList.toggle('hidden', !!held && !qk); $('bvQuick').classList.toggle('on', !!S.quick);
    const sh = (b.sh || 0) - now(); $('bvShield').classList.toggle('hidden', !(sh > 0)); if (sh > 0) $('bvShield').textContent = tr('bv_shield', { t: fmtT(sh) });
    const hasCamp = logic.campLv(b) > 0; $('bvArmyChip').classList.toggle('hidden', !hasCamp); $('bvArmyChip').textContent = '🪖 ' + logic.armyCount(b) + (b.tq.length ? ' ⏳' + b.tq.length : '') + '/' + logic.armyCap(b); $('bvArmyChip').classList.toggle('on', !!S.armyOpen);
    if (S.tupOpen && (held || it || S.bt || S.draft)) S.tupOpen = false; if (S.petOpen && (held || it || S.bt || S.draft)) S.petOpen = false; { const pp = $('bvPet'); if (pp) { pp.classList.toggle('hidden', !S.petOpen); if (S.petOpen) renderPet(); } } { const tp = $('bvTup'); if (tp) { tp.classList.toggle('hidden', !S.tupOpen); if (S.tupOpen) renderTup(); } }
    const armyOn = !!(S.armyOpen && hasCamp && !held && !it); if (S.armyOpen && !armyOn && (held || it || !hasCamp)) S.armyOpen = false; $('bvArmy').classList.toggle('hidden', !armyOn); if (armyOn) renderArmy();
    if (S.trOpen && (held || it || S.bt || !hasCamp)) S.trOpen = false; $('bvPick').classList.toggle('hidden', !S.trOpen); if (S.trOpen) renderPick(); $('bvArmyChip').classList.toggle('on', !!(S.trOpen || S.armyOpen)); $('bvPickBtn').classList.toggle('hidden', !hasCamp); $('bvPickBtn').textContent = tr('bv_side_pick') + ' · ' + useCount(armyUse()); $('bvPickBtn').classList.toggle('on', !!S.trOpen); $('bvWarBtn').textContent = tr('bv_side_war');
    const warOn = !!(S.warOpen && !held && !it && !S.bt); if (S.warOpen && !warOn && (held || it)) S.warOpen = false; $('bvWar').classList.toggle('hidden', !warOn); if (warOn) renderWar(); $('bvWarBtn').classList.toggle('on', warOn); if (S.guideOpen) { try { renderGuide(); } catch (e) { /* abaikan */ } } $('bvHistBtn').textContent = tr('bv_side_hist'); $('bvTopBtn').textContent = tr('bv_side_top'); $('bvAdvBtn').textContent = tr('adv_btn'); $('bvProfBtn').textContent = '👤 ' + tr('prof_btn');
    if (S.pgOpen && (held || it || S.bt)) S.pgOpen = false; $('bvPg').classList.toggle('hidden', !S.pgOpen); if (S.plOpen && (held || it || S.bt)) S.plOpen = S.pgOpen = false; $('bvPlayers').classList.toggle('hidden', !S.plOpen); if (S.clOpen && (held || it || S.bt)) S.clOpen = false; $('bvClan').classList.toggle('hidden', !S.clOpen); $('basePage').classList.toggle('pnOpen', !!(warOn || armyOn || S.clOpen || S.plOpen || S.pgOpen)); $('bvClanBtn').classList.toggle('on', !!S.clOpen);
    { const dr = !!S.draft; $('basePage').classList.toggle('draft', dr); $('bvDraft').classList.toggle('hidden', !dr); if (dr) { $('bvDraftT').textContent = tr('adv_edit_t', { n: S.draft.s }); $('bvDraftSave').textContent = tr('adv_save'); $('bvDraftX').textContent = tr('adv_cancel'); $('bvDraftClr').textContent = tr('adv_clear'); }
      $('bvDone').classList.toggle('hidden', !(S.quick && !dr && ((held && held.idx < 0) || (it && !held)))); $('bvDone').textContent = tr('bv_done'); }
    let info = '';
    if (held) {
      const gi = S.ghost; { const ic = bIco(held.type), tx = ' ' + tr('bd_' + held.type) + (gi && !gi.ok ? ' · ⚠ ' + tr('bv_err_' + gi.why) : ''); if (ic.charAt(0) === '<') $('bvSelName').innerHTML = ic + tx; else $('bvSelName').textContent = ic + tx; }
      info = !gi ? tr('bv_hint_place') : gi.n > 1 ? tr(gi.lead < gi.n ? 'bv_line_part' : 'bv_line_ok', { n: gi.n, k: gi.lead }) : tr('bv_hint_ghost');
      hide('bvPad', !gi); hide('bvModes', held.idx >= 0); hide('bvFill', held.idx >= 0 || S.padMode !== 'add'); padLabels(held.idx < 0 && S.padMode === 'add', gi);
      hide('bvOk', false); $('bvOk').disabled = !(gi && gi.ok); hide('bvCancel', false); ['bvMove', 'bvDel', 'bvUp', 'bvCollect', 'bvTrain'].forEach((i) => hide(i, true)); hide('bvRotB', held.type !== 'wall');
    } else if (it) {
      const B = cfg.BUILDINGS[it.type], L = it.lv > 0 ? cfg.levelOf(it.type, it.lv) : null;
      { const ic = bIco(it.type), tx = ' ' + tr('bd_' + it.type) + ' · Lv ' + Math.max(1, it.lv); if (ic.charAt(0) === '<') $('bvSelName').innerHTML = ic + tx; else $('bvSelName').textContent = ic + tx; }
      if (it.up) info = '⏳ ' + tr(it.lv === 0 ? 'bv_building' : 'bv_upgrading', { l: it.up.to }) + ' ' + fmtT(it.up.at - now());
      else if (L && L.rate) info = RICON[B.res] + ' ' + Math.floor(it.buf) + '/' + L.buf + ' · +' + L.rate + '/' + tr('bv_hour');
      else if (L && B.kind === 'def') { const nx = it.lv < cfg.maxLevel(it.type) ? cfg.levelOf(it.type, it.lv + 1) : null, f = (v) => String(Math.round(v * 10) / 10); info = it.type === 'trap' ? tr('bv_spec_trap', { a: f(L.area), d: L.dmg, s: f(L.stun), n: nx ? ' → ' + f(nx.area) : '' }) : tr(L.splash ? 'bv_spec_fire' : 'bv_spec_def', { r: f(L.range), n: nx ? ' → ' + f(nx.range) : '', d: L.dps, h: L.hp, a: f(L.splash || 0) }); }
      else info = it.type === 'hall' ? tr('bv_cap', { n: cap }) : '';
      hide('bvTrain', !(it.type === 'camp' && it.lv > 0)); hide('bvPad', false); hide('bvModes', true); hide('bvFill', true); padLabels(false, null); hide('bvOk', true); hide('bvCancel', true); hide('bvMove', false); hide('bvDel', it.type === 'hall' || !!S.draft); hide('bvRotB', it.type !== 'wall');
      const next = it.lv > 0 && !it.up && it.lv < cfg.maxLevel(it.type) ? cfg.levelOf(it.type, it.lv + 1) : null;
      hide('bvUp', !!S.draft || (!next && !(it.lv > 0 && !it.up && it.lv >= cfg.maxLevel(it.type))));
      if (next) { $('bvUp').textContent = '⬆ ' + tr('bv_up') + ' ' + costStr(next.cost) + (next.time ? ' ⏱' + fmtT(next.time * 1000) : ''); $('bvUp').classList.toggle('poor', !cfg.canAfford(b.res, next.cost) || next.need > hLv); }
      else if (it.lv > 0 && !it.up) { $('bvUp').textContent = '★ ' + tr('bv_max'); $('bvUp').classList.add('poor'); }
      hide('bvCollect', !!S.draft || !(L && L.rate && it.buf >= 1)); if (S.draft) hide('bvTrain', true); if (L && L.rate) $('bvCollect').textContent = '🧺 ' + tr('bv_collect', { n: Math.floor(it.buf) });
    }
    $('bvInfo').textContent = info;
    $('bvHint').textContent = performance.now() < S.msgT ? S.msg : tr(qk ? 'bv_quick_hint' : 'bv_hint');
    if (performance.now() < S.msgT && (held || it)) $('bvInfo').textContent = S.msg;
    $('bvStat').textContent = tr('bv_st_' + S.status); $('bvStat').className = 'st_' + S.status;
  }
  function padLabels(add, gi) {                                       // susunan + : tiap tombol bergerak ke sumbu grid yang paling dekat arahnya di layar (kamera isometrik)
    const a = Math.PI / 4 + qrot() * Math.PI / 2, AR = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
    const ax = [[1, 0], [0, 1], [-1, 0], [0, -1]].map((v) => ({ v, sx: v[0] * Math.sin(a) - v[1] * Math.cos(a), sy: -v[0] * Math.cos(a) - v[1] * Math.sin(a) }));
    const slot = ['bvDR', 'bvDT', 'bvDL', 'bvDB'], pos = {};                               // 4 sumbu terpisah 90 derajat -> tiap sumbu ke posisi + terdekat (selisih kecil dibuat konsisten)
    ax.forEach((q) => { pos[slot[((Math.round((Math.atan2(q.sy, q.sx) - 0.01) / (Math.PI / 2)) % 4) + 4) % 4]] = q; });
    Object.keys(pos).forEach((id) => { const q = pos[id], bt = $(id), k = ((Math.round(Math.atan2(q.sy, q.sx) / (Math.PI / 4)) % 8) + 8) % 8; bt._v = q.v; bt.textContent = AR[k]; bt.classList.toggle('on', add && S.ext.n > 1 && S.ext.dx === q.v[0] && S.ext.dy === q.v[1]); });
    $('bvCnt').textContent = add ? '×' + (gi ? gi.n : 1) : '✥'; $('bvModeAdd').classList.toggle('on', S.padMode === 'add'); $('bvModeMove').classList.toggle('on', S.padMode === 'move');
  }
  function slow() {
    if (!S.on || !S.b) return;
    const a0 = logic.armyCount(S.b); if (logic.tick(S.b, now())) rebuild(); const a1 = logic.armyCount(S.b); if (a1 > a0) say('bv_troop_done', { n: a1 - a0 });
    markers(); ui();
  }

  // ---------- muat ----------
  async function load() {
    S.status = 'loading'; S.b = null;
    let j = null;
    try { const r = await fetch('/api/base?did=' + devId(), { cache: 'no-store' }); j = await r.json(); } catch (e) { j = null; }
    if (j && j.ok && j.base) { S.online = true; S.off = j.now - Date.now(); S.b = j.base; S.status = 'saved'; keep(); }
    else {
      S.online = false; S.status = 'offline'; let l = null; try { l = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { l = null; }
      S.off = 0; S.b = l && l.b ? logic.normalize(l.b, Date.now()) : logic.newBase(Date.now());
    }
    logic.tick(S.b, now()); S.sel = -1; S.held = null; clearGhost(); S.q = []; S.rdy = null; rebuild(); if (S.nReady) say('bv_ready_n', { n: S.nReady }); attackedToast(); try { if (!localStorage.getItem('vosil_bv_guide') && S.b.items.length <= 2) openGuide(true); } catch (e) { /* abaikan */ } ui();
  }
  let wired = false;
  function wire() {
    if (wired) return; wired = true; const st = $('bvStage');
    S.quick = (() => { try { return localStorage.getItem('vosil_bv_quick') === '1'; } catch (x) { return false; } })();
    const V = S.vw, P = S.ptrs, gest = () => { const p = [...P.values()]; return { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) }; };
    const zoomBy = (f) => { V.tz = Math.max(0.6, Math.min(2.6, V.tz * f)); };
    const panBy = (dx, dy) => { const a = Math.PI / 4 + S.rot * Math.PI / 2 + V.tyaw, hx = -Math.cos(a), hz = -Math.sin(a), upp = (25 * (cfg.GRID.w / 20) / V.tz) / Math.max(100, S.h || 300), pl = 16 * (cfg.GRID.w / 20); const rx = -hz, rz = hx; V.tpx = Math.max(-pl, Math.min(pl, V.tpx - rx * dx * upp + hx * dy * upp / 0.64)); V.tpz = Math.max(-pl, Math.min(pl, V.tpz - rz * dx * upp + hz * dy * upp / 0.64)); };
    S.camReset = () => { V.tz = 1; V.tyaw = 0; V.tpx = 0; V.tpz = 0; S.rot = 0; };
    st.addEventListener('pointerdown', (e) => { P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) { S.g = gest(); S.tapDown = null; S.drag = null; S.panning = null; } });
    st.addEventListener('pointermove', (e) => {
      const q = P.get(e.pointerId); if (!q) return; const ox = q.x, oy = q.y; q.x = e.clientX; q.y = e.clientY;
      if (P.size >= 2 && S.g) { const g = gest(); zoomBy(g.d / S.g.d); let da = g.a - S.g.a; da = Math.atan2(Math.sin(da), Math.cos(da)); V.tyaw = Math.max(-Math.PI, Math.min(Math.PI, V.tyaw - da)); S.g = g; return; }
      if (P.size === 1 && S.tapDown && !S.drag) { if (!S.panning && Math.hypot(e.clientX - S.tapDown.x, e.clientY - S.tapDown.y) > 12) S.panning = true; if (S.panning) panBy(e.clientX - ox, e.clientY - oy); }
    });
    ['pointerup', 'pointercancel'].forEach((n) => st.addEventListener(n, (e) => { P.delete(e.pointerId); S.g = null; S.panning = null; if (P.size) S.tapDown = null; }));
    st.addEventListener('wheel', (e) => { try { e.preventDefault(); } catch (x) { /* abaikan */ } zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    st.addEventListener('pointerdown', (e) => {
      if (P.size > 1) return;
      if (!S.bt && S.quick && S.held && S.held.idx < 0) { const c = cellAt(e); if (c) { S.drag = { last: c }; S.tapDown = null; try { st.setPointerCapture(e.pointerId); } catch (x) { /* abaikan */ } qPlace(c, null, false); return; } }
      S.tapDown = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    st.addEventListener('pointermove', (e) => {
      if (!S.drag) return; if (!S.held || S.held.idx >= 0) { S.drag = null; return; }
      const c = cellAt(e); if (!c || (c.x === S.drag.last.x && c.y === S.drag.last.y)) return;
      const a = S.drag.last, n = Math.max(Math.abs(c.x - a.x), Math.abs(c.y - a.y));
      for (let i = 1; i <= n && S.held; i++) { const q = { x: Math.round(a.x + (c.x - a.x) * i / n), y: Math.round(a.y + (c.y - a.y) * i / n) }, p = S.drag.last; if (q.x === p.x && q.y === p.y) continue; qPlace(q, { dx: q.x - p.x, dy: q.y - p.y }, true); if (!S.drag) break; S.drag.last = q; }
    });
    ['pointerup', 'pointercancel'].forEach((n) => st.addEventListener(n, () => { S.drag = null; }));
    st.addEventListener('pointerup', (e) => { const d = S.tapDown; S.tapDown = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12 && performance.now() - d.t < 600) tap(e); });
    [['bvTupBtn', () => openTup(true)], ['bvPetBtn', () => openPet(true)], ['bvPetX', () => { S.petOpen = false; S.armyOpen = true; ui(); }], ['bvTupX', () => { S.tupOpen = false; S.armyOpen = true; ui(); }], ['bvDT', () => padPress(...$('bvDT')._v)], ['bvDR', () => padPress(...$('bvDR')._v)], ['bvDB', () => padPress(...$('bvDB')._v)], ['bvDL', () => padPress(...$('bvDL')._v)], ['bvModeAdd', () => setPadMode('add')], ['bvModeMove', () => setPadMode('move')], ['bvFill', fillLine], ['bvOk', confirm], ['bvCancel', cancel], ['bvMove', move], ['bvDel', del], ['bvRot', rotate], ['bvView', () => S.camReset()], ['bvRotB', rotItem], ['bvUp', upgrade], ['bvCollect', collect], ['bvAll', collectAll], ['bvQuick', toggleQuick], ['bvArmyChip', () => { S.warOpen = false; S.armyOpen = false; openTroops(!S.trOpen); }], ['bvWarBtn', () => openWar(!S.warOpen)], ['bvAdvBtn', () => openPg('adv')], ['bvProfBtn', () => openProf(null)], ['bvDone', () => { S.held = null; clearGhost(); resetExt(); S.sel = -1; S.drag = null; placeSel(); ui(); }], ['bvDraftSave', saveDraft], ['bvDraftClr', draftClear], ['bvDraftX', () => { leaveDraft(); }], ['bvHistBtn', () => openPg('hist')], ['bvPts', () => claimPts()], ['bvTopBtn', () => openPg('top')], ['bvPgX', () => openPg(false)], ['bvClanBtn', () => openClan(!S.clOpen)], ['bvVisitBtn', () => openPlayers(true)], ['bvPlayersX', () => openPlayers(false)], ['bvClanX', () => openClan(false)], ['bvGuideBtn', () => openGuide(!S.guideOpen)], ['bvGuideX', () => openGuide(false)], ['bvScoutBtn', scout], ['bvPvpGo', () => prepBattle('player')], ['bvWarX', () => openWar(false)], ['bvPrepGo', prepGo], ['bvPrepReset', () => { if (S.bt && S.bt.prep) { S.bt.pts = []; prepFlags(); prepUi(); } }], ['bvPrepX', () => exitBattle()], ['bvBtDone', () => exitBattle()], ['bvArmyX', () => openArmy(false)], ['bvPickBtn', () => { S.warOpen = false; S.armyOpen = false; openTroops(!S.trOpen); }], ['pkX', () => openTroops(false)], ['pkDone', () => openTroops(false)], ['pkAll', () => { S.use = null; renderPick(); }], ['pkClear', () => { S.use = {}; renderPick(); }], ['pkTrain', () => { openTroops(false); openArmy(true); }], ['bvTrain', () => openArmy(true)]].forEach(([id, fn]) => $(id).addEventListener('click', fn));
  }
  async function open() {
    try { await init(); } catch (e) { try { $('bvHint').textContent = tr('bv_noload'); } catch (x) { /* abaikan */ } return; }
    try { window.VosilProfile && window.VosilProfile.beat(); } catch (e) { /* abaikan */ } S.on = true; setTimeout(linkWallet, 1500); bgm('base'); wire(); S.camReset(); ensure3d(); await load(); clearInterval(S.tm); S.tm = setInterval(slow, 500); if (!S.raf) S.raf = requestAnimationFrame(frame);
  }
  // tombol Kembali HP: tutup halaman/panel yang terbuka dulu; di basis tanpa panel = kembali ke menu (bukan keluar dari game)
  (window.VosilBack = window.VosilBack || { handlers: [] }).handlers.push(() => {
    if (!S.on) return false;
    if (S.bt) { if (S.bt.prep) { exitBattle(true); return true; } return true; }          // saat perang berjalan, usapan tidak melakukan apa pun
    if (S.guideOpen) { openGuide(false); return true; }
    if (S.tupOpen) { S.tupOpen = false; S.armyOpen = true; ui(); return true; }
    if (S.petOpen) { S.petOpen = false; S.armyOpen = true; ui(); return true; }
    if (S.trOpen || S.warOpen || S.armyOpen || S.clOpen || S.plOpen || S.pgOpen) { S.trOpen = S.warOpen = S.armyOpen = S.clOpen = S.plOpen = S.pgOpen = false; ui(); return true; }
    if (S.held) { cancel(); return true; }
    const bk = $('bpBack'); if (bk && bk.click) { bk.click(); return true; } return false;
  });
  ['pkList', 'pkInfo', 'bvWar', 'bvArmy', 'bvClan', 'bvPlayers', 'bvPg'].forEach((id) => { try { dragScroll($(id)); } catch (e) { /* abaikan */ } });
  function close() { try { openGuide(false); exitBattle(false); } catch (e) { /* abaikan */ } S.on = false; bgm('off'); clearInterval(S.tm); clearInterval(S.clTm); S.clOpen = false; S.plOpen = S.pgOpen = false; if (S.held) cancel(); if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } }
  // jumlah produsen siap panen (untuk lencana di kartu mode); tidak perlu membuka 3D
  async function peek() {
    const el = document.getElementById('msBaseBadge'); if (!el) return 0;
    try {
      await init(); const r = await fetch('/api/base?did=' + devId(), { cache: 'no-store' }), j = await r.json(); if (!j || !j.ok) throw 0;
      const b = j.base; logic.tick(b, j.now); const n = b.items.filter((i) => logic.isReady(i)).length;
      el.textContent = n ? tr('bv_badge_n', { n }) : ''; el.hidden = !n; return n;
    } catch (e) { return 0; }
  }
  // Jembatan Survival -> Basis: kirim ringkasan run; server yang menghitung. Mengembalikan {got,lost,capped} atau null.
  async function bridge(run, rk) {
    try {
      const r = await fetch('/api/base/bridge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ did: devId(), rk: 'r' + rk, run }) });
      const j = await r.json(); return j && j.ok ? j : null;
    } catch (e) { return null; }
  }
  return { open, close, peek, bridge, _S: S, _vUpdate: (v, dt) => vUpdate(v, dt), _tUpdate: (dt) => troopsUpdate(dt), _btUpdate: (dt) => btUpdate(dt), _placeSel: () => placeSel(), _prep: (id) => prepBattle(id), _ui: () => ui(), _setGhost: (x, y) => setGhost(x, y), _enterDraft: (k) => enterDraft(k), _saveDraft: () => saveDraft(), _draftClear: () => draftClear(), _openProf: (tk) => openProf(tk) };
})();
