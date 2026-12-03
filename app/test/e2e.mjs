// End-to-end: a real browser drives the app against the local X Layer fork (dev/fork.sh), with a test wallet
// that forwards transactions to anvil (impersonated accounts, no keys). Every flow is checked on-chain afterwards.
//
//   dev/fork.sh && node build.mjs --fork && node test/e2e.mjs
//   GATEWAY=1 node test/e2e.mjs     also renders the published site through the gateway Worker code (slow on a fork)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { nodeOf, subnodeOf } from '../src/chain.js';
import { renderTemplate } from '../src/template.js';
import { sha256 } from '../src/publish.js';

const fork = JSON.parse(fs.readFileSync(new URL('../../dev/fork.json', import.meta.url)));
const RPC = fork.rpcs[0];
const dist = path.join(import.meta.dirname, '../dist');
const cfg = JSON.parse(fs.readFileSync(path.join(dist, 'config.json')));
assert.ok(cfg.local && cfg.dotchip.toLowerCase() === fork.dotchip.toLowerCase(), 'dist/ is not a fork build: run `node build.mjs --fork`');

const rpc = async (method, params = []) => {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
};
const cast = (...a) => execFileSync('cast', [...a, '--rpc-url', RPC], { encoding: 'utf8' }).trim();
const randAddr = () => '0x' + [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function fundedUser() {
  const a = randAddr();
  await rpc('anvil_setBalance', [a, '0x8AC7230489E80000']); // 10 OKB
  await rpc('anvil_impersonateAccount', [a]);
  return a;
}

// ---------------------------------------------------------------- static server for dist/
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(dist, new URL(req.url, 'http://x').pathname);
  const f = p.startsWith(dist) && fs.existsSync(p) && fs.statSync(p).isFile() ? p : path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---------------------------------------------------------------- test wallet (EIP-1193 + EIP-6963)
function walletScript({ rpcUrl, account }) {
  let acct = account;
  const handlers = {};
  const fwd = async (method, params) => {
    const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const j = await r.json();
    if (j.error) { const e = new Error(j.error.message); e.code = j.error.code; e.data = j.error.data; throw e; }
    return j.result;
  };
  const provider = {
    async request({ method, params = [] }) {
      window.__walletCalls = (window.__walletCalls || 0) + (method === 'eth_sendTransaction' ? 1 : 0);
      if (method === 'eth_sendTransaction') (window.__walletTo ||= []).push(String(params[0]?.to).toLowerCase());
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [acct];
      if (method === 'eth_chainId') return '0xc4';
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'eth_sendTransaction') {
        if (window.__rejectNext) { window.__rejectNext = false; const e = new Error('User rejected the request.'); e.code = 4001; throw e; }
        return fwd(method, [{ ...params[0], from: acct }]);
      }
      return fwd(method, params);
    },
    on(ev, f) { (handlers[ev] ||= []).push(f); },
    removeListener() {},
  };
  window.__setAccount = (a) => { acct = a; (handlers.accountsChanged || []).forEach((f) => f([a])); };
  const detail = Object.freeze({ info: { uuid: 'e2e', name: 'Test Wallet', icon: 'data:,', rdns: 'com.okex.wallet' }, provider });
  window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail })));
  window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
}

/** Poll a chain read until it returns the expected value (the UI confirms per transaction, the test checks the end state). */
async function until(read, expected, ms = 45_000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { v = read(); if (v === expected) return; await new Promise((ok) => setTimeout(ok, 500)); }
  assert.equal(v, expected);
}

const shot = (n) => (process.env.SHOTS ? page.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: true }) : null);

let passed = 0;
const step = async (name, fn) => {
  const t0 = Date.now();
  try { await fn(); passed++; console.log(`ok   ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`); }
  catch (e) { console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); await page.screenshot({ path: path.join(import.meta.dirname, 'e2e-failure.png'), fullPage: true }).catch(() => {}); await done(1); }
};

const alice = await fundedUser();
const bob = await fundedUser();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
await ctx.addInitScript(walletScript, { rpcUrl: RPC, account: alice });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const done = async (code) => { await browser.close(); server.close(); process.exit(code); };
const SITE = 'e2e-' + Math.random().toString(36).slice(2, 7);
const resolveHost = (label) => cast('call', fork.dotchip, 'resolveHost(string)((bytes32,bool,address,string,uint64,address,uint256,uint8,address))', label);

await step('home loads and connects the wallet', async () => {
  await page.goto(BASE);
  await page.getByRole('heading', { level: 1, name: /Your website on the blockchain/ }).waitFor();
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Test Wallet/ }).click(); // picker: fork wallet + test wallet
  await page.locator('#who', { hasText: alice.slice(0, 6) }).waitFor();
});

