#!/usr/bin/env bash
# Prints the newest MT Code release tag (munim-vX.Y.Z) merged into the given ref.
# `git describe` would name the nearest tag instead, which isn't always the newest one after merges.
set -euo pipefail
v=$(git tag --merged "${1:-HEAD}" -l 'munim-v*' | sed 's/^munim-v//' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
[ -n "$v" ] || { echo "no munim-v* tag is merged into ${1:-HEAD}" >&2; exit 1; }
echo "munim-v$v"
