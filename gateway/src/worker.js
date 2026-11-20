// DotChip gateway (Cloudflare Worker). Phase 0 spike.
//
//   dotchip.xyz, www.dotchip.xyz     landing page
//   <label>.dotchip.xyz/<path>        look up <label>:
//       TapeKit site → read <path> from SiteRegistry on X Layer, verify SHA-256, serve (name stays in the address bar)
//       FabX site    → 302 to r1-<container>-deweb.fabx.tech/<path> (keeps the owner's FabX traffic rewards)
//
// Reading and verification use TapeKit's kernel (MIT, vendored in ../vendor/tapekit-kernel), the same code
// TapeKit's own "-open" server tier runs.
import { createKernel, createMemoryCache, XLAYER_MAINNET, KernelError, InputError } from '../vendor/tapekit-kernel/index.js';
import { fileResponse, docPage } from './tapekit-serve.js';
import { NAMES, RESERVED, fabxUrl } from './names.js';
import { ROOT_DOMAIN, labelOf } from './host.js';

let kernel = null;
const getKernel = () => (kernel ||= createKernel({ networks: [XLAYER_MAINNET], cache: createMemoryCache({ maxBytes: 32 * 1024 * 1024 }), locale: 'en' }));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:18px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:Canvas;color:CanvasText}main{max-width:640px;margin:0 auto;padding:72px 20px}h1{font-size:32px;line-height:1.2;margin:0 0 16px}code{font-size:.9em}.muted{opacity:.7}</style></head><body><main>${body}</main></body></html>`;

function landing() {
  const list = Object.keys(NAMES).map((n) => `<li><a href="https://${n}.${ROOT_DOMAIN}/">${n}.chip</a></li>`).join('');
  return docPage(shell('DotChip', `<h1>DotChip</h1><p>Names for on-chain websites on X Layer.</p><p class="muted">Gateway preview. Try:</p><ul>${list}</ul>`));
}

async function serveTapekit(request, url, label, entry) {
  const k = getKernel();
  try {
    const res = await k.resolve(entry.tape);
    if (res.status !== 'ok') {
      const code = res.status === 'blocked' ? 451 : res.status === 'unpaid' ? 402 : res.status === 'store-changed' ? 503 : 404;
      return docPage(shell(`${label}.chip`, `<h1>${esc(label)}.chip is unavailable</h1><p>On-chain status: <code>${esc(res.status)}</code></p>`), code);
    }
    const ids = { 'x-dotchip-name': `${label}.chip`, 'x-tape-name': res.name, 'x-tape-container': res.container, 'x-tape-block': res.block };
    const file = await (await k.openSite(res)).get(url.pathname);
    if (!file) return docPage(shell('Not found', `<h1>Not found</h1><p><code>${esc(url.pathname)}</code> isn't part of ${esc(label)}.chip.</p>`), 404, ids);
    if (file.status === 'too-large') return docPage(shell('Too large', `<h1>File too large</h1>`), 413, ids);
    if (file.status !== 'ok' && file.status !== 'no-hash') {
      return docPage(shell('Not verified', `<h1>Couldn't verify this file</h1><p>The bytes read from the chain didn't match their on-chain hash.</p>`), 502, ids);
    }
    return fileResponse(file, ids, 'server');
  } catch (err) {
    if (err instanceof InputError) return docPage(shell('Bad name', `<h1>Bad name mapping</h1>`), 500);
    if (!(err instanceof KernelError)) throw err;
    return docPage(shell('Chain busy', `<h1>Couldn't reach X Layer</h1><p>The public nodes didn't agree or didn't answer. Try again in a few seconds.</p><p class="muted">${esc(err.message)}</p>`), 502, { 'retry-after': '5' });
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const label = labelOf(url.hostname);
    if (label === null) return new Response('Unknown host', { status: 404 });
    if (label === undefined) return docPage(shell('Bad address', `<h1>That address isn't a DotChip name</h1>`), 400);
    if (label === '' || label === 'www') return landing();
    if (RESERVED.has(label)) return docPage(shell('Reserved', `<h1>${esc(label)}.chip is reserved</h1>`), 404);

    const entry = NAMES[label];
    if (!entry) return docPage(shell('Not registered', `<h1>${esc(label)}.chip isn't registered yet</h1><p><a href="https://${ROOT_DOMAIN}/">Back to DotChip</a></p>`), 404);

    if (entry.kind === 'fabx') {
      return new Response(null, { status: 302, headers: { location: fabxUrl(entry.container) + url.pathname + url.search, 'cache-control': 'no-store', 'x-dotchip-name': `${label}.chip` } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    return serveTapekit(request, url, label, entry).catch((err) => docPage(shell('Error', `<h1>Gateway error</h1><pre>${esc(err?.message || err)}</pre>`), 500));
  },
};
