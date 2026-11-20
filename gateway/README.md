# DotChip gateway

Cloudflare Worker behind `dotchip.xyz` and `*.dotchip.xyz`.

- `<label>.dotchip.xyz` → a TapeKit site: reads each file from TapeKit's SiteRegistry on X Layer, checks its SHA-256 against the on-chain hash (TapeKit's kernel, vendored in `vendor/`), and serves it. The name stays in the address bar.
- `<label>.dotchip.xyz` → a FabX site: 302 to `r1-<container>-deweb.fabx.tech`, so the owner keeps FabX traffic rewards.

Phase 0 uses a hardcoded map in `src/names.js` (`ada` → TapeKit sample site `1.2.344`, `jump` → a FabX game). Phase 1 swaps it for the on-chain registry.

```bash
npm test             # runs the Worker in Node against X Layer mainnet (read-only)
npm install          # installs wrangler
npx wrangler login   # once
npm run dev          # local (wrangler.dev.toml has no routes): curl -H 'Host: ada.dotchip.xyz' http://localhost:8787/
npm run deploy       # needs dotchip.xyz Active in Cloudflare
```
