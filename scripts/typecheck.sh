#!/usr/bin/env bash
# strict typecheck of the library and its tests with whatever tsc is on the PATH
set -e
cd "$(dirname "$0")/.."
opts=(--noEmit --strict --noUnusedLocals --target es2022 --module esnext --moduleResolution bundler --lib es2023,dom,dom.iterable)
tsc "${opts[@]}" --skipLibCheck src/index.ts test/parity/page.ts test/parity/setfilters.ts test/parity/panels.ts test/parity/sticky.ts test/parity/groupedit.ts test/parity/customtotals.ts
tsc -p demo
