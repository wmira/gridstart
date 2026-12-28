#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/env.sh
cd engine/blood
blood build gridcore.root -o ../gridcore.wasm --emit cdylib --target wasm32-unknown-unknown "$@"
ls -la ../gridcore.wasm
