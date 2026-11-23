// node build.mjs           → dist/ for mainnet (config/mainnet.json)
// node build.mjs --fork    → dist/ against the local fork (dev/fork.json overrides)
// node build.mjs --serve   → fork build + watch + http://127.0.0.1:5173
import { build, context } from 'esbuild';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const here = import.meta.dirname;
const out = path.join(here, 'dist');
const serve = process.argv.includes('--serve');
const fork = serve || process.argv.includes('--fork');

function config() {
  const base = JSON.parse(fs.readFileSync(path.join(here, 'config/mainnet.json'), 'utf8'));
  if (!fork) return base;
  const f = JSON.parse(fs.readFileSync(path.join(here, '../dev/fork.json'), 'utf8'));
  return { ...base, rpcs: f.rpcs, dotchip: f.dotchip, registrar: f.registrar, circuits: f.circuits, local: true, gatewayDomain: process.env.GATEWAY_DOMAIN || base.gatewayDomain };
}
function statics() {
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(path.join(here, 'index.html'), path.join(out, 'index.html'));
  fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify(config(), null, 2) + '\n');
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
  for (const f of fs.readdirSync(path.join(here, 'fonts'))) fs.copyFileSync(path.join(here, 'fonts', f), path.join(out, 'fonts', f));
}

const opts = {
  entryPoints: { app: path.join(here, 'src/main.js'), 'app-css': path.join(here, 'src/style.css') },
  bundle: true, external: ['./fonts/*'], format: 'esm', target: 'es2022', minify: !serve, sourcemap: false, outdir: out,
  entryNames: '[name]', legalComments: 'none', logLevel: 'warning',
};
const rename = () => { const a = path.join(out, 'app-css.css'); if (fs.existsSync(a)) fs.renameSync(a, path.join(out, 'app.css')); };

fs.rmSync(out, { recursive: true, force: true });
statics();
if (!serve) {
  await build(opts);
  rename();
  for (const f of fs.readdirSync(out)) console.log(f.padEnd(14), fs.statSync(path.join(out, f)).size, 'bytes');
} else {
  const ctx = await context({ ...opts, plugins: [{ name: 'post', setup(b) { b.onEnd(() => { rename(); statics(); }); } }] });
  await ctx.watch();
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain' };
  http.createServer((req, res) => {
    const p = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+$/, '') || 'index.html');
    const file = p.startsWith(out) && fs.existsSync(p) && fs.statSync(p).isFile() ? p : path.join(out, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }).listen(Number(process.env.APP_PORT || 5173), '127.0.0.1', () => console.log(`app (fork) on http://127.0.0.1:${process.env.APP_PORT || 5173}/`));
}