await step('search shows availability and circuit pricing', async () => {
  await page.locator('#q').fill('zeta');
  await page.locator('.result.good', { hasText: 'zeta.chip' }).waitFor();
  assert.match(await page.locator('.price-tag').innerText(), /0\.26 OKB/); // 4 letters → tier 2
  await page.getByText('How was this price decided?').click();
  assert.equal(await page.locator('.why .cm-io b').last().innerText(), '2');
  await shot('1-search');
  await page.locator('#q').fill('okx');
  await page.getByText('okx.chip is reserved').waitFor();
  await page.locator('#q').fill('a--b');
  await page.getByText('Two hyphens in a row').waitFor();
});

await step('publish wizard: template → name → new circuit → live', async () => {
  await page.goto(BASE + '#/publish');
  await page.getByLabel('Title').fill('Ada Lovelace');
  await page.getByLabel('About').fill('First programmer.\n\nOn-chain since 2026.');
  await page.getByPlaceholder('Label').first().fill('Notes');
  await page.getByPlaceholder('https://…').first().fill('example.com/notes');
  await page.frameLocator('iframe.preview').getByRole('heading', { name: 'Ada Lovelace' }).waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByPlaceholder('Find your name').fill(SITE);
  await page.getByText(`${SITE}.chip is available`).waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Site storage setup').waitFor();
  await shot('2-review');
  await page.getByRole('button', { name: 'Publish my site' }).click();
  await page.getByText('Your site is live at').waitFor({ timeout: 120_000 });
  await shot('3-live');
  const calls = await page.evaluate(() => window.__walletCalls);
  assert.equal(calls, 7, 'wallet confirmations (register, mint, tapeout, open, bind, file, target)');
  const first = await page.evaluate(() => window.__walletTo[0]);
  assert.equal(first, cfg.registrar.toLowerCase(), 'the name is registered before any site step spends OKB');
});

let target;
await step('on-chain: name resolves to an activated TapeKit site with the exact bytes', async () => {
  const r = resolveHost(SITE);
  assert.match(r, new RegExp(`${SITE}\\.chip`));
  assert.match(r, /, 1, 0x0000000000000000000000000000000000000000\)$/, 'status ok, no wallet record: ' + r);
  const m = r.match(/0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279, (\d+)/i);
  assert.ok(m, 'target is a #344 circuit');
  target = BigInt(m[1]);
  const container = cast('call', cfg.tapekit.opener, 'accountOf(address,uint256)(address)', cfg.processor, String(target));
  assert.equal(cast('call', cfg.tapekit.binding, 'isContainerLive(address)(bool)', container), 'true');
  const info = cast('call', cfg.tapekit.registry, 'fileInfo(address,string)(uint32,string,bytes32,uint40,uint256)', container, 'index.html').split('\n');
  const html = renderTemplate({ title: 'Ada Lovelace', bio: 'First programmer.\n\nOn-chain since 2026.', links: [{ label: 'Notes', url: 'example.com/notes' }], accent: '#1f7a5a', name: `${SITE}.chip` });
  assert.equal(info[2], await sha256(new TextEncoder().encode(html)));
  const bytes = cast('call', cfg.tapekit.registry, 'read(address,string)(bytes)', container, 'index.html');
  assert.equal(Buffer.from(bytes.slice(2), 'hex').toString(), html);
});

await step('re-publishing the same name resumes: no new circuit, unchanged file skipped', async () => {
  await page.goto(BASE + `#/publish?name=${SITE}`);
  // the app remembers nothing now (job cleared on success), so choose the existing circuit explicitly
  await page.getByLabel('Title').fill('Ada Lovelace');
  await page.getByLabel('About').fill('First programmer.\n\nOn-chain since 2026.');
  await page.getByPlaceholder('Label').first().fill('Notes');
  await page.getByPlaceholder('https://…').first().fill('example.com/notes');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('You own this name').waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Advanced: site circuit').click();
  await page.getByText('Use a circuit I hold').click();
  await page.getByPlaceholder('1.2.344').fill(`${cfg.processor}#${target}`);
  await page.getByRole('button', { name: 'Check' }).click();
  await page.locator('.costs').waitFor();
  assert.equal(await page.getByText('Site storage setup').count(), 0, 'no setup fee for an opened container');
  const before = await page.evaluate(() => window.__walletCalls);
  await page.getByRole('button', { name: 'Publish my site' }).click();
  await page.getByText('Your site is live at').waitFor({ timeout: 60_000 });
  assert.equal(await page.evaluate(() => window.__walletCalls) - before, 0, 'nothing to send');
});

