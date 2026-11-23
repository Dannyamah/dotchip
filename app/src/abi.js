// Minimal ABI codec for the calls this app makes. Return data is untrusted: every offset and length is
// bounds-checked and anything malformed throws.
//
// Types: address, bool, bytes32, uint<N>, string, bytes, <T>[], (T1,T2,...) tuples.
import { keccakHex } from '../../gateway/vendor/tapekit-kernel/keccak.js';

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });
const MAX_DYNAMIC = 16 * 1024 * 1024;
const MAX_ARRAY = 10_000;

export const strip0x = (h) => (String(h).startsWith('0x') ? String(h).slice(2) : String(h));
export function hexToBytes(hex) {
  const h = strip0x(hex);
  if (h.length % 2 || !/^[0-9a-fA-F]*$/.test(h)) throw new Error('abi: bad hex');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}
export const bytesToHex = (b) => '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const utf8 = (s) => te.encode(s);
export const keccak = (data) => keccakHex(typeof data === 'string' ? data : data);
export const selector = (sig) => keccakHex(sig).slice(0, 10);

// ---------------------------------------------------------------- type parsing

function splitTop(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const cache = new Map();
export function parseType(t) {
  if (typeof t !== 'string') return t;
  if (cache.has(t)) return cache.get(t);
  let r;
  if (t.endsWith('[]')) r = { kind: 'array', of: parseType(t.slice(0, -2)) };
  else if (t.startsWith('(')) r = { kind: 'tuple', of: splitTop(t.slice(1, -1)).map(parseType) };
  else if (t === 'string' || t === 'bytes') r = { kind: t };
  else if (t === 'address' || t === 'bool' || t === 'bytes32') r = { kind: t };
  else if (/^uint\d*$/.test(t)) r = { kind: 'uint', bits: Number(t.slice(4) || 256) };
  else throw new Error('abi: unsupported type ' + t);
  cache.set(t, r);
  return r;
}
const isDynamic = (p) => p.kind === 'string' || p.kind === 'bytes' || p.kind === 'array' || (p.kind === 'tuple' && p.of.some(isDynamic));
const headSize = (p) => (p.kind === 'tuple' && !isDynamic(p) ? p.of.reduce((n, q) => n + headSize(q), 0) : 32);

// ---------------------------------------------------------------- encoding (hex strings without 0x)

const word = (n) => {
  const v = BigInt(n);
  if (v < 0n || v >= 1n << 256n) throw new Error('abi: uint out of range');
  return v.toString(16).padStart(64, '0');
};
const padRight = (hex) => hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');

function encodeOne(p, v) {
  switch (p.kind) {
    case 'address':
      if (!/^0x[0-9a-fA-F]{40}$/.test(v)) throw new Error('abi: bad address ' + v);
      return v.slice(2).toLowerCase().padStart(64, '0');
    case 'bool': return word(v ? 1 : 0);
    case 'bytes32': {
      const h = strip0x(v);
      if (!/^[0-9a-fA-F]{64}$/.test(h)) throw new Error('abi: bad bytes32');
      return h.toLowerCase();
    }
    case 'uint': {
      const b = BigInt(v);
      if (b < 0n || b >= 1n << BigInt(p.bits)) throw new Error(`abi: uint${p.bits} out of range`);
      return word(b);
    }
    case 'string':
    case 'bytes': {
      const b = p.kind === 'string' ? te.encode(String(v)) : v instanceof Uint8Array ? v : hexToBytes(v);
      return word(b.length) + padRight(bytesToHex(b).slice(2));
    }
    case 'array': return word(v.length) + encodeList(v.map(() => p.of), v);
    case 'tuple': return encodeList(p.of, v);
  }
  throw new Error('abi: bad type');
}
function encodeList(types, values) {
  if (types.length !== values.length) throw new Error('abi: arity');
  const ps = types.map(parseType);
  const headLen = ps.reduce((n, p) => n + headSize(p), 0);
  let head = '', tail = '';
  ps.forEach((p, i) => {
    const enc = encodeOne(p, values[i]);
    if (isDynamic(p)) { head += word(headLen + tail.length / 2); tail += enc; } else head += enc;
  });
  return head + tail;
}

export const encode = (types, values) => '0x' + encodeList(types, values);

/** encodeCall('setTarget(bytes32,address,uint256)', [node, cpu, id]) */
export function encodeCall(sig, values = []) {
  const types = splitTop(sig.slice(sig.indexOf('(') + 1, -1));
  return selector(sig) + encodeList(types, values);
}

// ---------------------------------------------------------------- decoding

function u256(b, off) {
  if (!Number.isSafeInteger(off) || off < 0 || off + 32 > b.length) throw new Error('abi: out of bounds');
  let n = 0n;
  for (let i = 0; i < 32; i++) n = (n << 8n) | BigInt(b[off + i]);
  return n;
}
const toOff = (n) => { if (n > BigInt(MAX_DYNAMIC * 2)) throw new Error('abi: offset too large'); return Number(n); };

function decodeOne(p, b, base, off) {
  switch (p.kind) {
    case 'address': {
      const n = u256(b, off);
      if (n >> 160n) throw new Error('abi: dirty address');
      return '0x' + n.toString(16).padStart(40, '0');
    }
    case 'bool': { const n = u256(b, off); if (n > 1n) throw new Error('abi: bad bool'); return n === 1n; }
    case 'bytes32': if (off + 32 > b.length) throw new Error('abi: out of bounds'); return bytesToHex(b.subarray(off, off + 32));
    case 'uint': { const n = u256(b, off); if (n >> BigInt(p.bits)) throw new Error('abi: dirty uint'); return n; }
  }
  // dynamic: `off` points to the offset word, relative to `base`
  const at = isDynamic(p) ? base + toOff(u256(b, off)) : off;
  switch (p.kind) {
    case 'string':
    case 'bytes': {
      const len = toOff(u256(b, at));
      if (len > MAX_DYNAMIC || at + 32 + len > b.length) throw new Error('abi: bad length');
      const raw = b.slice(at + 32, at + 32 + len);
      return p.kind === 'string' ? td.decode(raw) : bytesToHex(raw);
    }
    case 'array': {
      const n = toOff(u256(b, at));
      if (n > MAX_ARRAY) throw new Error('abi: array too long');
      return decodeList(Array(n).fill(p.of), b, at + 32);
    }
    case 'tuple': return decodeList(p.of, b, at);
  }
  throw new Error('abi: bad type');
}
function decodeList(types, b, base) {
  let off = base;
  return types.map((t) => {
    const p = parseType(t);
    const v = decodeOne(p, b, base, off);
    off += headSize(p);
    return v;
  });
}

/** decode(['uint256','string'], '0x…') → [1n, 'x'] */
export function decode(types, hex) {
  const b = hexToBytes(hex);
  return decodeList(types, b, 0);
}
