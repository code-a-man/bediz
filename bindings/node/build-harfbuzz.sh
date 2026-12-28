#!/bin/sh
# Linux only. Build the upstream single translation unit with its built-in
# Unicode tables, without a runtime dependency on GLib, FreeType or ICU.
set -eu
mkdir -p "$1"
cd "$1"
source=harfbuzz-15.2.0
archive=$source.tar.xz
if [ ! -f "$archive" ]; then
  curl -fsSL --retry 3 "https://github.com/harfbuzz/harfbuzz/releases/download/${source#harfbuzz-}/$archive" -o "$archive.tmp"
  mv "$archive.tmp" "$archive"
fi
printf '%s  %s\n' e2ec49090744383cdbe7df808c1cedaafba06a97be8dc4211fe546ba585f12cb "$archive" | sha256sum -c -
tar xf "$archive"
# Retain OpenType, AAT, variations, bitmap strikes and thread safety.
# Hidden symbols keep the host and other addons' HarfBuzz instances isolated.
"${CXX:-c++}" -std=c++17 -O2 -DNDEBUG -fPIC -fvisibility=hidden -fvisibility-inlines-hidden \
  -ffunction-sections -fdata-sections -fno-exceptions -fno-rtti \
  -DHAVE_PTHREAD -DHB_NO_FEATURES_H -DHB_NO_BUFFER_SERIALIZE -DHB_NO_BUFFER_VERIFY -DHB_NO_OT_FETCH \
  -DHB_NO_MMAP -DHB_NO_OPEN -DHB_NO_PAINT -DHB_NO_MATH -DHB_NO_META \
  -I"$source/src" -c "$source/src/harfbuzz.cc" -o harfbuzz.o.tmp
mv harfbuzz.o.tmp harfbuzz.o
ln -sfn "$source/src" include
