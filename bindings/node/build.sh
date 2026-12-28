#!/bin/sh
set -eu
cd "$(dirname "$0")"
host="$(uname -s)-$(uname -m)"
case "$host" in
  Darwin-arm64) target=darwin-${BEDIZ_ARCH:-arm64} ;;
  Darwin-x86_64) target=darwin-x64 ;;
  Linux-x86_64) target=linux-x64 ;;
  Linux-aarch64) target=linux-arm64 ;;
  *) echo "Unsupported Bediz host: $(uname -sm)" >&2; exit 1 ;;
esac
case "$target" in
  darwin-x64)
    export MACOSX_DEPLOYMENT_TARGET=${MACOSX_DEPLOYMENT_TARGET:-14.0}
    export CMAKE_TOOLCHAIN_FILE="$PWD/macos/x64.cmake"
    ;;
  darwin-arm64) ;;
  darwin-*) echo "Unsupported Bediz target: $target" >&2; exit 1 ;;
  linux-*)
    if ldd --version 2>&1 | grep -qi musl; then target=$target-musl; fi
    ;;
esac

avif=../../.build/avif-$target
if ! cmp -s build-avif.sh "$avif/recipe" || [ ! -f "$avif/lib/libavif.a" ] || [ ! -f "$avif/lib/libaom.a" ]; then
  sh build-avif.sh "$avif"
  cp build-avif.sh "$avif/recipe"
fi

hb=../../.build/harfbuzz-$target
if [ "${target#linux-}" != "$target" ] && [ "${BEDIZ_SYSTEM_HARFBUZZ:-0}" != 1 ]; then
  if ! cmp -s build-harfbuzz.sh "$hb/recipe" || [ ! -f "$hb/harfbuzz.o" ] || [ ! -f "$hb/include/hb.h" ]; then
    sh build-harfbuzz.sh "$hb"
    cp build-harfbuzz.sh "$hb/recipe"
  fi
else
  hb=
fi

out=../../packages/bediz/dist
mkdir -p "$out"
tmp=$(mktemp -d "$out/.build.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT

set --
if [ "$target" = darwin-x64 ]; then
  set -- -arch x86_64
elif [ -n "${BEDIZ_BLOOD_ARCHIVE:-}" ]; then
  # A musl build can link a Blood archive cross-compiled on a glibc host.
  cp "$BEDIZ_BLOOD_ARCHIVE" "$tmp/bediz.a"
elif [ "${target%-musl}" = linux-x64 ]; then
  BLOOD_CPU=x86-64-v3 blood build addon --emit staticlib --opt 3 -o "$tmp/bediz.a"
else
  blood build addon --emit staticlib --opt 3 -o "$tmp/bediz.a"
fi

if [ -n "$hb" ]; then
  set -- -DBEDIZ_BUNDLED_HARFBUZZ -I"$hb/include"
fi
for src in avif text_layout system_font; do
  cc "$@" -std=c11 -O2 -fPIC -I"$avif/include" -c "$src.c" -o "$tmp/$src.o"
done

# Node supplies the napi_* symbols when it loads the addon.
case "$target" in
  darwin-x64)
    # Blood 0.0.22 only emits Apple static archives for arm64. Full LTO
    # resolves cross-object references in Blood's Mach-O location tables.
    libtool -static -o "$tmp/libbediz.a" "$tmp/"*.o "$avif/lib/libavif.a" "$avif/lib/libaom.a"
    printf '%s\n' '#!/bin/sh' 'exec /usr/bin/clang -flto=full "$@"' > "$tmp/cc"
    chmod +x "$tmp/cc"
    # Blood invokes Apple's driver directly for the final cdylib link.
    LIBRARY_PATH="$(cd "$tmp" && pwd)" BLOOD_DIRECT_LD=0 BLOOD_CC="$PWD/$tmp/cc" BLOOD_CPU=generic \
      CCC_OVERRIDE_OPTIONS="#+-Qunused-arguments +-lbediz +-Wl,-undefined,dynamic_lookup,-framework,CoreText,-framework,CoreGraphics,-framework,CoreFoundation" \
      blood build addon --target x86_64-apple-darwin --emit cdylib --opt 3 -o "$tmp/bediz.node"
    ;;
  darwin-arm64)
    cc -bundle -Wl,-dead_strip -Wl,-undefined,dynamic_lookup -Wl,-exported_symbol,_napi_register_module_v1 \
      -Wl,-force_load,"$tmp/bediz.a" "$tmp/system_font.o" "$tmp/text_layout.o" "$tmp/avif.o" "$avif/lib/libavif.a" "$avif/lib/libaom.a" \
      -framework CoreText -framework CoreGraphics -framework CoreFoundation -o "$tmp/bediz.node"
    ;;
  linux-*)
    # A worker can release the last Node handle before Blood's thread-local
    # destructors run. Keep their code mapped until process exit.
    set --
    if [ -n "$hb" ]; then set -- "$hb/harfbuzz.o" -Wl,--gc-sections; fi
    cc -shared "$@" -Wl,-z,nodelete -Wl,--whole-archive "$tmp/bediz.a" -Wl,--no-whole-archive \
      "$tmp/system_font.o" "$tmp/text_layout.o" "$tmp/avif.o" -Wl,--exclude-libs,libavif.a:libaom.a \
      "$avif/lib/libavif.a" "$avif/lib/libaom.a" -lm -lpthread -o "$tmp/bediz.node"
    # Drop absolute NASM source paths while retaining function symbols.
    strip --strip-debug "$tmp/bediz.node"
    ;;
esac
mv "$tmp/bediz.node" "$out/bediz.$target.node"
