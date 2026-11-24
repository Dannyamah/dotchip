# Build plan: DotChip (publish and name on DeWEB, X Layer)

**Deadline:** 7 Dec 2026, 23:59 UTC (X Layer TapeOut Accelerate). Plan start: 18 Nov 2026, about 19 days.

**Supporting docs:**
- Verified facts and addresses: [RESEARCH.md](RESEARCH.md).
- Why this version: [council/council-transcript-20261118.md](council/council-transcript-20261118.md).

> **Revised 18 Nov 2026 after the council review.** The changes:
> - The headline is now "publish and name" rather than names alone.
> - A small policy-circuit interface is in the MVP.
> - TapeKit sites are proxied, not redirected.
> - Scope is cut by about half.
> - A 48-hour demand test can change the pitch.

## 1. What we're building

**One line:** "From nothing to a live, named, on-chain website in 2 minutes."

Someone with no TapeOut experience can:
1. Pick a template or upload a folder.
2. Publish it fully on-chain to DeWEB on X Layer.
3. Get a name like `ada.chip` that opens in any browser at `ada.dotchip.xyz`.

Underneath sits the lasting asset: a unique, human-readable **name registry** for DeWEB sites, circuits and wallets. It works for existing sites too.

**Naming convention (don't mix these up in the pitch):**
- `ada.chip` is the on-chain name.
- `ada.dotchip.xyz` is how ordinary browsers open it.

Say this once, clearly, in the demo.

### Answering "why not ENS?" (rehearse this line)
ENS names point at Ethereum addresses and IPFS. DotChip names point at **TapeOut circuits and their on-chain sites**, check that only the circuit's current holder controls the record, and use namespaces governed by circuits. Nothing else does this, and TapeKit itself accepts only numeric names.

### In scope (MVP)
- Name contracts:
  - registry (each name is an NFT);
  - resolver (each name's records);
  - registrar (registration, fees, renewals);
  - reverse lookup (wallet → name).
- A **subname policy circuit** interface with two example policies.
- A length-based pricing circuit. It's cheap and real, but **not** pitched as the innovation.
- The **publish-and-name flow:**
  - one built-in template plus a folder upload;
  - files written straight to TapeKit SiteRegistry, a path we fully control.
- A **"connect my existing site"** flow.
- The gateway:
  - **proxies** TapeKit sites, so the name stays in the address bar;
  - **redirects** FabX sites, so owners keep their FAB traffic rewards.
- Gas sponsorship for first registrations.
- A registration app on DeWEB in EN and 中文.
- Brand reservations, an abuse and blocklist policy, and a fallback domain.

### Cut (after the hackathon, or never)
- Commit–reveal (nobody front-runs a market this small).
- Auctions.
- The TapeSend field (TapeSend isn't live on X Layer).
- Other chains.
- A published SDK package and an indexer service (read events directly).
- The full byte-verifying Service Worker gateway fork.
- The browser extension.
- Unicode names.
- Registering names for other teams' projects without asking (reads as squatting).

## 2. Key design decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Name suffix | **`.chip`** (checked: not a real internet ending; no brand) | Fits circuits; avoids `.tape` and OKX marks |
| D2 | Gateway domain | **`dotchip.xyz`** (bought on Namecheap 20 Nov 2026, 1 year, renews ~Nov 2027 at full price; DNS on Cloudflare), plus a **fallback domain** with the same setup | One level of subdomain per name; the fallback protects against a takedown during judging |
| D3 | Product name | **DotChip** | Matches the suffix and domain |
| D4 | Allowed characters | `a–z 0–9 -`, 3–32 characters, no leading or trailing hyphen | No look-alike names |
| D5 | What a name is | An ERC-721 token owned by a wallet. Its main record is the target circuit (processor **address** plus token ID). | Survives the factory renumbering processors |
| D6 | Who sets the target | Only the circuit's **effective holder**: holds the NFT, container opened, not listed. The record shows **stale** after the circuit is sold. | Prevents pointing a name at someone else's site |
| D7 | Pricing | Yearly fee in OKB by length tier. The tier comes from an immutable pricing circuit through `eval`, with output clamped and a default fallback. | Cheap, honest, immutable; not the innovation pitch |
| D8 | Subname policies | Parent-name owners attach a policy circuit: `eval(policyId, encode(callerFlags, labelLength, …))` returns allow or deny. The registry obeys it safely. Two example policies ship. | The one circuit use that passes the delete test |
| D9 | Subname URLs | `child-parent.dotchip.xyz` (one level) | Cloudflare's free certificate covers one level only |
| D10 | Expiry | 1–10 years, 90-day grace period; anyone can renew | Standard model |
| D11 | Upgradeability | **One** non-upgradeable `DotChip` contract holds names, records, subnames and reverse names. The `Registrar` is replaceable only behind a 48-hour timelock. | Trust; less code to audit; one call for the gateway |
| D12 | Gateway: TapeKit sites | **Reverse-proxy.** Read files from SiteRegistry, check each file's SHA-256 against the chain in the Worker, serve under the name. | The headline demo must keep the name in the address bar |
| D13 | Gateway: FabX sites | **302 redirect** to `r1-{container}-deweb.fabx.tech`, explained on screen | FabX counts traffic rewards only through its own gateway |
| D14 | Publishing | Direct calls to TapeKit `SiteRegistry.putFile` / `appendChunk` / `setFallback` from the user's wallet | Doesn't depend on any pipeline we don't control |
| D15 | Gas and OKB for newcomers | A sponsored first registration: a small relayer, or a top-up of about 0.001 OKB from a faucet wallet with per-user limits. Show "how to get OKB" (OKX app or wallet) in EN/中文. **Not built (24 Nov).** A new site costs about 0.09 OKB, mostly the container fee, so a gas top-up alone wouldn't unblock newcomers. | Non-crypto users can't start without gas |
| D17 | Web-address namespace | Top-level names and `child-parent` subnames share one flat namespace of web addresses. Uniqueness is enforced on-chain, so `my.site` and `my-site` can't both exist. `--` is banned. | Without this, one name could hijack another's address |
| D18 | Processor for DotChip's circuits | **#344** (TapeKit's own). The factory is frozen, so DotChip can't create its own processor. Total cost 0.067 OKB. | Ties DotChip to TapeKit, not to a competitor |
| D16 | Brand reservation and abuse | Reserve TapeOut, FabX, OKX and X Layer brands plus system labels (`app`, `api`, `docs`, `status`, `www`). Gateway blocklist, a report link on every page, and a takedown process. | A readable-name layer invites impersonation and phishing; protects the domain |

## 3. Architecture

```
            ┌──────────────── X Layer mainnet ─────────────────┐
 user ──►   │ Registrar ──eval──► Pricing circuit               │
 (wallet)   │    │                                              │
            │    ▼                                              │
            │ DotChip (one contract, ERC-721):                  │
            │    ├ names, records: target circuit, addr, text   │
            │    ├ subnames ──eval──► Policy circuit (per parent)
            │    └ reverse (primary) names                      │
            │ TapeKit SiteRegistry ◄── publish flow (putFile)   │
            │ DomainBinding ◄── free activation (fee 0 on X Layer)
            └───────────────────────┬───────────────────────────┘
 browser ─► ada.dotchip.xyz ─► Gateway Worker
                                 ├ TapeKit site → proxy and verify SHA-256 (name stays)
                                 ├ FabX site    → 302 to FabX gateway (rewards kept)
                                 └ no site      → profile page (no auto-redirect)
```

Folders:
- `contracts/`: Foundry.
- `circuits/`: pricing and policy netlists, truth-table tests, tape-out scripts.
- `gateway/`: Cloudflare Worker.
- `app/`: the publish-and-name dApp; its build is DeWEB-clean, so it can be published to DeWEB itself.
- `dev/`: `fork.sh`, a local X Layer fork with DotChip deployed, for the app and gateway tests.
- No `sdk/` or `extension/` folders: both were cut.

## 4. Phases

### Phase 0: The 48-hour test (Nov 18–20). This decides the pitch.

**Status (20 Nov):**
- Spike A passed read-only, then fully on a fork.
- Spike C passed live at `*.dotchip.xyz`.
- Spike B (publishing) moves into Phase 4.
- Demand messages and TapeOut questions: **with the user**.
- Finding: `1858.2.323` and FabX's 12 listed sites are **FabX sites**, which are redirected. Only sites published through DotChip keep the name in the address bar, which strengthens the publish-and-name headline.

1. **Demand test** (start today):
   - List every live DeWEB site on X Layer: the 12 in FabX's directory config, plus FabX `SitePublished` and TapeKit `FileSet` events (the scan is running).
   - Message each owner: "Want a free name for your site, yes or no?"
   - **10 or more yeses:** keep names prominent in the pitch.
   - **Fewer:** publish-and-name is the whole pitch, and names are the hook.
2. **Ask the TapeOut and FabX teams** (Telegram, same day):
   - Does DotChip conflict with HashPort?
   - Would you accept a TapeKit pull request for name resolution?
   - Would FabX's directory read names from our registry?
   - A cool HashPort answer means positioning as complementary only ("for people without a DNS domain").
3. **Spike A: a circuit end to end.** Tape out a tiny netlist on processor 323 (0.0013 OKB plus NAND), `eval` it from a contract, measure gas and the real NAND cost.
4. **Spike B: publishing end to end.**
   - Open a container.
   - `putFile` a template site to TapeKit SiteRegistry.
   - `DomainBinding.bind(...)` (free).
   - Confirm it opens on `…tapekit.org`.
5. **Spike C: the gateway.**
   - `*.dotchip.xyz` Worker with a hardcoded map: `ada` → the Spike B site (proxied) and one FabX site (redirected).
   - Confirm the **name stays in the address bar** for the TapeKit site, nothing is blocked by cross-origin rules, and the FabX visit counts.
6. Set up the X account. Buy the fallback domain. Write the reserved-names list.

**Exit criteria:** demand verdict recorded; spikes A–C pass.

### Phase 1: Contracts (Nov 20–25)

**Status (23 Nov): deployed to X Layer mainnet and verified on Sourcify** (addresses in `docs/DEPLOYMENTS.md`). Ownership was accepted by the treasury account on 24 Nov.
- 50 unit tests and 3 invariants pass.
- A fork test on live X Layer passes.
- Slither is clean at high and medium severity.
- Deployment is rehearsed on a fork; see `docs/DEPLOYMENTS.md`.

1. NameRegistry (ERC-721, normalisation, expiry and grace).
2. Resolver: `setTarget` (effective-holder check against `ownerOf`, `opener.isOpened` and market listing), `setAddr`, `setText`, `targetStatus` (ok / stale / not-opened / no-site).
3. Registrar:
   - `register` and `renew` (first-come; no commit–reveal).
   - Price from the pricing circuit, with output clamped and a fallback tier if it fails.
   - Withdraw fees to the treasury.
4. Subnames: `setPolicy(parent, policyCircuitId)` and `registerSub(parent, label)`, both gated by `eval`.
5. ReverseRegistrar.
6. Reserved names: one-time grants by the owner, with a switch that turns the feature off permanently.
7. Tests: unit, fuzz (names, pricing, policy outputs), fork tests against live X Layer contracts, invariants, gas report.
8. Deploy to mainnet. Verify on OKLink. Record addresses in `docs/DEPLOYMENTS.md`.

### Phase 2: Circuits (Nov 21–25, in parallel)

**Status (20 Nov): built.**
- Pricing has 27 gates, policy-holders 19, policy-allowlist 2.
- Each circuit passes an exhaustive truth-table check.
- On a fork, the real processor's `eval` matches the simulator.
- The policy input layout is documented in `contracts/README.md`.
- Taped out on mainnet on 23 Nov: pricing #2, holders #3, allowlist #4 on processor #344.

1. **Pricing circuit:** 6-bit length plus 4-bit years in, 2-bit tier out. Exhaustive truth-table test. Tape out with the fewest gates possible.
2. **Policy circuits** (two examples):
   - "Length of 5 or more and caller holds the parent's NFT collection flag": the registry supplies precomputed flag bits.
   - "Allowlist bit set."
   - Document the input bit layout so anyone can write a policy.
3. Record the processor address and every circuit ID for the submission form.

### Phase 3: Gateway (Nov 24–28)

**Status (24 Nov): live on `*.dotchip.xyz` in registry mode against the mainnet DotChip.** The fork test (`npm run test:fork`) now creates its own fixtures; the Phase 0 hardcoded map is gone.
- TapeKit sites are proxied.
- FabX sites redirect to FabX's own container address (derived through FabX's opener `0x660b…`).
- Profile, expired and stale pages work.
- Cache: stale-while-revalidate, 48 s → 7 ms in workerd.
- Open: first-visit latency. If it's too slow in production, add a KV-backed page store.

1. Worker: parse the label, read the resolver, then decide:
   - TapeKit site: proxy files from SiteRegistry `read` / `readRange`, verify SHA-256 against `fileInfo`, apply `fallbackPath`.
   - FabX site: 302.
   - Otherwise: profile page.
   - Expired, stale or blocked names: notice pages with no scripts.
2. Security headers (CSP, HSTS). No open redirect: redirect only to `r1-<container>-deweb.fabx.tech` for containers that are actually registered.
3. Blocklist plus a report link; short cache (about 60 seconds); an "on-chain record" link on every page.
4. Mirror the setup on the fallback domain. Add uptime monitoring and alerts.

### Phase 4: The publish-and-name app (Nov 26–Dec 2)

**Status (24 Nov): live at https://dotchip.xyz against mainnet. No names are registered yet.**
- **Built:** search, register, the publish wizard (template or folder), naming an existing site, manage, the subname claim page, my names, built-in docs, EN/中文.
- **Tests:** 12 unit tests, plus 17 browser steps that check the end state on-chain. The gateway renders a site published through the app.
- **Publish order:** the name is registered first, so the costly site steps can't end up without a name.
- **Contract change:** DotChip is now ERC721Enumerable, so the app can list names without an indexer.
- **Gateway:**
  - serves the app on `dotchip.xyz` with a strict CSP;
  - its TapeKit reader now uses `XLAYER_RPCS` when it's set.
- **Not done yet:**
  - publishing the app itself to DeWEB (item 6): grant `app.chip` with `grantReserved`, then upload `app/dist` through the app's own **Upload files** flow (about 0.1 OKB). The gateway leaves `app` unblocked for this;
  - the sponsored first transaction (D15);
  - testing with 5 people outside crypto.
- **Cost found:** the TapeKit container fee is 0.08 OKB, which dominates the cost of a new site (about 0.09 OKB in total).
1. **New site flow (headline):**
   - Choose the template (edit title, text, links, image) or upload a folder.
   - Use a circuit you hold, or tape out a minimal one.
   - Open the container if needed, write the files (`putFile` / `appendChunk`), activate for free with `bind`, register the name and set the target.
   - Share `ada.dotchip.xyz`.
   - One progress screen; target about 2 minutes.
2. **Existing site flow:** pick a circuit, check its container, activation and site status, then claim the name and set the target.
3. Manage: records, renew, primary name, subname policy (choose one of the example policies).
4. Sponsored first transaction (D15), wrong-network detection, explorer links for every step.
5. EN/中文. Follow TapeKit's DeWEB rules (no off-chain URLs, relative paths).
6. **Publish the app itself to DeWEB** as `app.chip` (opens at `app.dotchip.xyz`).

**Exit criteria:** 5 people outside crypto each finish the new-site flow in under 10 minutes, unaided, and can say back why it matters.

### Phase 5: Users and ecosystem (Nov 28–Dec 5, overlapping)
1. Onboard every owner who said yes; free first year. **Target 20 or more live registrations** by Dec 5. Count real users only; never register for others.
2. Onboarding sessions in Nigeria, in person and on WhatsApp: small businesses and creators publishing their first on-chain page.
3. Give the TapeOut, FabX and X Layer teams their reserved names (only if they ask).
4. Send the TapeKit pull request (name resolution in `parseInput` with a configurable registry) and the FabX directory integration proposal by **Dec 3**, so they're visible to the judges.
5. X account: a build thread, live stats (sites published, names registered) and a launch post tagging @XLayerOfficial.

### Phase 6: Hardening and submission (Dec 3–7)
1. Security checklist:
   - reentrancy on payments;
   - normalisation;
   - effective-holder checks while listed and after transfer;
   - expiry and grace boundaries;
   - circuit output clamping (pricing and policy);
   - timelock and owner powers;
   - relayer abuse limits.
   - Run Slither plus an AI review. Fix everything high and medium.
2. Gateway checks: no open redirect, notice pages contain no scripts, the blocklist works, the fallback domain works.
3. **Milestone plan:** a one-page post-hackathon roadmap with measurable targets (see section 6). Prizes are paid against agreed milestones.
4. **Demo video (3 minutes or less):**
   - The problem (a `1858-2-323` URL).
   - A newcomer publishes and names a site live.
   - It opens with the name in the address bar.
   - The policy circuit governs a subname (about 20 seconds).
   - Real users and stats.
   - Business model.
   - The TapeOut tools used.
5. Submission form:
   - Description: product, target users and how you reach them, revenue model, why users pay and stay.
   - The processor address and all circuit IDs.
   - Contract addresses.
   - Access links.
   - TapeOut features used: circuits and `eval`, containers, SiteRegistry, DomainBinding, FabX DeWEB, TapeKit pull request.
   - Note that everything was built during the event.
6. Code freeze **Dec 6**. Submit **Dec 7 before 12:00 UTC**. **Keep everything running through judging.**

## 5. Business model (for the submission)
- **Users:**
  - Web2 people and small businesses who want a permanent, censorship-resistant page (the first market is Nigeria).
  - Existing DeWEB site owners.
  - Communities issuing member names (subnames).
- **Revenue:**
  - Yearly name fees in OKB by length.
  - Premium short names.
  - A share of subname fees.
  - Later: a paid gateway tier for heavy traffic.
- **Why users pay and stay:**
  - A memorable name for a site that can't be taken down.
  - For FabX sites, more traffic means more FAB mining weight.
  - Renewals keep the name.
- **Reach:** direct outreach to every DeWEB owner; Nigerian onboarding sessions; TapeOut and FabX Telegram; the FabX directory partnership; the X account.

## 6. Post-hackathon milestones (draft, for the staged payout)
| Milestone | Target | Timing |
|---|---|---|
| M1 Adoption | 200 registered names, 100 live sites published through DotChip | +6 weeks |
| M2 Native resolution | TapeKit pull request merged, or FabX directory showing DotChip names | +8 weeks |
| M3 Security | Independent audit; registrar owner moved to a multisig | +10 weeks |
| M4 Messaging | TapeSend inbox per name, once the X Layer hub is live | When TapeSend launches |
| M5 Revenue | First 500 OKB-equivalent in paid registrations and renewals | +16 weeks |

## 7. Risks

| Risk | Plan |
|---|---|
| Low demand (FabX lists only 12 sites) | Publish-and-name creates sites; the Phase 0 test decides the pitch; Nigerian onboarding |
| Seen as competing with HashPort | Ask on day 1; position as complementary; every site activates through their DomainBinding |
| "Centralised": the rented domain is a single point of failure | On-chain registry; open-source gateway; fallback domain; TapeKit pull request for native resolution |
| Domain flagged or taken down (phishing) | Blocklist, report link, reserved brands, takedown process, fallback domain, auto-renew |
| Demo breaks (name leaves the address bar) | Proxy TapeKit sites (Spike C proves it on day 2) |
| Newcomers have no OKB | Sponsored first transaction; EN/中文 "get OKB" guide |
| Tape-out cost | Keep circuits small; Spike A measures the real cost |
| Upstream proxies change | Pin implementation addresses; refuse to serve on mismatch |
| Offline during judging | Uptime monitoring and alerts; nothing turned off after submitting |
| Eligibility or payout | Nigeria isn't restricted (checked 18 Nov 2026); be ready for identity checks and a self-custodial wallet |

## 8. Checkpoints

| Date | Must be true |
|---|---|
| Nov 20 | Demand verdict recorded; TapeOut and FabX answers in; spikes A–C pass |
| Nov 25 | Contracts plus pricing and policy circuits live on mainnet and verified |
| Nov 28 | Gateway live on both domains; the name stays in the address bar |
| Dec 2 | Publish-and-name app live on DeWEB; 5 newcomer tests passed |
| Dec 3 | TapeKit pull request and FabX proposal sent |
| Dec 5 | 20+ real registrations; security checklist done |
| Dec 6 | Code freeze; video recorded |
| Dec 7 | Submitted before 12:00 UTC; everything still running |
