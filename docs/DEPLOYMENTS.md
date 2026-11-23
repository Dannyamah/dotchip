# Deployments

## X Layer mainnet (chain 196)

Not deployed yet.

| What | Address / ID |
|---|---|
| Processor (tape-outs) | #344 `0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279` |
| Pricing circuit ID | _pending_ |
| Policy: holders, circuit ID | _pending_ |
| Policy: allowlist, circuit ID | _pending_ |
| DotChip | _pending_ |
| Registrar | _pending_ |
| Owner | _pending_ |
| Treasury | _pending_ |

## Runbook

Rehearsed in full on a local fork of X Layer (20 Nov 2026). `dev/fork.sh` repeats steps 1–2 on a fresh fork in about a minute.

**Before you start:**

- **The deployer must be a plain wallet** (an EOA). Tape-out mints NAND as an ERC-1155 token, and wallets with smart-contract code can't receive it. A delegated wallet failed in rehearsal.
- **Fund the deployer with about 0.1 OKB.** Tape-outs need 0.067 OKB; contract deployment gas is under 0.001 OKB.
- **Keep the key in an encrypted keystore**, never in `.env`:
  ```bash
  cast wallet import dotchip-deployer --interactive
  ```

**Steps:**

1. **Tape out the circuits.**
   ```bash
   cd contracts
   forge script script/TapeOut.s.sol --rpc-url xlayer --account dotchip-deployer --broadcast
   ```
   Copy the three circuit IDs from the `TapedOut` events in the receipts. The console only shows IDs from the simulation.

2. **Deploy.** This step refuses to run unless each circuit ID holds exactly the netlist this repo built.
   ```bash
   PRICING_ID=… HOLDERS_ID=… ALLOWLIST_ID=… OWNER=0x… TREASURY=0x… \
   forge script script/Deploy.s.sol --rpc-url xlayer --account dotchip-deployer --broadcast
   ```

3. **Accept ownership.** If OWNER isn't the deployer, OWNER calls `acceptOwnership()` on both contracts.

4. **Verify the contracts on OKLink.**

5. **Record the deployment:** fill in the table above.

6. **Point the app and the gateway at the registry.**
   - In `app/config/mainnet.json`, set `dotchip`, `registrar` and `circuits` (pricing, holders, allowlist).
   - In `gateway/wrangler.toml`, set `DOTCHIP_ADDRESS` under `[vars]`.
   - Then deploy. This builds the app and deploys the Worker:
     ```bash
     cd gateway && npm run deploy
     ```

7. **Smoke-test on mainnet:**
   - publish a template site through the app;
   - open `<name>.dotchip.xyz`;
   - claim a subname through the allowlist policy from a second wallet.

## Yearly prices (fixed in this Registrar)

| Label length | Tier | OKB / year | ≈ USD (OKB $77.5) |
|---|---|---|---|
| 6–32 | 0 | 0.0065 | $0.50 |
| 5 | 1 | 0.065 | $5 |
| 4 | 2 | 0.26 | $20 |
| 3 | 3 | 1.0 | $77 |

Reserved labels (24) are set at deployment; see `reservedLabels()` in `contracts/script/Deploy.s.sol`.
