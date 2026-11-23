# DotChip

From nothing to a live, named, on-chain website in 2 minutes. You publish a site to DeWEB on X Layer, and it gets a name like `ada.chip`, which opens at `ada.dotchip.xyz`. Underneath is a unique name registry for DeWEB sites, TapeOut circuits and wallets. It turns `1858-2-323.tapekit.org` into a name people can type, share and own.

Built for the X Layer TapeOut Accelerate hackathon (deadline 7 Dec 2026).

- Build plan: [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md)
- Research and verified addresses: [docs/RESEARCH.md](docs/RESEARCH.md)
- Deployments and runbook: [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md)

## Layout

| Folder | Contents |
|---|---|
| `contracts/` | `DotChip` registry and `Registrar` (Foundry): see `contracts/README.md` |
| `circuits/` | Netlist builder and simulator; pricing and policy circuits with exhaustive checks |
| `gateway/` | Cloudflare Worker for `*.dotchip.xyz` (uses TapeKit's MIT kernel); also serves the app on `dotchip.xyz` |
| `app/` | Search, register, publish, manage and claim: see `app/README.md` |
| `dev/` | `fork.sh`: a local X Layer fork with DotChip deployed, used by the app and gateway tests |

## License

MIT (to be added). Code forked from TapeKit stays MIT.
