// ticket.js - tiket "Lanjutkan" bertanda tangan HMAC: dibuat app.js setelah pembayaran terbukti, dicek Durable Object arena.
const enc = new TextEncoder();
async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export async function signTicket(secret, tx, exp) { return tx + '.' + exp + '.' + (await hmacHex(secret, 'rv|' + tx + '|' + exp)); }
// mengembalikan hash transaksi bila tiket sah & belum kedaluwarsa, selain itu ''
export async function checkTicket(secret, ticket, nowMs) {
  if (!secret || typeof ticket !== 'string' || ticket.length > 200) return '';
  const [tx, exp, sig] = ticket.split('.');
  if (!/^0x[0-9a-f]{64}$/.test(tx || '') || !/^\d{10,16}$/.test(exp || '') || !sig) return '';
  if (Number(exp) < nowMs) return '';
  return same(sig, await hmacHex(secret, 'rv|' + tx + '|' + exp)) ? tx : '';
}
