#!/bin/sh
# Fetches pinned dependencies into lib/ (not committed).
set -e
cd "$(dirname "$0")"
[ -d lib/forge-std ] || git clone -q --depth 1 --branch v1.11.0 https://github.com/foundry-rs/forge-std.git lib/forge-std
[ -d lib/openzeppelin-contracts ] || git clone -q --depth 1 --branch v5.4.0 https://github.com/OpenZeppelin/openzeppelin-contracts.git lib/openzeppelin-contracts
echo "deps ready"
