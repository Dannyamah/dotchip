# DotChip contracts

Two contracts on X Layer (Solidity 0.8.28, Cancun, Foundry).

| Contract | Upgradeable | Role |
|---|---|---|
| `DotChip` | No | `.chip` names (ERC-721, enumerable per owner so apps can list names without an indexer), records, subnames with policy circuits, reverse names, and the unique web-address namespace. |
| `Registrar` | Replaceable, only after the registry's 48-hour timelock | Sells and renews top-level names. Price tier comes from an on-chain pricing circuit. |

## Names and web addresses

- `ada.chip` is a top-level name: 3–32 characters (`a–z 0–9 -`), 1–10 years, with a 90-day grace period after expiry.
- `blog.ada.chip` is a subname: 1–32 characters. It lives and dies with its parent's registration, and the parent can't take it back.
- **Web addresses.** `ada.dotchip.xyz` and `blog-ada.dotchip.xyz` share one flat namespace. Uniqueness is enforced on-chain, so the subname `my.site` and the name `my-site` can never both exist. `--` is banned.
- **Node IDs** use ENS namehash (`namehash("ada.chip")`).
- **Records** are keyed by (node, registration version). When a name expires and is registered by someone else, its target, wallet, text records, subname policy and old subnames all reset.

## Targets: pointing a name at a circuit and its site

`setTarget(node, processor, tokenId)` needs the name's owner to hold the circuit. `targetStatus` re-checks this on every read:

| Status | Meaning |
|---|---|
| `Ok` | The name's owner holds the circuit. |
| `Listed` | `Ok`, but the circuit is listed on the official market. |
| `Stale` | The circuit has moved to someone else. |
| `Missing` | The circuit no longer exists. |
| `None` | No target is set. |

The gateway serves only `Ok` and `Listed`.

## Subname policy circuits

A parent owner can attach any combinational TapeOut circuit with 16 inputs or fewer. Anyone the circuit allows can claim a subname and pays the parent's price; 5% of each payment goes to the protocol.

The registry computes the circuit's input bits itself, so callers can't forge them:

| Pins | Meaning |
|---|---|
| 0–5 | Label length |
| 6 | Caller holds the parent's gate token |
| 7 | Caller is on the parent's allowlist |
| 8 | Caller already owns a DotChip name |
| 9 | Label is all digits |
| 10 | Label contains a hyphen |
| 11–15 | Always 0 |

Output pin 0 is the decision: 1 means allow.

Any failure is treated as deny:
- the call reverts;
- it runs past its 2M-gas budget;
- it returns malformed data, or more data than expected (only 96 bytes are ever copied).

## Circuits

The circuits are built by `../circuits/build.py`. It simulates each one and checks it on every possible input:

| Circuit | Gates | Function |
|---|---|---|
| pricing | 27 | Length 3 → tier 3, 4 → tier 2, 5 → tier 1, anything else → tier 0 |
| policy-holders | 19 | Gate-token holder, 5+ characters, not all digits |
| policy-allowlist | 2 | Allowlisted caller |

TapeOut's factory was frozen on 22 Oct 2026, so new processors can't be created. DotChip tapes out on processor **#344**, TapeKit's own, which also hosts the `1.2.344` sample site. All 48 NAND plus 3 tape-outs cost **0.067 OKB**.

## Tests

```bash
./install-deps.sh
forge test --no-match-path test/Fork.t.sol         # 50 unit tests, 3 invariants (8,192 random calls)
forge test --match-path test/Fork.t.sol            # against live X Layer state
```

The fork test does the following against live X Layer state:
1. Mints NAND and tapes out all three circuits on the real processor #344.
2. Checks the real `eval` against the simulator for every pricing input.
3. Deploys against the real factory and market.
4. Registers a name, sets its target and tests both policies. The holders policy uses FabX circuit NFTs as its gate token.
5. Checks that the target turns `Stale` once the circuit is sold.
6. Checks that the real owner of a FabX circuit can point a name at it.

**Gas on the fork:**

| Action | Gas |
|---|---|
| Register | 320k |
| `setTarget` | 105k |
| `setPolicy` | 133k |
| Subname through a policy | 287k |

**Slither:** no high- or medium-severity findings beyond deliberate unused return values.

## Deploy

The steps are in [../docs/DEPLOYMENTS.md](../docs/DEPLOYMENTS.md).
