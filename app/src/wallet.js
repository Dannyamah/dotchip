// Wallet connection (EIP-6963 discovery, OKX Wallet preferred) and transaction sending.
// Every transaction is simulated against a public node first, so a revert shows a readable reason
// before the wallet ever opens.
import { decode, selector } from './abi.js';
import { t } from './i18n.js';

const providers = new Map(); // rdns → { info, provider }
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = e.detail;
    if (d?.info?.rdns && d.provider) providers.set(d.info.rdns, d);
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}

export function listWallets() {
  const list = [...providers.values()].map((d) => ({ id: d.info.rdns, name: d.info.name, icon: d.info.icon, provider: d.provider }));
  if (!list.length && typeof window !== 'undefined') {
    const p = window.okxwallet || window.ethereum;
    if (p) list.push({ id: 'injected', name: window.okxwallet ? 'OKX Wallet' : 'Browser wallet', icon: '', provider: p });
  }
  // OKX Wallet first: it's the native wallet of X Layer
  return list.sort((a, b) => (b.id === 'com.okex.wallet') - (a.id === 'com.okex.wallet'));
}

// ---------------------------------------------------------------- error decoding

const ERRORS = [
  // DotChip
  'OnlyController()', 'Unavailable()', 'NotLive()', 'HostTaken()', 'NotAuthorized()', 'BadDuration()', 'NotTopLevel()',
  'SubnamesClosed()', 'PolicyDenied()', 'WrongPayment()', 'NotACircuit()', 'NotCircuitHolder()', 'BadPolicyCircuit()',
  'TimelockActive()', 'NoPendingController()', 'ZeroAddress()', 'TransferFailed()', 'InvalidLabel()',
  // Registrar
  'BadYears()', 'IsReserved()', 'NotReserved()', 'Underpaid(uint256)', 'RefundFailed()', 'ListFrozen()',
  'NotEnoughGasForCircuit()',
  // OpenZeppelin
  'ERC721InvalidReceiver(address)', 'ERC721NonexistentToken(uint256)', 'ERC721InsufficientApproval(address,uint256)',
  'ERC1155InvalidReceiver(address)', 'ReentrancyGuardReentrantCall()',
];
const BY_SEL = new Map(ERRORS.map((sig) => [selector(sig), sig]));

export function explainRevert(err) {
  const data = findRevertData(err);
  if (data && data.length >= 10) {
    const sel = data.slice(0, 10).toLowerCase();
    if (sel === '0x08c379a0') {
      try { return decode(['string'], '0x' + data.slice(10))[0]; } catch {}
    }
    const sig = BY_SEL.get(sel);
    if (sig) {
      const name = sig.slice(0, sig.indexOf('('));
      const msg = t('err.' + name);
      return msg === 'err.' + name ? name : msg;
    }
    return t('err.unknown', { sel });
  }
  const m = String(err?.message || err || '');
  if (err?.code === 4001 || /user (rejected|denied)|rejected the request/i.test(m)) return t('err.rejected');
  if (/insufficient funds/i.test(m)) return t('err.funds');
  return m.replace(/^execution reverted:?\s*/i, '') || t('err.generic');
}
function findRevertData(err) {
  for (let e = err, i = 0; e && i < 5; e = e.cause || e.error || e.data?.originalError, i++) {
    if (typeof e.data === 'string' && /^0x[0-9a-f]{8}/i.test(e.data)) return e.data;
    if (typeof e.data?.data === 'string') return e.data.data;
  }
  return null;
}

// ---------------------------------------------------------------- wallet session

export function createWallet({ rpc, chain }) {
  let provider = null;
  let account = null;
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => f({ account, provider }));
  // One set of wallet listeners at a time, removed on disconnect, so a disconnected wallet can't push an
  // account back in and reconnecting doesn't stack duplicate handlers.
  let watching = null;
  const onAccounts = (a) => { account = a?.[0]?.toLowerCase() || null; emit(); };
  const onChain = () => emit();
  function watch(p) { p.on?.('accountsChanged', onAccounts); p.on?.('chainChanged', onChain); watching = p; }
  function unwatch() {
    if (!watching) return;
    watching.removeListener?.('accountsChanged', onAccounts);
    watching.removeListener?.('chainChanged', onChain);
    watching = null;
  }

  async function connect(choice) {
    const w = choice || listWallets()[0];
    if (!w) throw new Error(t('err.no-wallet'));
    unwatch();
    provider = w.provider;
    const accts = await provider.request({ method: 'eth_requestAccounts' });
    account = accts?.[0]?.toLowerCase() || null;
    watch(provider);
    try { localStorage.setItem('dotchip.wallet', w.id); } catch {}
    emit();
    return account;
  }

  async function ensureChain() {
    const hex = '0x' + chain.chainId.toString(16);
    const cur = await provider.request({ method: 'eth_chainId' });
    if (Number(cur) === chain.chainId) return;
    try {
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    } catch (e) {
      if (e?.code !== 4902 && !/unrecognized|not added|unknown chain/i.test(e?.message || '')) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: chain.publicRpcs, blockExplorerUrls: [chain.explorer] }] });
    }
  }

  /**
   * Simulate, then send through the wallet, then wait for the receipt on our own node.
   * Returns the receipt; throws an Error with a readable message on revert or rejection.
   */
  async function send({ to, data, value = 0n }) {
    if (!provider || !account) throw new Error(t('err.connect-first'));
    await ensureChain();
    const tx = { from: account, to, data, value: '0x' + BigInt(value).toString(16) };
    let gas;
    try {
      await rpc.request('eth_call', [tx, 'latest']);
      gas = await rpc.estimate(tx);
    } catch (e) {
      throw new Error(explainRevert(e));
    }
    let hash;
    try {
      hash = await provider.request({ method: 'eth_sendTransaction', params: [{ ...tx, gas: '0x' + ((gas * 13n) / 10n + 10_000n).toString(16) }] });
    } catch (e) {
      throw new Error(explainRevert(e));
    }
    const r = await rpc.receipt(hash);
    if (r.status !== '0x1') {
      const e = new Error(t('err.reverted'));
      e.hash = hash;
      throw e;
    }
    r.hash = hash;
    return r;
  }

  return {
    connect, send, ensureChain,
    get account() { return account; },
    get connected() { return !!account; },
    onChange: (f) => (listeners.add(f), () => listeners.delete(f)),
    disconnect() { unwatch(); account = null; provider = null; try { localStorage.removeItem('dotchip.wallet'); } catch {} emit(); },
    async reconnect() {
      let id; try { id = localStorage.getItem('dotchip.wallet'); } catch {}
      if (!id) return null;
      const w = listWallets().find((x) => x.id === id);
      if (!w) return null;
      const accts = await w.provider.request({ method: 'eth_accounts' }).catch(() => []);
      if (!accts?.length) return null;
      return connect(w);
    },
  };
}
