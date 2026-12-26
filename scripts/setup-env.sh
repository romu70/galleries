#!/usr/bin/env bash
#
# @file scripts/setup-env.sh
# @description Idempotent bootstrap for running the .claude/skills/ pipelines
#              (gallery-ingest, gallery-walls) in a fresh Linux session.
#              Installs the CLI tools the skills and scripts require and the
#              npm dependencies needed for `astro build`. Safe to re-run.
#
# @usage
#   scripts/setup-env.sh            # run from anywhere inside the site repo
#
# @requires Network access (apt, npm). Root, or sudo, for the apt install.
#
# @checks
#   - exiftool, convert, heif-convert, curl on PATH (installed via apt if missing)
#   - node_modules present in the site repo (npm ci if missing)

set -euo pipefail

SITE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$SITE"

PACKAGES="libimage-exiftool-perl imagemagick libheif-examples libheif-plugin-libde265"
TOOLS=(exiftool convert heif-convert curl)

missing=()
for t in "${TOOLS[@]}"; do
  command -v "$t" >/dev/null 2>&1 || missing+=("$t")
done

if [ "${#missing[@]}" -gt 0 ]; then
  echo "Missing tools: ${missing[*]} -> installing $PACKAGES"
  if [ "$(id -u)" -eq 0 ]; then
    SUDO=""
  elif command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "ERROR: need root or sudo to install packages; install manually: apt-get install -y $PACKAGES" >&2
    exit 1
  fi
  $SUDO apt-get update
  $SUDO apt-get install -y $PACKAGES
else
  echo "Tools ok: ${TOOLS[*]}"
fi

if [ ! -d node_modules ]; then
  echo "node_modules missing -> npm ci"
  npm ci
else
  echo "node_modules present"
fi

echo "Setup complete."
