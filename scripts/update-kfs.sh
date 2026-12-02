#!/usr/bin/env bash
# Build the latest kfs (https://github.com/Haksell/kfs) from source into public/kfs/, where
# axel.cool/kfs boots it in the browser with v86. The deploy workflow runs it before every
# build; run `npm run kfs` locally to try /kfs with the dev server. public/kfs is not committed.
#
# Needs: git, rustup, nasm, GNU ld, grub-mkrescue (or grub2-mkrescue) with the i386-pc
# platform, xorriso, xz, curl.
set -euo pipefail

REPO=https://github.com/Haksell/kfs
ROOT=$(cd "$(dirname "$0")/.." && pwd)
SRC=$ROOT/.cache/kfs
OUT=$ROOT/public/kfs
BUILD=$SRC/build/web

# Fetch the latest kfs, reusing the previous clone so cargo builds incrementally.
if [ -d "$SRC/.git" ]; then
  git -C "$SRC" fetch --quiet origin
  git -C "$SRC" reset --quiet --hard origin/HEAD
else
  mkdir -p "$(dirname "$SRC")"
  git clone --quiet "$REPO" "$SRC"
fi
COMMIT=$(git -C "$SRC" rev-parse HEAD)
echo "Building kfs ${COMMIT:0:7}"

# The same steps as kfs's Makefile (release mode), without its Vagrant VM.
(
  cd "$SRC"
  RUST_TARGET_PATH=$SRC RUSTFLAGS=-Zunstable-options cargo build --release --quiet
)
rm -rf "$BUILD"
mkdir -p "$BUILD/asm" "$BUILD/iso/boot/grub"
for asm in "$SRC"/asm/*.asm; do
  nasm -f elf32 "$asm" -o "$BUILD/asm/$(basename "$asm" .asm).o"
done
ld -m elf_i386 -n --gc-sections --no-warn-rwx-segments -z noexecstack -T "$SRC/linker.ld" \
  -o "$BUILD/iso/boot/kfs.bin" "$BUILD"/asm/*.o "$SRC/target/kfs/release/libkfs.a"
cp "$SRC/grub.cfg" "$BUILD/iso/boot/grub/"

# A BIOS-only GRUB with just the modules kfs needs: about 0.7 MB instead of 4 MB.
MKRESCUE=$(command -v grub-mkrescue || command -v grub2-mkrescue)
for GRUB_PC in /usr/lib/grub/i386-pc /usr/lib/grub2/i386-pc; do [ -d "$GRUB_PC" ] && break; done
mkdir -p "$OUT"
"$MKRESCUE" --quiet -d "$GRUB_PC" -o "$OUT/kfs.iso" --compress xz \
  --install-modules="multiboot2 normal configfile part_msdos iso9660 biosdisk all_video" \
  --fonts= --locales= --themes= "$BUILD/iso"

# v86's BIOS images are not in its npm package: take them from the same v86 commit.
V86_COMMIT=$(node -p "require('$ROOT/node_modules/v86/package.json').version.split('+g')[1]")
for bios in seabios.bin vgabios.bin; do
  curl -fsSL "https://raw.githubusercontent.com/copy/v86/$V86_COMMIT/bios/$bios" -o "$OUT/$bios"
done

echo "Wrote $(du -h "$OUT/kfs.iso" | cut -f1) public/kfs/kfs.iso from kfs ${COMMIT:0:7}"
