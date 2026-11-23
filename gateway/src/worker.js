// DotChip gateway (Cloudflare Worker).
//
//   dotchip.xyz, www.dotchip.xyz   landing page
//   <label>.dotchip.xyz/<path>      DotChip.resolveHost(label) on X Layer, then:
//       TapeKit site → read <path> from SiteRegistry, verify SHA-256, serve (the name stays in the address bar)
//       FabX site    → 302 to r1-<container>-deweb.fabx.tech/<path> (the owner keeps FabX traffic rewards)
//       no site      → profile page; expired / stale / missing → notice page (no scripts)
//
// Config (wrangler vars): DOTCHIP_ADDRESS (registry; if unset, the Phase 0 map in names.js is used),
// XLAYER_RPCS (comma-separated, optional).
// Site reading and verification use TapeKit's kernel (MIT, vendored), the same code as TapeKit's own server tier.
import { createKernel, createMemoryCache, XLAYER_MAINNET, KernelError, InputError } from '../vendor/tapekit-kernel/index.js';
import { fileResponse, docPage } from './tapekit-serve.js';
import { NAMES, RESERVED, fabxUrl } from './names.js';
import { ROOT_DOMAIN, labelOf } from './host.js';
import { resolveHost, fabxSite, DEFAULT_RPCS } from './registry.js';

const FRESH_MS = 60_000; // serve from cache without revalidating for this long
const KEEP_S = 86_400; // keep cached pages (served stale while revalidating) for a day
const EXPLORER = 'https://www.oklink.com/xlayer';

const rpcsOf = (env) => (env?.XLAYER_RPCS ? String(env.XLAYER_RPCS).split(',').map((s) => s.trim()).filter(Boolean) : null);

// One kernel per isolate. With XLAYER_RPCS set, the site reader uses the same nodes as the registry reads
// (otherwise a fork or private node would resolve names on one chain and read sites from another).
let kernel = null;
const getKernel = (env) => {
  if (kernel) return kernel;
  const rpcs = rpcsOf(env);
  return (kernel = createKernel({
    networks: [XLAYER_MAINNET], cache: createMemoryCache({ maxBytes: 32 * 1024 * 1024 }), locale: 'en',
    ...(rpcs ? { rpcUrls: { 196: rpcs }, quorum: 1 } : {}),
  }));
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark}body{margin:0;font:18px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:Canvas;color:CanvasText}main{max-width:640px;margin:0 auto;padding:72px 20px}h1{font-size:32px;line-height:1.2;margin:0 0 16px;overflow-wrap:anywhere}code{font-size:.9em;overflow-wrap:anywhere}.muted{opacity:.7}dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px}dt{opacity:.7}dd{margin:0;overflow-wrap:anywhere}footer{margin-top:48px;font-size:14px;opacity:.7}</style></head><body><main>${body}<footer>DotChip · names for on-chain sites on X Layer · <a href="https://${ROOT_DOMAIN}/">${ROOT_DOMAIN}</a> · <a href="mailto:abuse@${ROOT_DOMAIN}">Report abuse</a></footer></main></body></html>`;
const page = (status, title, body, headers = {}) => docPage(shell(title, body), status, headers);

// The app talks to public X Layer nodes from the browser; everything else is same-origin.
const APP_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "connect-src 'self' https://rpc.xlayer.tech https://xlayerrpc.okx.com https://xlayer.drpc.org", "frame-src 'self'",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

async function serveApp(request, env) {
  const url = new URL(request.url);
  const res = await env.ASSETS.fetch(new Request(new URL(url.pathname, request.url), request));
  const h = new Headers(res.headers);
  h.set('content-security-policy', APP_CSP);
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('strict-transport-security', 'max-age=31536000');
  if (/\.html$|\/$|config\.json$/.test(url.pathname)) h.set('cache-control', 'no-cache');
  return new Response(res.body, { status: res.status, headers: h });
}

function landing(registryMode) {
  const demo = registryMode ? '' : `<p class="muted">Gateway preview. Try:</p><ul>${Object.keys(NAMES).map((n) => `<li><a href="https://${n}.${ROOT_DOMAIN}/">${n}.chip</a></li>`).join('')}</ul>`;
  return page(200, 'DotChip', `<h1>DotChip</h1><p>Human-readable names for on-chain websites on X Layer. <code>ada.chip</code> opens at <code>ada.${ROOT_DOMAIN}</code>.</p>${demo}`);
}

function profile(label, r, note) {
  const rows = [
    ['Name', esc(r.name)],
    ['Owner', `<a href="${EXPLORER}/address/${r.owner}">${esc(r.owner)}</a>`],
    r.addr !== '0x0000000000000000000000000000000000000000' ? ['Wallet', esc(r.addr)] : null,
    r.processor !== '0x0000000000000000000000000000000000000000' ? ['Circuit', `<code>${esc(r.processor)}#${r.tokenId}</code>`] : null,
    ['Expires', new Date(r.expires * 1000).toISOString().slice(0, 10)],
  ].filter(Boolean);
  return page(200, r.name, `<h1>${esc(r.name)}</h1>${note ? `<p>${note}</p>` : ''}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`, { 'x-dotchip-name': r.name });
}

// ---------------------------------------------------------------- TapeKit proxy

