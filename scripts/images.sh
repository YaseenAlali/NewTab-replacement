#!/usr/bin/env bash
# Converts the background GIFs to looping VP9 WebM plus a small still WebP poster
# (used before the video starts, for reduced motion, and in the style picker).
# Usage: bash scripts/images.sh [source dir]   (default: ~/homepage/public/images)
set -euo pipefail

src=${1:-$HOME/homepage/public/images}
out=$(dirname "$0")/../public/images
mkdir -p "$out"

# Pixel/text art smears at the default quality, so it gets a lower CRF.
crf_for() { case $1 in asci|techno) echo 18 ;; *) echo 32 ;; esac; }

shopt -s nullglob
gifs=("$src"/*.gif)
[ ${#gifs[@]} -gt 0 ] || { echo "no GIFs in $src" >&2; exit 1; }

for gif in "${gifs[@]}"; do
  name=$(basename "$gif" .gif)
  webm=$out/$name.webm webp=$out/$name.webp
  if [ "$webm" -nt "$gif" ] && [ "$webp" -nt "$gif" ]; then
    echo "$name: up to date"
    continue
  fi
  ffmpeg -nostdin -loglevel error -y -i "$gif" -an -c:v libvpx-vp9 -b:v 0 -crf "$(crf_for "$name")" \
    -row-mt 1 -pix_fmt yuv420p -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' "$webm"
  ffmpeg -nostdin -loglevel error -y -i "$gif" -frames:v 1 -vf 'scale=480:-2' -c:v libwebp -q:v 70 "$webp"
  printf '%-10s %6s KB gif → %6s KB webm + %4s KB webp\n' "$name" \
    $(( $(stat -c %s "$gif") / 1024 )) $(( $(stat -c %s "$webm") / 1024 )) $(( $(stat -c %s "$webp") / 1024 ))
done
