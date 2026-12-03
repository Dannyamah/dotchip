// Runs the Worker in Node against X Layer mainnet (read-only, registry mode). Usage: node test/smoke.mjs
// Site serving through registered names is covered on a fork by test/registry.mjs.
import worker from '../src/worker.js';
import { labelOf } from '../src/host.js';
import { SITE_RPCS } from '../src/site-reader.js';
import { createKernel, XLAYER_MAINNET } from '../vendor/tapekit-kernel/index.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const DOTCHIP = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').match(/DOTCHIP_ADDRESS = "(0x[0-9a-fA-F]{40})"/)[1];
const env = { DOTCHIP_ADDRESS: DOTCHIP };
const get = (u, e = env) => worker.fetch(new Request(u, { redirect: 'manual' }), e, {});
let failed = 0;
async function t(name, fn) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}

await t('labelOf', () => {
  assert.equal(labelOf('dotchip.xyz'), '');
  assert.equal(labelOf('ADA.dotchip.xyz'), 'ada');
  assert.equal(labelOf('x.ada.dotchip.xyz'), undefined);
  assert.equal(labelOf('evil.com'), null);
});
await t('root without app assets shows the plain landing page', async () => {
  const r = await get('https://dotchip.xyz/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /ada\.chip/);
});
await t('unregistered name is 404 with a link to get it', async () => {
  const r = await get('https://nobody-here-zz.dotchip.xyz/');
  assert.equal(r.status, 404);
  assert.match(await r.text(), /#\/name\/nobody-here-zz/);
});
await t('reserved system label is 404', async () => assert.equal((await get('https://admin.dotchip.xyz/')).status, 404));
await t('nested host is 400', async () => assert.equal((await get('https://a.b.dotchip.xyz/')).status, 400));
await t('POST is refused', async () => assert.equal((await worker.fetch(new Request('https://ada.dotchip.xyz/', { method: 'POST' }), env, {})).status, 405));
await t('missing config is an explicit error, not a silent fallback', async () => assert.equal((await get('https://ada.dotchip.xyz/', {})).status, 500));

// The production site reader: TapeKit's live sample 1.2.344, verified on two independent operators.
// welcome.chip is the live demo name (published 3 Dec 2026 to 5.2.344). Cloudflare caps a request at 50
// subrequests on the free plan; resolving a processor by address once took ~1,700 and every site 502'd.
await t('live demo name is served verified, within the Worker subrequest limit', async () => {
  const real = globalThis.fetch; let n = 0;
  globalThis.fetch = (u, i) => { n++; return real(u, i); };
  try {
    const r = await get('https://welcome.dotchip.xyz/');
    assert.equal(r.status, 200, (await r.clone().text()).slice(0, 200));
    assert.equal(r.headers.get('x-tape-verified'), '1');
    assert.equal(r.headers.get('x-tape-name'), '5.2.344.tape');
    assert.ok(n <= 50, `${n} subrequests`);
  } finally { globalThis.fetch = real; }
});

const readIndex = async (k) => { const s = await k.openSite(await k.resolve('1.2.344')); return s.get('/'); };
await t('site reader verifies 1.2.344 on the production node list', async () => {
  const f = await readIndex(createKernel({ networks: [XLAYER_MAINNET], rpcUrls: { 196: SITE_RPCS } }));
  assert.equal(f.status, 'ok');
  assert.equal(f.verified, true);
});
// Reported, not asserted: TapeTape's proxy is rate-limited and sometimes misses the kernel's 10 s budget on large
// reads, so it softens a dRPC outage rather than guaranteeing cover.
await t('site reader during a dRPC outage (reported only)', async () => {
  // Leave out nodes this machine can't reach at all (some networks block okx.com), then take dRPC down.
  const up = async (u) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}', signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  const reachable = (await Promise.all(SITE_RPCS.map(async (u) => ((await up(u)) ? u : null)))).filter(Boolean);
  const fetchImpl = (u, init) => (String(u).includes('drpc') ? Promise.reject(new Error('down')) : fetch(u, init));
  const f = await readIndex(createKernel({ networks: [XLAYER_MAINNET], rpcUrls: { 196: reachable }, fetchImpl })).catch((e) => ({ status: e.message }));
  console.log('       without dRPC:', f.status);
});

process.exit(failed ? 1 : 0);
