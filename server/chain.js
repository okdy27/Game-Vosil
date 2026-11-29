// chain.js - semua hal on-chain (World Chain, chain id 480) memakai viem. Dipanggil oleh app.js.
import { createPublicClient, createWalletClient, http, defineChain, recoverMessageAddress, isAddress as vIsAddress, getAddress, erc20Abi, formatUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const RPC_DEFAULT = 'https://worldchain-mainnet.g.alchemy.com/public';
const chainOf = (env) => defineChain({
  id: Number(env.CHAIN_ID || 480), name: 'World Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [env.RPC_URL || RPC_DEFAULT] } },
});
const pub = (env) => createPublicClient({ chain: chainOf(env), transport: http(env.RPC_URL || RPC_DEFAULT) });

export const isAddress = (a) => vIsAddress(a, { strict: false });

export const toChecksum = (a) => { try { return getAddress(a); } catch (e) { return a; } };

export async function verifySignature(address, message, signature) {
  try { return (await recoverMessageAddress({ message, signature })).toLowerCase() === address.toLowerCase(); } catch (e) { return false; }
}

// Login World App: alamatnya adalah Safe (smart wallet), kunci EOA pemilik yang menandatangani pesan.
// Sah jika penandatangan = alamat itu sendiri, ATAU penandatangan termasuk pemilik (getOwners) Safe di alamat itu. Gagal -> false (tertutup).
const SAFE_ABI = [{ type: 'function', name: 'getOwners', stateMutability: 'view', inputs: [], outputs: [{ type: 'address[]' }] }];
export async function verifyWorld(env, address, message, signature, getOwners) {
  let signer;
  try { signer = (await recoverMessageAddress({ message, signature })).toLowerCase(); } catch (e) { signer = ''; }
  if (signer && signer === String(address).toLowerCase()) return { ok: true, why: 'eoa' };
  if (!getOwners) {                                       // jalur 1: EIP-1271 / ERC-6492 lewat viem (dompet kontrak yang mendukungnya)
    try { if (await pub(env).verifyMessage({ address, message, signature })) return { ok: true, why: '1271' }; } catch (e) { /* lanjut ke pemilik Safe */ }
  }
  if (!signer) return { ok: false, why: 'recover' };
  try {                                                   // jalur 2: penandatangan adalah pemilik Safe
    const owners = getOwners ? await getOwners(address) : await pub(env).readContract({ address, abi: SAFE_ABI, functionName: 'getOwners' });
    if (Array.isArray(owners) && owners.some((o) => String(o).toLowerCase() === signer)) return { ok: true, why: 'owner' };
    return { ok: false, why: 'not_owner' };
  } catch (e) { return { ok: false, why: 'rpc:' + String((e && (e.shortMessage || e.message)) || e).replace(/[^\w .:-]/g, '').slice(0, 70) }; }
}

// Pembayaran "Lanjutkan": cari event Transfer token VOS dari `from` ke `to` (>= minWei) di transaksi `hash`.
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const topicAddr = (a) => '0x' + '0'.repeat(24) + String(a).toLowerCase().replace(/^0x/, '');
export async function verifyVosPayment(env, hash, from, to, minWei) {
  let rc;
  try { rc = await pub(env).getTransactionReceipt({ hash }); }
  catch (e) {
    if (e && /NotFound/i.test(String(e.name || '') + String(e.constructor && e.constructor.name || ''))) return { ok: false, pending: true };     // belum ada di blok
    return { ok: false, why: 'rpc:' + String((e && (e.shortMessage || e.message)) || e).replace(/[^\w .:-]/g, '').slice(0, 60) };               // galat RPC sungguhan: jangan disamarkan jadi "menunggu"
  }
  if (!rc || rc.status !== 'success') return { ok: false, why: 'tx_failed' };
  const token = String(env.TOKEN_ADDRESS || '').toLowerCase();
  let seen = '';
  for (const lg of rc.logs || []) {
    if (String(lg.address).toLowerCase() !== token || !lg.topics || lg.topics[0] !== TRANSFER_TOPIC || lg.topics.length < 3) continue;
    if (lg.topics[2].toLowerCase() === topicAddr(to) && !seen) seen = '0x' + lg.topics[1].slice(26);               // pengirim sebenarnya (untuk diagnosa)
    if (lg.topics[1].toLowerCase() !== topicAddr(from) || lg.topics[2].toLowerCase() !== topicAddr(to)) continue;
    let v = 0n; try { v = BigInt(lg.data); } catch (e) { continue; }
    if (v >= BigInt(minWei)) return { ok: true, amount: v.toString() };
  }
  return { ok: false, why: 'no_transfer', seen };
}

export async function blockNumber(env) { return Number(await pub(env).getBlockNumber()); }
// cari transfer VOS (from -> to, >= minWei) pada rentang blok [fromBlock, head]. RPC gratis membatasi rentang getLogs (±10 blok), jadi dipecah per 10 blok.
export async function findVosPayments(env, from, to, minWei, fromBlock, head) {
  const cli = pub(env), ev = { type: 'event', name: 'Transfer', inputs: [{ type: 'address', name: 'from', indexed: true }, { type: 'address', name: 'to', indexed: true }, { type: 'uint256', name: 'value' }] };
  const jobs = [];
  for (let s = fromBlock; s <= head; s += 10) jobs.push(cli.getLogs({ address: env.TOKEN_ADDRESS, event: ev, args: { from, to }, fromBlock: BigInt(s), toBlock: BigInt(Math.min(s + 9, head)) }));
  const out = [];
  for (const logs of await Promise.all(jobs)) for (const l of logs) if (BigInt(l.args.value) >= BigInt(minWei)) out.push({ tx: String(l.transactionHash).toLowerCase(), amount: l.args.value.toString(), block: Number(l.blockNumber) });
  return out.sort((a, b) => b.block - a.block);
}
export async function balanceOfAddr(env, addr) {                  // saldo VOS alamat mana pun (dalam VOS, 2 desimal)
  const v = await pub(env).readContract({ address: env.TOKEN_ADDRESS, abi: erc20Abi, functionName: 'balanceOf', args: [addr] });
  return Number(formatUnits(v, 18));
}
export async function getBalance(env) {                          // saldo VOS dompet game (dalam VOS)
  const v = await pub(env).readContract({ address: env.TOKEN_ADDRESS, abi: erc20Abi, functionName: 'balanceOf', args: [env.GAME_WALLET_ADDRESS] });
  return Number(formatUnits(v, 18));
}

export async function sendPayout(env, to, amountWei) {
  if (!env.GAME_WALLET_KEY) throw new Error('GAME_WALLET_KEY belum diisi');
  const account = privateKeyToAccount(env.GAME_WALLET_KEY.startsWith('0x') ? env.GAME_WALLET_KEY : '0x' + env.GAME_WALLET_KEY);
  if (!env.GAME_WALLET_ADDRESS || account.address.toLowerCase() !== env.GAME_WALLET_ADDRESS.toLowerCase()) throw new Error('kunci tidak cocok dengan alamat dompet game');
  const wallet = createWalletClient({ account, chain: chainOf(env), transport: http(env.RPC_URL || RPC_DEFAULT) });
  return await wallet.writeContract({ address: env.TOKEN_ADDRESS, abi: erc20Abi, functionName: 'transfer', args: [to, amountWei] });
}

export async function getReceipt(env, hash) {
  try {
    const r = await pub(env).getTransactionReceipt({ hash });
    return r.status === 'success' ? 'success' : 'reverted';
  } catch (e) { return 'pending'; }
}
