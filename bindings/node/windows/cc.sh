#!/bin/sh
# Blood 0.0.22 writes Windows IR for the MSVC driver. Use LLVM-MinGW for
# both code generation and linking so stack probes and the CRT agree.
set -eu
cc="$LLVM_MINGW_ROOT/bin/x86_64-w64-mingw32-clang"
case "$1" in
  @*)
    # Blood supplies the object list in a response file followed by -o OUTPUT.
    [ "$2" = -o ] || { echo 'Unexpected Blood link arguments' >&2; exit 1; }
    tmp=$(dirname "$0")
    exec "$cc" -shared -static -s -Wl,--gc-sections,--no-insert-timestamp "$1" -o "$3" \
      "$tmp/system_font.o" "$tmp/text_layout.o" "$tmp/avif.o" "$tmp/../node.lib" \
      "$BEDIZ_AVIF/lib/libavif.a" "$BEDIZ_AVIF/lib/libaom.a" -lsynchronization -lbcrypt -lws2_32
    ;;
esac

for arg do
  shift
  case "$arg" in
    --target=x86_64-pc-windows-msvc|-fms-runtime-lib=dll) ;;
    *) set -- "$@" "$arg" ;;
  esac
done
exec "$cc" "$@"
