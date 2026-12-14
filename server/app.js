// app.js - logika server Vosil Game (Cloudflare Worker + D1). Tidak bergantung pada pustaka blockchain:
// semua hal on-chain lewat `chain` (chain.js) sehingga logika ini bisa diuji tanpa jaringan.
// Aturan mengikuti dokumen "Game Vosil - Spesifikasi Anggaran dan Penukaran".

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (address TEXT PRIMARY KEY, created_at INTEGER NOT NULL, points INTEGER NOT NULL DEFAULT 0, total_credited INTEGER NOT NULL DEFAULT 0, last_beat INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, address TEXT NOT NULL, message TEXT NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS beats (address TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (address, day))`,
  `CREATE TABLE IF NOT EXISTS credits (req_id TEXT PRIMARY KEY, address TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS credits_addr_day ON credits (address, day)`,
  `CREATE TABLE IF NOT EXISTS base_links (did TEXT PRIMARY KEY, address TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS base_weeks (w INTEGER PRIMARY KEY, at INTEGER NOT NULL, res TEXT NOT NULL DEFAULT '[]')`,
  `CREATE TABLE IF NOT EXISTS redemptions (id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT NOT NULL, points INTEGER NOT NULL, vos INTEGER NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, created_day TEXT NOT NULL, review_after INTEGER NOT NULL, processed_at INTEGER, processed_day TEXT, tx_hash TEXT, note TEXT)`,
  `CREATE INDEX IF NOT EXISTS red_status ON redemptions (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS red_addr ON redemptions (address, created_at)`,
  `CREATE TABLE IF NOT EXISTS ips (day TEXT NOT NULL, ip_hash TEXT NOT NULL, address TEXT NOT NULL, PRIMARY KEY (day, ip_hash, address))`,
  `CREATE TABLE IF NOT EXISTS devices (device_hash TEXT NOT NULL, address TEXT NOT NULL, PRIMARY KEY (device_hash, address))`,
  `CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, status TEXT NOT NULL, address TEXT, token TEXT, expires INTEGER NOT NULL, ip_hash TEXT)`,
  `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT)`,
  `CREATE TABLE IF NOT EXISTS paylinks (code TEXT PRIMARY KEY, address TEXT NOT NULL, tx TEXT, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS revives (tx TEXT PRIMARY KEY, address TEXT NOT NULL, amount TEXT NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS players (did TEXT PRIMARY KEY, name TEXT NOT NULL, pts INTEGER NOT NULL DEFAULT 0, best_days INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, runs INTEGER NOT NULL DEFAULT 0, wallet INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS players_pts ON players (pts DESC)`,
  `CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS presence_ts ON presence (ts)`,
  `CREATE TABLE IF NOT EXISTS bridge_runs (did TEXT NOT NULL, rk TEXT NOT NULL, day TEXT NOT NULL, meat INTEGER NOT NULL DEFAULT 0, wood INTEGER NOT NULL DEFAULT 0, stone INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (did, rk))`,
  `CREATE INDEX IF NOT EXISTS bridge_day ON bridge_runs (did, day)`,
  `CREATE TABLE IF NOT EXISTS scouts (did TEXT PRIMARY KEY, target TEXT NOT NULL, tk TEXT NOT NULL, exp INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS bases (did TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS profiles (did TEXT PRIMARY KEY, bio TEXT NOT NULL DEFAULT '', photo TEXT, ver INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS clans (id TEXT PRIMARY KEY, name TEXT NOT NULL, lname TEXT NOT NULL UNIQUE, code TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, log TEXT NOT NULL DEFAULT '[]')`,
  `CREATE TABLE IF NOT EXISTS clan_members (did TEXT PRIMARY KEY, clan_id TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, joined INTEGER NOT NULL, last_ask INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS clan_m_c ON clan_members (clan_id)`,
  `CREATE TABLE IF NOT EXISTS clan_reqs (did TEXT PRIMARY KEY, clan_id TEXT NOT NULL, type TEXT NOT NULL, filled INTEGER NOT NULL DEFAULT 0, donors TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS clan_cd (did TEXT PRIMARY KEY, ts INTEGER NOT NULL)`,
];

import { signTicket } from './ticket.js';
import { normalize as normalizeBase, tick as tickBase, apply as applyBase, deposit as depositBase, hallLv as hallLvBase, armyCount as armyCountBase, armyCap as armyCapBase, armyUsed as armyUsedBase } from '../base-logic.js';
import { TROOPS as TROOPS_B } from '../base-config.js';
import { COUNTED as COUNTED_B } from '../battle.js';
import { BRIDGE, bridgeYield, BASE_PTS } from '../base-config.js';
const BASE_WEEK = (t) => Math.floor((t - BASE_PTS.weekStart) / (7 * 86400e3));

// ---- pengaturan (bisa diubah lewat "vars" di wrangler.jsonc) ----
export function settings(env) {
  const n = (k, d) => { const v = Number(env[k]); return Number.isFinite(v) && env[k] !== '' && env[k] != null ? v : d; };
  return {
    ptPerVos: n('PT_PER_VOS', 1000),
    earnCapDay: n('EARN_CAP_DAY', 1000),            // batas poin yang boleh masuk ke akun per dompet per hari (= 1 VOS)
    earnShare: n('EARN_SHARE', 0.6),               // bagian kuota harian untuk hadiah main (harian 35% + arena 25% dari jatah)
    earnCapMin: n('EARN_CAP_MIN', 200),            // batas harian per dompet paling kecil saat pemain sangat ramai (poin)
    arenaShare: n('ARENA_SHARE', 0.4),             // porsi arena maksimal dari batas harian per dompet
    earnPerMin: n('EARN_PTS_PER_MIN', 30),          // poin yang boleh masuk per menit waktu main yang diamati server
    redeemMin: n('REDEEM_MIN', 5000),               // minimum penukaran (poin)
    redeemMaxDay: n('REDEEM_MAX_DAY', 5000),        // maksimum penukaran per dompet per hari (poin)
    reviewMinH: n('REVIEW_MIN_HOURS', 24),          // jeda tinjauan 24-48 jam
    reviewMaxH: n('REVIEW_MAX_HOURS', 48),
    dailyQuotaVos: n('DAILY_QUOTA_VOS', 335),       // kuota penukaran global per hari = jatah kuartal / 90
    quarterBudgetVos: n('QUARTER_BUDGET_VOS', 30185),
    maxWalletsIp: n('MAX_WALLETS_PER_IP_DAY', 5),
    maxWalletsDevice: n('MAX_WALLETS_PER_DEVICE', 2),
    batch: n('PAYOUT_BATCH', 5),
    dayOffsetH: n('DAY_OFFSET_HOURS', 7),           // batas hari = tengah malam WIB
    payoutEnabled: String(env.PAYOUT_ENABLED || '0') === '1',
    sessionDays: n('SESSION_DAYS', 30),
  };
}

class HttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const J = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const enc = new TextEncoder();
const b64u = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
async function sha(text) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(text))); }
function safeEq(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

export function createApp(deps) {
  const chain = deps.chain;
  const nowFn = deps.now || (() => Date.now());
  let schemaReady = null;
  const ensureSchema = (env) => (schemaReady = schemaReady || env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { schemaReady = null; throw e; }));
  const dayKey = (env, t) => new Date((t ?? nowFn()) + settings(env).dayOffsetH * 3600e3).toISOString().slice(0, 10);

  const first = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).first();
  const all = async (env, sql, ...args) => (await env.DB.prepare(sql).bind(...args).all()).results || [];
  const run = (env, sql, ...args) => env.DB.prepare(sql).bind(...args).run();
  const event = (env, kind, detail) => run(env, 'INSERT INTO events (ts, kind, detail) VALUES (?,?,?)', nowFn(), kind, String(detail || '').slice(0, 300)).catch(() => {});

  async function readBody(req, max = 4000) { try { const t = await req.text(); if (t.length > max) throw 0; return t ? JSON.parse(t) : {}; } catch (e) { throw new HttpError(400, 'bad_request'); } }
  const normAddr = (a) => { if (typeof a !== 'string' || !chain.isAddress(a)) throw new HttpError(400, 'bad_address'); return a.toLowerCase(); };

  async function verifyTurnstile(env, token, ip) {
    if (!env.TURNSTILE_SECRET) return true;                       // belum dikonfigurasi -> dilewati
    if (!token || typeof token !== 'string') return false;
    try {
      const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }); if (ip) body.set('remoteip', ip);
      const r = await (deps.fetch || fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
      const j = await r.json(); return !!j.success;
    } catch (e) { return false; }
  }

  // ---- sesi: token bertanda tangan HMAC (tanpa penyimpanan) ----
  async function makeToken(env, address) {
    if (!env.SESSION_SECRET) throw new HttpError(500, 'server_not_configured');
    const payload = b64u(enc.encode(JSON.stringify({ a: address, e: nowFn() + settings(env).sessionDays * 86400e3 })));
    return payload + '.' + (await hmac(env.SESSION_SECRET, payload));
  }
  async function auth(env, req) {
    const h = req.headers.get('authorization') || '';
    const t = h.startsWith('Bearer ') ? h.slice(7) : '';
    const [p, sig] = t.split('.');
    if (!p || !sig || !env.SESSION_SECRET) throw new HttpError(401, 'not_logged_in');
    if (!safeEq(sig, await hmac(env.SESSION_SECRET, p))) throw new HttpError(401, 'not_logged_in');
    let d; try { d = JSON.parse(unb64u(p)); } catch (e) { throw new HttpError(401, 'not_logged_in'); }
    if (!d.a || d.e < nowFn()) throw new HttpError(401, 'session_expired');
    const acc = await first(env, 'SELECT * FROM accounts WHERE address = ?', d.a);
    if (!acc) throw new HttpError(401, 'not_logged_in');
    if (acc.blocked) throw new HttpError(403, 'blocked');
    return acc;
  }
  function requireAdmin(env, req) {
    const h = req.headers.get('authorization') || '';
    if (!env.ADMIN_KEY || !safeEq(h, 'Bearer ' + env.ADMIN_KEY)) throw new HttpError(401, 'admin_only');
  }

  // ---- hitungan hari ini ----
  // batas harian dinamis per dompet: anggaran poin hari ini dibagi jumlah dompet aktif hari ini (tidak melebihi EARN_CAP_DAY, tidak kurang dari EARN_CAP_MIN)
  async function dynamicCap(env, day) {
    const S = settings(env);
    const a = await first(env, 'SELECT COUNT(*) AS n FROM beats WHERE day = ?', day);
    const active = Math.max(1, (a && a.n) || 1), budget = S.dailyQuotaVos * S.ptPerVos * S.earnShare;
    return Math.max(Math.min(S.earnCapMin, S.earnCapDay), Math.min(S.earnCapDay, Math.floor(budget / active)));
  }
  async function todayState(env, acc) {
    const S = settings(env), day = dayKey(env), capNow = await dynamicCap(env, day);
    const b = await first(env, 'SELECT n FROM beats WHERE address = ? AND day = ?', acc.address, day);
    const c = await first(env, 'SELECT COALESCE(SUM(points),0) AS s FROM credits WHERE address = ? AND day = ?', acc.address, day);
    const allowance = Math.min(capNow, Math.floor(((b && b.n) || 0) * S.earnPerMin));
    const credited = (c && c.s) || 0;
    return { day, cap: capNow, arenaCap: Math.floor(capNow * S.arenaShare), allowance, credited, available: Math.max(0, allowance - credited) };
  }
  async function queueInfo(env) {
    const S = settings(env), day = dayKey(env);
    const q = await first(env, `SELECT COUNT(*) AS n, COALESCE(SUM(vos),0) AS v FROM redemptions WHERE status IN ('queued','error')`);
    const p = await first(env, `SELECT COALESCE(SUM(vos),0) AS v FROM redemptions WHERE processed_day = ? AND status IN ('sent','paid')`, day);
    return { queueCount: q.n, queueVos: q.v, quotaDay: S.dailyQuotaVos, paidToday: p.v, quotaLeft: Math.max(0, S.dailyQuotaVos - p.v) };
  }

  // ================= rute publik =================
  const revivePrice = (env) => Math.max(1, Math.floor(Number(env.REVIVE_PRICE_VOS || 10)));
  // ---- "Lanjutkan" dengan VOS: bukti pembayaran on-chain -> tiket (arena) / izin langsung (solo) ----
  async function routeReviveClaim(env, req) {
    if (String(env.REVIVE_ENABLED || '0') !== '1') throw new HttpError(404, 'revive_off');
    const acc = await auth(env, req), b = await readBody(req);
    let tx = typeof b.tx === 'string' ? b.tx.trim().toLowerCase() : '';
    const scan = b.scan === true;
    if (!scan && !/^0x[0-9a-f]{64}$/.test(tx)) throw new HttpError(400, 'tx_invalid');
    const since = nowFn() - 3600e3;
    const tries = await first(env, "SELECT COUNT(*) AS c FROM events WHERE kind = 'revive_try' AND detail = ? AND ts > ?", acc.address, since);
    if (tries && tries.c > 200) throw new HttpError(429, 'rate_limited');
    await event(env, 'revive_try', acc.address);
    if (scan) {                                   // tanpa hash (World App): cari transfer sah dari akun ini yang belum dipakai, mulai dari blok `from`
      const min = BigInt(revivePrice(env)) * 10n ** 18n;
      let head = 0, list = [];
      try {
        head = await chain.blockNumber(env);
        const f = Number.isFinite(Number(b.from)) && Number(b.from) > 0 ? Math.max(Math.floor(Number(b.from)), head - 300) : head - 30;
        list = await chain.findVosPayments(env, acc.address, env.GAME_WALLET_ADDRESS, min.toString(), f, head);
      } catch (e) { throw new HttpError(502, 'rpc:' + String((e && (e.shortMessage || e.message)) || e).replace(/[^\w .:-]/g, '').slice(0, 60)); }
      tx = '';
      for (const c of list) { const r0 = await first(env, 'SELECT used, address FROM revives WHERE tx = ?', c.tx); if (!r0 || (r0.address === acc.address && !r0.used)) { tx = c.tx; break; } }
      if (!tx) return J({ ok: false, pending: true, next: Math.max(1, head - 1) });
    }
    let row = await first(env, 'SELECT * FROM revives WHERE tx = ?', tx);
    if (row && row.address !== acc.address) throw new HttpError(403, 'tx_taken');
    if (row && row.used) throw new HttpError(409, 'tx_used');
    if (!row) {
      const price = revivePrice(env), min = BigInt(price) * 10n ** 18n;
      const v = await chain.verifyVosPayment(env, tx, acc.address, env.GAME_WALLET_ADDRESS, min.toString());
      if (v.pending) return J({ ok: false, pending: true });
      if (!v.ok) throw new HttpError(402, (v.why || 'payment_invalid') + (v.seen ? '|' + v.seen : ''));
      await run(env, 'INSERT INTO revives (tx, address, amount, created, used) VALUES (?,?,?,?,0)', tx, acc.address, String(v.amount || min), nowFn());
      await event(env, 'revive_paid', acc.address + ' ' + tx);
    }
    if (b.mode === 'solo') {
      const r = await run(env, 'UPDATE revives SET used = 1 WHERE tx = ? AND used = 0', tx);
      if (!(r && r.meta && r.meta.changes === 1)) throw new HttpError(409, 'tx_used');
      return J({ ok: true, solo: true });
    }
    if (!env.SESSION_SECRET) throw new HttpError(500, 'server_not_configured');
    return J({ ok: true, ticket: await signTicket(env.SESSION_SECRET, tx, nowFn() + 5 * 60e3) });
  }

  // ---- saldo VOS pemain (dibaca server, tidak tergantung dompet di peramban) ----
  async function routeVosBalance(env, req) {
    const acc = await auth(env, req);
    try { return J({ ok: true, balance: await chain.balanceOfAddr(env, acc.address) }); }
    catch (e) { throw new HttpError(502, 'rpc_error'); }
  }
  // ---- bayar lanjut lewat halaman dompet (game di Chrome, tanda tangan transaksi di peramban MetaMask/Trust) ----
  const payCode = (v) => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '');
  async function routePayStart(env, req) {
    if (String(env.REVIVE_ENABLED || '0') !== '1') throw new HttpError(404, 'revive_off');
    const acc = await auth(env, req), t = nowFn();
    await run(env, 'DELETE FROM paylinks WHERE expires < ?', t);
    const open = await first(env, 'SELECT COUNT(*) AS n FROM paylinks WHERE address = ?', acc.address);
    if (open.n >= 20) throw new HttpError(429, 'rate_limited');
    const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let code = ''; for (const x of crypto.getRandomValues(new Uint8Array(10))) code += ALPHA[x % ALPHA.length];
    await run(env, 'INSERT INTO paylinks (code, address, tx, expires) VALUES (?,?,NULL,?)', code, acc.address, t + 15 * 60e3);
    return J({ ok: true, code });
  }
  async function routePayInfo(env, req) {                                                   // dipakai halaman wallet.html (tanpa login)
    const b = await readBody(req), code = payCode(b.code);
    const row = code ? await first(env, 'SELECT * FROM paylinks WHERE code = ?', code) : null;
    if (!row || row.expires < nowFn()) throw new HttpError(400, 'link_expired');
    return J({ ok: true, address: row.address, price: revivePrice(env), to: env.GAME_WALLET_ADDRESS, token: env.TOKEN_ADDRESS, chainId: Number(env.CHAIN_ID || 480) });
  }
  async function routePaySubmit(env, req) {
    const b = await readBody(req), code = payCode(b.code), tx = typeof b.tx === 'string' ? b.tx.trim().toLowerCase() : '';
    if (!/^0x[0-9a-f]{64}$/.test(tx)) throw new HttpError(400, 'tx_invalid');
    const row = code ? await first(env, 'SELECT * FROM paylinks WHERE code = ?', code) : null;
    if (!row || row.expires < nowFn()) throw new HttpError(400, 'link_expired');
    if (!row.tx) await run(env, 'UPDATE paylinks SET tx = ? WHERE code = ? AND tx IS NULL', tx, code);   // verifikasi sebenarnya tetap di /api/revive/claim
    return J({ ok: true });
  }
  async function routePayPoll(env, req) {
    const acc = await auth(env, req), b = await readBody(req), code = payCode(b.code);
    const row = code ? await first(env, 'SELECT * FROM paylinks WHERE code = ?', code) : null;
    if (!row || row.address !== acc.address) throw new HttpError(400, 'link_expired');
    return J({ ok: true, tx: row.tx || null });
  }

  // ---- peringkat poin per season (poin yang DIDAPAT selama season, bukan saldo, jadi menukar poin tidak menurunkan peringkat) ----
  const dIdx = (d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5);
  const dStr = (i) => new Date(i * 864e5).toISOString().slice(0, 10);
  function seasonOf(env, today) {
    const len = Math.max(1, Math.floor(Number(env.SEASON_DAYS || 7))), st = dIdx(String(env.SEASON_START || '2026-11-30'));
    const n = Math.max(0, Math.floor((dIdx(today) - st) / len)), startI = st + n * len;
    return { n: n + 1, len, start: dStr(startI), end: dStr(startI + len - 1), left: startI + len - dIdx(today), prev: n >= 1 ? { n, start: dStr(startI - len), end: dStr(startI - 1) } : null };
  }
  const shortAddr = (a) => a.slice(0, 6) + '…' + a.slice(-4);
  async function seasonTop(env, from, to, limit) {
    return await all(env, `SELECT c.address AS address, SUM(c.points) AS pts FROM credits c JOIN accounts a ON a.address = c.address WHERE c.day >= ? AND c.day <= ? AND a.blocked = 0 GROUP BY c.address ORDER BY pts DESC, MIN(c.created_at) ASC LIMIT ?`, from, to, limit);
  }
  // ---- semua pemain yang pernah bermain (termasuk yang belum menghubungkan dompet) ----
  async function routePlayers(env, req) {
    const u = new URL(req.url), did = String(u.searchParams.get('did') || '').replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 32);
    const tot = await first(env, 'SELECT COUNT(*) AS n, SUM(CASE WHEN wallet = 1 THEN 1 ELSE 0 END) AS w FROM players');
    const top = await all(env, 'SELECT did, name, pts, best_days, kills, wallet FROM players WHERE pts > 0 ORDER BY pts DESC, first_seen ASC LIMIT 20');
    const out = { ok: true, total: tot.n || 0, withWallet: tot.w || 0, top: top.map((r, i) => ({ rank: i + 1, name: r.name, pts: r.pts, days: r.best_days, kills: r.kills, wallet: !!r.wallet, me: !!did && r.did === did })) };
    if (did.length >= 16) {
      const mine = await first(env, 'SELECT pts, best_days, kills FROM players WHERE did = ?', did);
      if (mine) { const above = await first(env, 'SELECT COUNT(*) AS n FROM players WHERE pts > ?', mine.pts); out.me = { pts: mine.pts, days: mine.best_days, kills: mine.kills, rank: mine.pts > 0 ? above.n + 1 : 0 }; }
    }
    return J(out);
  }
  async function routeSeason(env, req) {
    const today = dayKey(env), S = seasonOf(env, today);
    let me = null, acc = null; try { acc = await auth(env, req); } catch (e) { acc = null; }
    const top = await seasonTop(env, S.start, S.end, 10);
    const out = { ok: true, season: S.n, start: S.start, end: S.end, daysLeft: S.left, prize: Number(env.SEASON_PRIZE_VOS || 0), top: top.map((r, i) => ({ rank: i + 1, who: shortAddr(r.address), pts: r.pts, me: !!acc && r.address === acc.address })) };
    if (acc) {
      const mine = await first(env, 'SELECT COALESCE(SUM(points),0) AS pts FROM credits WHERE address = ? AND day >= ? AND day <= ?', acc.address, S.start, S.end);
      const above = await first(env, `SELECT COUNT(*) AS n FROM (SELECT c.address FROM credits c JOIN accounts a ON a.address = c.address WHERE c.day >= ? AND c.day <= ? AND a.blocked = 0 GROUP BY c.address HAVING SUM(c.points) > ?)`, S.start, S.end, mine.pts);
      me = { pts: mine.pts, rank: mine.pts > 0 ? above.n + 1 : 0 };
      out.me = me;
    }
    if (S.prev) { const pt = await seasonTop(env, S.prev.start, S.prev.end, 3); out.last = { season: S.prev.n, top: pt.map((r, i) => ({ rank: i + 1, who: shortAddr(r.address), pts: r.pts })) }; }
    return J(out);
  }

  async function routeConfig(env) {
    const S = settings(env);
    return J({
      ok: true, chainId: Number(env.CHAIN_ID || 480), token: env.TOKEN_ADDRESS || '', symbol: 'VOS',
      ptPerVos: S.ptPerVos, earnCapDay: S.earnCapDay, redeemMin: S.redeemMin, redeemMaxDay: S.redeemMaxDay,
      reviewHours: [S.reviewMinH, S.reviewMaxH], payoutEnabled: S.payoutEnabled,
      arena: String(env.ARENA_ENABLED || '0') === '1' && !!env.ARENA,
      revive: String(env.REVIVE_ENABLED || '0') === '1' ? { price: revivePrice(env), to: env.GAME_WALLET_ADDRESS || '' } : null,
      turnstileSiteKey: env.TURNSTILE_SECRET ? (env.TURNSTILE_SITEKEY || '') : '',
      ...(await queueInfo(env)),
    });
  }

  async function routeNonce(env, req) {
    const b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '';
    const address = normAddr(b.address);
    let linkCode = '';
    if (typeof b.code === 'string' && b.code) {                              // tautan dari halaman wallet.html (captcha sudah dicek di link/start)
      linkCode = b.code.toUpperCase().slice(0, 12);
      const lk = await first(env, 'SELECT status, expires FROM links WHERE code = ?', linkCode);
      if (!lk || lk.status !== 'pending' || lk.expires < nowFn()) throw new HttpError(400, 'link_expired');
    } else if (!(await verifyTurnstile(env, b.cf, ip))) throw new HttpError(403, 'captcha_failed');
    const acc = await first(env, 'SELECT blocked FROM accounts WHERE address = ?', address);
    if (acc && acc.blocked) throw new HttpError(403, 'blocked');
    const nonce = hex(crypto.getRandomValues(new Uint8Array(16))), exp = nowFn() + 10 * 60e3;
    // format standar EIP-4361 (Sign-In with Ethereum): MetaMask mengenalinya & menampilkannya sebagai "Permintaan masuk" yang rapi
    const host = new URL(req.url).host, ck = chain.toChecksum ? chain.toChecksum(address) : address;
    const message = [
      host + ' wants you to sign in with your Ethereum account:', ck, '',
      'Sign in to Vosil Game. Signature only: no transaction, no fee.', '',
      'URI: https://' + host, 'Version: 1', 'Chain ID: ' + Number(env.CHAIN_ID || 480), 'Nonce: ' + nonce,
      'Issued At: ' + new Date(nowFn()).toISOString(), 'Expiration Time: ' + new Date(exp).toISOString(),
    ].concat(linkCode ? ['Request ID: ' + linkCode] : []).join('\n');
    await run(env, 'DELETE FROM nonces WHERE expires < ?', nowFn());
    await run(env, 'INSERT INTO nonces (nonce, address, message, expires) VALUES (?,?,?,?)', nonce, address, message, exp);
    return J({ ok: true, nonce, message });
  }

  async function routeLogin(env, req) {
    const b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '';
    const r = await doLogin(env, b, ip);
    return J({ ok: true, address: r.address, token: r.token });
  }
  async function doLogin(env, b, ip, linkCode) {
    const S = settings(env);
    const address = normAddr(b.address);
    if (typeof b.nonce !== 'string' || typeof b.signature !== 'string') throw new HttpError(400, 'bad_request');
    const row = await first(env, 'SELECT * FROM nonces WHERE nonce = ?', b.nonce);
    if (!row || row.address !== address || row.expires < nowFn()) throw new HttpError(400, 'nonce_invalid');
    if (linkCode && !row.message.endsWith('\nRequest ID: ' + linkCode)) throw new HttpError(400, 'nonce_invalid');   // tanda tangan harus untuk kode tautan ini
    await run(env, 'DELETE FROM nonces WHERE nonce = ?', b.nonce);                      // sekali pakai
    if (!(await chain.verifySignature(address, row.message, b.signature))) throw new HttpError(401, 'signature_invalid');
    return await finishLogin(env, b, ip, address);
  }
  async function finishLogin(env, b, ip, address) {
    const S = settings(env);
    const acc0 = await first(env, 'SELECT blocked FROM accounts WHERE address = ?', address);
    if (acc0 && acc0.blocked) throw new HttpError(403, 'blocked');
    // batas dompet per jaringan (IP) dan per perangkat -> menyulitkan akun ganda
    const salt = env.SESSION_SECRET || '', day = dayKey(env);
    const ipH = await sha(salt + '|ip|' + ip), devH = typeof b.device === 'string' && b.device.length >= 8 ? await sha(salt + '|dev|' + b.device.slice(0, 80)) : '';
    const ipSeen = await first(env, 'SELECT 1 AS x FROM ips WHERE day = ? AND ip_hash = ? AND address = ?', day, ipH, address);
    if (!ipSeen) {
      const n = await first(env, 'SELECT COUNT(*) AS n FROM ips WHERE day = ? AND ip_hash = ?', day, ipH);
      if (n.n >= S.maxWalletsIp) { await event(env, 'limit_ip', address); throw new HttpError(429, 'too_many_wallets_network'); }
      await run(env, 'INSERT OR IGNORE INTO ips (day, ip_hash, address) VALUES (?,?,?)', day, ipH, address);
    }
    if (devH) {
      const seen = await first(env, 'SELECT 1 AS x FROM devices WHERE device_hash = ? AND address = ?', devH, address);
      if (!seen) {
        const n = await first(env, 'SELECT COUNT(*) AS n FROM devices WHERE device_hash = ?', devH);
        if (n.n >= S.maxWalletsDevice) { await event(env, 'limit_device', address); throw new HttpError(429, 'too_many_wallets_device'); }
        await run(env, 'INSERT OR IGNORE INTO devices (device_hash, address) VALUES (?,?)', devH, address);
      }
    }
    await run(env, 'INSERT OR IGNORE INTO accounts (address, created_at) VALUES (?,?)', address, nowFn());
    return { address, token: await makeToken(env, address) };
  }

  // ---- login World App (MiniKit walletAuth): nonce dari server, pesan SIWE disusun World App ----
  async function routeWorldNonce(env) {
    await run(env, 'DELETE FROM nonces WHERE expires < ?', nowFn());
    const nonce = hex(crypto.getRandomValues(new Uint8Array(16))), exp = nowFn() + 10 * 60e3;
    await run(env, 'INSERT INTO nonces (nonce, address, message, expires) VALUES (?,?,?,?)', nonce, 'world', '', exp);
    return J({ ok: true, nonce });
  }
  async function routeWorldLogin(env, req) {
    const b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '';
    if (typeof b.nonce !== 'string' || typeof b.signature !== 'string' || typeof b.message !== 'string' || b.message.length > 2000) throw new HttpError(400, 'bad_request');
    const address = normAddr(b.address);
    const row = await first(env, 'SELECT * FROM nonces WHERE nonce = ?', b.nonce);
    if (!row || row.address !== 'world' || row.expires < nowFn()) throw new HttpError(400, 'nonce_invalid');
    await run(env, 'DELETE FROM nonces WHERE nonce = ?', b.nonce);                      // sekali pakai
    // pesan harus memuat nonce kita & alamat yang diklaim (baris "Nonce: ..." dan baris alamat)
    const lines = b.message.split('\n').map((x) => x.trim());
    if (!lines.includes('Nonce: ' + b.nonce)) throw new HttpError(400, 'nonce_invalid');
    if (!lines.some((x) => x.toLowerCase() === address)) return J({ ok: false, error: 'signature_invalid', why: 'addr_line' }, 401);
    const exp = lines.find((x) => x.startsWith('Expiration Time: '));
    if (exp && !(Date.parse(exp.slice(17)) > nowFn())) throw new HttpError(400, 'nonce_invalid');
    const vr = await chain.verifyWorld(env, address, b.message, b.signature);
    const okv = vr === true || !!(vr && vr.ok);
    if (!okv) { const why = (vr && vr.why) || 'bad'; await event(env, 'world_fail', address + ' ' + why); return J({ ok: false, error: 'signature_invalid', why }, 401); }
    const r = await finishLogin(env, b, ip, address);
    return J({ ok: true, address: r.address, token: r.token });
  }

  // ---- tautan dompet: game di Chrome <-> tanda tangan di peramban MetaMask/Trust (tanpa perlu landscape) ----
  async function routeLinkStart(env, req) {
    const b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '';
    if (typeof b.secretHash !== 'string' || !/^[0-9a-f]{64}$/.test(b.secretHash)) throw new HttpError(400, 'bad_request');
    if (!(await verifyTurnstile(env, b.cf, ip))) throw new HttpError(403, 'captcha_failed');
    const ipH = await sha((env.SESSION_SECRET || '') + '|ip|' + ip), t = nowFn();
    await run(env, 'DELETE FROM links WHERE expires < ?', t);
    const open = await first(env, 'SELECT COUNT(*) AS n FROM links WHERE ip_hash = ?', ipH);
    if (open.n >= 10) throw new HttpError(429, 'too_many_links');
    const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let code = ''; for (const x of crypto.getRandomValues(new Uint8Array(8))) code += ALPHA[x % ALPHA.length];
    await run(env, 'INSERT INTO links (code, secret_hash, status, expires, ip_hash) VALUES (?,?,?,?,?)', code, b.secretHash, 'pending', t + 10 * 60e3, ipH);
    return J({ ok: true, code, expires: t + 10 * 60e3 });
  }
  async function routeLinkComplete(env, req) {
    const b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '';
    const code = typeof b.code === 'string' ? b.code.toUpperCase().slice(0, 12) : '';
    const lk = code ? await first(env, 'SELECT * FROM links WHERE code = ?', code) : null;
    if (!lk || lk.status !== 'pending' || lk.expires < nowFn()) throw new HttpError(400, 'link_expired');
    const r = await doLogin(env, b, ip, code);
    await run(env, "UPDATE links SET status = 'done', address = ?, token = ? WHERE code = ?", r.address, r.token, code);
    return J({ ok: true, address: r.address });
  }
  async function routeLinkPoll(env, req) {
    const b = await readBody(req), code = typeof b.code === 'string' ? b.code.toUpperCase().slice(0, 12) : '';
    const lk = code ? await first(env, 'SELECT * FROM links WHERE code = ?', code) : null;
    if (!lk || lk.expires < nowFn()) throw new HttpError(400, 'link_expired');
    if (typeof b.secret !== 'string' || !safeEq(await sha(b.secret), lk.secret_hash)) throw new HttpError(403, 'link_invalid');
    if (lk.status !== 'done') return J({ ok: true, status: 'pending' });
    await run(env, 'DELETE FROM links WHERE code = ?', code);                              // token diserahkan sekali
    return J({ ok: true, status: 'done', address: lk.address, token: lk.token });
  }

  async function redemptionList(env, acc) {
    const rows = await all(env, 'SELECT id, points, vos, status, created_at, review_after, tx_hash FROM redemptions WHERE address = ? ORDER BY id DESC LIMIT 8', acc.address);
    for (const r of rows) {
      if (r.status === 'queued' || r.status === 'error') {
        const p = await first(env, `SELECT COUNT(*) AS n FROM redemptions WHERE status IN ('queued','error') AND id < ?`, r.id);
        r.position = p.n + 1;
      }
    }
    return rows;
  }

  async function routeMe(env, req) {
    const acc = await auth(env, req), S = settings(env), day = dayKey(env);
    const t = await todayState(env, acc);
    const rd = await first(env, 'SELECT COUNT(*) AS n FROM redemptions WHERE address = ? AND created_day = ?', acc.address, day);
    return J({ ok: true, address: acc.address, points: acc.points, today: t, redeemedToday: rd.n > 0, redemptions: await redemptionList(env, acc), limits: { redeemMin: S.redeemMin, redeemMaxDay: S.redeemMaxDay, ptPerVos: S.ptPerVos } });
  }

  async function routeBeat(env, req) {
    const acc = await auth(env, req), S = settings(env), t = nowFn();
    if (t - acc.last_beat >= 50e3) {                                          // maksimal 1 detak per ~menit
      await run(env, 'UPDATE accounts SET last_beat = ? WHERE address = ?', t, acc.address);
      await run(env, 'INSERT INTO beats (address, day, n) VALUES (?,?,1) ON CONFLICT(address, day) DO UPDATE SET n = n + 1', acc.address, dayKey(env));
    }
    const st = await todayState(env, acc);
    return J({ ok: true, available: st.available, allowance: st.allowance, credited: st.credited, cap: st.cap, perMin: S.earnPerMin });
  }

  async function routeCredit(env, req) {
    const acc = await auth(env, req), b = await readBody(req);
    const reqId = typeof b.reqId === 'string' ? b.reqId.slice(0, 64) : '', want = Math.floor(Number(b.points));
    if (reqId.length < 8 || !(want > 0) || want > 1e7) throw new HttpError(400, 'bad_request');
    const dup = await first(env, 'SELECT points FROM credits WHERE req_id = ?', reqId);
    if (dup) { const a = await first(env, 'SELECT points FROM accounts WHERE address = ?', acc.address); return J({ ok: true, dup: true, credited: dup.points, points: a.points }); }
    const st = await todayState(env, acc);
    const amt = Math.min(want, st.available);
    if (amt <= 0) throw new HttpError(429, 'no_allowance');
    await run(env, 'INSERT INTO credits (req_id, address, day, points, created_at) VALUES (?,?,?,?,?)', reqId, acc.address, st.day, amt, nowFn());
    await run(env, 'UPDATE accounts SET points = points + ?, total_credited = total_credited + ? WHERE address = ?', amt, amt, acc.address);
    const a = await first(env, 'SELECT points FROM accounts WHERE address = ?', acc.address);
    return J({ ok: true, credited: amt, points: a.points, available: st.available - amt });
  }

  async function routeRedeem(env, req) {
    const S = settings(env), acc = await auth(env, req), b = await readBody(req), ip = req.headers.get('cf-connecting-ip') || '', day = dayKey(env);
    if (!(await verifyTurnstile(env, b.cf, ip))) throw new HttpError(403, 'captcha_failed');
    const rd = await first(env, 'SELECT COUNT(*) AS n FROM redemptions WHERE address = ? AND created_day = ? AND status != ?', acc.address, day, 'cancelled');
    if (rd.n > 0) throw new HttpError(429, 'one_per_day');
    const open = await first(env, `SELECT COUNT(*) AS n FROM redemptions WHERE address = ? AND status IN ('queued','error','sending')`, acc.address);
    if (open.n > 0) throw new HttpError(429, 'already_queued');
    let pts = b.points == null ? Math.min(acc.points, S.redeemMaxDay) : Math.floor(Number(b.points));
    pts = Math.floor(pts / S.ptPerVos) * S.ptPerVos;                          // kelipatan 1 VOS
    if (!(pts >= S.redeemMin)) throw new HttpError(400, acc.points < S.redeemMin ? 'below_min' : 'bad_amount');
    if (pts > S.redeemMaxDay) throw new HttpError(400, 'above_max');
    const dec = await run(env, 'UPDATE accounts SET points = points - ? WHERE address = ? AND points >= ?', pts, acc.address, pts);
    if (!dec.meta || dec.meta.changes !== 1) throw new HttpError(400, 'insufficient_points');
    const t = nowFn(), reviewMs = (S.reviewMinH + Math.random() * Math.max(0, S.reviewMaxH - S.reviewMinH)) * 3600e3;
    try {
      const r = await run(env, 'INSERT INTO redemptions (address, points, vos, status, created_at, created_day, review_after) VALUES (?,?,?,?,?,?,?)', acc.address, pts, pts / S.ptPerVos, 'queued', t, day, t + reviewMs);
      return J({ ok: true, id: r.meta.last_row_id, points: pts, vos: pts / S.ptPerVos, reviewAfter: t + reviewMs });
    } catch (e) {
      await run(env, 'UPDATE accounts SET points = points + ? WHERE address = ?', pts, acc.address);   // kembalikan poin
      throw e;
    }
  }

  async function routeCancel(env, req) {
    const acc = await auth(env, req), b = await readBody(req), id = Math.floor(Number(b.id));
    const r = await run(env, `UPDATE redemptions SET status = 'cancelled', processed_at = ? WHERE id = ? AND address = ? AND status = 'queued'`, nowFn(), id, acc.address);
    if (!r.meta || r.meta.changes !== 1) throw new HttpError(400, 'cannot_cancel');
    const row = await first(env, 'SELECT points FROM redemptions WHERE id = ?', id);
    await run(env, 'UPDATE accounts SET points = points + ? WHERE address = ?', row.points, acc.address);
    return J({ ok: true });
  }

  async function routeReport(env) {
    const day = dayKey(env), q = await queueInfo(env);
    const tot = await first(env, `SELECT COUNT(*) AS n, COALESCE(SUM(vos),0) AS v, COUNT(DISTINCT address) AS w FROM redemptions WHERE status = 'paid'`);
    const wk = await first(env, `SELECT COALESCE(SUM(vos),0) AS v, COUNT(DISTINCT address) AS w FROM redemptions WHERE status = 'paid' AND processed_at > ?`, nowFn() - 7 * 86400e3);
    const last = await all(env, `SELECT vos, processed_at, tx_hash FROM redemptions WHERE status = 'paid' ORDER BY id DESC LIMIT 20`);
    let balance = null; try { if (env.GAME_WALLET_ADDRESS) balance = await chain.getBalance(env); } catch (e) { /* abaikan */ }
    return J({ ok: true, day, ...q, totalPaidVos: tot.v, totalPayments: tot.n, uniqueWalletsPaid: tot.w, week: { paidVos: wk.v, uniqueWallets: wk.w }, gameWallet: env.GAME_WALLET_ADDRESS || '', gameWalletVos: balance, last });
  }

  // ================= admin =================
  async function routeAdmin(env, req, path) {
    requireAdmin(env, req);
    if (path === '/api/admin/summary') {
      const q = await queueInfo(env);
      const list = await all(env, `SELECT r.*, a.blocked, a.total_credited, a.created_at AS acc_created FROM redemptions r LEFT JOIN accounts a ON a.address = r.address WHERE r.status IN ('queued','error','sending','sent') ORDER BY r.id ASC LIMIT 200`);
      const ev = await all(env, 'SELECT ts, kind, detail FROM events ORDER BY id DESC LIMIT 30');
      const acc = await first(env, 'SELECT COUNT(*) AS n FROM accounts');
      const lim = await first(env, `SELECT COUNT(*) AS n FROM events WHERE kind LIKE 'limit_%' AND ts > ?`, nowFn() - 7 * 86400e3);
      const rej = await first(env, `SELECT COUNT(*) AS n FROM redemptions WHERE status = 'rejected' AND processed_at > ?`, nowFn() - 7 * 86400e3);
      const newRed = await first(env, `SELECT COUNT(DISTINCT address) AS n FROM redemptions WHERE created_at > ?`, nowFn() - 7 * 86400e3);
      let balance = null; try { balance = await chain.getBalance(env); } catch (e) { /* abaikan */ }
      const S = settings(env);
      return J({ ok: true, settings: S, queue: q, list, events: ev, accounts: acc.n, week: { limitHits: lim.n, rejected: rej.n, walletsRequesting: newRed.n }, gameWalletVos: balance, weeklyNeed: Math.round(S.quarterBudgetVos / 13) });
    }
    const b = await readBody(req);
    if (path === '/api/admin/action') {
      const id = Math.floor(Number(b.id)), row = await first(env, 'SELECT * FROM redemptions WHERE id = ?', id);
      if (!row) throw new HttpError(404, 'not_found');
      if (b.action === 'reject') {
        if (!['queued', 'error'].includes(row.status)) throw new HttpError(400, 'bad_state');
        await run(env, `UPDATE redemptions SET status = 'rejected', processed_at = ?, note = ? WHERE id = ?`, nowFn(), String(b.note || '').slice(0, 200), id);
        if (b.refund !== false) await run(env, 'UPDATE accounts SET points = points + ? WHERE address = ?', row.points, row.address);
      } else if (b.action === 'requeue') {
        if (!['error'].includes(row.status)) throw new HttpError(400, 'bad_state');
        await run(env, `UPDATE redemptions SET status = 'queued', note = NULL WHERE id = ?`, id);
      } else if (b.action === 'approve-now') {
        await run(env, `UPDATE redemptions SET review_after = ? WHERE id = ? AND status = 'queued'`, nowFn(), id);
      } else if (b.action === 'mark-paid') {
        await run(env, `UPDATE redemptions SET status = 'paid', tx_hash = ?, processed_at = ?, processed_day = ? WHERE id = ?`, String(b.tx || '').slice(0, 80), nowFn(), dayKey(env), id);
      } else throw new HttpError(400, 'bad_action');
      await event(env, 'admin_' + b.action, 'id=' + id);
      return J({ ok: true });
    }
    if (path === '/api/admin/block') {
      const address = normAddr(b.address);
      await run(env, 'UPDATE accounts SET blocked = ?, note = ? WHERE address = ?', b.blocked === false ? 0 : 1, String(b.note || '').slice(0, 200), address);
      await event(env, 'admin_block', address + ' ' + (b.blocked === false ? 'unblock' : 'block'));
      return J({ ok: true });
    }
    if (path === '/api/admin/profile-clear') {                                                   // moderasi: hapus foto & bio pemain (tk dari papan Top)
      const tk = String(b.tk || '').replace(/[^a-f0-9]/g, '').slice(0, 12), D = await topData(env, nowFn()), ent = D.ent.find((e) => e.tk === tk); if (!ent) return J({ ok: false, error: 'no_player' }, 200);
      await run(env, 'DELETE FROM profiles WHERE did = ?', ent.did); topCache = null; await event(env, 'admin_profile_clear', tk); return J({ ok: true });
    }
    if (path === '/api/admin/payout-now') { const r = await scheduled(env); return J({ ok: true, result: r }); }
    throw new HttpError(404, 'not_found');
  }

  // ================= pembayaran (dijalankan cron pada jam tetap) =================
  async function scheduled(env) {
    await ensureSchema(env);
    const S = settings(env), t = nowFn(), day = dayKey(env), out = { reconciled: 0, sent: 0, note: '' };
    // 1) cek transaksi yang sudah dikirim
    const sentRows = await all(env, `SELECT id, tx_hash FROM redemptions WHERE status = 'sent' AND tx_hash IS NOT NULL LIMIT 10`);
    for (const r of sentRows) {
      try {
        const st = await chain.getReceipt(env, r.tx_hash);
        if (st === 'success') { await run(env, `UPDATE redemptions SET status = 'paid' WHERE id = ?`, r.id); out.reconciled++; }
        else if (st === 'reverted') { await run(env, `UPDATE redemptions SET status = 'error', note = 'tx reverted' WHERE id = ?`, r.id); await event(env, 'tx_reverted', 'id=' + r.id); }
      } catch (e) { /* coba lagi di putaran berikutnya */ }
    }
    if (!S.payoutEnabled) { out.note = 'payout nonaktif'; return out; }
    // 2) kuota hari ini
    const paid = await first(env, `SELECT COALESCE(SUM(vos),0) AS v FROM redemptions WHERE processed_day = ? AND status IN ('sent','paid','sending')`, day);
    let left = S.dailyQuotaVos - paid.v;
    let balance = null; try { balance = await chain.getBalance(env); } catch (e) { out.note = 'gagal baca saldo'; await event(env, 'balance_error', String(e.message || e)); return out; }
    const weekly = S.quarterBudgetVos / 13;
    if (balance < weekly * 0.2) await event(env, 'low_balance', 'saldo dompet game ' + balance + ' VOS < 20% jatah mingguan');
    const rows = await all(env, `SELECT r.* FROM redemptions r JOIN accounts a ON a.address = r.address WHERE r.status = 'queued' AND r.review_after <= ? AND a.blocked = 0 ORDER BY r.created_at ASC, r.id ASC LIMIT ?`, t, S.batch);
    for (const r of rows) {
      if (r.vos > left) { out.note = 'kuota harian habis'; break; }                  // antrean FIFO: sisanya besok
      if (r.vos > balance) { out.note = 'saldo dompet game kurang'; await event(env, 'insufficient_balance', 'id=' + r.id); break; }
      const paidW = await first(env, `SELECT COALESCE(SUM(vos),0) AS v FROM redemptions WHERE address = ? AND processed_day = ? AND status IN ('sent','paid','sending')`, r.address, day);
      if (paidW.v + r.vos > S.redeemMaxDay / S.ptPerVos) { await event(env, 'wallet_cap', 'id=' + r.id); continue; }
      const lock = await run(env, `UPDATE redemptions SET status = 'sending', processed_day = ?, processed_at = ? WHERE id = ? AND status = 'queued'`, day, t, r.id);
      if (!lock.meta || lock.meta.changes !== 1) continue;
      try {
        const hash = await chain.sendPayout(env, r.address, BigInt(r.vos) * 10n ** 18n);
        await run(env, `UPDATE redemptions SET status = 'sent', tx_hash = ? WHERE id = ?`, hash, r.id);
        left -= r.vos; balance -= r.vos; out.sent++;
      } catch (e) {
        // status tidak pasti (mungkin sudah terkirim) -> jangan kirim ulang otomatis; periksa manual di worldscan
        await run(env, `UPDATE redemptions SET status = 'error', note = ? WHERE id = ?`, String(e.message || e).slice(0, 160), r.id);
        await event(env, 'payout_error', 'id=' + r.id + ' ' + String(e.message || e).slice(0, 120));
        out.note = 'error pembayaran'; break;
      }
    }
    return out;
  }

  // jumlah pemain online (semua mode): tiap pemain mengirim detak ~40 dtk sekali; dihitung yang aktif 90 dtk terakhir
  async function routePresence(env, request) {
    const origin = request.headers.get('Origin');
    if (origin) { let ok = false; try { ok = new URL(origin).host === new URL(request.url).host; } catch (e) { /* abaikan */ } if (!ok) throw new HttpError(403, 'forbidden'); }
    const b = await readBody(request), id = String(b.id || '').replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 32);
    if (id.length < 12) throw new HttpError(400, 'bad_request');
    const t = nowFn();
    // statistik pemain (opsional, dilaporkan perangkat sendiri — tidak diverifikasi, hanya untuk papan "Semua pemain")
    const did = String(b.did || '').replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 32), st = b.st;
    if (did.length >= 16 && st && typeof st === 'object') {
      const cl = (v, m) => Math.max(0, Math.min(m, Math.floor(Number(v)) || 0));
      const name = String(st.name || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 16) || 'Dino';
      let wallet = 0; try { await auth(env, request); wallet = 1; } catch (e) { wallet = 0; }
      await run(env, `INSERT INTO players (did, name, pts, best_days, kills, runs, wallet, first_seen, last_seen) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(did) DO UPDATE SET name = excluded.name, pts = MAX(players.pts, excluded.pts), best_days = MAX(players.best_days, excluded.best_days), kills = MAX(players.kills, excluded.kills), runs = MAX(players.runs, excluded.runs), wallet = MAX(players.wallet, excluded.wallet), last_seen = excluded.last_seen`,
        did, name, cl(st.pts, 1e9), cl(st.days, 1e5), cl(st.kills, 1e7), cl(st.runs, 1e6), wallet, t, t);
    }
    await run(env, 'INSERT INTO presence (id, ts) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts', id, t);
    const r = await first(env, 'SELECT COUNT(*) AS n FROM presence WHERE ts > ?', t - 90e3);
    if (Math.random() < 0.03) await run(env, 'DELETE FROM presence WHERE ts < ?', t - 600e3).catch(() => {});      // bersih-bersih baris lama
    return J({ ok: true, n: Math.max(1, (r && r.n) || 1) });
  }

  // ---- Vosil Base (Fase 1-2): basis pribadi + ekonomi, terikat ke ID perangkat anonim (dihubungkan ke dompet belakangan). Server otoritatif: klien hanya mengirim AKSI. ----
  const cleanDid = (v) => String(v || '').replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 32);
  const loadBase = async (env, did, t) => { const r = await first(env, 'SELECT data, rev, updated FROM bases WHERE did = ?', did); let raw = null; if (r) { try { raw = JSON.parse(r.data); } catch (e) { raw = null; } } return { row: r, base: normalizeBase(raw, t) }; };
  async function routeBaseGet(env, req) {
    const did = cleanDid(new URL(req.url).searchParams.get('did'));
    if (did.length < 16) throw new HttpError(400, 'bad_request');
    const t = nowFn(), { row, base } = await loadBase(env, did, t); tickBase(base, t);
    return J({ ok: true, base, rev: row ? row.rev : 0, now: t, fresh: !row });
  }
  async function routeBaseAct(env, req) {
    const b = await readBody(req, 16000), did = cleanDid(b.did);
    if (did.length < 16 || !b.act || typeof b.act !== 'object') throw new HttpError(400, 'bad_request');
    const t = nowFn(), { row, base } = await loadBase(env, did, t);
    if (row && t - row.updated < 120) throw new HttpError(429, 'slow_down');                       // batas tulis ~8 aksi per detik per perangkat
    let def = null;
    if (b.act.a === 'attackP') {                                                                   // serang pemain: lawan diambil dari hasil pencarian yang disimpan SERVER (id perangkat lawan tidak pernah dikirim ke klien)
      const sr = await first(env, 'SELECT target, tk FROM scouts WHERE did = ?', did);
      if (!sr || !base.sc || base.sc.tk !== sr.tk) return J({ ok: false, error: 'no_scout', base, now: t }, 200);
      const d = await loadBase(env, sr.target, t); if (!d.row) return J({ ok: false, error: 'no_scout', base, now: t }, 200);
      tickBase(d.base, t); def = { id: sr.target, base: d.base };
      for (const k of ['meat', 'wood', 'stone']) base.sc.loot[k] = Math.max(0, Math.min(base.sc.loot[k] || 0, Math.floor(def.base.res[k] || 0)));   // jarahan tidak boleh melebihi isi gudang lawan SAAT INI
    }
    topCache = null; const res = applyBase(base, b.act, t);
    if (!res.ok) return J({ ok: false, error: res.error, base, now: t }, 200);                       // aksi ditolak: kirim keadaan benar supaya klien menyelaraskan diri
    const rev = (row ? row.rev : 0) + 1;
    await run(env, `INSERT INTO bases (did, data, rev, created, updated) VALUES (?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET data = excluded.data, rev = excluded.rev, updated = excluded.updated`, did, JSON.stringify(base), rev, t, t);
    if (def && res.result) {                                                                       // lawan kehilangan jarahan yang benar-benar diterima penyerang, dapat perisai 8 jam, dan mencatat serangan
      const got = res.result.got, d = def.base; for (const k of ['meat', 'wood', 'stone']) d.res[k] = Math.max(0, (d.res[k] || 0) - (got[k] || 0));
      if (res.result.stars > 0) d.sh = t + 8 * 3600e3; const an = await first(env, 'SELECT name FROM players WHERE did = ?', did); d.log.unshift({ t, stars: res.result.stars, loot: got, pct: Math.round((res.result.pct || 0) * 100), who: (an && an.name) || 'Suku ' + (await tkOf(env, did)).slice(0, 4).toUpperCase() }); d.log.length = Math.min(d.log.length, 20);
      await run(env, 'UPDATE bases SET data = ?, rev = rev + 1 WHERE did = ?', JSON.stringify(d), def.id);                      // 'updated' tidak diubah: serangan bukan aktivitas pemilik
      await run(env, 'DELETE FROM scouts WHERE did = ?', did);
    }
    return J({ ok: true, base, rev, now: t, got: res.got || 0, result: res.result });
  }

  // ---- Suku (Fase 7): maks 10 anggota, gabung lewat daftar terbuka / kode undangan, donasi pasukan antar anggota. Semua aturan dijalankan SERVER. ----
  const CLAN_MAX = 10, CLAN_REQ_SPACE = 8, CLAN_REQ_TTL = 12 * 3600e3, CLAN_ASK_GAP = 4 * 3600e3, CLAN_GIVE_MAX = 3;
  const clanName = (v) => String(v || '').replace(/[\u0000-\u001f<>&"'`\\%_]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  const rndHex = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); };
  const rndCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const a = new Uint8Array(6); crypto.getRandomValues(a); return [...a].map((x) => A[x % A.length]).join(''); };
  const jparse = (v, d) => { try { const r = JSON.parse(v); return r == null ? d : r; } catch (e) { return d; } };
  async function clanLog(env, id, ev, t) { const c = await first(env, 'SELECT log FROM clans WHERE id = ?', id); if (!c) return; const l = jparse(c.log, []); l.unshift(Object.assign({ t }, ev)); l.length = Math.min(l.length, 12); await run(env, 'UPDATE clans SET log = ? WHERE id = ?', JSON.stringify(l), id); }
  async function clanView(env, did, t) {
    const m = await first(env, 'SELECT clan_id, role, last_ask FROM clan_members WHERE did = ?', did); if (!m) return null;
    const c = await first(env, 'SELECT id, name, code, open, log FROM clans WHERE id = ?', m.clan_id); if (!c) { await run(env, 'DELETE FROM clan_members WHERE did = ?', did); return null; }
    const rows = await all(env, 'SELECT cm.did, cm.role, COALESCE(p.name, cm.name) AS name FROM clan_members cm LEFT JOIN players p ON p.did = cm.did WHERE cm.clan_id = ? ORDER BY cm.joined', c.id);
    const reqs = await all(env, 'SELECT did, type, filled, donors, created FROM clan_reqs WHERE clan_id = ?', c.id), myTk = await tkOf(env, did), members = [];
    for (const r of rows) {
      const tk = await tkOf(env, r.did), q = reqs.find((x) => x.did === r.did); let req = null;
      if (q && TROOPS_B[q.type]) { const sp = TROOPS_B[q.type].space, slots = Math.floor(CLAN_REQ_SPACE / sp), left = Math.max(0, slots - q.filled), live = t < q.created + CLAN_REQ_TTL; req = { type: q.type, slots, filled: q.filled, left: live ? left : 0, exp: q.created + CLAN_REQ_TTL, gave: jparse(q.donors, []).includes(myTk) }; }
      members.push({ tk, name: r.name, role: r.role, me: r.did === did, req });
    }
    return { id: c.id, name: c.name, code: c.code, open: !!c.open, max: CLAN_MAX, role: m.role, askIn: Math.max(0, m.last_ask + CLAN_ASK_GAP - t), members, log: jparse(c.log, []) };
  }
  async function clanLeave(env, did, t, why) {                                                     // keluar / dikeluarkan: pasukan donasi yang belum diambil dikembalikan ke basis pemilik
    const m = await first(env, 'SELECT clan_id, role, name FROM clan_members WHERE did = ?', did); if (!m) return;
    const q = await first(env, 'SELECT type, filled FROM clan_reqs WHERE did = ?', did);
    if (q && q.filled > 0 && TROOPS_B[q.type]) { const r = await loadBase(env, did, t); tickBase(r.base, t); r.base.army[q.type] = (r.base.army[q.type] || 0) + q.filled; await run(env, 'UPDATE bases SET data = ?, rev = rev + 1 WHERE did = ?', JSON.stringify(r.base), did); }
    await run(env, 'DELETE FROM clan_reqs WHERE did = ?', did); await run(env, 'DELETE FROM clan_members WHERE did = ?', did);
    const rest = await all(env, 'SELECT did, role FROM clan_members WHERE clan_id = ? ORDER BY joined', m.clan_id);
    if (!rest.length) { await run(env, 'DELETE FROM clans WHERE id = ?', m.clan_id); return; }
    if (m.role === 'leader' && !rest.some((r) => r.role === 'leader')) await run(env, "UPDATE clan_members SET role = 'leader' WHERE did = ?", rest[0].did);
    await clanLog(env, m.clan_id, { k: why, a: m.name }, t);
  }
  async function routeClan(env, req) {
    const b = await readBody(req), did = cleanDid(b.did), a = String(b.a || ''); if (did.length < 16) throw new HttpError(400, 'bad_request');
    const t = nowFn(), fail = async (error) => J({ ok: false, error, clan: await clanView(env, did, t) }, 200), done = async (extra) => J(Object.assign({ ok: true, clan: await clanView(env, did, t), now: t }, extra || {}));
    const mine = await first(env, 'SELECT clan_id, role, name, last_ask FROM clan_members WHERE did = ?', did);
    const cd = async () => { const c = await first(env, 'SELECT ts FROM clan_cd WHERE did = ?', did); if (c && t - c.ts < 30e3) return true; await run(env, 'INSERT INTO clan_cd (did, ts) VALUES (?,?) ON CONFLICT(did) DO UPDATE SET ts = excluded.ts', did, t); return false; };
    const myName = async () => { const p = await first(env, 'SELECT name FROM players WHERE did = ?', did); return (p && p.name) || 'Dino'; };
    if (a === 'me') return await done();
    if (a === 'list') {
      if (mine) return await done({ list: [] });
      const q = clanName(b.q).toLowerCase(), rows = await all(env, `SELECT c.id, c.name, (SELECT COUNT(*) FROM clan_members m WHERE m.clan_id = c.id) AS n FROM clans c WHERE c.open = 1 AND (? = '' OR c.lname LIKE ?) ORDER BY n DESC, c.created DESC LIMIT 30`, q, '%' + q + '%');
      return J({ ok: true, clan: null, list: rows.filter((r) => r.n < CLAN_MAX).slice(0, 20).map((r) => ({ id: r.id, name: r.name, n: r.n, max: CLAN_MAX })) });
    }
    const hasBase = async () => !!(await first(env, 'SELECT did FROM bases WHERE did = ?', did));
    if (a === 'create') {
      if (mine) return await fail('in_clan'); const name = clanName(b.name); if (name.length < 3) return await fail('bad_name');
      if (!(await hasBase())) return await fail('no_base'); if (await cd()) return await fail('slow_down');
      if (await first(env, 'SELECT id FROM clans WHERE lname = ?', name.toLowerCase())) return await fail('name_taken');
      const id = rndHex(4), nm = await myName();
      await run(env, 'INSERT INTO clans (id, name, lname, code, open, created) VALUES (?,?,?,?,1,?)', id, name, name.toLowerCase(), rndCode(), t);
      await run(env, "INSERT INTO clan_members (did, clan_id, role, name, joined) VALUES (?,?,'leader',?,?)", did, id, nm, t); await clanLog(env, id, { k: 'create', a: nm }, t); return await done();
    }
    if (a === 'join') {
      if (mine) return await fail('in_clan'); if (!(await hasBase())) return await fail('no_base'); if (await cd()) return await fail('slow_down');
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), id = String(b.id || '').replace(/[^a-f0-9]/g, '').slice(0, 8);
      const c = code.length === 6 ? await first(env, 'SELECT id, open FROM clans WHERE code = ?', code) : (id ? await first(env, 'SELECT id, open FROM clans WHERE id = ?', id) : null);
      if (!c) return await fail('no_clan'); if (!c.open && code.length !== 6) return await fail('closed');
      const n = await first(env, 'SELECT COUNT(*) AS n FROM clan_members WHERE clan_id = ?', c.id); if (n.n >= CLAN_MAX) return await fail('full');
      const nm = await myName(); await run(env, "INSERT INTO clan_members (did, clan_id, role, name, joined) VALUES (?,?,'member',?,?)", did, c.id, nm, t); await clanLog(env, c.id, { k: 'join', a: nm }, t); return await done();
    }
    if (!mine) return await fail('no_clan');
    if (a === 'leave') { if (await cd()) return await fail('slow_down'); await clanLeave(env, did, t, 'leave'); return J({ ok: true, clan: null, now: t, base: (await loadBase(env, did, t)).base }); }
    if (a === 'open') { if (mine.role !== 'leader') return await fail('not_leader'); await run(env, 'UPDATE clans SET open = ? WHERE id = ?', b.v ? 1 : 0, mine.clan_id); return await done(); }
    if (a === 'kick') {
      if (mine.role !== 'leader') return await fail('not_leader'); const rows = await all(env, 'SELECT did FROM clan_members WHERE clan_id = ?', mine.clan_id); let tg = null;
      for (const r of rows) if (r.did !== did && (await tkOf(env, r.did)) === String(b.tk || '')) tg = r.did;
      if (!tg) return await fail('no_member'); await clanLeave(env, tg, t, 'kick'); return await done();
    }
    if (a === 'ask') {
      if (!TROOPS_B[b.type]) return await fail('bad_type');
      if (await first(env, 'SELECT did FROM clan_reqs WHERE did = ?', did)) return await fail('has_req');
      if (t < mine.last_ask + CLAN_ASK_GAP) return await fail('wait');
      const r = await loadBase(env, did, t); tickBase(r.base, t); if (armyCapBase(r.base) < 1) return await fail('no_camp');
      await run(env, 'INSERT INTO clan_reqs (did, clan_id, type, filled, donors, created) VALUES (?,?,?,0,?,?)', did, mine.clan_id, b.type, '[]', t); await run(env, 'UPDATE clan_members SET last_ask = ? WHERE did = ?', t, did); return await done();
    }
    if (a === 'give') {
      const rows = await all(env, 'SELECT did FROM clan_members WHERE clan_id = ?', mine.clan_id); let tg = null;
      for (const r of rows) if (r.did !== did && (await tkOf(env, r.did)) === String(b.tk || '')) tg = r.did;
      if (!tg) return await fail('no_member'); const q = await first(env, 'SELECT type, filled, donors, created FROM clan_reqs WHERE did = ?', tg);
      if (!q || t >= q.created + CLAN_REQ_TTL || !TROOPS_B[q.type]) return await fail('no_req');
      const myTk = await tkOf(env, did), donors = jparse(q.donors, []); if (donors.includes(myTk)) return await fail('gave');
      const left = Math.floor(CLAN_REQ_SPACE / TROOPS_B[q.type].space) - q.filled; if (left < 1) return await fail('req_full');
      const d = await loadBase(env, did, t); tickBase(d.base, t); const have = d.base.army[q.type] || 0, n = Math.max(1, Math.min(CLAN_GIVE_MAX, left, Math.floor(Number(b.n)) || 1));
      if (have < n) return await fail('no_troops');
      d.base.army[q.type] = have - n; if (!d.base.army[q.type]) delete d.base.army[q.type];
      await run(env, 'UPDATE bases SET data = ?, rev = rev + 1 WHERE did = ?', JSON.stringify(d.base), did);                         // 'updated' tidak diubah
      donors.push(myTk); await run(env, 'UPDATE clan_reqs SET filled = filled + ?, donors = ? WHERE did = ?', n, JSON.stringify(donors), tg);
      await clanLog(env, mine.clan_id, { k: 'give', a: mine.name, ty: q.type, n }, t); return await done({ base: d.base });
    }
    if (a === 'claim') {
      const q = await first(env, 'SELECT type, filled FROM clan_reqs WHERE did = ?', did); if (!q || q.filled < 1 || !TROOPS_B[q.type]) return await fail('nothing');
      const r = await loadBase(env, did, t); tickBase(r.base, t); const sp = TROOPS_B[q.type].space, take = Math.min(q.filled, Math.floor((armyCapBase(r.base) - armyUsedBase(r.base)) / sp));
      if (take < 1) return await fail('army_full');
      r.base.army[q.type] = (r.base.army[q.type] || 0) + take; await run(env, 'UPDATE bases SET data = ?, rev = rev + 1 WHERE did = ?', JSON.stringify(r.base), did);
      if (take >= q.filled) await run(env, 'DELETE FROM clan_reqs WHERE did = ?', did); else await run(env, 'UPDATE clan_reqs SET filled = filled - ? WHERE did = ?', take, did);
      return await done({ base: r.base, took: take });
    }
    return await fail('bad_action');
  }

  // pengenal publik anonim sebuah basis (hash dari id perangkat; tidak bisa dipakai untuk bertindak atas basis itu)
  async function tkOf(env, did) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(did + ':' + (env.SESSION_SECRET || 'vosil-base')));
    return [...new Uint8Array(buf)].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  // cari lawan pemain: server memilih acak dari basis aktif yang tidak berperisai, level Pondok sebanding, punya jarahan; hasilnya disimpan di basis penyerang (tanpa id lawan)
  async function routeBaseScout(env, req) {
    const b = await readBody(req), did = cleanDid(b.did); if (did.length < 16) throw new HttpError(400, 'bad_request');
    const t = nowFn(), { row, base } = await loadBase(env, did, t); tickBase(base, t);
    if (armyCountBase(base) < 1) return J({ ok: false, error: 'no_army', base, now: t });
    if (base.scAt && t - base.scAt < 4000) throw new HttpError(429, 'slow_down');
    const want = String(b.tk || '').replace(/[^a-f0-9]/g, '').slice(0, 12), myHall = hallLvBase(base);
    const rows = want.length === 12 ? await all(env, 'SELECT b.did AS did, b.data AS data, p.name AS pname FROM bases b LEFT JOIN players p ON p.did = b.did WHERE b.did != ? AND b.updated > ? ORDER BY b.updated DESC LIMIT 300', did, t - 90 * 86400e3)
      : await all(env, 'SELECT b.did AS did, b.data AS data, p.name AS pname FROM bases b LEFT JOIN players p ON p.did = b.did WHERE b.did != ? AND b.updated > ? ORDER BY RANDOM() LIMIT 25', did, t - 14 * 86400e3);
    let pick = null, why = 'no_target';
    for (const r of rows) {
      const tk = await tkOf(env, r.did); if (want.length === 12 && tk !== want) continue;        // sasaran pilihan (dari Top Pemain): boleh siapa pun yang punya basis
      let d; try { d = normalizeBase(JSON.parse(r.data), t); } catch (e) { continue; } tickBase(d, t);
      if (d.sh > t) { why = 'shielded'; if (want.length === 12) break; continue; } if ((base.pc || {})[tk] > t) { why = 'cooldown'; if (want.length === 12) break; continue; }
      const hl = hallLvBase(d); if (want.length !== 12 && Math.abs(hl - myHall) > 1) continue;
      const items = d.items.filter((i) => i.lv > 0).map((i) => ({ type: i.type, lv: i.lv, x: i.x, y: i.y })); if (items.filter((i) => COUNTED_B(i.type)).length < 2) continue;
      const cap = hl <= 3 ? [0, 400, 1000, 2500][hl] || 400 : Math.min(250000, Math.round(2500 * Math.pow(1.5, hl - 3))), loot = {}; for (const k of ['meat', 'wood', 'stone']) loot[k] = Math.min(cap, Math.floor((d.res[k] || 0) * 0.2));
      if (loot.meat + loot.wood + loot.stone < 60) { why = 'no_loot'; if (want.length === 12) break; continue; }
      pick = { did: r.did, tk, hl, items, loot, pets: (d.pets || []).slice(), name: (r.pname && String(r.pname)) || '' }; break;
    }
    base.scAt = t; base.sc = null;
    if (!pick) { await run(env, `INSERT INTO bases (did, data, rev, created, updated) VALUES (?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET data = excluded.data, updated = excluded.updated`, did, JSON.stringify(base), row ? row.rev : 1, t, t); return J({ ok: false, error: want.length === 12 ? why : 'no_target', base, now: t }); }
    base.sc = { tk: pick.tk, name: pick.name || 'Suku ' + pick.tk.slice(0, 4).toUpperCase(), hall: pick.hl, exp: t + 10 * 60e3, loot: pick.loot, items: pick.items, pets: pick.pets || [] };
    await run(env, 'INSERT INTO scouts (did, target, tk, exp) VALUES (?,?,?,?) ON CONFLICT(did) DO UPDATE SET target = excluded.target, tk = excluded.tk, exp = excluded.exp', did, pick.did, pick.tk, base.sc.exp);
    const rev = (row ? row.rev : 0) + 1; await run(env, `INSERT INTO bases (did, data, rev, created, updated) VALUES (?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET data = excluded.data, rev = excluded.rev, updated = excluded.updated`, did, JSON.stringify(base), rev, t, t);
    return J({ ok: true, base, rev, now: t });
  }

  // daftar pemain yang punya basis + kunjungan (hanya lihat desain; tanpa isi gudang/pasukan). Pengenal publik = tk (hash), id perangkat tidak pernah keluar.
  async function routeBasePlayers(env, req) {
    const did = cleanDid(new URL(req.url).searchParams.get('did')); if (did.length < 16) throw new HttpError(400, 'bad_request');
    const t = nowFn(), rows = await all(env, 'SELECT b.did AS did, b.data AS data, b.updated AS updated, p.name AS name FROM bases b LEFT JOIN players p ON p.did = b.did WHERE b.did != ? AND b.updated > ? ORDER BY b.updated DESC LIMIT 40', did, t - 30 * 86400e3), list = [];
    for (const r of rows) {
      let d; try { d = normalizeBase(JSON.parse(r.data), t); } catch (e) { continue; } const built = d.items.filter((i) => i.lv > 0); if (built.length < 2) continue;
      const tk = await tkOf(env, r.did); list.push({ tk, name: (r.name && String(r.name)) || 'Suku ' + tk.slice(0, 4).toUpperCase(), hall: hallLvBase(d), n: built.length, ago: Math.max(0, t - r.updated) });
    }
    return J({ ok: true, list, now: t });
  }
  // papan Top Pemain: peringkat basis berdasarkan skor = level Pondok x 100 + jumlah level bangunan. Hanya info publik (tk hash, nama, TH, skor, status perisai).
  // ---- hadiah mingguan Top Pemain Base: otomatis, dihitung saat ada yang membuka Top/Base setelah pekan berganti (tanpa cron). Hadiah = poin masuk ke akun dompet pemenang (ditukar lewat jalur Survival yang sama). ----
  const weekPrizes = (env) => String(env.BASE_WEEK_PRIZES || '500,300,200').split(',').map((x) => Math.max(0, Math.floor(Number(x) || 0))).filter((x) => x > 0).slice(0, 10);
  async function settleWeek(env, t) {
    try {
      if (String(env.BASE_POINTS || '1') === '0') return;
      const prev = BASE_WEEK(t) - 1; if (prev < 0) return;
      if (await first(env, 'SELECT w FROM base_weeks WHERE w = ?', prev)) return;
      const prizes = weekPrizes(env), rows = await all(env, 'SELECT b.did AS did, b.data AS data, p.name AS name, l.address AS address FROM bases b LEFT JOIN players p ON p.did = b.did LEFT JOIN base_links l ON l.did = b.did WHERE b.updated > ? ORDER BY b.updated DESC LIMIT 600', t - 21 * 86400e3);
      const cand = [];
      for (const r of rows) {
        if (!r.address) continue; let d; try { d = JSON.parse(r.data); } catch (e) { continue; }
        const rec = d.bw && d.bw.w === prev ? d.bw : d.bwp && d.bwp.w === prev ? d.bwp : null; if (!rec || !(rec.n >= BASE_PTS.weekMin)) continue;
        const a = await first(env, 'SELECT blocked FROM accounts WHERE address = ?', r.address); if (!a || a.blocked) continue;
        cand.push({ address: r.address, name: (r.name && String(r.name)) || shortAddr(r.address), n: rec.n });
      }
      cand.sort((a, b) => b.n - a.n); const seen = new Set(), win = [];
      for (const c of cand) { if (seen.has(c.address) || win.length >= prizes.length) continue; seen.add(c.address); win.push(Object.assign({ rank: win.length + 1, prize: prizes[win.length] }, c)); }
      const day = dayKey(env, t);
      for (const w of win) {
        try { await run(env, 'INSERT INTO credits (req_id, address, day, points, created_at) VALUES (?,?,?,?,?)', 'bw:' + prev + ':' + w.rank, w.address, day, w.prize, t);
          await run(env, 'UPDATE accounts SET points = points + ?, total_credited = total_credited + ? WHERE address = ?', w.prize, w.prize, w.address); } catch (e) { w.skip = true; }      // req_id unik: tidak mungkin dibayar dua kali
      }
      await run(env, 'INSERT OR IGNORE INTO base_weeks (w, at, res) VALUES (?,?,?)', prev, t, JSON.stringify(win.map((w) => ({ rank: w.rank, name: w.name, n: w.n, prize: w.prize }))));
    } catch (e) { /* penyelesaian dicoba lagi pada permintaan berikutnya */ }
  }
  // klaim poin Base -> akun dompet (poin yang sama dengan Survival; batas harian & jatah waktu main yang sama lewat todayState). Poin dihitung SERVER di basis, klien tidak bisa menambah.
  async function routeBasePoints(env, req) {
    const acc = await auth(env, req), b = await readBody(req), did = cleanDid(b.did);
    if (did.length < 16) throw new HttpError(400, 'bad_request');
    if (String(env.BASE_POINTS || '1') === '0') throw new HttpError(403, 'base_points_off');
    const t = nowFn(), { row, base } = await loadBase(env, did, t); if (!row) throw new HttpError(404, 'no_base');
    await run(env, 'INSERT INTO base_links (did, address, at) VALUES (?,?,?) ON CONFLICT(did) DO UPDATE SET address = excluded.address, at = excluded.at', did, acc.address, t);   // tautan basis -> dompet (untuk hadiah mingguan otomatis)
    await settleWeek(env, t); if (b.link) return J({ ok: true, linked: true });
    tickBase(base, t); const pend = Math.floor(base.bp || 0), st = await todayState(env, acc);
    if (pend <= 0) return J({ ok: true, credited: 0, pending: 0, available: st.available, base, now: t });
    const amt = Math.min(pend, st.available);
    if (amt <= 0) return J({ ok: true, credited: 0, pending: pend, available: st.available, wait: true, base, now: t });
    const rid = 'bp:' + did.slice(0, 10) + ':' + t + ':' + Math.floor(Math.random() * 1e6);
    await run(env, 'INSERT INTO credits (req_id, address, day, points, created_at) VALUES (?,?,?,?,?)', rid, acc.address, st.day, amt, t);
    await run(env, 'UPDATE accounts SET points = points + ?, total_credited = total_credited + ? WHERE address = ?', amt, amt, acc.address);
    topCache = null; base.bp = pend - amt;
    await run(env, 'UPDATE bases SET data = ?, rev = rev + 1 WHERE did = ?', JSON.stringify(base), did);
    const a = await first(env, 'SELECT points FROM accounts WHERE address = ?', acc.address);
    return J({ ok: true, credited: amt, pending: base.bp, points: a.points, available: st.available - amt, base, now: t });
  }
  // data peringkat disimpan 30 dtk di memori isolate (hemat CPU paket gratis); dibuang saat ada aksi/klaim Base
  let topCache = null;
  async function topData(env, t) {
    if (topCache && t - topCache.at < 30e3 && t >= topCache.at) return topCache;
    const rows = await all(env, 'SELECT b.did AS did, b.data AS data, b.updated AS updated, p.name AS name, f.ver AS pv FROM bases b LEFT JOIN players p ON p.did = b.did LEFT JOIN profiles f ON f.did = b.did AND f.photo IS NOT NULL WHERE b.updated > ? ORDER BY b.updated DESC LIMIT 300', t - 90 * 86400e3), curW = BASE_WEEK(t), ent = [];
    for (const r of rows) {
      let raw; try { raw = JSON.parse(r.data); } catch (e) { continue; } let d; try { d = normalizeBase(raw, t); } catch (e) { continue; }
      const tk = await tkOf(env, r.did), name = (r.name && String(r.name)) || 'Suku ' + tk.slice(0, 4).toUpperCase(), built = d.items.filter((i) => i.lv > 0), wn = d.bw && d.bw.w === curW ? d.bw.n | 0 : 0;
      ent.push({ did: r.did, tk, name, hall: hallLvBase(d), built: built.length, score: hallLvBase(d) * 100 + built.reduce((a, i) => a + i.lv, 0), shUntil: d.sh || 0, updated: r.updated, wn, pv: r.pv || 0 });
    }
    return (topCache = { at: t, ent });
  }
  async function routeBaseTop(env, req) {
    const did = cleanDid(new URL(req.url).searchParams.get('did')); if (did.length < 16) throw new HttpError(400, 'bad_request');
    const t = nowFn(), me = await loadBase(env, did, t); await settleWeek(env, t);
    const D = await topData(env, t), curW = BASE_WEEK(t), pc = me.base.pc || {};
    const all2 = D.ent.filter((e) => e.built >= 2).map((e) => ({ tk: e.tk, name: e.name, hall: e.hall, n: e.built, score: e.score, me: e.did === did, sh: e.shUntil > t, shT: Math.max(0, e.shUntil - t), ph: e.pv || 0, cd: (pc[e.tk] || 0) > t, cdT: Math.max(0, (pc[e.tk] || 0) - t), ago: Math.max(0, t - e.updated) }));
    const wk = D.ent.filter((e) => e.wn > 0).map((e) => ({ tk: e.tk, ph: e.pv || 0, name: e.name, n: e.wn, me: e.did === did })).sort((a, b) => b.n - a.n); wk.forEach((x, i) => { x.rank = i + 1; });
    const lastRow = await first(env, 'SELECT res FROM base_weeks WHERE w = ?', curW - 1), weekInfo = { w: curW, leftMs: BASE_PTS.weekStart + (curW + 1) * 7 * 86400e3 - t, prizes: weekPrizes(env), min: BASE_PTS.weekMin, list: wk.slice(0, 10), mine: wk.find((x) => x.me) || null, last: lastRow ? JSON.parse(lastRow.res) : null };
    all2.sort((a, b) => b.score - a.score || a.ago - b.ago); all2.forEach((x, i) => { x.rank = i + 1; });
    const list = all2.slice(0, 30), mine = all2.find((x) => x.me); if (mine && !list.includes(mine)) list.push(mine);
    return J({ ok: true, list, total: all2.length, now: t, week: weekInfo });
  }
  // ---- Profil pemain: bio singkat + foto kecil (JPEG hasil kecilkan di klien, disimpan di D1 sebagai teks base64, maks ~20 KB). Foto disajikan lewat /api/base/photo?tk=&v= (cache lama, v = versi). ----
  const PHOTO_MAX = 20000, B64_HEAD = 'data:image/jpeg;base64,';
  const cleanBio = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  function photoOk(s) {
    if (typeof s !== 'string' || !s.startsWith(B64_HEAD)) return null; const b = s.slice(B64_HEAD.length); if (b.length < 100 || b.length > Math.ceil(PHOTO_MAX * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b)) return null;
    let raw; try { raw = atob(b.slice(0, 8)); } catch (e) { return null; } if (raw.charCodeAt(0) !== 0xff || raw.charCodeAt(1) !== 0xd8 || raw.charCodeAt(2) !== 0xff) return null; return b;      // harus benar-benar JPEG
  }
  async function routeBaseProfile(env, req) {
    const t = nowFn();
    if (req.method === 'POST') {
      const b = await readBody(req, 40000), did = cleanDid(b.did); if (did.length < 16) throw new HttpError(400, 'bad_request');
      if (!(await first(env, 'SELECT did FROM bases WHERE did = ?', did))) return J({ ok: false, error: 'no_base' }, 200);
      const cur = await first(env, 'SELECT bio, photo, ver, updated FROM profiles WHERE did = ?', did); if (cur && t - cur.updated < 3000) throw new HttpError(429, 'slow_down');
      let bio = cur ? cur.bio : '', photo = cur ? cur.photo : null, ver = cur ? cur.ver : 0;
      if (b.bio !== undefined) bio = cleanBio(b.bio);
      if (b.photo === null) { photo = null; } else if (b.photo !== undefined) { const p = photoOk(b.photo); if (!p) return J({ ok: false, error: 'bad_photo' }, 200); photo = p; ver = t; }
      await run(env, 'INSERT INTO profiles (did, bio, photo, ver, updated) VALUES (?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET bio = excluded.bio, photo = excluded.photo, ver = excluded.ver, updated = excluded.updated', did, bio, photo, ver, t);
      topCache = null; return J({ ok: true, bio, ph: photo ? ver : 0 });
    }
    const u = new URL(req.url), did = cleanDid(u.searchParams.get('did')); if (did.length < 16) throw new HttpError(400, 'bad_request');
    const tkQ = String(u.searchParams.get('tk') || '').replace(/[^a-f0-9]/g, '').slice(0, 12), D = await topData(env, t), myTk = await tkOf(env, did), tk = tkQ || myTk;
    const all2 = D.ent.filter((e) => e.built >= 2).sort((a, b) => b.score - a.score || b.updated - a.updated), ent = D.ent.find((e) => e.tk === tk);
    if (!ent) { if (tk !== myTk) return J({ ok: false, error: 'no_player' }, 200); const n = await first(env, 'SELECT name FROM players WHERE did = ?', did), f = await first(env, 'SELECT bio, photo, ver FROM profiles WHERE did = ?', did); return J({ ok: true, me: true, tk, name: (n && n.name) || 'Suku ' + tk.slice(0, 4).toUpperCase(), hall: 1, built: 0, score: 0, rank: 0, bio: (f && f.bio) || '', ph: f && f.photo ? f.ver : 0 }); }
    const f = await first(env, 'SELECT bio, photo, ver FROM profiles WHERE did = ?', ent.did), rk = all2.findIndex((e) => e.tk === tk);
    return J({ ok: true, me: tk === myTk, tk, name: ent.name, hall: ent.hall, built: ent.built, score: ent.score, rank: rk >= 0 ? rk + 1 : 0, bio: (f && f.bio) || '', ph: f && f.photo ? f.ver : 0 });
  }
  async function routeBasePhoto(env, req) {
    const u = new URL(req.url), tk = String(u.searchParams.get('tk') || '').replace(/[^a-f0-9]/g, '').slice(0, 12); if (tk.length < 12) throw new HttpError(400, 'bad_request');
    const D = await topData(env, nowFn()), ent = D.ent.find((e) => e.tk === tk); const f = ent ? await first(env, 'SELECT photo FROM profiles WHERE did = ? AND photo IS NOT NULL', ent.did) : null;
    if (!f) return new Response('', { status: 404, headers: { 'cache-control': 'no-store' } });
    const bin = atob(f.photo), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Response(a, { status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  async function routeBaseVisit(env, req) {
    const b = await readBody(req), did = cleanDid(b.did), tk = String(b.tk || '').replace(/[^a-f0-9]/g, '').slice(0, 12); if (did.length < 16 || tk.length < 12) throw new HttpError(400, 'bad_request');
    const t = nowFn(), rows = await all(env, 'SELECT b.did AS did, b.data AS data, p.name AS name FROM bases b LEFT JOIN players p ON p.did = b.did WHERE b.did != ? AND b.updated > ? ORDER BY b.updated DESC LIMIT 200', did, t - 30 * 86400e3);
    for (const r of rows) {
      if ((await tkOf(env, r.did)) !== tk) continue; let d; try { d = normalizeBase(JSON.parse(r.data), t); } catch (e) { break; }
      return J({ ok: true, name: (r.name && String(r.name)) || 'Suku ' + tk.slice(0, 4).toUpperCase(), hall: hallLvBase(d), items: d.items.filter((i) => i.lv > 0).map((i) => ({ type: i.type, lv: i.lv, x: i.x, y: i.y, r: i.r || 0 })) });
    }
    return J({ ok: false, error: 'no_player' }, 200);
  }

  // jembatan Survival -> Basis: klien melaporkan ringkasan run (kumulatif); server menghitung bahan, menolak hitungan ganda, dan membatasi per hari
  async function routeBaseBridge(env, req) {
    const b = await readBody(req), did = cleanDid(b.did), rk = String(b.rk || '').replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 40);
    if (did.length < 16 || rk.length < 4 || !b.run || typeof b.run !== 'object') throw new HttpError(400, 'bad_request');
    const t = nowFn(), day = dayKey(env, t), y = bridgeYield(b.run);
    const prev = await first(env, 'SELECT meat, wood, stone FROM bridge_runs WHERE did = ? AND rk = ?', did, rk) || { meat: 0, wood: 0, stone: 0 };
    const today = await first(env, 'SELECT COALESCE(SUM(meat),0) AS meat, COALESCE(SUM(wood),0) AS wood, COALESCE(SUM(stone),0) AS stone FROM bridge_runs WHERE did = ? AND day = ?', did, day) || { meat: 0, wood: 0, stone: 0 };
    const want = {}, dayCapped = {}; let any = false;
    for (const k of ['meat', 'wood', 'stone']) {
      const delta = Math.max(0, y[k] - prev[k]), left = Math.max(0, BRIDGE.dayCap[k] - today[k]);
      want[k] = Math.min(delta, left); if (want[k] < delta) dayCapped[k] = true; if (want[k] > 0) any = true;
    }
    const { row, base } = await loadBase(env, did, t); tickBase(base, t);
    const got = any ? depositBase(base, want) : { meat: 0, wood: 0, stone: 0 };
    const rev = (row ? row.rev : 0) + (any ? 1 : 0);
    if (any) {
      await run(env, `INSERT INTO bases (did, data, rev, created, updated) VALUES (?,?,?,?,?) ON CONFLICT(did) DO UPDATE SET data = excluded.data, rev = excluded.rev, updated = excluded.updated`, did, JSON.stringify(base), rev, t, t);
      // dicatat sebagai bahan yang DIJATAHKAN (bukan hanya yang muat), supaya pemain tidak bisa mengulang untuk mengisi ulang gudang
      await run(env, `INSERT INTO bridge_runs (did, rk, day, meat, wood, stone, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(did, rk) DO UPDATE SET meat = meat + excluded.meat, wood = wood + excluded.wood, stone = stone + excluded.stone, at = excluded.at`, did, rk, day, want.meat, want.wood, want.stone, t);
    }
    return J({ ok: true, got, lost: { meat: want.meat - got.meat, wood: want.wood - got.wood, stone: want.stone - got.stone }, capped: Object.keys(dayCapped).length > 0, base: any ? base : undefined, now: t });
  }

  async function fetchHandler(request, env) {
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
    try {
      if (!env.DB) throw new HttpError(500, 'server_not_configured');
      await ensureSchema(env);
      const m = request.method;
      if (m === 'GET' && path === '/api/config') return await routeConfig(env);
      if (m === 'GET' && path === '/api/report') return await routeReport(env);
      if (m === 'GET' && path === '/api/me') return await routeMe(env, request);
      if (m === 'POST' && path === '/api/nonce') return await routeNonce(env, request);
      if (m === 'POST' && path === '/api/login') return await routeLogin(env, request);
      if (m === 'POST' && path === '/api/revive/claim') return await routeReviveClaim(env, request);
      if (m === 'POST' && path === '/api/world/nonce') return await routeWorldNonce(env);
      if (m === 'POST' && path === '/api/world/login') return await routeWorldLogin(env, request);
      if (m === 'GET' && path === '/api/players') return await routePlayers(env, request);
      if (m === 'GET' && path === '/api/season') return await routeSeason(env, request);
      if (m === 'GET' && path === '/api/vos/balance') return await routeVosBalance(env, request);
      if (m === 'POST' && path === '/api/pay/start') return await routePayStart(env, request);
      if (m === 'POST' && path === '/api/pay/info') return await routePayInfo(env, request);
      if (m === 'POST' && path === '/api/pay/submit') return await routePaySubmit(env, request);
      if (m === 'POST' && path === '/api/pay/poll') return await routePayPoll(env, request);
      if (m === 'POST' && path === '/api/link/start') return await routeLinkStart(env, request);
      if (m === 'POST' && path === '/api/link/complete') return await routeLinkComplete(env, request);
      if (m === 'POST' && path === '/api/link/poll') return await routeLinkPoll(env, request);
      if (m === 'POST' && path === '/api/presence') return await routePresence(env, request);
      if (m === 'GET' && path === '/api/base') return await routeBaseGet(env, request);
      if (m === 'POST' && path === '/api/base/act') return await routeBaseAct(env, request);
      if (m === 'POST' && path === '/api/base/bridge') return await routeBaseBridge(env, request);
      if (m === 'POST' && path === '/api/base/scout') return await routeBaseScout(env, request);
      if (m === 'GET' && path === '/api/base/players') return await routeBasePlayers(env, request);
      if (m === 'GET' && path === '/api/base/top') return await routeBaseTop(env, request);
      if (m === 'POST' && path === '/api/base/points') return await routeBasePoints(env, request);
      if ((m === 'GET' || m === 'POST') && path === '/api/base/profile') return await routeBaseProfile(env, request);
      if (m === 'GET' && path === '/api/base/photo') return await routeBasePhoto(env, request);
      if (m === 'POST' && path === '/api/base/visit') return await routeBaseVisit(env, request);
      if (m === 'POST' && path === '/api/clan') return await routeClan(env, request);
      if (m === 'POST' && path === '/api/beat') return await routeBeat(env, request);
      if (m === 'POST' && path === '/api/credit') return await routeCredit(env, request);
      if (m === 'POST' && path === '/api/redeem') return await routeRedeem(env, request);
      if (m === 'POST' && path === '/api/cancel') return await routeCancel(env, request);
      if (path.startsWith('/api/admin/')) return await routeAdmin(env, request, path);
      throw new HttpError(404, 'not_found');
    } catch (e) {
      if (e instanceof HttpError) return J({ ok: false, error: e.code }, e.status);
      return J({ ok: false, error: 'server_error' }, 500);
    }
  }
  return { fetch: fetchHandler, scheduled, dayKey };
}