async function serveTapekit(url, label, input, env) {
  const k = getKernel(env);
  const res = await k.resolve(input);
  if (res.status !== 'ok') return { res, response: null };
  const site = await k.openSite(res);
  if (!site.manifest.paths.length) return { res, response: null };
  const ids = { 'x-dotchip-name': `${label}.chip`, 'x-tape-name': res.name, 'x-tape-container': res.container, 'x-tape-block': res.block };
  const file = await site.get(url.pathname);
  if (!file) return { res, response: page(404, 'Not found', `<h1>Not found</h1><p><code>${esc(url.pathname)}</code> isn't part of ${esc(label)}.chip.</p>`, ids) };
  if (file.status === 'too-large') return { res, response: page(413, 'Too large', `<h1>File too large</h1>`, ids) };
  if (file.status !== 'ok' && file.status !== 'no-hash') {
    return { res, response: page(502, 'Not verified', `<h1>Couldn't verify this file</h1><p>The bytes read from the chain didn't match their on-chain hash.</p>`, ids) };
  }
  return { res, response: fileResponse(file, ids, 'server') };
}

const redirect = (location, label) =>
  new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store', 'x-dotchip-name': `${label}.chip` } });

// ---------------------------------------------------------------- resolution

async function handleName(url, label, env) {
  const registry = env?.DOTCHIP_ADDRESS;
  if (!registry) {
    // Phase 0 fallback: hardcoded map
    const entry = NAMES[label];
    if (!entry) return page(404, 'Not registered', `<h1>${esc(label)}.chip isn't registered yet</h1>`);
    if (entry.kind === 'fabx') return redirect(fabxUrl(entry.container) + url.pathname + url.search, label);
    const { response } = await serveTapekit(url, label, entry.tape, env);
    return response || page(404, 'No site', `<h1>${esc(label)}.chip has no site</h1>`);
  }

  const rpcs = rpcsOf(env) || DEFAULT_RPCS;
  const r = await resolveHost({ rpcs, registry }, label);
  if (!r) return page(404, 'Not registered', `<h1>${esc(label)}.chip isn't registered</h1><p>It may be available. <a href="https://${ROOT_DOMAIN}/#/name/${esc(label)}">Get it on DotChip</a>.</p>`);
  if (!r.live) return page(410, 'Expired', `<h1>${esc(r.name)} has expired</h1><p>The owner can still renew it during the 90-day grace period.</p>`, { 'x-dotchip-name': r.name });
  if (r.status === 'none') return profile(label, r, 'This name doesn\'t point at a site yet.');
  if (r.status === 'stale') return profile(label, r, 'This name points at a circuit its owner no longer holds, so the site isn\'t shown.');
  if (r.status === 'missing') return profile(label, r, 'The circuit this name points at no longer exists.');

  // ok or listed: find the site. TapeKit first (served under the name), then FabX (redirect).
  const input = `${r.processor}#${r.tokenId}`;
  const [tk, fx] = await Promise.allSettled([serveTapekit(url, label, input, env), fabxSite({ rpcs }, r.processor, r.tokenId)]);
  if (tk.status === 'fulfilled' && tk.value.response) return tk.value.response;
  if (fx.status === 'fulfilled' && fx.value) return redirect(fabxUrl(fx.value.container) + url.pathname + url.search, label);
  if (tk.status === 'rejected' && tk.reason instanceof KernelError) throw tk.reason; // chain trouble, not "no site"
  return profile(label, r, 'This name\'s circuit has no published site yet.');
}

// ---------------------------------------------------------------- cache (stale-while-revalidate)

const cacheKey = (url) => new Request(`https://${ROOT_DOMAIN}/__dotchip_cache/${url.hostname}${url.pathname}`);

async function render(url, label, env) {
  try {
    return await handleName(url, label, env);
  } catch (err) {
    if (err instanceof InputError) return page(500, 'Bad record', `<h1>This name's record can't be read</h1>`);
    if (err instanceof KernelError || /^rpc|^abi/.test(err?.message || '')) {
      return page(502, 'Chain busy', `<h1>Couldn't reach X Layer</h1><p>The public nodes didn't answer or didn't agree. Try again in a few seconds.</p>`, { 'retry-after': '5' });
    }
    return page(500, 'Error', `<h1>Gateway error</h1><pre>${esc(err?.message || err)}</pre>`);
  }
}

async function store(cache, key, response) {
  // `response` must be a copy nobody else reads (clone before returning the original to the client)
  if (!cache || ![200, 302, 404, 410].includes(response.status)) return;
  const h = new Headers(response.headers);
  h.set('cache-control', `public, max-age=${KEEP_S}`);
  h.set('x-dotchip-cached-at', String(Date.now()));
  await cache.put(key, new Response(await response.arrayBuffer(), { status: response.status, headers: h }));
}

function fromCache(cached, hit) {
  const h = new Headers(cached.headers);
  h.set('cache-control', 'no-cache');
  h.set('x-dotchip-cache', hit);
  h.delete('x-dotchip-cached-at');
  return new Response(cached.body, { status: cached.status, headers: h });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const label = labelOf(url.hostname);
    if (label === null) return new Response('Unknown host', { status: 404 });
    if (label === undefined) return page(400, 'Bad address', `<h1>That address isn't a DotChip name</h1>`);
    if (label === '' || label === 'www') return env?.ASSETS ? serveApp(request, env) : landing(!!env?.DOTCHIP_ADDRESS);
    if (RESERVED.has(label)) return page(404, 'Reserved', `<h1>${esc(label)}.chip is reserved</h1>`);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });

    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const key = cacheKey(url);
    const cached = cache ? await cache.match(key) : null;
    if (cached) {
      const age = Date.now() - Number(cached.headers.get('x-dotchip-cached-at') || 0);
      if (age < FRESH_MS) return fromCache(cached, 'fresh');
      ctx?.waitUntil?.(render(url, label, env).then((r) => store(cache, key, r)).catch(() => {}));
      return fromCache(cached, 'stale');
    }
    const response = await render(url, label, env);
    if (cache) ctx?.waitUntil?.(store(cache, key, response.clone()).catch(() => {}));
    return response;
  },
};
