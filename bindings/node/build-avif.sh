#!/bin/sh
# Build the C sources shipped in the same releases as @napi-rs/canvas 1.2.1.
# Only source builds run this step. npm installs the linked modules.
set -eu
mkdir -p "$1"
cd "$1"
prefix=$PWD
aom=libaom-sys-0.18.1+libaom.3.15.3
avif=libavif-sys-0.18.0+libavif.1.4.2

unpack() {
  if [ ! -f "$1.crate" ]; then
    curl -fsSL --retry 3 "https://static.crates.io/crates/${1%-0.*}/$1.crate" -o "$1.tmp"
    mv "$1.tmp" "$1.crate"
  fi
  if command -v sha256sum >/dev/null; then
    printf '%s  %s\n' "$2" "$1.crate" | sha256sum -c -
  else
    printf '%s  %s\n' "$2" "$1.crate" | shasum -a 256 -c -
  fi
  tar xzf "$1.crate"
}

build() {
  src=$1
  out=$2
  shift 2
  cmake -S "$src" -B "$out" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DCMAKE_INSTALL_LIBDIR=lib "$@"
  cmake --build "$out" --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-4}"
  cmake --install "$out" --prefix "$prefix"
}

unpack "$aom" 4fb571e6ba72de3f95bf11a86724aecb2e21a7aa396a205c84e65fb7ac1c842b
unpack "$avif" d3147ece4edd43fce03ab0b2f465a9c3f852c90adfa205aea4125315e8fb564f
build "$aom/vendor" build-aom -DCONFIG_PIC=1 -DENABLE_APPS=0 -DENABLE_DOCS=0 \
  -DENABLE_EXAMPLES=0 -DENABLE_TESTDATA=0 -DENABLE_TESTS=0 -DENABLE_TOOLS=0
build "$avif/libavif" build-avif -DAVIF_CODEC_AOM=SYSTEM -DAVIF_ENABLE_WERROR=OFF \
  -DAVIF_LIBYUV=OFF -DAOM_INCLUDE_DIR="$prefix/include" -DAOM_LIBRARY="$prefix/lib/libaom.a"
