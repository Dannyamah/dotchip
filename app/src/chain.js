// DotChip, TapeOut and TapeKit contracts: reads and transaction builders.
import { encodeCall, keccak, hexToBytes, bytesToHex, utf8 } from './abi.js';

export const ZERO = '0x0000000000000000000000000000000000000000';
export const ZERO32 = '0x' + '0'.repeat(64);
export const STATUS = ['none', 'ok', 'stale', 'missing', 'listed'];
export const TEXT_KEYS = ['description', 'url', 'avatar', 'com.twitter', 'com.github', 'email'];
export const YEAR = 365 * 86400;

// ---------------------------------------------------------------- labels (mirror of contracts/src/lib/Labels.sol)

export function labelError(label, min = 3) {
  if (label.length < min) return 'label.short';
  if (label.length > 32) return 'label.long';
  if (!/^[a-z0-9-]+$/.test(label)) return 'label.chars';
  if (label.startsWith('-') || label.endsWith('-')) return 'label.hyphen-edge';
  if (label.includes('--')) return 'label.double-hyphen';
  return null;
}
export const cleanLabel = (s) => String(s || '').trim().toLowerCase().replace(/\.chip$/, '').replace(/\.dotchip\.xyz$/, '');

const cat = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
export const ROOT_NODE = keccak(cat(new Uint8Array(32), hexToBytes(keccak('chip'))));
export const nodeOf = (label) => keccak(cat(hexToBytes(ROOT_NODE), hexToBytes(keccak(label))));
export const subnodeOf = (parent, label) => keccak(cat(hexToBytes(parent), hexToBytes(keccak(label))));

// ---------------------------------------------------------------- reads

