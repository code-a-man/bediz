#!/bin/sh
set -eu
cd "$(dirname "$0")"
host="$(uname -s)-$(uname -m)"
case "$host" in
  Darwin-arm64) target=darwin-arm64 ;;
  Linux-x86_64) target=linux-x64 ;;
  Linux-aarch64) target=linux-arm64 ;;
  *) echo "Unsupported Bediz host: $(uname -sm)" >&2; exit 1 ;;
esac

if ! command -v pkg-config >/dev/null 2>&1; then
  echo "pkg-config is required to locate libavif >= 1.0 and libwebp" >&2
  exit 1
fi
if ! pkg-config --atleast-version=1.0 libavif; then
  echo "libavif >= 1.0 is required (not found via pkg-config)" >&2
  exit 1
fi
if ! pkg-config --exists libwebp; then
  echo "libwebp is required (not found via pkg-config)" >&2
  exit 1
fi

codec_cflags=$(pkg-config --cflags libavif libwebp)
codec_libs=$(pkg-config --libs libavif libwebp)

out=../../packages/bediz/dist
mkdir -p "$out"
tmp=$(mktemp -d "$out/.build.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT

blood build addon --emit staticlib --opt 3 -o "$tmp/bediz.a"
# shellcheck disable=SC2086
cc -std=c11 -O2 -fPIC -c codecs.c $codec_cflags -o "$tmp/codecs.o"

cc -std=c11 -O2 -fPIC -c system_font.c -o "$tmp/system_font.o"

# Node supplies the napi_* symbols when it loads the addon.
case "$host" in
  Darwin-arm64)
    # shellcheck disable=SC2086
    cc -bundle -Wl,-undefined,dynamic_lookup -Wl,-exported_symbol,_napi_register_module_v1 \
      -Wl,-force_load,"$tmp/bediz.a" "$tmp/codecs.o" "$tmp/system_font.o" $codec_libs -framework CoreText -framework CoreGraphics -framework CoreFoundation -o "$tmp/bediz.node"
    ;;
  Linux-x86_64|Linux-aarch64)
    # A worker can release the last Node handle before Blood's thread-local
    # destructors run. Keep their code mapped until process exit.
    # shellcheck disable=SC2086
    cc -shared -Wl,-z,nodelete -Wl,--whole-archive "$tmp/bediz.a" -Wl,--no-whole-archive \
      "$tmp/codecs.o" "$tmp/system_font.o" $codec_libs -lm -lpthread -ldl -o "$tmp/bediz.node"
    ;;
esac
mv "$tmp/bediz.node" "$out/bediz.$target.node"
