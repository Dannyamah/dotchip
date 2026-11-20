# DotChip

From nothing to a live, named, on-chain website in 2 minutes. You publish a site to DeWEB on X Layer, and it gets a name like `ada.chip`, which opens at `ada.dotchip.xyz`. Underneath is a unique name registry for DeWEB sites, TapeOut circuits and wallets. It turns `1858-2-323.tapekit.org` into a name people can type, share and own.

Built for the X Layer TapeOut Accelerate hackathon (deadline 7 Dec 2026).

- Build plan: [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md)
- Research and verified addresses: [docs/RESEARCH.md](docs/RESEARCH.md)

## Layout

| Folder | Contents |
|---|---|
| `contracts/` | Registry, resolver, registrar and reverse registrar (Foundry) |
| `circuits/` | Pricing circuit netlist, truth-table tests, tape-out script |
| `gateway/` | Cloudflare Worker and Service Worker gateway (forked from TapeKit, MIT) |
| `app/` | Registration dApp, published to DeWEB |
| `sdk/` | TypeScript library for resolving names and reverse lookups |
| `extension/` | Optional browser extension (TapeKit fork) |

## License

MIT (to be added). Code forked from TapeKit stays MIT.