export function createChain(cfg, rpc) {
  const D = cfg.dotchip, R = cfg.registrar;
  const deployed = /^0x[0-9a-fA-F]{40}$/.test(D || '') && /^0x[0-9a-fA-F]{40}$/.test(R || '');

  async function lookup(label) {
    const node = nodeOf(label);
    const [avail, reserved, price, info, owner] = await rpc.many([
      [D, 'available(string)', [label], ['bool']],
      [R, 'reserved(bytes32)', [keccak(label)], ['bool']],
      [R, 'price(string,uint256)', [label, 1], ['uint256', 'uint8']],
      [D, 'nameInfo(bytes32)', [node], ['bytes32', 'string', 'uint64', 'uint64', 'bool', 'bool']],
      [D, 'ownerOf(uint256)', [BigInt(node)], ['address']],
    ]);
    if (!avail.ok) throw avail.error;
    const [, , expires, version, live, held] = info.ok ? info.value : [];
    return {
      label, node,
      available: avail.value && !(reserved.ok && reserved.value),
      reserved: reserved.ok && reserved.value,
      hostTaken: !avail.value && !held, // a subname like `my.site` occupies `my-site`
      yearly: price.ok ? price.value[0] : null,
      tier: price.ok ? Number(price.value[1]) : null,
      expires: Number(expires || 0n), version: Number(version || 0n), live: !!live, held: !!held,
      owner: owner.ok && held ? owner.value : null,
    };
  }

  async function record(node) {
    const calls = [
      [D, 'ownerOf(uint256)', [BigInt(node)], ['address']],
      [D, 'nameOf(bytes32)', [node], ['string']],
      [D, 'hostLabelOf(bytes32)', [node], ['string']],
      [D, 'nameInfo(bytes32)', [node], ['bytes32', 'string', 'uint64', 'uint64', 'bool', 'bool']],
      [D, 'targetOf(bytes32)', [node], ['(address,uint256)']],
      [D, 'targetStatus(bytes32)', [node], ['uint8']],
      [D, 'addrOf(bytes32)', [node], ['address']],
      [D, 'policyOf(bytes32)', [node], ['(address,uint256,uint96,address)']],
      ...TEXT_KEYS.map((k) => [D, 'text(bytes32,string)', [node, k], ['string']]),
    ];
    const r = await rpc.many(calls);
    if (!r[3].ok) throw r[3].error;
    const [parent, label, expires, version, live, held] = r[3].value;
    if (Number(version) === 0) return null;
    const [tp, tid] = r[4].ok ? r[4].value : [ZERO, 0n];
    const [pp, pid, pprice, pgate] = r[7].ok ? r[7].value : [ZERO, 0n, 0n, ZERO];
    const text = {};
    TEXT_KEYS.forEach((k, i) => { const x = r[8 + i]; if (x.ok && x.value) text[k] = x.value; });
    return {
      node, parent, label, isTop: parent === ROOT_NODE,
      owner: r[0].ok ? r[0].value : null, name: r[1].ok ? r[1].value : '', host: r[2].ok ? r[2].value : '',
      expires: Number(expires), live, held,
      target: tp === ZERO ? null : { processor: tp, tokenId: tid },
      status: STATUS[r[5].ok ? Number(r[5].value) : 0] || 'none',
      addr: r[6].ok && r[6].value !== ZERO ? r[6].value : null,
      policy: pp === ZERO ? null : { processor: pp, circuitId: pid, price: pprice, gateToken: pgate === ZERO ? null : pgate },
      text,
    };
  }

  async function myNames(account) {
    const n = Number(await rpc.call(D, 'balanceOf(address)', [account], ['uint256']));
    const ids = await rpc.many(Array.from({ length: Math.min(n, 200) }, (_, i) => [D, 'tokenOfOwnerByIndex(address,uint256)', [account, i], ['uint256']]));
    const nodes = ids.filter((x) => x.ok).map((x) => '0x' + x.value.toString(16).padStart(64, '0'));
    const recs = await Promise.all(nodes.map((node) => record(node).catch(() => null)));
    return recs.filter(Boolean);
  }

  /** The pricing circuit's answer for a label length, straight from the processor (for the "priced by a circuit" panel). */
  async function pricingEval(len) {
    const input = bytesToHex(new Uint8Array([len & 0x3f]));
    const out = await rpc.call(cfg.processor, 'eval(uint256,bytes)', [cfg.circuits.pricing, input], ['bytes']);
    return { input: len & 0x3f, output: hexToBytes(out)[0] & 3 };
  }

  async function policyView(parent, label, caller) {
    const [inputs, allowed] = await rpc.many([
      [D, 'policyInputs(bytes32,string,address)', [parent, label, caller], ['bytes']],
      [D, 'checkPolicy(bytes32,string,address)', [parent, label, caller], ['bool']],
    ]);
    const b = inputs.ok ? hexToBytes(inputs.value) : new Uint8Array(2);
    const bits = (b[0] | (b[1] << 8)) >>> 0;
    return { bits, allowed: allowed.ok && allowed.value };
  }

  const primaryName = (a) => rpc.call(D, 'primaryName(address)', [a], ['string']).catch(() => '');
  const owed = (a) => rpc.call(D, 'owed(address)', [a], ['uint256']).catch(() => 0n);
  const holderOf = (processor, id) => rpc.call(processor, 'ownerOf(uint256)', [id], ['address']);

  // ---------------------------------------------------------------- tx builders ({ to, data, value })
  const tx = (to, sig, args, value = 0n) => ({ to, data: encodeCall(sig, args), value });
  const w = {
    register: (label, owner, years, value) => tx(R, 'register(string,address,uint256)', [label, owner, years], value),
    renew: (label, years, value) => tx(R, 'renew(string,uint256)', [label, years], value),
    setTarget: (node, processor, id) => tx(D, 'setTarget(bytes32,address,uint256)', [node, processor, id]),
    clearTarget: (node) => tx(D, 'clearTarget(bytes32)', [node]),
    setAddr: (node, a) => tx(D, 'setAddr(bytes32,address)', [node, a]),
    setText: (node, k, v) => tx(D, 'setText(bytes32,string,string)', [node, k, v]),
    setPrimary: (node) => tx(D, 'setPrimary(bytes32)', [node]),
    setPolicy: (node, processor, id, price, gate) => tx(D, 'setPolicy(bytes32,address,uint256,uint96,address)', [node, processor, id, price, gate || ZERO]),
    setAllowlist: (node, accounts, allowed) => tx(D, 'setAllowlist(bytes32,address[],bool)', [node, accounts, allowed]),
    registerSub: (parent, label, to, value) => tx(D, 'registerSub(bytes32,string,address)', [parent, label, to], value),
    withdraw: () => tx(D, 'withdraw()', []),
  };

  return { cfg, rpc, deployed, lookup, record, myNames, pricingEval, policyView, primaryName, owed, holderOf, tx: w };
}

export const fmtOKB = (wei, digits = 4) => {
  if (wei === null || wei === undefined) return '—';
  const s = (Number(wei) / 1e18).toFixed(digits).replace(/\.?0+$/, '');
  return s === '' ? '0' : s;
};
export const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
export const sameAddr = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export { utf8 };
