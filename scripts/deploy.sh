#!/usr/bin/env bash
# Builds every contract, deploys it to testnet and writes web/src/deployment.json.
# Needs the Stellar CLI v30+ and Rust with the wasm32v1-none target.
set -euo pipefail
cd "$(dirname "$0")/.."

export STELLAR_NETWORK=testnet
TARGET_DIR="${CARGO_TARGET_DIR:-target}"
WASM="$TARGET_DIR/wasm32v1-none/release"
CONFIG="--config-dir .secrets"
ONE_XLM=10000000

stellar contract build

for name in deployer shelter organizer taker; do
  stellar keys address "$name" $CONFIG >/dev/null 2>&1 ||
    stellar keys generate "$name" --fund $CONFIG
done
address() { stellar keys address "$1" $CONFIG; }
deploy() {
  local name=$1
  shift
  stellar contract deploy --wasm "$WASM/tope_$name.wasm" --source-account deployer $CONFIG -- "$@"
}

XLM=$(stellar contract id asset --asset native $CONFIG)
GUARD=$(deploy guard)
DONATION=$(deploy donation --token "$XLM" --beneficiary "$(address shelter)")
TICKETS=$(deploy tickets --token "$XLM" --organizer "$(address organizer)" --price $((10 * ONE_XLM)) --supply 500)
VOTE=$(deploy vote --options 3)
TRAP=$(deploy trap --token "$XLM" --taker "$(address taker)")

cat >web/src/deployment.json <<JSON
{
  "network": "testnet",
  "xlm": "$XLM",
  "guard": "$GUARD",
  "donation": "$DONATION",
  "tickets": "$TICKETS",
  "vote": "$VOTE",
  "trap": "$TRAP"
}
JSON
cat web/src/deployment.json
