# Council transcript: DotChip (18 Nov 2026)

## Original question
Is DotChip (human-readable names for DeWEB sites on X Layer) strong enough for the top 6, ideally 1st, of X Layer TapeOut Accelerate? What should change?

## Framed question
# Council question: DotChip

DECISION: Is "DotChip" (human-readable names for DeWEB sites on X Layer) strong enough to place in the top 6, ideally 1st, of the X Layer TapeOut Accelerate hackathon? What should change before building? The builder is solo or a small team, based in Nigeria, with about 19 days left (deadline 7 Dec 2026, 23:59 UTC). Be harsh.

## Hackathon facts (official page)
- Prize pool: 100K USDT, 11 winners. 1st 20K; 2nd 10K ×5; 3rd 6K ×5. Paid in stages against milestones agreed with X Layer and TapeOut after the event.
- Hard requirement: build in the TapeOut ecosystem and use TapeOut circuits, contracts or on-chain data on X Layer, or run on X Layer DeWEB. Circuit projects must submit the processor address and circuit ID.
- The description must cover target users, how you reach them, the revenue model, and why users pay and keep using the product.
- Judged jointly by the X Layer team and the TapeOut team on:
  1. User value and commercial potential.
  2. Innovation: originality in circuit design, product features or UX, and "potential to expand TapeOut into new use cases".
  3. Ecosystem integration: DeWEB, FabX, TapeCode, TapeKit and TapeSend. None is mandatory.
  4. Product readiness and UX.
  5. A demo video of 3 minutes or less.
- Scope is broad: apps, games, services, developer tools, circuit design, PoD mechanisms. "Projects addressing real needs of Web2 and Web3 users are encouraged."

## Past winner patterns
- **Build X Season 1** (agent payments, 100+ entries): 1st was Bond Credit, a credit layer for AI agents and an existing startup. 2nd included Soulink, which sells paid `.agent` names on X Layer as ERC-721 tokens. Winners filled a missing basic layer for the host's theme.
- **OKX AI Genesis:** entries that were offline during review were set aside. No entry met the revenue-prize benchmark.
- **Ignix's earlier TapeOut hackathon** (52 entries): a pixel RPG on DeWEB was a confirmed winner.
- Some events required a dedicated X account and paid "social buzz" prizes.

## TapeOut basics
- Circuits are immutable NFTs made of NAND/LATCH gates.
- `eval(circuitId, bytes)` is a free view call. In-transaction calls cost about 2,290 gas per gate, a tiny fraction of a cent.
- A circuit can't revert unexpectedly, change or call out. It is load-bearing only where a contract must safely obey logic written by strangers. The "delete test": if a Solidity `require` could replace it, it's decoration.
- Each circuit NFT can open a keyless ERC-6551 "container" account. The container can't execute while the NFT is listed for sale.
- Tape-out costs a 0.0013 OKB fee plus 1 NAND burned per gate (about 0.01 OKB per NAND on FabX processor 323; OKB ≈ $87).

## Current field
About 60 TapeOut Accelerate entries are visible on GitHub. Crowded areas:
- AI-agent spending guards (Fusebox, very polished; TapeGate)
- Escrow and bounties (Lathe, TapeLock, Gavelock)
- About 15 developer tools (optimisers, pre-burn provers, explorers, an academy)
- About 8 circuit games

**No entry does naming.**

