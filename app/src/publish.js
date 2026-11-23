// Publishing a DeWEB site the TapeKit way, then naming it.
//
//   circuit    a TapeOut circuit NFT you hold (we can tape out a 1-gate one on processor #344 for ~0.0026 OKB)
//   container  its ERC-6551 account, opened once through TapeKit's opener (0.08 OKB on X Layer)
//   activation DomainBinding.bind("<id>.2.<cpu>.tape", container, months): free on X Layer
//   files      SiteRegistry.putFile / appendChunk, ≤ 24,000 bytes per transaction
//
// Everything is idempotent: each step checks the chain first, so a refresh or a failed transaction resumes
// where it stopped instead of paying twice. Files already on-chain with the same SHA-256 are skipped.
import { encodeCall, bytesToHex, hexToBytes } from './abi.js';
import { ZERO } from './chain.js';

export const CHUNK = 24_000;
export const MAX_FILE = 350 * CHUNK;
// The smallest useful circuit: one NAND gate wired as NOT(in0). 7 bytes per gate: 00 | a (3 B) | b (3 B); signal 2 = input 0.
export const SITE_NETLIST = '0x00000002000002';

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const tx = (to, sig, args, value = 0n) => ({ to, data: encodeCall(sig, args), value });

export async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(d));
}

