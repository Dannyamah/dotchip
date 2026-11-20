# DotChip gateway

Cloudflare Worker behind `dotchip.xyz` and `*.dotchip.xyz`.

- `<label>.dotchip.xyz` → a TapeKit site: reads each file from TapeKit's SiteRegistry on X Layer, checks its SHA-256 against the on-chain hash (TapeKit's kernel, vendored in `vendor/`), and serves it. The name stays in the address bar.
- `<label>.dotchip.xyz` → a FabX site: 302 to `r1-<container>-deweb.fabx.tech`, so the owner keeps FabX traffic rewards.

**Registry mode** is on when `DOTCHIP_ADDRESS` is set. A request goes like this:
1. `DotChip.resolveHost(label)`
2. **TapeKit site?** Proxy it, hash-verified.
3. **Otherwise a FabX site?** Its FabX container comes from `accountOf` on FabX's opener; redirect there.
4. **Otherwise** a profile page.
5. **Expired, stale or missing** names get a notice page with no scripts.

Without `DOTCHIP_ADDRESS`, the Phase 0 map in `src/names.js` is used: `ada` → `1.2.344`, `jump` → a FabX game.

**Caching:** a page is served from Cloudflare's cache instantly. Once it's 60 s old, it's refreshed in the background, and kept for up to a day.

```bash
npm test             # Phase 0 mode, against X Layer mainnet (read-only)
DOTCHIP_ADDRESS=0x… XLAYER_RPCS=http://127.0.0.1:8545 node test/registry.mjs   # registry mode (fork rehearsal fixtures)
npm install          # installs wrangler
npx wrangler login   # once
npm run dev          # local (wrangler.dev.toml has no routes): curl -H 'Host: ada.dotchip.xyz' http://localhost:8787/
npm run deploy       # needs dotchip.xyz Active in Cloudflare
```
