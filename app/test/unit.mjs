// Unit tests: ABI codec cross-checked against Foundry's `cast`, name math against the contract's rules,
// site planning, template escaping, input parsing and translation coverage.
//   node test/unit.mjs              (needs `cast` on PATH)
//   FORK=1 node test/unit.mjs       also checks nodeOf against DotChip on the local fork (dev/fork.sh)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { encode, encodeCall, decode, selector, bytesToHex } from '../src/abi.js';
import { nodeOf, subnodeOf, labelError, ROOT_NODE, cleanLabel } from '../src/chain.js';
import { planSite, parseSiteRef, cleanPath, CHUNK } from '../src/publish.js';
import { renderTemplate } from '../src/template.js';
import { KEYS } from '../src/i18n.js';
import { DOCS } from '../src/docs-content.js';

let n = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); n++; console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}
const cast = (...a) => execFileSync('cast', a, { encoding: 'utf8' }).trim();
const A = '0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279';
const B = '0x0207c0076ca6d549cdb671869855f61a9bbd1000';

await test('selectors match cast sig', () => {
  for (const s of ['register(string,address,uint256)', 'setPolicy(bytes32,address,uint256,uint96,address)', 'putFile(address,string,string,bytes32,bytes)', 'setAllowlist(bytes32,address[],bool)'])
    assert.equal(selector(s), cast('sig', s));
});

await test('encodeCall matches cast calldata', () => {
  const cases = [
    ['register(string,address,uint256)', ['ada', A, 3n], ['ada', A, '3']],
    ['setText(bytes32,string,string)', [ROOT_NODE, 'description', 'héllo 世界'], [ROOT_NODE, 'description', 'héllo 世界']],
    ['setAllowlist(bytes32,address[],bool)', [ROOT_NODE, [A, B], true], [ROOT_NODE, `[${A},${B}]`, 'true']],
    ['setPolicy(bytes32,address,uint256,uint96,address)', [ROOT_NODE, A, 3n, 10n ** 16n, B], [ROOT_NODE, A, '3', '10000000000000000', B]],
    ['putFile(address,string,string,bytes32,bytes)', [B, 'index.html', 'text/html', '0x' + 'ab'.repeat(32), '0x' + '11'.repeat(70)], [B, 'index.html', 'text/html', '0x' + 'ab'.repeat(32), '0x' + '11'.repeat(70)]],
    ['appendChunk(address,string,uint256,bytes)', [B, 'a/b.js', 2, new Uint8Array([1, 2, 3])], [B, 'a/b.js', '2', '0x010203']],
    ['setAllowlist(bytes32,address[],bool)', [ROOT_NODE, [], false], [ROOT_NODE, '[]', 'false']],
  ];
  for (const [sig, js, cli] of cases) assert.equal(encodeCall(sig, js), cast('calldata', sig, ...cli), sig);
});

await test('decode tuples and dynamic data from cast abi-encode', () => {
  const hex = cast('abi-encode', 'f((bytes32,bool,address,string,uint64,address,uint256,uint8,address))', `(${ROOT_NODE},true,${A},ada.chip,1800000000,${B},7,1,${A})`);
  const [[node, live, owner, name, exp, proc, id, status, addr]] = decode(['(bytes32,bool,address,string,uint64,address,uint256,uint8,address)'], hex);
  assert.equal(node, ROOT_NODE); assert.equal(live, true); assert.equal(owner, A.toLowerCase()); assert.equal(name, 'ada.chip');
  assert.equal(exp, 1800000000n); assert.equal(proc, B); assert.equal(id, 7n); assert.equal(status, 1n); assert.equal(addr, A.toLowerCase());
  const st = cast('abi-encode', 'f((address,uint256,uint96,address))', `(${A},3,5,${B})`);
  assert.deepEqual(decode(['(address,uint256,uint96,address)'], st)[0], [A.toLowerCase(), 3n, 5n, B]);
  const arr = cast('abi-encode', 'f(string[],bytes)', '[a,bc,""]', '0xdeadbeef');
  assert.deepEqual(decode(['string[]', 'bytes'], arr), [['a', 'bc', ''], '0xdeadbeef']);
  const info = cast('abi-encode', 'f(uint32,string,bytes32,uint40,uint256)', '61', 'text/html', '0x' + '00'.repeat(32), '1795434832', '1');
  assert.deepEqual(decode(['uint32', 'string', 'bytes32', 'uint40', 'uint256'], info), [61n, 'text/html', '0x' + '00'.repeat(32), 1795434832n, 1n]);
});

await test('decode rejects malformed data', () => {
  assert.throws(() => decode(['string'], '0x' + '00'.repeat(31)));
  assert.throws(() => decode(['string'], '0x' + (32).toString(16).padStart(64, '0') + 'ff'.repeat(32))); // length way past the end
  assert.throws(() => decode(['address'], '0x' + 'ff'.repeat(32))); // dirty high bits
  assert.throws(() => decode(['bool'], '0x' + '00'.repeat(31) + '02'));
  assert.throws(() => decode(['uint8'], '0x' + '00'.repeat(30) + '0100'));
  assert.throws(() => encode(['uint96'], [1n << 96n]));
  assert.throws(() => encode(['address'], ['0x123']));
});

await test('namehash matches ENS / the contract', () => {
  assert.equal(ROOT_NODE, cast('namehash', 'chip'));
  assert.equal(nodeOf('ada'), cast('namehash', 'ada.chip'));
  assert.equal(subnodeOf(nodeOf('ada'), 'blog'), cast('namehash', 'blog.ada.chip'));
});