await step('manage: profile text, primary name in the header', async () => {
  await page.goto(BASE + `#/name/${SITE}`);
  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByLabel('About').fill('Hello from e2e');
  await page.locator('.panel', { hasText: 'Public profile' }).getByRole('button', { name: 'Save' }).click();
  await page.locator('.toast').first().waitFor();
  await until(() => cast('call', fork.dotchip, 'text(bytes32,string)(string)', nodeOf(SITE), 'description'), '"Hello from e2e"');
  await shot('5-manage');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Use as my name' }).click();
  await page.getByText('This is your name.').waitFor();
  await page.locator('#who', { hasText: `${SITE}.chip` }).waitFor();
});

await step('subnames: allowlist policy with a price, then bob claims through the circuit', async () => {
  await page.getByRole('tab', { name: 'Subnames' }).click();
  const sub = page.locator('.panel').first();
  await sub.getByText('People on my list').click();
  await sub.getByLabel('Price per subname (OKB)').fill('0.01');
  await sub.locator('textarea').fill(bob);
  await sub.getByRole('button', { name: 'Save rules' }).click();
  await until(() => cast('call', fork.dotchip, 'isAllowlisted(bytes32,address)(bool)', nodeOf(SITE), bob), 'true');
  const pol = cast('call', fork.dotchip, 'policyOf(bytes32)((address,uint256,uint96,address))', nodeOf(SITE));
  assert.match(pol, new RegExp(`, ${fork.circuits.allowlist}, 10000000000000000 `));
});

await step('subname claim: circuit denies a stranger, allows bob, bob pays and owns it', async () => {
  const carol = await fundedUser();
  await page.evaluate((a) => window.__setAccount(a), carol);
  await page.goto(BASE + `#/claim/${SITE}`);
  await page.getByPlaceholder('you').fill('fan');
  await page.locator('.verdict', { hasText: 'Denied' }).waitFor();
  await page.evaluate((a) => window.__setAccount(a), bob);
  await page.goto(BASE + `#/claim/${SITE}`);
  await page.getByPlaceholder('you').fill('fan');
  await page.locator('.verdict', { hasText: 'Allowed' }).waitFor();
  assert.equal(await page.locator('.pin.on', { hasText: 'On the list' }).count(), 1);
  await shot('4-claim');
  await page.getByRole('button', { name: /Claim fan\./ }).click();
  await page.getByText(`fan.${SITE}.chip is yours.`).waitFor({ timeout: 30_000 });
  assert.equal(cast('call', fork.dotchip, 'ownerOf(uint256)(address)', BigInt(subnodeOf(nodeOf(SITE), 'fan')).toString()).toLowerCase(), bob);
  assert.equal(cast('call', fork.dotchip, 'owed(address)(uint256)', alice).split(' ')[0], '9500000000000000'); // 0.01 minus 5%
});

await step('my names: bob sees the subname, alice sees earnings and withdraws', async () => {
  await page.goto(BASE + '#/me');
  await page.getByText(`fan.${SITE}.chip`).waitFor();
  await page.evaluate((a) => window.__setAccount(a), alice);
  await page.goto(BASE + '#/me');
  await page.locator('.nc-name', { hasText: new RegExp(`^${SITE}\\.chip$`) }).waitFor();
  await page.getByText('You earned 0.0095 OKB from subnames').waitFor();
  await page.getByRole('button', { name: 'Withdraw' }).click();
  await page.waitForFunction(() => !document.body.textContent.includes('You earned'), null, { timeout: 30_000 });
  assert.equal(cast('call', fork.dotchip, 'owed(address)(uint256)', alice).split(' ')[0], '0');
});

await step('existing site: the holder of 1.2.344 names it in one flow', async () => {
  const holder = cast('call', cfg.processor, 'ownerOf(uint256)(address)', '1').toLowerCase();
  await rpc('anvil_setBalance', [holder, '0x8AC7230489E80000']);
  await rpc('anvil_impersonateAccount', [holder]);
  await page.evaluate((a) => window.__setAccount(a), holder);
  await page.goto(BASE + '#/existing');
  await page.getByPlaceholder('1.2.344').fill('1.2.344');
  await page.getByRole('button', { name: 'Check' }).click();
  await page.getByText(/TapeKit site with 15 files/).waitFor();
  assert.equal(await page.getByText(/FabX site/).count(), 0, '1.2.344 has no FabX site'); // an empty FabX record once read as a site
  const label = 'who-' + Math.random().toString(36).slice(2, 6);
  await page.getByPlaceholder('Find your name').fill(label);
  await page.getByText(`${label}.chip is available`).waitFor();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: `${label}.chip` }).waitFor({ timeout: 30_000 });
  assert.match(resolveHost(label), /0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279, 1, 1, /i);
});

