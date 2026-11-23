# Research notes: verified facts

Checked on 18 Nov 2026 against X Layer mainnet (chain ID 196), TapeKit's source code (github.com/TapeOutProtocol/TapeKit, last commit 22 Oct 2026) and FabX's frontend config. Check again before you rely on any of this; upgradeable contracts can change.

## What already exists, and the gap

| Piece | Address (X Layer) | What it does | Human-readable names? |
|---|---|---|---|
| TapeKit SiteRegistry (proxy) | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` | Stores a site's bytes on-chain, keyed by container. Write with `putFile` / `appendChunk` / `setFallback`; read with `read` / `fileInfo` / `pathCount`. | No |
| FabX DeWEB registry (proxy) | `0x687A4B7d5468b652D87E5A3Fc02da0d76EEDD04D` | Stores an IPFS CID per container through `site(container) → (cid, version, publisher, publishedAt)` and `publish(...)`. Served at `https://r1-{container}-deweb.fabx.tech`, where `{container}` is the address **without `0x`, lowercase** (with `0x` FabX answers "Unknown application host"; verified 20 Nov 2026). | No |
| DomainBinding (proxy) | `0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9` (implementation `0x5ebf29b8…47df`, owner `0xE4fc…283d`) | A payment ledger of "activation" per (name, container) pair. Payments aren't unique: several containers can pay for the same string. **`monthlyFee()` returns 0 on X Layer.** | No (it isn't a registry) |
| Native site names | (no contract) | `<circuit ID>.<chain code>.<processor number>.tape`, e.g. `1858.2.323.tape`. The gateway host is `1858-2-323.tapekit.org`. | No: numbers only |
| TapeKit kernel `parseInput` | (no contract) | Accepts numeric names, container addresses and `processor#ID`. Rejects everything else ("MUST NOT guess"). | No |
| FabX DeWEB directory | (no contract) | Display names like "gomoku" and "sudoku" are **hardcoded in the frontend**. | No |
| HashPort (the TapeOut team's commercial service) | (no contract) | Binds a real DNS domain you already own. Mainly on BNB Chain. | Only if you buy a DNS domain |

The TapeOut team has confirmed that native human-readable names are not on their roadmap.

## Other contracts we'll touch

| Contract | Address | Notes |
|---|---|---|
| Processor factory | `0x1f09DAeFA827f02CBb40967cc91b259763760761` | `cpuCount()` = 430; `cpuAt(i)`; `isCPU(addr)` |
| Container opener (TapeKit) | `0x536adD8F30f03b69f6fbF29d425A816A0dC50106` | `accountOf(processor, id)`, `isOpened(processor, id)`. SiteRegistry `opener()` points here. |
| FabX account opener | `0x660bC10A…Bf18` | Open fee `FEE()` = 0.078 OKB; per-call `EXEC_FEE` = 0.0013 OKB |
| ERC-6551 registry | `0x000000006551c19487814612e58FE06813775758` | Containers are ERC-6551 accounts |
| FabX processor ("FAB-Genisis") | `0x87BFCa3494Aa228fF589ab9B642143A5e8c8F9a6` | **Processor number 323.** `TAPEOUT_FEE()` = 0.0013 OKB. Interface: `tapeout(bytes nl, uint32 nIn, uint32 nOut) payable`, `eval(id, bytes) view`, `step(id, state, inputs) view`, `circuitInfo(id)`, `netlist(id)` |
| Official circuit market | `0x0BC37F95aE57bb20e995D425d46D6df9f22Bd7a1` | A listed circuit's container cannot execute (`ListedForSale`) |

## Constraints that shape the design

1. **FabX traffic rewards only count visits through FabX's own gateway.** From FabX's developer docs: "Other gateways and direct IPFS access are excluded." A rewarded visit needs Cloudflare Turnstile plus an HTML navigation on `r1-{container}-deweb.fabx.tech`. So for FabX-hosted sites, our gateway must **redirect** (HTTP 302) rather than proxy, or the site owner loses mining weight. Formula (v2): `100·(V>0) + 2000·T/(T+7000)` bps, where T is the 7-day average of qualified visits.
2. **TapeSend is not live on X Layer.** TapeKit's `send/README.md` says: "Live on BNB Smart Chain. Other chains (Base, X Layer) are planned but not active." The BNB hub is `0xe61A9C72…25ee`. A TapeSend inbox per name is therefore a post-hackathon milestone. Store the record field now.
3. **TapeKit is MIT-licensed** (the spec is CC0), so we may fork the kernel, the Service Worker gateway and the extension.
4. **A TapeKit site needs activation** (`DomainBinding.isLive` or `isContainerLive`) before spec clients display it. On X Layer this is free; our app should call `bind("<id>.2.<cpu>.tape", container, months)` for the user.
5. **"Effective holder"** (TapeKit's definition): holds the circuit NFT, the container is opened, and it isn't listed on the open market. Our registry should use the same test.
6. **Gas:** an in-transaction `eval` costs about 2,290 gas per gate. At about 0.02 gwei that's a negligible cost.
7. **The RPC limits** `eth_getLogs` to 100 blocks on rpc.xlayer.tech, xlayerrpc.okx.com and dRPC's free tier, and to 1,000 blocks on thirdweb. Plan to build an indexer, not run live log scans.
8. **Upgradeability:** SiteRegistry, the FabX registry and DomainBinding are upgradeable proxies. Processors were frozen on 22 Oct 2026, but the factory can still change the processor-number table. Resolution should store (processor address, token ID), not the processor number alone.

## Costs to budget

- Tape-out: 0.0013 OKB fee, plus one NAND burned per gate. FabX genesis NAND trades at about 0.01 OKB, so a 100-gate circuit is about 1 OKB (OKB ≈ $87). Keep the pricing circuit small, or tape out on a cheaper processor.
- Opening a container: 0.078 OKB on FabX's opener. Check TapeKit's opener separately.
- Gateway: one domain (about $10–15 a year) plus a Cloudflare account. The free plan's wildcard certificate covers one subdomain level, which is enough for `name.gateway.tld`.
- Gas: negligible.

## Precedent

- Soulink placed 2nd at Build X Season 1 with paid `.agent` names on X Layer (ERC-721, paid in USDC).
- ENS is the reference design: registry plus resolver plus registrar, with expiry, a grace period and reverse records.

## Gateway findings (20 Nov 2026)

- `tapekit.org` doesn't serve site content: every host returns a Service Worker boot page, and the browser reads the chain itself. A DotChip proxy therefore reads SiteRegistry directly, using TapeKit's MIT kernel (`createKernel({ networks: [XLAYER_MAINNET] })` → `resolve` → `openSite().get(path)`), the same path as TapeKit's own `-open` server tier.
- TapeKit's publishing rules (README, checked 24 Nov 2026) allow relative and root-relative paths (`/app.js`) and forbid off-chain references. A site without `fallbackPath` returns 404 for unknown paths.
- `1858.2.323` is **not** a TapeKit site: its TapeKit container (`0x9f8d…158e`) isn't opened. FabX's directory lists token #1858 with a different container (`0x5284…996E`) that has a FabX IPFS site. The FabX "legacy cohort" are FabX sites, not TapeKit sites.
- Live TapeKit site on X Layer for tests: `1.2.344` (processor #344 "testtheWho", container `0xc173…940e`, 15 files).
- FabX sites with a CID (checked via `site(container)`): `0x5284…996E` (#1858), `0x017e…3259` (#2180, the game 像素小跳跳), `0xdB80…a561` (#2197).

## Contract and circuit findings (20 Nov 2026)

- **The TapeOut factory is frozen.** `createCPU` no longer exists in the current implementation (the call reverts after 179 gas), so new processors can't be created. DotChip tapes out on an existing processor.
- **Processor #323 (FAB-Genisis) NAND is sold out:** 1,000,000 of 1,000,000 minted. 380 of the 430 processors still sell NAND. **#344** (`0x5FE2…d279`, TapeKit's own) sells it at 0.00132 OKB per gate.
- **Tape-out** burns `gateCount` NAND (ERC-1155 ID 0 on the processor's transistor contract) and costs `TAPEOUT_FEE` (0.0013 OKB). An account with code receives it only if it implements `onERC1155Received`. A delegated address without it failed in rehearsal; OKX Wallet's EIP-7702 smart account implements it (checked 23 Nov 2026).
- **Netlist encoding:** 7 bytes per gate, `00 | a (3 bytes) | b (3 bytes)`. Inputs are least significant bit first. Outputs are the last `nOut` signals. Confirmed by reading `netlist(1)` on #323 and by evaluating DotChip's circuits on a fork.
- **`eval` gas:** about 32k for 3 gates and 192k for 72 gates (about 2.2k per gate). A call with more input bytes than `nIn` needs is accepted.
- **FabX's own container opener** is `0x660bC10AD3383D8B1dcec33Ed7A345EB5F68Bf18`. `accountOf(processor, id)` returns the container FabX uses for DeWEB, e.g. #1858 → `0x5284…996E` and #2180 → `0x017e…3259`. TapeKit's opener (`0x536a…`) gives different containers.
- **X Layer supports Cancun opcodes** (`PUSH0`, `MCOPY`, `TSTORE`/`TLOAD`); probed with `eth_call` contract creation.
- **The official market** has `listingFor(circuits, id).valid`. Listed circuits stay with the seller. The market isn't sealed (it's upgradeable), so DotChip wraps the call in try/catch.
- **OKB price:** $77.46 (CoinGecko, 20 Nov 2026).
