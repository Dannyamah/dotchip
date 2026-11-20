# Research notes: verified facts

Checked on 18 Nov 2026 against X Layer mainnet (chain ID 196), TapeKit's source code (github.com/TapeOutProtocol/TapeKit, last commit 22 Oct 2026) and FabX's frontend config. Check again before you rely on any of this; upgradeable contracts can change.

## What already exists, and the gap

| Piece | Address (X Layer) | What it does | Human-readable names? |
|---|---|---|---|
| TapeKit SiteRegistry (proxy) | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` | Stores a site's bytes on-chain, keyed by container. Write with `putFile` / `appendChunk` / `setFallback`; read with `read` / `fileInfo` / `pathCount`. | No |
| FabX DeWEB registry (proxy) | `0x687A4B7d5468b652D87E5A3Fc02da0d76EEDD04D` | Stores an IPFS CID per container through `site(container) → (cid, version, publisher, publishedAt)` and `publish(...)`. Served at `https://r1-{container}-deweb.fabx.tech`. | No |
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
