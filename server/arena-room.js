import { ArenaCore, TICK_MS } from '../arena-core.js';
import { checkTicket } from './ticket.js';
export * from '../arena-core.js';       // logika murni ada di folder utama (arena-core.js): dipakai server DAN klien (mode offline) agar perilakunya SAMA

// ---- pembungkus Durable Object ----
export class Arena {
  constructor(state, env) { this.core = new ArenaCore(); this.timer = null; this.env = env; }

  async onRevive(id, raw) {
    const say = (why) => { try { const p = this.core.players.get(id); if (p && p.send) p.send(JSON.stringify({ t: 'rvf', why })); } catch (e) { /* abaikan */ } };
    try {
      if (!this.core.canRevive(id)) return say('window');                  // sudah lewat jendela waktu / pemain tidak dalam keadaan tumbang
      let m; try { m = JSON.parse(raw); } catch (e) { return say('msg'); }
      const tx = await checkTicket(this.env.SESSION_SECRET, m.k, Date.now());
      if (!tx || !this.env.DB) return say('ticket');
      const r = await this.env.DB.prepare('UPDATE revives SET used = 1 WHERE tx = ? AND used = 0').bind(tx).run();      // sekali pakai, berlaku lintas arena
      if (!(r && r.meta && r.meta.changes === 1)) return say('used');
      if (!this.core.revive(id)) { await this.env.DB.prepare('UPDATE revives SET used = 0 WHERE tx = ?').bind(tx).run().catch(() => {}); say('window'); }
    } catch (e) { say('err'); }
  }

  async fetch(request) {
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return new Response('perlu WebSocket', { status: 426 });
    const pair = new WebSocketPair(), client = pair[0], server = pair[1];
    server.accept();
    const id = this.core.join((s) => server.send(s));
    if (id === null) {
      server.send(JSON.stringify({ t: 'full' })); server.close(1013, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    server.addEventListener('message', (e) => {
      if (typeof e.data === 'string' && e.data.length < 400 && e.data.startsWith('{"t":"rv"')) { this.onRevive(id, e.data); return; }          // "Lanjutkan": diproses terpisah (verifikasi tiket)
      this.core.message(id, typeof e.data === 'string' ? e.data : '');
      if (this.core.shouldKick(id)) { try { server.close(1008, 'abuse'); } catch (x) { /* abaikan */ } }
    });
    const gone = () => { this.core.leave(id); if (this.core.size() === 0 && this.timer) { clearInterval(this.timer); this.timer = null; } };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    if (!this.timer) this.timer = setInterval(() => this.core.tick(), TICK_MS);
    return new Response(null, { status: 101, webSocket: client });
  }
}
