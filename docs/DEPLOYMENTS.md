# Deployments

## X Layer mainnet (chain 196)

Deployed 23 Nov 2026 from deployer `0xe4e3e57e2301d745e92c2969cc52c7df92ba9031`.

| What | Address / ID |
|---|---|
| Processor (tape-outs) | #344 `0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279` |
| Pricing circuit ID | #2 on #344 (tape-out tx `0xdcb0b49d…`) |
| Policy: holders, circuit ID | #3 on #344 |
| Policy: allowlist, circuit ID | #4 on #344 |
| DotChip | `0xEb3736825608665376A5824b180B9028F57D82Dc` (tx `0x1ef2b158…`) |
| Registrar | `0x8741202b14E805cd01EcEA8E997BB408A5D0317F` (tx `0x55a6cf7c…`) |
| Owner | `0x78c4b6172397018b814268fd85644fba35fd5449` (accepted on both contracts on 24 Nov 2026) |
| Treasury | `0x78c4b6172397018b814268fd85644fba35fd5449` |

Source verified on Sourcify (exact match): [DotChip](https://repo.sourcify.dev/196/0xEb3736825608665376A5824b180B9028F57D82Dc), [Registrar](https://repo.sourcify.dev/196/0x8741202b14E805cd01EcEA8E997BB408A5D0317F). OKLink verification needs an OKLink API key.

## Live demo: welcome.chip

Registered and published on 3 Dec 2026 by the deployer through the app at dotchip.xyz, the same 7-step flow a user goes through.

| What | Value |
|---|---|
| Name | `welcome.chip`, renews by 3 Dec 2027 |
| Site | https://welcome.dotchip.xyz (TapeKit circuit `5.2.344`, container `0x0207c0076ca6d549cdb671869855f61a9bbd1000`) |
| Holder | `0xe4e3e57e2301d745e92c2969cc52c7df92ba9031` |
| Total cost | 0.0892 OKB: name 0.0065, site circuit 0.00262, TapeKit storage 0.08, network fees about 0.00005 |

| Step | Transaction |
|---|---|
| 1. Register `welcome.chip` (Registrar) | `0x1b1f185a7353a625fae2e9eee85bd691ac2721d048735c8e6c657be8b74a1bea` |
| 2. Mint the circuit's NAND | `0xab1f17bbde4f80c30987b0ba520d32817a4deddc0b399d8ae6cde8ae59bdcb6e` |
| 3. Tape out circuit #5 on processor #344 | `0xb064ef182866f2e275b526ba4359f97a4053bf274ba5708f28a680823ab97a2c` |
| 4. Open site storage (TapeKit) | `0x8cb988c4b8d2b628eb7a7cc6a53215b4134385bcca7de419b830f63ca20d5544` |
| 5. Switch the site on (DomainBinding) | `0xcda5c2e7db5b1cf3f233b64963ee02de6d35bf7ccdea1e1121d9ba774781b2ca` |
| 6. Write `index.html` (SiteRegistry) | `0xb771973b6162b0cecd9fb740949d42887b39d7f25bb086446878dc42f519d2a5` |
| 7. Point `welcome.chip` at the site (DotChip) | `0x57acb9d3641c86fe1b11d27633c1ca00a4df59fb640cfc5a9e4336212a73644f` |

Check it yourself: `curl -sI https://welcome.dotchip.xyz/` returns `x-tape-name: 5.2.344.tape` and `x-tape-verified: 1`, which means the gateway checked the file against its on-chain SHA-256. `gateway/test/smoke.mjs` checks the same thing on every run.

## Runbook

Rehearsed in full on a local fork of X Layer (20 Nov 2026). `dev/fork.sh` repeats steps 1–2 on a fresh fork in about a minute.

**Before you start:**

- **Use a plain wallet (an EOA) as the deployer.** Tape-out mints NAND as an ERC-1155 token, so the deployer must accept one. A plain wallet always does. An account with code only does if it implements `onERC1155Received`: a delegated wallet without it failed in rehearsal.
- **Fund the deployer with about 0.1 OKB.** Tape-outs need 0.067 OKB; contract deployment gas is under 0.001 OKB.
- **Keep the key in an encrypted keystore**, never in `.env`:
  ```bash
  cast wallet import dotchip-deployer --interactive
  ```

**Steps:** `--sender` must be the deployer's address. Forge needs it to simulate the run as the right account before signing.


1. **Tape out the circuits.**
   ```bash
   cd contracts
   forge script script/TapeOut.s.sol --rpc-url xlayer --account dotchip-deployer --sender <deployer address> --broadcast
   ```
   Copy the three circuit IDs from the `TapedOut` events in the receipts. The console only shows IDs from the simulation.

2. **Deploy.** This step refuses to run unless each circuit ID holds exactly the netlist this repo built.
   ```bash
   PRICING_ID=… HOLDERS_ID=… ALLOWLIST_ID=… OWNER=0x… TREASURY=0x… \
   forge script script/Deploy.s.sol --rpc-url xlayer --account dotchip-deployer --sender <deployer address> --broadcast
   ```

3. **Accept ownership.** If OWNER isn't the deployer, OWNER calls `acceptOwnership()` on both contracts.

4. **Verify the contracts** on Sourcify (done) and, with an OKLink API key, on OKLink.

5. **Record the deployment:** fill in the table above.

6. **Point the app and the gateway at the registry.**
   - In `app/config/mainnet.json`, set `dotchip`, `registrar` and `circuits` (pricing, holders, allowlist).
   - In `gateway/wrangler.toml`, set `DOTCHIP_ADDRESS` under `[vars]`.
   - Then deploy. This builds the app and deploys the Worker:
     ```bash
     cd gateway && npm run deploy
     ```

7. **Smoke-test on mainnet:**
   - publish a template site through the app (done 3 Dec 2026: `welcome.chip`, above);
   - open `<name>.dotchip.xyz` (done: https://welcome.dotchip.xyz);
   - claim a subname through the allowlist policy from a second wallet (not yet done on mainnet; covered by the fork e2e test).

## Yearly prices (fixed in this Registrar)

| Label length | Tier | OKB / year | ≈ USD (OKB $77.5) |
|---|---|---|---|
| 6–32 | 0 | 0.0065 | $0.50 |
| 5 | 1 | 0.065 | $5 |
| 4 | 2 | 0.26 | $20 |
| 3 | 3 | 1.0 | $77 |

Reserved labels (24) are set at deployment; see `reservedLabels()` in `contracts/script/Deploy.s.sol`.
