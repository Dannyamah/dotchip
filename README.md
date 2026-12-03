# DotChip

From nothing to a live, named, on-chain website in 2 minutes. You publish a site to DeWEB on X Layer, and it gets a name like `yourname.chip`, which opens at `yourname.dotchip.xyz`. Underneath is a unique name registry for DeWEB sites, TapeOut circuits and wallets. It turns a numeric address like `1-2-344.tapekit.org` into a name people can type, share and own.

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

**Live:** app at https://dotchip.xyz, demo site at https://welcome.dotchip.xyz (`welcome.chip`, published through the app on mainnet), contracts on X Layer: DotChip `0xEb3736825608665376A5824b180B9028F57D82Dc`, Registrar `0x8741202b14E805cd01EcEA8E997BB408A5D0317F`, circuits #2 / #3 / #4 on processor #344 (all in [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md)).
| `app/` | Search, register, publish, manage and claim: see `app/README.md` |
| `dev/` | `fork.sh`: a local X Layer fork with DotChip deployed, used by the app and gateway tests |

## License

MIT, see [LICENSE](LICENSE). TapeKit's kernel in `gateway/vendor/` keeps its own MIT licence.
