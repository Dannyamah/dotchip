// Local fork only (config.local): a built-in "Fork test wallet" so the app can be tried without a browser
// extension. It sends transactions through anvil as an impersonated account funded with fake OKB.
// It never exists in a mainnet build's config, and anvil_* methods don't exist on real nodes.
export function installForkWallet(cfg) {
  if (!cfg.local) return;
  const url = cfg.rpcs[0];
  const rpc = async (method, params = []) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const j = await r.json();
    if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; }
    return j.result;
  };
  const newAddr = () => '0x' + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, '0')).join('');
  let acct;
  try { acct = localStorage.getItem('dotchip.fork.account'); } catch {}
  const handlers = {};
  async function use(a) {
    acct = a.toLowerCase();
    try { localStorage.setItem('dotchip.fork.account', acct); } catch {}
    await rpc('anvil_impersonateAccount', [acct]);
    const bal = BigInt(await rpc('eth_getBalance', [acct, 'latest']));
    if (bal < 10n ** 18n) await rpc('anvil_setBalance', [acct, '0x8AC7230489E80000']); // 10 fake OKB
    (handlers.accountsChanged || []).forEach((f) => f([acct]));
    return acct;
  }
  const provider = {
    async request({ method, params = [] }) {
      if (method === 'eth_requestAccounts') return [acct || (await use(newAddr()))];
      if (method === 'eth_accounts') return acct ? [acct] : [];
      if (method === 'eth_chainId') return '0x' + cfg.chainId.toString(16);
      if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') return null;
      if (method === 'eth_sendTransaction') {
        if (!confirm(`Fork test wallet\n\nSend this transaction from ${acct}?\nValue: ${Number(BigInt(params[0].value || 0)) / 1e18} OKB (fake)`)) {
          const e = new Error('User rejected the request.'); e.code = 4001; throw e;
        }
        await rpc('anvil_impersonateAccount', [acct]);
        return rpc(method, [{ ...params[0], from: acct }]);
      }
      return rpc(method, params);
    },
    on(ev, f) { (handlers[ev] ||= []).push(f); },
    removeListener() {},
  };
  const detail = Object.freeze({ info: { uuid: 'dotchip-fork', name: 'Fork test wallet', icon: 'data:,', rdns: 'xyz.dotchip.fork' }, provider });
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
  // Console helpers for testing several accounts: forkWallet.newAccount(), forkWallet.use('0x…')
  window.forkWallet = { newAccount: () => use(newAddr()), use, get account() { return acct; } };
}
