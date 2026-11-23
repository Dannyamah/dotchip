# DotChip app

The app at `dotchip.xyz`. It does four things:
- **Search and register** `.chip` names. The price tier comes from an on-chain pricing circuit, and the app shows that circuit's input and output pins.
- **Publish a site**: from a template or a folder, through to a live `<name>.dotchip.xyz`, in one guided flow.
- **Name an existing site**: TapeKit or FabX, by its TapeKit name (`1.2.344`) or `processor#id`.
- **Manage a name**: what it points at, wallet address, profile text, primary name, renewal and subname policy. There's also a public claim page where visitors see what the policy circuit decides for their wallet.

It also has built-in docs at `#/docs` (`src/docs-content.js`, English and 中文), whose prices, fees and addresses are read live from config and the chain.

It has no runtime dependencies. The ABI codec, RPC client and wallet layer are in `src/`, and keccak comes from TapeKit's vendored kernel. The build is about 180 KB of JavaScript (56 KB gzipped, most of it the bilingual text and docs) and uses only relative paths and self-hosted fonts, so `dist/` can itself be published as a DeWEB site.

## Publish flow

| Step | Contract call | Cost on X Layer |
|---|---|---|
| Register the name (first, so it's yours before the costlier steps) | Registrar `register(label, you, years)` | from 0.0065 OKB/year |
| Mint 1 NAND gate | `transistors.mint(0, 1)` | 0.00132 OKB |
| Tape out the 1-gate site circuit | `processor#344.tapeout(0x00000002000002, 1, 1)` | 0.0013 OKB |
| Open the circuit's container | TapeKit opener `open(processor, id)` | 0.08 OKB |
| Activate the site | DomainBinding `bind("<id>.2.344.tape", container, 120)` | free |
| Write files | SiteRegistry `putFile` / `appendChunk`, ≤ 24,000 bytes each | gas only |
| Point the name at the site | DotChip `setTarget(node, processor, id)` | gas only |

A one-page template site takes 7 wallet confirmations and about 0.09 OKB in total. Opening the container accounts for most of that.

**Retrying is safe.** Every step reads the chain first, so a refresh or a failed transaction picks up where it stopped:
- the new circuit's ID is saved locally;
- containers that are already opened or activated are skipped;
- files already on-chain with the same SHA-256 are skipped;
- partly written files continue from their next chunk.

Each transaction is also simulated against a public node before the wallet opens, so a revert shows as a readable reason (in English or 中文) instead of a failed transaction.

**Wallets:** the app finds wallets through EIP-6963 and puts OKX Wallet first. Tape-out mints a NAND gate as an ERC-1155 token, so a new site needs an account that can receive one. Plain wallets always can. For a smart account (contract or EIP-7702), the app calls its `onERC1155Received` before anything is sent and only warns when it would refuse. OKX Wallet's smart account accepts it.

## Develop

```bash
npm install
../dev/fork.sh          # anvil fork of X Layer with DotChip deployed → ../dev/fork.json
npm run dev             # fork build, watch, http://127.0.0.1:5173 (built-in "Fork test wallet" with 10 fake OKB)
npm test                # unit tests (ABI against `cast`, namehash, labels, site planning, template escaping, i18n)
npm run build:fork && npm run e2e    # browser end-to-end on the fork
```

The e2e suite (Playwright) runs a test wallet that sends transactions through anvil from impersonated accounts, so no keys are involved. It drives every flow in a real browser and checks the end state on-chain:
1. Search, including circuit pricing, reserved names and label rules.
2. A full publish, checking that the name is registered first, the stored bytes and their SHA-256.
3. A resumed re-publish that sends nothing.
4. Profile text and primary name.
5. An allowlist policy with a price: a stranger is denied and an allowlisted user is allowed, then claims, pays and owns the subname. The 95% owner share is paid out.
6. Naming the real `1.2.344` site as its holder (with no false FabX match), and a non-holder being refused.
7. Readable errors for wallet rejections and contract reverts.
8. 中文.
9. No horizontal scroll at 375 px wide.
10. No console errors.

`GATEWAY=1 npm run e2e` also renders the published site through the gateway Worker code. 17 steps in all.

## Deploy

`npm run build` writes `dist/` from `config/mainnet.json`. The gateway serves `dist/` on `dotchip.xyz` and `www`, and `cd ../gateway && npm run deploy` builds it first. `config/mainnet.json` holds the deployed addresses (see `../docs/DEPLOYMENTS.md`). With `dotchip` or `registrar` empty, the app shows a "not deployed yet" banner and disables writes.
