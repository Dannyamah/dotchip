// Runs the Worker in Node against X Layer mainnet (read-only). Usage: node test/smoke.mjs
import worker from '../src/worker.js';
import { labelOf } from '../src/host.js';
import assert from 'node:assert/strict';

const get = (u, init) => worker.fetch(new Request(u, init));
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
await t('landing page', async () => {
  const r = await get('https://dotchip.xyz/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /ada\.chip/);
});
await t('unregistered name is 404', async () => assert.equal((await get('https://nobody.dotchip.xyz/')).status, 404));
await t('FabX site redirects to FabX gateway', async () => {
  const r = await get('https://jump.dotchip.xyz/v/1/index.html', { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://r1-017e2217550c323483f06d37e385767f209d3259-deweb.fabx.tech/v/1/index.html');
});
await t('TapeKit site served from chain, hash verified', async () => {
  const r = await get('https://ada.dotchip.xyz/');
  const body = await r.text();
  assert.equal(r.status, 200, body.slice(0, 300));
  assert.equal(r.headers.get('x-tape-verified'), '1');
  assert.equal(r.headers.get('x-tape-name'), '1.2.344.tape');
  console.log('      ', r.headers.get('content-type'), body.length, 'bytes, sha256', r.headers.get('x-tape-sha256'));
  console.log('      ', (body.match(/<title>[^<]*/i) || ['(no title)'])[0]);
});
await t('sub-page served from chain', async () => {
  const r = await get('https://ada.dotchip.xyz/fixture-site/page2.html');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-tape-verified'), '1');
});
await t('missing path on TapeKit site', async () => {
  const r = await get('https://ada.dotchip.xyz/definitely-not-here.png');
  console.log('       status', r.status, '(404, or 200 if the site has an SPA fallback)');
  assert.ok([200, 404].includes(r.status));
});

process.exit(failed ? 1 : 0);