const TYPES = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  txt: 'text/plain', md: 'text/markdown', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff',
  ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm',
  xml: 'application/xml', webmanifest: 'application/manifest+json', pdf: 'application/pdf',
};
export const typeOf = (path) => TYPES[(path.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

/** Same rules as TapeKit's normalizePath: no leading slash, no `.`/`..` segments, no control characters. */
export function cleanPath(p) {
  const s = String(p).normalize('NFC').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
  if (!s || /[\0-\x1f\x7f]/.test(s) || s.split('/').some((x) => x === '.' || x === '..' || x === '')) return null;
  return s;
}

/**
 * files: [{ path, bytes: Uint8Array, contentType? }] → plan with hashes, chunks and warnings.
 * A folder upload's common top directory is stripped so `my-site/index.html` becomes `index.html`.
 */
export async function planSite(files) {
  const list = files.filter((f) => !/(^|\/)\.(DS_Store|git)(\/|$)|(^|\/)Thumbs\.db$/.test(f.path));
  const parts = list.map((f) => String(f.path).replace(/\\/g, '/').replace(/^\/+/, '').split('/'));
  const top = parts.length && parts.every((p) => p.length > 1 && p[0] === parts[0][0]) ? parts[0][0] + '/' : '';
  const out = [];
  const warnings = [];
  for (const f of list) {
    const path = cleanPath(String(f.path).replace(/\\/g, '/').replace(/^\/+/, '').slice(top.length));
    if (!path) { warnings.push({ key: 'warn.bad-path', path: f.path }); continue; }
    if (f.bytes.length > MAX_FILE) { warnings.push({ key: 'warn.too-big', path }); continue; }
    const contentType = f.contentType || typeOf(path);
    out.push({ path, contentType, bytes: f.bytes, size: f.bytes.length, sha: await sha256(f.bytes), chunks: Math.max(1, Math.ceil(f.bytes.length / CHUNK)) });
    if (/^text\/html/.test(contentType)) {
      const html = new TextDecoder().decode(f.bytes);
      if (/<script[^>]+src=["']?(https?:)?\/\//i.test(html)) warnings.push({ key: 'warn.offchain-script', path });
      if (/(href|src)=["']\/(?!\/)/i.test(html)) warnings.push({ key: 'warn.absolute-path', path });
    }
  }
  if (!out.some((f) => f.path === 'index.html')) warnings.push({ key: 'warn.no-index' });
  out.sort((a, b) => (a.path === 'index.html') - (b.path === 'index.html')); // index.html last: the site goes live complete
  return { files: out, warnings, bytes: out.reduce((n, f) => n + f.size, 0), txs: out.reduce((n, f) => n + f.chunks, 0) };
}

export function createPublisher(cfg, rpc) {
  const P = cfg.tapekit;

  async function circuitCosts(processor = cfg.processor) {
    const transistors = await rpc.call(processor, 'transistors()', [], ['address']);
    const [mintPrice, protocolFee, tapeFee, openFee, bindFee] = await Promise.all([
      rpc.call(transistors, 'mintPrice()', [], ['uint256']),
      rpc.call(transistors, 'protocolFee()', [], ['uint256']),
      rpc.call(processor, 'TAPEOUT_FEE()', [], ['uint256']),
      rpc.call(P.opener, 'FEE()', [], ['uint256']),
      rpc.call(P.binding, 'monthlyFee()', [], ['uint256']).catch(() => 0n),
    ]);
    return { transistors, nand: mintPrice + protocolFee, tapeFee, openFee, bindFee };
  }

  /** Where a circuit stands: holder, container, opened, activated, files. */
  async function circuitState(processor, id, account) {
    const [holder, container, opened] = await Promise.all([
      rpc.call(processor, 'ownerOf(uint256)', [id], ['address']).catch(() => null),
      rpc.call(P.opener, 'accountOf(address,uint256)', [processor, id], ['address']),
      rpc.call(P.opener, 'isOpened(address,uint256)', [processor, id], ['bool']).catch(() => false),
    ]);
    const [live, paths] = await Promise.all([
      rpc.call(P.binding, 'isContainerLive(address)', [container], ['bool']).catch(() => false),
      rpc.call(P.registry, 'pathCount(address)', [container], ['uint256']).catch(() => 0n),
    ]);
    return { holder, container, opened, live, paths: Number(paths), mine: !!account && !!holder && holder.toLowerCase() === account.toLowerCase() };
  }

  /**
   * Can this account receive the ERC-1155 gate token a tape-out mints? Plain accounts always can. Contract and
   * EIP-7702 smart accounts can only if they implement onERC1155Received (OKX Wallet's smart account does);
   * we ask the account itself instead of guessing from its type.
   */
  async function accountKind(account) {
    const code = await rpc.code(account);
    if (!code || code === '0x') return 'eoa';
    const ret = await rpc.call(account, 'onERC1155Received(address,address,uint256,uint256,bytes)', [account, account, 0, 1, '0x'], null, { from: cfg.processor }).catch(() => '0x');
    return String(ret).toLowerCase().startsWith('0xf23a6e61') ? 'smart-ok' : 'cant-receive';
  }

  /** Tape out the 1-gate site circuit. Returns the new circuit id from the processor's Transfer(0 → you) log. */
  async function newCircuit(send, account, { onStep } = {}) {
    const processor = cfg.processor;
    const c = await circuitCosts(processor);
    const have = await rpc.call(c.transistors, 'balanceOf(address,uint256)', [account, 0], ['uint256']);
    if (have < 1n) {
      onStep?.('mint');
      await send(tx(c.transistors, 'mint(uint256,uint256)', [0, 1], c.nand));
    }
    onStep?.('tapeout');
    const r = await send(tx(processor, 'tapeout(bytes,uint32,uint32)', [SITE_NETLIST, 1, 1], c.tapeFee));
    const me = account.toLowerCase().slice(2);
    const log = r.logs.find((l) => l.address.toLowerCase() === processor.toLowerCase() && l.topics[0] === TRANSFER && l.topics.length === 4 && BigInt(l.topics[1]) === 0n && l.topics[2].toLowerCase().endsWith(me));
    if (!log) throw new Error('Tape-out confirmed but no circuit id was found in the receipt.');
    return { processor, id: BigInt(log.topics[3]) };
  }

  const openTx = (processor, id, fee) => tx(P.opener, 'open(address,uint256)', [processor, id], fee);
  const bindTx = (name, container, months, fee) => tx(P.binding, 'bind(string,address,uint256)', [name, container, months], fee * BigInt(months));

  /** Files that still need writing, with resume points: [{ file, from }] where `from` is the next chunk index. */
  async function pending(container, plan) {
    const infos = await rpc.many(plan.files.map((f) => [P.registry, 'fileInfo(address,string)', [container, f.path], ['uint32', 'string', 'bytes32', 'uint40', 'uint256']]));
    const out = [];
    plan.files.forEach((f, i) => {
      const x = infos[i];
      if (!x.ok) return out.push({ file: f, from: 0 });
      const [size, ct, sha, , chunks] = x.value;
      const n = Number(chunks);
      if (n === f.chunks && Number(size) === f.size && sha.toLowerCase() === f.sha && ct === f.contentType) return; // already there
      // same file declared, partly written: continue from the next chunk
      if (n > 0 && n < f.chunks && sha.toLowerCase() === f.sha && ct === f.contentType && Number(size) === n * CHUNK) return out.push({ file: f, from: n });
      out.push({ file: f, from: 0 });
    });
    return out;
  }

  function chunkTx(container, f, i) {
    const part = f.bytes.subarray(i * CHUNK, (i + 1) * CHUNK);
    if (i === 0) return tx(P.registry, 'putFile(address,string,string,bytes32,bytes)', [container, f.path, f.contentType, f.sha, part]);
    return tx(P.registry, 'appendChunk(address,string,uint256,bytes)', [container, f.path, i, part]);
  }

  async function writeFiles(send, container, plan, { onProgress } = {}) {
    const todo = await pending(container, plan);
    const total = todo.reduce((n, x) => n + x.file.chunks - x.from, 0);
    let done = 0;
    onProgress?.({ done, total, skipped: plan.files.length - todo.length });
    for (const { file, from } of todo) {
      for (let i = from; i < file.chunks; i++) {
        await send(chunkTx(container, file, i));
        onProgress?.({ done: ++done, total, path: file.path });
      }
    }
    return { written: total, skipped: plan.files.length - todo.length };
  }

  const fallbackTx = (container, path) => tx(P.registry, 'setFallback(address,string)', [container, path]);

  /** TapeKit's own name for a circuit's site: "<id>.<area>.<cpu number>", area 2 = X Layer. */
  async function cpuNumber(processor) {
    if (processor.toLowerCase() === cfg.processor.toLowerCase() && cfg.cpuNumber != null) return cfg.cpuNumber;
    const key = 'dotchip.cpu.' + processor.toLowerCase();
    try { const hit = localStorage.getItem(key); if (hit) return Number(hit); } catch {}
    const n = Number(await rpc.call(cfg.factory, 'cpuCount()', [], ['uint256']));
    for (let from = 0; from < n; from += 25) {
      const batch = await rpc.many(Array.from({ length: Math.min(25, n - from) }, (_, k) => [cfg.factory, 'cpuAt(uint256)', [from + k], ['address']]));
      const k = batch.findIndex((x) => x.ok && x.value.toLowerCase() === processor.toLowerCase());
      if (k >= 0) { try { localStorage.setItem(key, String(from + k)); } catch {} return from + k; }
    }
    throw new Error('Processor not found in the TapeOut factory.');
  }

  return { circuitCosts, circuitState, accountKind, newCircuit, openTx, bindTx, pending, writeFiles, fallbackTx, cpuNumber, chunkTx };
}

/** Parse what people paste for an existing site: "1.2.344", "1.2.344.tape", "0xProcessor#1", a tapekit.org URL. */
export function parseSiteRef(s) {
  const v = String(s || '').trim().toLowerCase();
  let m = v.match(/^(?:https?:\/\/)?(\d+)[-.]2[-.](\d+)(?:\.tape)?(?:\.[a-z.]+)?\/?$/);
  if (m) return { kind: 'tape', id: BigInt(m[1]), cpu: Number(m[2]) };
  m = v.match(/^(0x[0-9a-f]{40})\s*#\s*(\d+)$/);
  if (m) return { kind: 'circuit', processor: m[1], id: BigInt(m[2]) };
  return null;
}

export { hexToBytes, ZERO };
