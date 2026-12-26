#!/bin/sh
# Cross-compile on macOS or Linux with the UCRT distribution of LLVM-MinGW.
set -eu
: "${LLVM_MINGW_ROOT:?Set LLVM_MINGW_ROOT to the unpacked LLVM-MinGW UCRT directory}"
LLVM_MINGW_ROOT=$(cd "$LLVM_MINGW_ROOT" && pwd)
export LLVM_MINGW_ROOT
cd "$(dirname "$0")"
cc="$LLVM_MINGW_ROOT/bin/x86_64-w64-mingw32-clang"
work="$PWD/../../.build/win32-x64"
out="$PWD/../../packages/bediz/dist"
mkdir -p "$work" "$out"
tmp=$(mktemp -d "$work/build.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT

export BEDIZ_AVIF="$work/avif"
cat build-avif.sh windows/llvm-mingw.cmake > "$tmp/recipe"
"$cc" --version >> "$tmp/recipe"
if ! cmp -s "$tmp/recipe" "$BEDIZ_AVIF/recipe" || [ ! -f "$BEDIZ_AVIF/lib/libavif.a" ] || [ ! -f "$BEDIZ_AVIF/lib/libaom.a" ]; then
  PATH="$LLVM_MINGW_ROOT/bin:$PATH" CMAKE_TOOLCHAIN_FILE="$PWD/windows/llvm-mingw.cmake" \
    sh build-avif.sh "$BEDIZ_AVIF"
  cp "$tmp/recipe" "$BEDIZ_AVIF/recipe"
fi

# Only the Node-API import library is needed. No Windows headers from Node.
if [ ! -f "$work/node.lib" ]; then
  curl -fsSL --retry 3 https://nodejs.org/dist/v24.15.0/win-x64/node.lib -o "$tmp/node.lib"
  mv "$tmp/node.lib" "$work/node.lib"
fi
sha=2dad98cd40967a4fd4a97195979e0e237e09ec292483700a51d2c20fe5a97c87
if command -v sha256sum >/dev/null; then
  printf '%s  %s\n' "$sha" "$work/node.lib" | sha256sum -c -
else
  printf '%s  %s\n' "$sha" "$work/node.lib" | shasum -a 256 -c -
fi

for src in system_font text_layout avif; do
  "$cc" -std=c11 -O2 -I"$BEDIZ_AVIF/include" -c "$src.c" -o "$tmp/$src.o"
done

# Blood 0.0.22 supports Windows cdylib but not Windows staticlib.
cp windows/cc.sh "$tmp/cc"
chmod +x "$tmp/cc"
name=bediz.win32-x64.node
BLOOD_CC="$tmp/cc" blood build addon --emit cdylib --target windows-x64 --opt 3 -o "$tmp/$name"
"$LLVM_MINGW_ROOT/bin/llvm-readobj" --coff-exports "$tmp/$name" | grep -q 'Name: napi_register_module_v1$'
mv "$tmp/$name" "$out/$name"
