// Gateway in registry mode against the local fork (dev/fork.sh). Usage: node test/registry.mjs
// Creates its own fixture names on the fork first, through anvil impersonation (no keys involved):
//   ada-site        → TapeKit's live sample site 1.2.344, registered to that circuit's real holder
//   blog-ada-site   → subname blog.ada-site.chip
//   jump-game       → a FabX game (token #2180 on processor #323), registered to its real holder
//   plain           → no target
//   sold-out        → target set, then the circuit moves to someone else (stale)
import worker from '../src/worker.js';
import { encodeCall, decode } from '../../app/src/abi.js';
import { nodeOf } from '../../app/src/chain.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const fork = JSON.parse(fs.readFileSync(new URL('../../dev/fork.json', import.meta.url), 'utf8'));
const RPC = fork.rpcs[0];
const P344 = fork.processor;
const P323 = '0x87BFCa3494Aa228fF589ab9B642143A5e8c8F9a6';
const OTHER = '0x000000000000000000000000000000000000bEEF';

let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}
const call = async (to, sig, args, rets) => decode(rets, await rpc('eth_call', [{ to, data: encodeCall(sig, args) }, 'latest']));
async function send(from, to, sig, args, value = 0n) {
  await rpc('anvil_impersonateAccount', [from]);
  await rpc('anvil_setBalance', [from, '0x56BC75E2D63100000']);
  const hash = await rpc('eth_sendTransaction', [{ from, to, data: encodeCall(sig, args), value: '0x' + value.toString(16) }]);
  for (;;) {
    const rc = await rpc('eth_getTransactionReceipt', [hash]);
    if (rc) { if (rc.status !== '0x1') throw new Error(`${sig} reverted`); return rc; }
    await new Promise((ok) => setTimeout(ok, 200));
  }
}
const exists = async (node) => (await call(fork.dotchip, 'nameInfo(bytes32)', [node], ['bytes32', 'string', 'uint64', 'uint64', 'bool', 'bool']))[3] > 0n;
async function register(label, owner) {
  const [price] = await call(fork.registrar, 'price(string,uint256)', [label, 1], ['uint256', 'uint8']);
  await send(owner, fork.registrar, 'register(string,address,uint256)', [label, owner, 1], price);
}
async function fixture(label, setup) {
  if (await exists(nodeOf(label))) return;
  await setup(nodeOf(label));
}

const [h344] = await call(P344, 'ownerOf(uint256)', [1], ['address']);
const [h323] = await call(P323, 'ownerOf(uint256)', [2180], ['address']);
await fixture('ada-site', async (node) => {
  await register('ada-site', h344);
  await send(h344, fork.dotchip, 'setTarget(bytes32,address,uint256)', [node, P344, 1]);
  await send(h344, fork.dotchip, 'registerSub(bytes32,string,address)', [node, 'blog', h344]);
});
await fixture('jump-game', async (node) => {
  await register('jump-game', h323);
  await send(h323, fork.dotchip, 'setTarget(bytes32,address,uint256)', [node, P323, 2180]);
});
await fixture('plain', () => register('plain', fork.deployer));
await fixture('sold-out', async (node) => {
  const circuit = fork.circuits.allowlist; // eval doesn't care who holds it, so moving it breaks nothing else
  await register('sold-out', fork.deployer);
  await send(fork.deployer, fork.dotchip, 'setTarget(bytes32,address,uint256)', [node, P344, circuit]);
  await send(fork.deployer, P344, 'transferFrom(address,address,uint256)', [fork.deployer, OTHER, circuit]);
});

// anvil answers pinned-block reads slowly; drop the kernel's abort timer for this run
const realFetch = globalThis.fetch;
globalThis.fetch = (u, i = {}) => realFetch(u, { ...i, signal: undefined });
const env = { DOTCHIP_ADDRESS: fork.dotchip, XLAYER_RPCS: RPC };
const get = (u) => worker.fetch(new Request(u, { redirect: 'manual' }), env, {});
let failed = 0;
async function t(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}

await t('TapeKit site through the registry, verified, name kept', async () => {
  const r = await get('https://ada-site.dotchip.xyz/');
  const body = await r.text();
  assert.equal(r.status, 200, body.slice(0, 200));
  assert.equal(r.headers.get('x-tape-verified'), '1');
  assert.equal(r.headers.get('x-dotchip-name'), 'ada-site.chip');
  assert.equal(r.headers.get('x-tape-name'), '1.2.344.tape');
});
await t('FabX site through the registry redirects to its FabX container, query kept', async () => {
  const r = await get('https://jump-game.dotchip.xyz/v/1/index.html?lvl=2');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://r1-017e2217550c323483f06d37e385767f209d3259-deweb.fabx.tech/v/1/index.html?lvl=2');
});
await t('name without a target shows a profile', async () => {
  const r = await get('https://plain.dotchip.xyz/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /doesn't point at a site yet/);
});
await t('subname resolves (blog-ada-site)', async () => {
  const r = await get('https://blog-ada-site.dotchip.xyz/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /blog\.ada-site\.chip/);
});
await t('stale target is not served', async () => {
  const r = await get('https://sold-out.dotchip.xyz/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /no longer holds/);
  assert.equal(r.headers.get('location'), null);
});
await t('unregistered name is 404', async () => assert.equal((await get('https://nobody-here.dotchip.xyz/')).status, 404));
await t('notice pages carry no scripts', async () => {
  for (const h of ['plain', 'sold-out', 'nobody-here']) {
    const r = await get(`https://${h}.dotchip.xyz/`);
    assert.doesNotMatch(await r.text(), /<script/i, h);
    assert.match(r.headers.get('content-security-policy') || '', /default-src 'none'/, h);
  }
});
await t('reserved system label', async () => assert.equal((await get('https://admin.dotchip.xyz/')).status, 404));

globalThis.fetch = realFetch;
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
