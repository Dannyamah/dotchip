// Reads the DotChip registry and FabX's site registry on X Layer. Responses are untrusted input: every
// offset and length is bounds-checked, and anything malformed throws.
import { keccakHex } from '../vendor/tapekit-kernel/index.js';
import { encodeCall } from '../vendor/tapekit-kernel/abi.js';

export const FABX_OPENER = '0x660bC10AD3383D8B1dcec33Ed7A345EB5F68Bf18'; // FabX's container opener (verified 20 Nov 2026)
export const FABX_SITES = '0x687A4B7d5468b652D87E5A3Fc02da0d76EEDD04D'; // FabX DeWEB registry: site(container) → CID
export const DEFAULT_RPCS = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];

const sel = (sig) => keccakHex(sig).slice(0, 10);
const SEL = {
  resolveHost: sel('resolveHost(string)'),
  accountOf: sel('accountOf(address,uint256)'),
  site: sel('site(address)'),
};

export const STATUS = ['none', 'ok', 'stale', 'missing', 'listed'];

async function ethCall(rpcs, to, data, fetchImpl = fetch) {
  let lastErr;
  for (const url of rpcs) {
    try {
      const r = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
      });
      if (!r.ok) throw new Error(`rpc ${r.status}`);
      const j = await r.json();
      if (j.error) throw new Error(`rpc: ${j.error.message || 'error'}`);
      if (typeof j.result !== 'string' || !/^0x[0-9a-fA-F]*$/.test(j.result)) throw new Error('rpc: bad result');
      return j.result.slice(2);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('rpc: no nodes');
}

// ---------------------------------------------------------------- decoding helpers (hex string, no 0x)
const wordAt = (hex, i) => {
  if (hex.length < (i + 1) * 64) throw new Error('abi: short');
  return hex.slice(i * 64, (i + 1) * 64);
};
const big = (w) => BigInt('0x' + w);
const addr = (w) => {
  if (!/^0{24}/.test(w)) throw new Error('abi: bad address');
  return '0x' + w.slice(24);
};
function strAt(hex, byteOffset) {
  if (byteOffset % 32 !== 0) throw new Error('abi: misaligned');
  const start = byteOffset * 2;
  if (hex.length < start + 64) throw new Error('abi: short string');
  const len = Number(big(hex.slice(start, start + 64)));
  if (len > 1024) throw new Error('abi: string too long');
  const body = hex.slice(start + 64, start + 64 + len * 2);
  if (body.length !== len * 2) throw new Error('abi: short string');
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = parseInt(body.substr(i * 2, 2), 16);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** DotChip.resolveHost(hostLabel) → { node, live, owner, name, expires, processor, tokenId, status, addr } or null */
export async function resolveHost({ rpcs = DEFAULT_RPCS, registry, fetchImpl }, hostLabel) {
  const hex = await ethCall(rpcs, registry, encodeCall(SEL.resolveHost, ['string'], [hostLabel]), fetchImpl);
  const base = Number(big(wordAt(hex, 0))); // offset of the tuple
  if (base !== 32) throw new Error('abi: bad tuple offset');
  const t = hex.slice(64); // tuple head starts here; inner offsets are relative to it
  const node = '0x' + wordAt(t, 0);
  if (/^0x0{64}$/.test(node)) return null;
  const statusIdx = Number(big(wordAt(t, 7)));
  return {
    node,
    live: big(wordAt(t, 1)) === 1n,
    owner: addr(wordAt(t, 2)),
    name: strAt(t, Number(big(wordAt(t, 3)))),
    expires: Number(big(wordAt(t, 4))),
    processor: addr(wordAt(t, 5)),
    tokenId: big(wordAt(t, 6)),
    status: STATUS[statusIdx] || 'unknown',
    addr: addr(wordAt(t, 8)),
  };
}

/** FabX site for a circuit: its FabX container, if that container has a published CID. */
export async function fabxSite({ rpcs = DEFAULT_RPCS, fetchImpl }, processor, tokenId) {
  const acct = await ethCall(rpcs, FABX_OPENER, encodeCall(SEL.accountOf, ['address', 'uint256'], [processor, tokenId]), fetchImpl);
  const container = addr(wordAt(acct, 0));
  const hex = await ethCall(rpcs, FABX_SITES, encodeCall(SEL.site, ['address'], [container]), fetchImpl);
  if (hex.length < 64) return null;
  const cid = strAt(hex, Number(big(wordAt(hex, 0))));
  return cid ? { container, cid } : null;
}