## Verified facts about the gap (on-chain and in TapeKit's open-source code)
- **Addresses are numeric only.** DeWEB sites look like `1858.2.323.tape` (gateway `1858-2-323.tapekit.org`) or `r1-{container}-deweb.fabx.tech`. TapeKit's kernel rejects any non-numeric name.
- **DomainBinding** (X Layer `0x68809Fd2…`) is a payment ledger for "activation" per (name, container) pair, not a unique registry. Its monthly fee is 0 on X Layer.
- **HashPort** (the TapeOut team's commercial service) binds real DNS domains, mainly on BNB Chain.
- **FabX's DeWEB directory** hardcodes display names like "gomoku" and "sudoku" in its frontend.
- **Two site stores exist:**
  - TapeKit SiteRegistry: on-chain bytes.
  - FabX DeWEB registry: an IPFS CID per container. FabX pays traffic-based FAB mining boosts only for visits through FabX's own gateway, with other gateways excluded.
- **TapeSend** (encrypted messaging) is live on BNB Chain only, "planned" for X Layer.
- TapeKit is MIT-licensed.
- The builder asked the TapeOut team, who said naming is not on their roadmap.

## The plan ("DotChip")
- **Names:** `ada.chip`, opened in normal browsers as `ada.dotchip.xyz` (domain bought on Namecheap, DNS on Cloudflare).
- **Contracts** (on X Layer, built with Foundry):
  - ERC-721 NameRegistry, not upgradeable.
  - Resolver records: target circuit (processor address plus ID), wallet address, text records, a reserved TapeSend field.
  - A record can only be set by the circuit's "effective holder"; names show as stale after the circuit is sold.
  - Commit–reveal registrar.
  - Reverse registrar.
  - Reserved brand names.
- **Pricing:** yearly fee in OKB by name length. The tier comes from an immutable TapeOut pricing circuit called through `eval`.
- **Gateway** (Cloudflare Worker):
  - FabX sites: 302 redirect to FabX's gateway, so owners keep their mining rewards.
  - TapeKit sites: served by a fork of TapeKit's Service Worker gateway with in-browser byte verification.
  - Everything else: a profile page.
- **Other parts:** TypeScript SDK, small indexer, and a registration app hosted on DeWEB, bilingual EN/中文.
- **Upstream:** a pull request to TapeKit, and a pitch to FabX to read names from the registry.
- **Seeding:** a free first year for existing DeWEB site owners, targeting 20+ registrations.
- **Post-hackathon:** TapeSend inbox, audit, auctions, other chains.

## The builder's self-assessment
- **Ecosystem integration:** high.
- **Readiness/UX and demo:** high. The demo is "`1858-2-323` becomes `ada.dotchip.xyz`".
- **Innovation:** medium-low, because the pricing circuit is decorative and fails the delete test.
- **Commercial potential:** medium. The number of live DeWEB sites on X Layer is unknown and possibly small, so revenue is small.
- **Proposed fixes:**
  1. Move subname policy circuits into the MVP: a name owner attaches a stranger-written policy circuit that decides who can create `x.parent`, which the registry obeys safely.
  2. A "publish a site and claim a name in one flow" onboarding that creates new DeWEB sites (template or upload, open container, publish, free activation, name), possibly linked to TapeCode.

## What the council should output
- A verdict: is DotChip a genuine top-6 / 1st-place contender, or just good?
- What to change: should the two fixes be adopted, cut, or replaced by something better?
- The single biggest risk and a test within 48 hours that would confirm or kill the idea.
- What to cut from scope to protect readiness.

## Advisor responses and peer reviews
Anonymisation map: A = Executor, B = Outsider, C = Contrarian, D = Expansionist, E = First Principles Thinker
# DotChip council: anonymised advisor responses

## Response A
Verdict: DotChip can make the top 6 because nobody else is doing naming. Winning 1st depends on two things: it must be live with real registrations on judging day, and it must have one circuit that does real work. Right now the plan is about 40 days of scope for a 19-day window.

**What breaks first.** A 302 redirect sends the browser on to the numeric URL, so the address bar ends up showing `1858-2-323.tapekit.org` again. Your headline demo would undo itself on camera. For TapeKit sites, have the Worker reverse-proxy the content so the name stays in the address bar. Use the redirect only for FabX sites, and say openly why (owners keep their mining rewards).

**The 48-hour test (Mon/Tue):**
1. Set up a wildcard `*.dotchip.xyz` Worker with a hardcoded map, `ada` → one real TapeKit site and one FabX site. Check it loads, the name stays in the address bar, and nothing is blocked by cross-origin rules or service-worker scope.
2. Count the live DeWEB sites on X Layer and DM every owner you can find. If fewer than 10 say "yes, give me a free name," the seeding plan and the revenue story are both dead. Switch to the publish-and-claim flow as the way you grow, or rethink the idea.

**Fix 1 (subname policy circuits): adopt, but keep it small.** Write one interface, `eval(policyId, abi.encode(caller, label))` returns allow or deny. Ship two example circuits and do nothing else with it. This is your only answer to the "delete test" on innovation.

**Fix 2 (publish and claim in one flow): cut it.** It depends on publishing pipelines you don't control. At most, offer one fixed template.

**Cut:**
- Commit-reveal: on a chain this quiet, nobody front-runs; first-come is fine.
- The forked byte-verifying gateway: proxy instead.
- The TS SDK.
- The indexer: read events straight from the chain.
- The reserved TapeSend field, auctions, anything about other chains.
- The TapeKit pull request: send it after you submit.

**Keep:** the registry, resolver, reverse lookup, the length-based pricing circuit (cheap; don't pitch it as innovation), and an EN/中文 landing page.

**Schedule:**
- Days 3–8: contracts and tests, deployed.
- Days 9–12: Worker and registration app.
- Days 13–15: policy circuits.
- Days 16–17: onboard real users.
- Day 18: demo video.
- Day 19: buffer.

Leave everything running after you submit. In OKX AI Genesis, entries that were offline during review were set aside.

## Response B
Coming to this cold, here is what I see. Your headline demo, "`1858-2-323` becomes `ada.dotchip.xyz`", looks like a subdomain on a Namecheap domain with a redirect behind it. To anyone outside crypto that is a URL shortener or a Linktree. All the parts that make it a real registry stay hidden in a 3-minute video: commit-reveal, the reverse registrar, effective-holder staleness, and the resolver records. Judges score what they see, and what they see is a Cloudflare Worker.

Second, you have two names for one thing. Which is it, `ada.chip` or `ada.dotchip.xyz`? `.chip` resolves nowhere, so it reads as branding pretending to be a domain. A newcomer's first question will be "why not ENS?" and the pitch never answers it.

Third, nobody is asking for this yet. Who has a DeWEB site today and is annoyed that its address is a number? You don't know how many such sites exist. If the honest answer is about 30, then "names for DeWEB" is a solution waiting for a market, and judges scoring "user value" will notice.

Verdict: a good, competent infrastructure entry, not first place as framed. "No one does naming" means the slot is open. It doesn't prove anyone wants what goes in it.

The fixes:
- **Cut fix 1 (subname policy circuits).** It is insider-only. Explaining "stranger-written policy circuits the registry obeys safely" will use up your demo time, and no outsider will remember it.
- **Make fix 2 the product.** "Get a live website on-chain with a real name in 60 seconds" is a sentence a judge, a Web2 user or a Nigerian small business can repeat. Naming becomes the last step of that flow, not the pitch.

Biggest risk: judges see a centralized redirect on a domain you rent, which is a Web2 single point of failure.

48-hour test: count the live DeWEB sites on X Layer, then show a 60-second demo to 5 people outside crypto. If they can't say back why it matters, reframe the pitch.

Cut auctions, the TapeSend field, the multi-chain plans and the brand-reservation logic.

## Response C
Verdict: as specced, DotChip is a good entry and probably a 3rd-place (6K) finish. It is not a 1st-place contender. Here is why.

**1. It competes with the judges' own product.** HashPort is TapeOut's paid service for binding real domains to DeWEB. They told you naming "is not on their roadmap". That may mean they don't want it. It doesn't mean they're inviting you to do it. And DotChip still runs through a Namecheap domain and one Cloudflare Worker. A DeWEB naming layer whose single point of failure is `dotchip.xyz` brings back the centralisation DeWEB exists to remove. A TapeOut judge will see that in about ten seconds.

**2. The market may not exist.** You don't know how many live DeWEB sites there are. Names for sites nobody visits are worth nothing. Your seeding plan gives the first year away free, so revenue during the review is exactly zero. OKX events have already set aside entries that missed revenue benchmarks. Soulink took 2nd, not 1st, and agents were that event's theme. Naming wins by filling a gap in the host's theme. The theme here is circuits, and your circuit is decoration.

**3. Fix 1 (subname policy circuits) is a real circuit with no users.** Nobody needs `x.ada.chip` when nobody visits `ada.chip`.

**4. Fix 2 is your actual product.** "Publish a site in one flow" expands DeWEB. The name should be the last step of that flow, not the headline. Lead with it.

**Cut:** commit–reveal (front-running needs demand you don't have), the reverse registrar, auctions, the TapeSend field, the SDK polish and the TapeKit Service Worker fork. Use a 302 redirect for everything.

**Biggest risk:** demand, plus judges who see you as a HashPort competitor.

**48-hour test:**
- List every live DeWEB container on X Layer and message each owner: "Claim your name free, yes or no?" Fewer than 10 real yeses means you pivot to the publish-flow product.
- In parallel, ask TapeOut directly: "Would DotChip conflict with HashPort?" A cool answer kills the naming framing.

## Response D
DotChip is being priced as "nice names for a small number of sites." That undersells it. Pitched right, it is the missing identity layer for TapeOut, which is exactly the slot that won Build X: Bond Credit filled a credit layer, Soulink filled a naming layer. Nobody else in a field of about 60 entries does naming, so first place is realistic if it's framed big enough.

**Name circuits, not only sites.** Every circuit, container and processor deserves a name, e.g. `guard.fusebox.chip` or `escrow.lathe.chip`. That turns the other 59 entries from competitors into your customers. Before judging, register names for all of them, and make the demo show other teams' projects resolving through DotChip. Judges would see your layer running through the whole field. It's also the cheapest social-buzz play available.

**Adopt Fix 1 and make it the headline.** Subname policy circuits make a namespace programmable: a game hands out `player.gomoku.chip` gated by a circuit, a DAO hands out member names, a dev-tool hands out user handles. That is "expanding TapeOut into new use cases" in so many words: circuits used to govern identity. It also fixes the delete test, because the registry safely obeys logic written by strangers. Parent-name owners selling subnames is a second revenue stream that doesn't depend on how many DeWEB sites exist.

**Adopt Fix 2 and frame it as Namecheap plus Squarespace for DeWEB.** It answers the "market is small" objection by making the market grow. Every new site starts with a name, so DotChip drives supply instead of waiting for it.

**Push the wallet and TapeSend fields hard.** `ada.chip` should pay, message and host. That makes it a Web2-readable identity for X Layer, which is the "real needs of Web2 users" line the judges asked for.

**Cut** auctions, the indexer polish and other chains. The story is "every TapeOut thing gets a name, and namespaces run on circuits."

## Response E
You're asking "is naming strong enough?" The real question is what DeWEB on X Layer is missing. It isn't names. It's sites and visitors. Names make existing traffic grow, and right now there is close to no traffic, so a better address for very few visitors still gets you very few visitors. Your own self-assessment admits this ("number of live sites unknown, possibly small"). As planned, DotChip is a tidy ENS clone for a city with no residents. It's a solid entry, but it won't win 1st.

Look at what the judges want. TapeOut and FabX earn when NAND gets burned, containers get opened and DeWEB gets traffic. A naming registry adds almost nothing to any of those. A product that creates new sites adds to all three. So flip the plan. Fix #2 is the product, and the name is just the hook. Pitch it as "Zero to a live, named, on-chain website in 2 minutes, for a Web2 user who has never touched TapeOut." That fits "Web2 needs," "expand TapeOut into new use cases," DeWEB, FabX, TapeKit and readiness all at once. The demo goes from "1858-2-323 becomes ada" to "a stranger publishes a site and shares ada.dotchip.xyz live." That's a much stronger 3 minutes.

On fix #1 (subname policy circuits): it passes the delete test only if strangers write those policies. In a market of dozens of sites, nobody will. Ship one example policy as a sidebar on the innovation criterion and don't build it into the core.

Cut these:
- Commit–reveal. Nobody is going to front-run a market this small, and it adds a second transaction for every user.
- Reverse registrar, auctions and the TapeSend field.
- The decorative pricing circuit. Judges will spot it, so use flat pricing.
- The forked TapeKit byte-verifying gateway. Use redirects for everything.

Biggest risk: demand doesn't exist on either side.

48-hour test:
1. Count the live DeWEB sites on X Layer.
2. DM every owner offering a free name. Fewer than 10 yeses kills naming as the main pitch.
3. Hand-walk 5 non-crypto Nigerians through publishing a site. If none finish in 10 minutes, the onboarding is the real build.

## Peer reviews (5)
- All five reviewers named A (Executor) strongest: it alone caught that a 302 redirect puts the numeric URL back in the address bar. It also gave a concrete 48-hour kill test, a realistic schedule, a small policy circuit that passes the delete test, and the stay-online rule.
- All five named D (Expansionist) the biggest blind spot: scope growth with no regard for 19 days, demand ignored, TapeSend not live, and registering other teams' names reads as squatting.
- Missed by all: milestone-based payouts need believable post-event milestones; OKB access for non-crypto Nigerian users; the rented domain lapsing or being taken down as a phishing magnet (abuse policy, fallback domain); brand reservation as a trust feature; Cloudflare's one-level wildcard certificate limits subnames; native resolution through a TapeKit PR and the FabX directory belongs in the 48-hour test; a dedicated X account.

## Extra evidence the chairman used
FabX's frontend config hardcodes a DeWEB legacy cohort of 12 sites. A full on-chain count was still running when this transcript was written.

## Chairman's verdict
## Where the Council Agrees
- **As specced, DotChip is a good entry, not a 1st-place one.** Four of five advisors put it in the top-11 or 3rd-place range. Only the Expansionist called 1st realistic, and only with a much bigger framing.
- **Demand is the deciding unknown.** Hard evidence: FabX's own DeWEB directory hardcodes just **12** sites. The Contrarian, the First Principles Thinker and the Executor all set the same kill threshold independently: DM every site owner, and fewer than 10 "yes, I want a free name" means naming can't be the headline.
- **The pricing circuit is decoration.** Keep it if it's cheap, but never pitch it as the innovation.
- **Cut scope hard.** Commit–reveal (no front-running on a market this small), auctions, the TapeSend field (not live on X Layer), other chains, and SDK and indexer polish.
- **Stay live through judging.** OKX AI Genesis set aside entries that were offline during review.

## Where the Council Clashes
- **Fix 2 (publish and claim).**
  - The Outsider, Contrarian, First Principles Thinker and Expansionist say make it the product: "zero to a live, named on-chain site in 2 minutes" grows DeWEB and gives Web2 users a reason to come.
  - The Executor says cut it, because it depends on publishing pipelines you don't control.
  - Both are right. FabX's publisher is outside your control. TapeKit's `SiteRegistry.putFile` is a direct contract call you fully control.
- **Fix 1 (subname policy circuits).**
  - Headline (Expansionist).
  - Small but real (Executor: one `eval(policyId, caller, label)` interface plus two example circuits).
  - A sidebar (First Principles).
  - Cut (Outsider: insider-only).
  - No users (Contrarian).
  - The disagreement is about pitch, not build. It's the only circuit that passes the delete test, but outsiders won't follow it in a 3-minute video.
- **Gateway.** The Contrarian and First Principles Thinker say redirect everything; the Executor says proxy TapeKit sites. All five peer reviewers sided with the Executor (see blind spots).
- **Ambition.** The Expansionist would name every TapeOut circuit and other teams' projects. Every reviewer flagged registering other teams' names without asking as squatting.

## Blind Spots the Council Caught
1. **The headline demo breaks itself.** A 302 redirect puts `1858-2-323.tapekit.org` back in the address bar. Proxy TapeKit sites so the name stays; redirect only FabX sites, and say why (owners keep FAB traffic rewards). All five reviewers called this the most important catch.
2. **Prizes are paid against milestones agreed after the event.** The pitch needs believable post-hackathon milestones (adoption and revenue numbers), not only a demo.
3. **Getting OKB.** Non-crypto and Nigerian users need OKB for fees and gas. A "free first year" doesn't solve gas; sponsor it or relay it.
4. **The rented domain is a trust and takedown risk.** Wildcard subdomains serving strangers' content attract phishing reports, and Safe Browsing or the registrar could flag the whole domain during judging. You need an abuse and blocklist policy, a fallback domain and auto-renew. Brand reservation is a trust feature, not polish.
5. **Cloudflare's free certificate covers one subdomain level.** Subnames must be `x-ada.dotchip.xyz`, not `x.ada.dotchip.xyz`.
6. **Native resolution is the real answer to "centralised".** Ask TapeKit and FabX about integration now (TapeKit pull request; FabX directory reading the registry) as part of the 48-hour test, not after submitting.
7. **HashPort.** The TapeOut team earns from domain binding. Ask directly whether DotChip conflicts with it, and position it as complementary.

## The Recommendation
**Build it, reframed, with half the scope.**
- **Lead with "publish and name":** a person with no TapeOut experience gets a live, named, on-chain site in about 2 minutes.
  - Use one fixed template and an optional folder upload, written straight to TapeKit SiteRegistry with `putFile`, a path you fully control.
  - Open the container, activate it (free on X Layer), register the name, share `ada.dotchip.xyz`.
- **Names are the lasting asset underneath:** registry, resolver and reverse lookup.
- **Keep one small policy-circuit interface** with two example policies as the answer to the innovation criterion. Show it for about 20 seconds in the video.
- **Gateway:** proxy TapeKit sites; redirect FabX sites.
- **Cut** commit–reveal, auctions, the TapeSend field, other chains, the SDK and indexer polish, and the full Service Worker fork.
- **Add** a project X account, brand reservations, an abuse policy plus fallback domain, gas sponsorship for first registrations, and a one-page post-hackathon milestone plan.

**Odds.** As originally specced: top 11, most likely 3rd prize. Reframed and live with real registrations: a credible top-6. 1st place needs visible real users (20 or more) on judging day.

## The One Thing to Do First
Today, list every live DeWEB site on X Layer, starting with FabX's 12 directory sites plus TapeKit sites. Message each owner: "Want a free name for your site, yes or no?" Ask the TapeOut team the same day whether DotChip conflicts with HashPort and whether they'd accept a TapeKit name-resolution pull request.
- 10 or more yeses and a warm answer: keep names prominent.
- Fewer: publish-and-name becomes the whole pitch.

Either way, build Spike C (wildcard Worker, name stays in the address bar) in parallel.
