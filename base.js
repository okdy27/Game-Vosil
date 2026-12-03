/* base.js - Vosil Base (Fase 1): basis pribadi di grid isometrik. Tata letak disimpan ke server (ID perangkat anonim) + cadangan di perangkat.
 * Aturan (ukuran, batas jumlah, tabrakan) dibaca dari server/base-config.js & server/base-logic.js - sama persis dengan yang dipakai server untuk validasi. */
const BaseView = (() => {
  'use strict';
  const V = (() => { try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch (e) { return ''; } })();
  const $ = (id) => document.getElementById(id);
  const tr = (k, p) => { try { return L.t(k, p); } catch (e) { return k; } };
  const ICON = { hall: '🛖', meat: '🍖', wood: '🪵', stone: '🪨', store: '📦', tower: '🏹', wall: '🚧', camp: '⛺', trap: '🕳️' };
  const ORDER = ['meat', 'wood', 'stone', 'store', 'tower', 'wall', 'camp', 'trap'];
  const LS = 'vosil_base_v1';
  const devId = () => { let a = ''; try { a = localStorage.getItem('vosil_did') || ''; } catch (e) { /* abaikan */ } if (!/^[a-f0-9]{24}$/.test(a)) { a = ''; for (let i = 0; i < 24; i++) a += Math.floor(Math.random() * 16).toString(16); try { localStorage.setItem('vosil_did', a); } catch (e) { /* abaikan */ } } return a; };

  let cfg = null, logic = null, loading = null;
  const S = { on: false, items: [], held: null, ghost: null, sel: -1, rot: 0, saveT: 0, status: 'loading', r: null, cv: null, scene: null, cam: null, world: null, ghostG: null, selG: null, models: [], raf: 0, w: 0, h: 0, fail: false, tapDown: null, T: null };

  function init() {
    if (loading) return loading;
    loading = Promise.all([import('./server/base-config.js?v=' + V), import('./server/base-logic.js?v=' + V)]).then(([c, l]) => { cfg = c; logic = l; });
    loading.catch(() => { loading = null; });
    return loading;
  }

  // ---------- model sederhana tiap bangunan (balok / silinder / kerucut berwarna) ----------
  const mat = (c) => new S.T.MeshLambertMaterial({ color: c });
  function part(g, geo, c, x, y, z, ry) { const m = new S.T.Mesh(geo, mat(c)); m.position.set(x, y, z); if (ry) m.rotation.y = ry; g.add(m); return m; }
  function model(type) {
    const T = S.T, g = new T.Group(), B = (w, h, d) => new T.BoxGeometry(w, h, d), C = (r1, r2, h, n) => new T.CylinderGeometry(r1, r2, h, n || 10), K = (r, h, n) => new T.ConeGeometry(r, h, n || 10);
    const s = cfg.BUILDINGS[type].size, o = s / 2;
    if (type === 'hall') { part(g, C(1.7, 1.9, 1.5, 12), 0x8d6e63, 0, 0.75, 0); part(g, K(2.3, 1.9, 12), 0xc9a24b, 0, 2.45, 0); part(g, B(0.7, 1.0, 0.1), 0x3e2723, 0, 0.5, 1.75); part(g, C(0.05, 0.05, 1.2, 5), 0x5d4037, 0, 3.7, 0); part(g, B(0.6, 0.35, 0.05), 0xe53935, 0.3, 3.95, 0); }
    else if (type === 'meat') { part(g, B(1.7, 0.5, 1.7), 0x8d6e63, 0, 0.25, 0); part(g, K(1.2, 0.9, 4), 0xa1887f, 0, 0.95, 0, Math.PI / 4); part(g, new T.SphereGeometry(0.34, 8, 6), 0xd84315, 0.45, 0.65, 0.55); part(g, new T.SphereGeometry(0.28, 8, 6), 0xef5350, -0.5, 0.6, 0.6); }
    else if (type === 'wood') { for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) { const l = part(g, C(0.22, 0.22, 1.6, 8), 0x795548, (j - i / 2) * 0.46, 0.25 + (2 - i) * 0.42, 0.2); l.rotation.z = Math.PI / 2; } part(g, B(0.1, 1.3, 0.1), 0x4e342e, -0.8, 0.65, -0.55); part(g, B(0.55, 0.12, 0.12), 0x90a4ae, -0.62, 1.22, -0.55); }
    else if (type === 'stone') { part(g, K(0.9, 1.2, 6), 0x90a4ae, -0.3, 0.6, 0); part(g, K(0.7, 0.9, 6), 0x78909c, 0.5, 0.45, 0.3); part(g, new T.DodecahedronGeometry(0.5), 0xb0bec5, 0.1, 0.35, -0.55); }
    else if (type === 'store') { part(g, B(2.3, 1.1, 2.3), 0xa1887f, 0, 0.55, 0); part(g, B(2.6, 0.2, 2.6), 0x6d4c41, 0, 1.2, 0); part(g, B(0.7, 0.8, 0.08), 0x4e342e, 0, 0.4, 1.17); }
    else if (type === 'tower') { part(g, C(0.55, 0.8, 2.4, 8), 0x8d6e63, 0, 1.2, 0); part(g, C(0.95, 0.95, 0.3, 8), 0x6d4c41, 0, 2.55, 0); part(g, K(0.95, 0.9, 8), 0xc9a24b, 0, 3.2, 0); }
    else if (type === 'wall') { for (let i = -1; i <= 1; i++) { const p = part(g, K(0.14, 0.9, 5), 0x795548, i * 0.3, 0.45, 0); p.scale.set(1, 1, 1); } }
    else if (type === 'camp') { part(g, K(1.5, 1.8, 8), 0xd7ccc8, 0, 0.9, 0); part(g, B(0.6, 0.9, 0.05), 0x5d4037, 0, 0.45, 1.05); part(g, C(0.05, 0.05, 0.8, 5), 0x4e342e, 0, 2.1, 0); }
    else if (type === 'trap') { for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) part(g, K(0.07, 0.35, 4), 0xcfd8dc, i * 0.18, 0.18, j * 0.18); part(g, B(0.8, 0.06, 0.8), 0x4e342e, 0, 0.03, 0); }
    g.position.set(o, 0, o);
    const w = new T.Group(); w.add(g); return w;
  }

  // ---------- adegan ----------
  function ensure3d() {
    if (S.r) return true; if (S.fail) return false;
    try {
      const T = S.T = THREE, st = $('bvStage');
      S.cv = document.createElement('canvas'); S.cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none'; st.appendChild(S.cv);
      S.r = new T.WebGLRenderer({ canvas: S.cv, antialias: true }); S.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); S.r.setClearColor(0x16301f);
      S.scene = new T.Scene(); S.cam = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
      S.scene.add(new T.AmbientLight(0xffffff, 0.68)); const dl = new T.DirectionalLight(0xfff2d0, 0.75); dl.position.set(-8, 20, 6); S.scene.add(dl);
      const W = cfg.GRID.w, H = cfg.GRID.h;
      const cvs = document.createElement('canvas'); cvs.width = cvs.height = 512; const g = cvs.getContext('2d');
      for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) { g.fillStyle = (i + j) % 2 ? '#6fae5a' : '#79ba63'; g.fillRect(i * 512 / W, j * 512 / H, 512 / W, 512 / H); }
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1; for (let i = 0; i <= W; i++) { g.beginPath(); g.moveTo(i * 512 / W, 0); g.lineTo(i * 512 / W, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * 512 / H); g.lineTo(512, i * 512 / H); g.stroke(); }
      const tex = new T.CanvasTexture(cvs), ground = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ map: tex })); ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, H / 2); S.scene.add(ground);
      const edge = new T.Mesh(new T.PlaneGeometry(W + 12, H + 12), new T.MeshLambertMaterial({ color: 0x3f6b3a })); edge.rotation.x = -Math.PI / 2; edge.position.set(W / 2, -0.05, H / 2); S.scene.add(edge);
      S.world = new T.Group(); S.scene.add(S.world);
      S.selG = new T.Mesh(new T.BoxGeometry(1, 0.12, 1), new T.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.55, depthWrite: false })); S.selG.visible = false; S.scene.add(S.selG);
      return true;
    } catch (e) { S.fail = true; S.r = null; try { $('bvHint').textContent = tr('bv_no3d'); } catch (x) { /* abaikan */ } return false; }
  }
  function disposeGroup(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  function rebuild() {
    if (!S.world) return;
    while (S.world.children.length) { const c = S.world.children[0]; S.world.remove(c); disposeGroup(c); }
    S.items.forEach((it) => { const m = model(it.type); m.position.set(it.x, 0, it.y); S.world.add(m); });
    placeSel();
  }
  function placeSel() {
    if (!S.selG) return;
    const it = S.items[S.sel]; if (!it || S.held) { S.selG.visible = false; return; }
    const s = cfg.BUILDINGS[it.type].size + 0.3; S.selG.scale.set(s, 1, s); S.selG.position.set(it.x + cfg.BUILDINGS[it.type].size / 2, 0.08, it.y + cfg.BUILDINGS[it.type].size / 2); S.selG.visible = true;
  }
  function clearGhost() { if (S.ghostG) { S.scene.remove(S.ghostG); disposeGroup(S.ghostG); S.ghostG = null; } S.ghost = null; }
  function setGhost(x, y) {
    const type = S.held.type, why = logic.whyNot(S.items, type, x, y, 1, S.held.idx);
    if (!S.ghostG || S.ghostG.userData.type !== type) {
      clearGhost(); const g = new S.T.Group(), m = model(type); m.traverse((o) => { if (o.material) { o.material.transparent = true; o.material.opacity = 0.7; } }); g.add(m);
      const sz = cfg.BUILDINGS[type].size, pl = new S.T.Mesh(new S.T.BoxGeometry(sz, 0.1, sz), new S.T.MeshBasicMaterial({ color: 0x66bb6a, transparent: true, opacity: 0.6, depthWrite: false })); pl.position.set(sz / 2, 0.06, sz / 2); g.add(pl); g.userData = { type, plate: pl }; S.scene.add(g); S.ghostG = g;
    }
    S.ghostG.position.set(x, 0, y); S.ghostG.userData.plate.material.color.setHex(why ? 0xe53935 : 0x66bb6a);
    S.ghost = { x, y, ok: !why, why }; ui();
  }

  // ---------- kamera & gambar ----------
  function frame() {
    S.raf = 0; if (!S.on) return;
    if (ensure3d()) {
      const st = $('bvStage'), r = st.getBoundingClientRect(), w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height));
      if (w !== S.w || h !== S.h) { S.w = w; S.h = h; S.r.setSize(w, h, false); }
      const asp = w / h, HH = 12.5, cx = cfg.GRID.w / 2, cz = cfg.GRID.h / 2, a = Math.PI / 4 + S.rot * Math.PI / 2;
      S.cam.left = -HH * asp; S.cam.right = HH * asp; S.cam.top = HH; S.cam.bottom = -HH; S.cam.updateProjectionMatrix();
      S.cam.position.set(cx + Math.cos(a) * 34, 28, cz + Math.sin(a) * 34); S.cam.lookAt(cx, 0.5, cz);
      try { S.r.render(S.scene, S.cam); } catch (e) { S.fail = true; }
    }
    S.raf = requestAnimationFrame(frame);
  }
  function cellAt(ev) {
    const r = S.cv.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * 2 - 1, y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    const T = S.T, rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2(x, y), S.cam);
    const p = new T.Vector3(); if (!rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) return null;
    const cx = Math.floor(p.x), cy = Math.floor(p.z); return cx < 0 || cy < 0 || cx >= cfg.GRID.w || cy >= cfg.GRID.h ? null : { x: cx, y: cy };
  }
  const itemAt = (cx, cy) => S.items.findIndex((it) => { const s = cfg.BUILDINGS[it.type].size; return cx >= it.x && cx < it.x + s && cy >= it.y && cy < it.y + s; });

  // ---------- sentuhan ----------
  function tap(ev) {
    if (!S.cv) return; const c = cellAt(ev); if (!c) return;
    if (S.held) {
      const s = cfg.BUILDINGS[S.held.type].size, x = Math.max(0, Math.min(cfg.GRID.w - s, c.x - Math.floor(s / 2))), y = Math.max(0, Math.min(cfg.GRID.h - s, c.y - Math.floor(s / 2)));
      if (S.ghost && S.ghost.ok && S.ghost.x === x && S.ghost.y === y) confirm(); else setGhost(x, y);
    } else { const i = itemAt(c.x, c.y); S.sel = i; placeSel(); ui(); }
  }
  function confirm() {
    if (!S.held || !S.ghost || !S.ghost.ok) return;
    const g = S.ghost, h = S.held;
    if (h.idx >= 0) { S.items[h.idx].x = g.x; S.items[h.idx].y = g.y; S.sel = h.idx; S.held = null; }
    else { S.items.push({ type: h.type, lv: 1, x: g.x, y: g.y }); S.sel = -1; if (logic.whyNot(S.items, h.type, 0, 0, 1) === 'limit') S.held = null; }
    clearGhost(); rebuild(); save(); ui();
  }
  function cancel() { S.held = null; clearGhost(); placeSel(); ui(); }
  function arm(type) { if (S.held && S.held.type === type && S.held.idx < 0) { cancel(); return; } clearGhost(); S.sel = -1; S.held = { type, idx: -1 }; placeSel(); ui(); }
  function move() { const it = S.items[S.sel]; if (!it) return; clearGhost(); S.held = { type: it.type, idx: S.sel }; placeSel(); setGhost(it.x, it.y); }
  function del() { const it = S.items[S.sel]; if (!it || it.type === 'hall') return; S.items.splice(S.sel, 1); S.sel = -1; rebuild(); save(); ui(); }
  function rotate() { S.rot = (S.rot + 1) % 4; }

  // ---------- panel ----------
  function ui() {
    const bar = $('bvBar'); if (!bar) return;
    if (!bar.firstChild) {
      ORDER.forEach((t) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'bvB'; b.dataset.t = t; b.innerHTML = '<i>' + ICON[t] + '</i><span class="n"></span><em></em>'; b.addEventListener('click', () => { if (!b.classList.contains('lock')) arm(t); }); bar.appendChild(b); });
    }
    [...bar.children].forEach((b) => {
      const t = b.dataset.t, lim = cfg.limitFor(t, 1), n = S.items.filter((i) => i.type === t).length;
      b.querySelector('.n').textContent = tr('bd_' + t); b.querySelector('em').textContent = lim ? n + '/' + lim : '🔒';
      b.classList.toggle('lock', !lim); b.classList.toggle('full', !!lim && n >= lim); b.classList.toggle('on', !!S.held && S.held.type === t && S.held.idx < 0);
    });
    const sel = $('bvSel'), it = S.items[S.sel], held = S.held;
    sel.classList.toggle('hidden', !held && !it);
    if (held) {
      const gi = S.ghost; $('bvSelName').textContent = ICON[held.type] + ' ' + tr('bd_' + held.type) + (gi && !gi.ok ? ' · ' + tr('bv_why_' + gi.why) : '');
      $('bvOk').classList.remove('hidden'); $('bvOk').disabled = !(gi && gi.ok); $('bvCancel').classList.remove('hidden'); $('bvMove').classList.add('hidden'); $('bvDel').classList.add('hidden');
    } else if (it) {
      $('bvSelName').textContent = ICON[it.type] + ' ' + tr('bd_' + it.type) + ' · Lv ' + it.lv;
      $('bvOk').classList.add('hidden'); $('bvCancel').classList.add('hidden'); $('bvMove').classList.remove('hidden'); $('bvDel').classList.toggle('hidden', it.type === 'hall');
    }
    $('bvHint').textContent = held ? tr(S.ghost ? 'bv_hint_ghost' : 'bv_hint_place') : tr('bv_hint');
    $('bvStat').textContent = tr('bv_st_' + S.status);
    $('bvStat').className = 'st_' + S.status;
  }

  // ---------- simpan / muat ----------
  const payload = () => ({ did: devId(), items: S.items.map((i) => ({ type: i.type, x: i.x, y: i.y })) });
  function local(write) { try { if (write) localStorage.setItem(LS, JSON.stringify(write)); else return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } return null; }
  function save() { local({ items: S.items }); S.status = 'saving'; clearTimeout(S.saveT); S.saveT = setTimeout(push, 800); ui(); }
  async function push() {
    try {
      const r = await fetch('/api/base/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload()) }), j = await r.json();
      if (j && j.ok) S.status = 'saved'; else if (r.status === 429) { S.saveT = setTimeout(push, 1000); return; } else S.status = 'offline';
    } catch (e) { S.status = 'offline'; }
    ui();
  }
  async function load() {
    S.status = 'loading'; ui();
    let base = null, ok = false;
    try { const r = await fetch('/api/base?did=' + devId(), { cache: 'no-store' }), j = await r.json(); if (j && j.ok) { ok = true; base = j.base; } } catch (e) { /* offline: pakai cadangan */ }
    if (!base) { const l = local(); if (l && l.items) { const v = logic.validate(l); if (v.ok) base = v.base; } }
    if (!base) base = logic.defaultBase();
    S.items = base.items.map((i) => ({ type: i.type, lv: i.lv || 1, x: i.x, y: i.y })); S.sel = -1; S.held = null; clearGhost();
    S.status = ok ? 'saved' : 'offline'; rebuild(); ui();
  }

  let wired = false;
  function wire() {
    if (wired) return; wired = true; const st = $('bvStage');
    st.addEventListener('pointerdown', (e) => { S.tapDown = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    st.addEventListener('pointerup', (e) => { const d = S.tapDown; S.tapDown = null; if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12 && performance.now() - d.t < 600) tap(e); });
    $('bvOk').addEventListener('click', confirm); $('bvCancel').addEventListener('click', cancel); $('bvMove').addEventListener('click', move); $('bvDel').addEventListener('click', del); $('bvRot').addEventListener('click', rotate);
  }
  async function open() {
    try { await init(); } catch (e) { try { $('bvHint').textContent = tr('bv_no3d'); } catch (x) { /* abaikan */ } return; }
    S.on = true; wire(); ensure3d(); load(); if (!S.raf) S.raf = requestAnimationFrame(frame);
  }
  function close() { S.on = false; cancel && S.held && cancel(); clearTimeout(S.saveT); if (S.status === 'saving') push(); if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } }
  return { open, close, _S: S };
})();
