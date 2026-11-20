// Gateway in registry mode against a DotChip deployment. Usage:
//   DOTCHIP_ADDRESS=0x… XLAYER_RPCS=http://localhost:8545 node test/registry.mjs
// Expects the fixture names set up by docs/../contracts fork rehearsal (see gateway/README.md).
import worker from '../src/worker.js';
import assert from 'node:assert/strict';

const env = { DOTCHIP_ADDRESS: process.env.DOTCHIP_ADDRESS, XLAYER_RPCS: process.env.XLAYER_RPCS };
assert.ok(env.DOTCHIP_ADDRESS, 'set DOTCHIP_ADDRESS');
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
await t('FabX site through the registry redirects to its FabX container', async () => {
  const r = await get('https://jump-game.dotchip.xyz/v/1/index.html');
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://r1-017e2217550c323483f06d37e385767f209d3259-deweb.fabx.tech/v/1/index.html');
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
  const body = await r.text();
  assert.match(body, /no longer holds/);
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

process.exit(failed ? 1 : 0);
