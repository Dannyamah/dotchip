#!/usr/bin/env bash
# Local X Layer fork with DotChip deployed, for the app and gateway tests.
#
#   dev/fork.sh            start anvil (fork of X Layer mainnet), tape out + deploy, write dev/fork.json
#   dev/fork.sh --stop     stop the fork
#
# Uses a throwaway deployer key (plain EOA, funded with anvil_setBalance). Nothing here touches mainnet.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
PORT=${PORT:-8545}
RPC=http://127.0.0.1:$PORT
STATE=$ROOT/dev/.fork
mkdir -p "$STATE"

if [[ "${1:-}" == "--stop" ]]; then
  [[ -f $STATE/anvil.pid ]] && kill "$(cat "$STATE/anvil.pid")" 2>/dev/null || true
  rm -f "$STATE/anvil.pid"; echo "stopped"; exit 0
fi

if [[ -f $STATE/anvil.pid ]] && kill -0 "$(cat "$STATE/anvil.pid")" 2>/dev/null; then kill "$(cat "$STATE/anvil.pid")"; sleep 1; fi
if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $PORT is busy (another anvil?). Stop it or set PORT=…" >&2; exit 1; fi

anvil --fork-url "${FORK_URL:-https://rpc.xlayer.tech}" --port "$PORT" --silent > "$STATE/anvil.log" 2>&1 &
echo $! > "$STATE/anvil.pid"
for _ in $(seq 1 60); do cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.5; done
cast chain-id --rpc-url "$RPC" >/dev/null

KEY=0x$(openssl rand -hex 32)
DEPLOYER=$(cast wallet address "$KEY")
cast rpc anvil_setBalance "$DEPLOYER" 0x56BC75E2D63100000 --rpc-url "$RPC" >/dev/null # 100 OKB
[[ "$(cast code "$DEPLOYER" --rpc-url "$RPC")" == "0x" ]] || { echo "deployer has code" >&2; exit 1; }

cd contracts
forge script script/TapeOut.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast --slow -q >/dev/null
TAPE=broadcast/TapeOut.s.sol/196/run-latest.json
# circuit ids = ERC-721 Transfer(0 → deployer) logs from the processor, in tape-out order
read -r PRICING_ID HOLDERS_ID ALLOWLIST_ID < <(python3 - "$TAPE" "$DEPLOYER" <<'EOF'
import json, sys
run = json.load(open(sys.argv[1])); me = sys.argv[2].lower()
T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
ids = [int(l["topics"][3], 16) for r in run["receipts"] for l in r["logs"]
       if len(l["topics"]) == 4 and l["topics"][0] == T and int(l["topics"][1], 16) == 0 and l["topics"][2][-40:] == me[2:]]
assert len(ids) == 3, ids
print(*ids)
EOF
)
PRICING_ID=$PRICING_ID HOLDERS_ID=$HOLDERS_ID ALLOWLIST_ID=$ALLOWLIST_ID OWNER=$DEPLOYER TREASURY=$DEPLOYER \
  forge script script/Deploy.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast --slow -q >/dev/null
read -r DOTCHIP REGISTRAR < <(python3 - broadcast/Deploy.s.sol/196/run-latest.json <<'EOF'
import json, sys
run = json.load(open(sys.argv[1]))
c = {t["contractName"]: t["contractAddress"] for t in run["transactions"] if t["transactionType"] == "CREATE"}
print(c["DotChip"], c["Registrar"])
EOF
)
cd "$ROOT"

cat > dev/fork.json <<EOF
{
  "chainId": 196,
  "rpcs": ["$RPC"],
  "dotchip": "$DOTCHIP",
  "registrar": "$REGISTRAR",
  "processor": "0x5FE2caeccED2f8c31Ef73BbB0f0cee03F9bEd279",
  "circuits": { "pricing": $PRICING_ID, "holders": $HOLDERS_ID, "allowlist": $ALLOWLIST_ID },
  "deployer": "$DEPLOYER",
  "local": true
}
EOF
echo "$KEY" > "$STATE/deployer.key"
chmod 600 "$STATE/deployer.key"
cat dev/fork.json
