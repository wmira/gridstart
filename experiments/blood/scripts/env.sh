# Blood toolchain for this repo. Override any of these before sourcing:
#   BLOOD_BIN      blood 0.0.25 binary, default .tools/blood/bin/blood.exe
#   BLOOD_CC       clang 16+ with the wasm32 target, default the Android NDK's
#   BLOOD_WASM_LD  wasm-ld, default the one beside that clang
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && { pwd -W 2>/dev/null || pwd; })"
NDK_BIN="${LOCALAPPDATA:-}/Android/Sdk/ndk/28.2.13676358/toolchains/llvm/prebuilt/windows-x86_64/bin"
export BLOOD_CC="${BLOOD_CC:-${NDK_BIN//\\//}/clang.exe}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$(dirname "$BLOOD_CC")/wasm-ld.exe}"
export BLOOD_CACHE_DIR="${BLOOD_CACHE_DIR:-$ROOT/.tools/blood-cache}"
BLOOD_BIN="${BLOOD_BIN:-$ROOT/.tools/blood/bin/blood.exe}"
blood() { "$BLOOD_BIN" "$@"; }