await step('a stranger cannot point a name at a circuit they do not hold', async () => {
  await page.evaluate((a) => window.__setAccount(a), bob);
  await page.goto(BASE + '#/existing');
  await page.getByPlaceholder('1.2.344').fill('1.2.344');
  await page.getByRole('button', { name: 'Check' }).click();
  await page.getByText(/Only its holder can name it/).waitFor();
});

await step('wallet rejection and contract errors show readable messages', async () => {
  await page.evaluate((a) => window.__setAccount(a), alice);
  await page.goto(BASE + '#/name/rejected-name');
  await page.getByRole('button', { name: 'Register rejected-name.chip' }).waitFor();
  await page.evaluate(() => { window.__rejectNext = true; });
  await page.getByRole('button', { name: 'Register rejected-name.chip' }).click();
  await page.getByText('You cancelled the request in your wallet.').waitFor();
  await page.goto(BASE + `#/name/${SITE}`);
  await page.getByRole('tab', { name: 'Website' }).click();
  const siteCard = page.locator('.choice', { has: page.getByPlaceholder('1.2.344') });
  await siteCard.getByPlaceholder('1.2.344').fill('1.2.344');
  await siteCard.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByText("The name's owner must hold the circuit.").waitFor();
});

await step('中文 toggle', async () => {
  await page.goto(BASE);
  await page.getByRole('button', { name: '中文' }).click();
  await page.getByRole('heading', { level: 1, name: /你的网站上链/ }).waitFor();
  await page.getByRole('button', { name: 'EN' }).click();
});

await step('docs: contents, live costs and deep links', async () => {
  await page.goto(BASE + '#/docs');
  await page.getByRole('heading', { level: 1, name: 'DotChip docs' }).waitFor();
  await page.locator('#doc-costs .doc-table td', { hasText: '0.08 OKB' }).waitFor({ timeout: 30_000 }); // TapeKit container fee, read live
  await page.locator('#doc-names .doc-table td', { hasText: '0.0065 OKB' }).waitFor();
  await page.goto(BASE + '#/docs/policy');
  await page.waitForFunction(() => { const el = document.getElementById('doc-policy'); return el && window.scrollY > 500 && Math.abs(el.getBoundingClientRect().top) < 200; }, null, { timeout: 15_000 });
  await page.waitForTimeout(2500); // live tables above finish loading: the section must stay in view
  assert.ok(await page.evaluate(() => Math.abs(document.getElementById('doc-policy').getBoundingClientRect().top) < 200), 'deep link stays on the section');
  await page.locator('.doc-toc a.on', { hasText: 'Write your own rule circuit' }).waitFor();
});

await step('mobile width: no horizontal scroll', async () => {
  await page.setViewportSize({ width: 375, height: 800 });
  for (const r of ['', '#/publish', `#/name/${SITE}`, `#/claim/${SITE}`, '#/docs']) {
    await page.goto(BASE + r);
    await page.waitForTimeout(800);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `${r || 'home'} overflows by ${over}px`);
  }
});

await step('disconnect from the account menu, and it sticks after a reload', async () => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(BASE);
  await page.locator('#acct-menu summary').click();
  await page.locator('#acct-menu').getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('button', { name: 'Connect wallet' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#who').count(), 0, 'reconnected by itself after disconnect');
});

await step('no page errors', async () => { assert.deepEqual(errors, []); });

if (process.env.GATEWAY) {
  await step('gateway Worker serves the published site under its name', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (u, i = {}) => realFetch(u, { ...i, signal: undefined }); // anvil answers pinned-block reads slowly
    const { default: worker } = await import('../../gateway/src/worker.js');
    const env = { DOTCHIP_ADDRESS: fork.dotchip, XLAYER_RPCS: RPC };
    const res = await worker.fetch(new Request(`https://${SITE}.dotchip.xyz/`), env, { waitUntil() {} });
    const body = await res.text();
    assert.equal(res.status, 200, body.slice(0, 300));
    assert.match(body, /Ada Lovelace/);
    assert.equal(res.headers.get('x-tape-verified'), '1');
    globalThis.fetch = realFetch;
  });
}

console.log(`\n${passed} passed`);
await done(0);
