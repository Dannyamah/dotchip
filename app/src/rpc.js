// Read-only JSON-RPC over public X Layer nodes (falls back node by node). Writes go through the wallet.
import { decode, encodeCall } from './abi.js';

export function createRpc(urls, { timeoutMs = 15_000 } = {}) {
  let id = 0;
  async function request(method, params = []) {
    let last;
    for (const url of urls) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: ctl.signal });
        if (!r.ok) throw new Error(`rpc ${r.status}`);
        const j = await r.json();
        if (j.error) {
          const e = new Error(j.error.message || 'rpc error');
          e.data = typeof j.error.data === 'string' ? j.error.data : j.error.data?.data;
          e.rpc = true;
          throw e; // a revert is an answer, not a node failure: don't try the next node
        }
        return j.result;
      } catch (e) {
        if (e.rpc) throw e;
        last = e;
      } finally {
        clearTimeout(t);
      }
    }
    throw last || new Error('rpc: no nodes');
  }

  /** call(to, 'fn(types)', args, ['ret types'], { from, value }) */
  async function call(to, sig, args, returns, { from, value, block = 'latest' } = {}) {
    const data = encodeCall(sig, args);
    const tx = { to, data };
    if (from) tx.from = from;
    if (value) tx.value = '0x' + BigInt(value).toString(16);
    const hex = await request('eth_call', [tx, block]);
    if (!returns) return hex;
    const out = decode(returns, hex);
    return returns.length === 1 ? out[0] : out;
  }

  /** Several calls; each result is { ok, value } or { ok: false, error } (never throws for one bad call). */
  const many = (list) => Promise.all(list.map(([to, sig, args, returns, opts]) => call(to, sig, args, returns, opts).then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }))));

  async function receipt(hash, { timeoutMs: wait = 180_000, pollMs = 1500 } = {}) {
    const end = Date.now() + wait;
    while (Date.now() < end) {
      const r = await request('eth_getTransactionReceipt', [hash]).catch(() => null);
      if (r) return r;
      await new Promise((ok) => setTimeout(ok, pollMs));
    }
    throw new Error('Timed out waiting for the transaction. It may still confirm: check the explorer.');
  }

  return {
    urls, request, call, many, receipt,
    balance: async (a) => BigInt(await request('eth_getBalance', [a, 'latest'])),
    code: (a) => request('eth_getCode', [a, 'latest']),
    chainId: async () => Number(await request('eth_chainId')),
    gasPrice: async () => BigInt(await request('eth_gasPrice')),
    estimate: async (tx) => BigInt(await request('eth_estimateGas', [tx])),
  };
}
