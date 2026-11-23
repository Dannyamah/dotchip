# DotChip gateway

Cloudflare Worker behind `dotchip.xyz` and `*.dotchip.xyz`.

- `<label>.dotchip.xyz` → a TapeKit site: reads each file from TapeKit's SiteRegistry on X Layer, checks its SHA-256 against the on-chain hash (TapeKit's kernel, vendored in `vendor/`), and serves it. The name stays in the address bar.
- `<label>.dotchip.xyz` → a FabX site: 302 to `r1-<container>-deweb.fabx.tech`, so the owner keeps FabX traffic rewards.

`DOTCHIP_ADDRESS` (in `wrangler.toml`) names the registry; without it the Worker answers 500. A request goes like this:
1. `DotChip.resolveHost(label)`
2. **TapeKit site?** Proxy it, hash-verified.
3. **Otherwise a FabX site?** Its FabX container comes from `accountOf` on FabX's opener; redirect there.
4. **Otherwise** a profile page.
5. **Expired, stale or missing** names get a notice page with no scripts.

**Nodes:** names are read from OKX's public nodes. Site files must match on two independent operators. The site reader uses TapeKit's four X Layer nodes plus TapeTape's rate-limited proxy (added upstream on 23 Nov 2026), so a dRPC outage no longer needs OKX and dRPC to agree. The proxy can be slow on large reads, so it softens an outage rather than removing the risk. `XLAYER_RPCS` replaces all of this with your own nodes (one answer is enough).

**Caching:** a page is served from Cloudflare's cache instantly. Once it's 60 s old, it's refreshed in the background, and kept for up to a day. The cache key includes the query string.

```bash
npm test             # against X Layer mainnet, read-only: routing, notices, and the production site reader on 1.2.344
../dev/fork.sh && npm run test:fork   # full name → site resolution on a local fork; creates its own fixture names
npm install          # installs wrangler
npx wrangler login   # once
npm run dev          # local (wrangler.dev.toml has no routes): curl -H 'Host: ada.dotchip.xyz' http://localhost:8787/
npm run deploy       # needs dotchip.xyz Active in Cloudflare
```