await test('label rules mirror Labels.sol', () => {
  assert.equal(labelError('ada'), null);
  assert.equal(labelError('a-b-c'), null);
  assert.equal(labelError('ab'), 'label.short');
  assert.equal(labelError('a', 1), null);
  assert.equal(labelError('x'.repeat(33)), 'label.long');
  assert.equal(labelError('Ada'), 'label.chars');
  assert.equal(labelError('ad_a'), 'label.chars');
  assert.equal(labelError('-ada'), 'label.hyphen-edge');
  assert.equal(labelError('ada-'), 'label.hyphen-edge');
  assert.equal(labelError('a--b'), 'label.double-hyphen');
  assert.equal(labelError('héllo'), 'label.chars');
  assert.equal(cleanLabel(' Ada.chip '), 'ada');
  assert.equal(cleanLabel('ada.dotchip.xyz'), 'ada');
});

await test('site plan: paths, chunks, hashes, warnings', async () => {
  const big = new Uint8Array(CHUNK * 2 + 5).fill(7);
  const plan = await planSite([
    { path: 'my-site/index.html', bytes: new TextEncoder().encode('<script src="https://cdn.example/x.js"></script><a href="/about">') },
    { path: 'my-site/img/big.bin', bytes: big },
    { path: 'my-site/.DS_Store', bytes: new Uint8Array(3) },
  ]);
  assert.deepEqual(plan.files.map((f) => f.path), ['img/big.bin', 'index.html']); // top folder stripped, index last
  assert.equal(plan.files[0].chunks, 3);
  assert.equal(plan.txs, 4);
  assert.equal(plan.files[1].contentType, 'text/html');
  assert.equal(plan.files[0].sha, '0x' + execFileSync('shasum', ['-a', '256'], { input: big }).toString().split(' ')[0]);
  const keys = plan.warnings.map((w) => w.key).sort();
  assert.deepEqual(keys, ['warn.offchain-script']); // root-relative links (/about) are fine: TapeKit allows them
  const none = await planSite([{ path: 'a.css', bytes: new Uint8Array(1) }]);
  assert.ok(none.warnings.some((w) => w.key === 'warn.no-index'));
  assert.equal(cleanPath('/a//b.html'), 'a/b.html');
  assert.equal(cleanPath('a/../b'), null);
  assert.equal(cleanPath('a/./b'), null);
});

await test('template escapes input and stays on-chain', () => {
  const html = renderTemplate({ title: '<img src=x onerror=alert(1)>', bio: 'a "b" & c', links: [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'ok', url: 'example.com' }], accent: 'red;}</style><script>' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('href="https://example.com"'));
  assert.ok(!/<script|https?:\/\/(?!example\.com)/i.test(html.replace('https://example.com', '')));
  assert.ok(html.includes('--accent: #1f7a5a')); // unknown colour falls back
});

await test('site references', () => {
  assert.deepEqual(parseSiteRef('1.2.344'), { kind: 'tape', id: 1n, cpu: 344 });
  assert.deepEqual(parseSiteRef('12.2.344.tape'), { kind: 'tape', id: 12n, cpu: 344 });
  assert.deepEqual(parseSiteRef('https://1-2-344.tapekit.org/'), { kind: 'tape', id: 1n, cpu: 344 });
  assert.deepEqual(parseSiteRef(`${A}#5`), { kind: 'circuit', processor: A.toLowerCase(), id: 5n });
  assert.equal(parseSiteRef('1.3.5'), null); // Base, not X Layer
  assert.equal(parseSiteRef('nonsense'), null);
});

await test('FabX site() decoding: an unpublished container returns an empty CID, not "no data"', () => {
  const sig = ['string', 'uint256', 'address', 'uint256'];
  const empty = cast('abi-encode', 'f(string,uint256,address,uint256)', '', '0', '0x0000000000000000000000000000000000000000', '0');
  assert.equal(decode(sig, empty)[0], ''); // 322 hex chars: a length check can't tell this apart from a real site
  const real = cast('abi-encode', 'f(string,uint256,address,uint256)', 'bafybeicyeekhdf37rj2l4t77uivfqaxchg7xx32bsvp3ucnc43w5mezh2e', '3', A, '1795434832');
  assert.equal(decode(sig, real)[0], 'bafybeicyeekhdf37rj2l4t77uivfqaxchg7xx32bsvp3ucnc43w5mezh2e');
});

await test('every English string has a Chinese translation', () => {
  const missing = KEYS.en.filter((k) => !KEYS.zh.includes(k));
  assert.deepEqual(missing, []);
});

await test('docs: English and Chinese have the same sections, blocks and table shapes', () => {
  const shape = (d) => d.map((s) => s.group ? 'g' : `${s.id}:` + s.blocks.map((b) => Object.keys(b)[0] + (b.table ? `${b.table.head.length}x${b.table.rows.length}` : b.ul ? b.ul.length : b.ol ? b.ol.length : '')).join(','));
  assert.deepEqual(shape(DOCS.zh), shape(DOCS.en));
  // every contract address quoted in the docs is the deployed one
  const text = JSON.stringify(DOCS);
  for (const a of text.match(/0x[0-9a-fA-F]{40}/g) || []) assert.equal(a, '0xEb3736825608665376A5824b180B9028F57D82Dc');
});

if (process.env.FORK) {
  const fork = JSON.parse(fs.readFileSync(new URL('../../dev/fork.json', import.meta.url)));
  await test('nodeOf matches DotChip.nodeOf on the fork', () => {
    assert.equal(cast('call', fork.dotchip, 'nodeOf(string)(bytes32)', 'ada', '--rpc-url', fork.rpcs[0]), nodeOf('ada'));
    assert.equal(cast('call', fork.dotchip, 'ROOT_NODE()(bytes32)', '--rpc-url', fork.rpcs[0]), ROOT_NODE);
  });
}

console.log(`\n${n} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
