#!/usr/bin/env bash
#
# @file scripts/guard-ingest.sh
# @description Pre-commit guard for gallery-ingest Step 6.8. Checks every staged
#              file before a commit and refuses the commit on any violation:
#                1. staged files must live under src/content/fonts/ or
#                   src/content/streetarts/ (never under inbox/), or be
#                   src/data/walk-distances.json (npm run walk-distances) or
#                   src/lib/countries.mjs (a country new to the site)
#                2. every staged image must be a JPEG at most 1600px on its long side
#                3. a staged image carries no metadata but dates and location
#                   (scripts/photo-metadata.mjs)
#                4. no staged file may share a SHA-256 with an original downloaded
#                   from the Dropbox inbox; no original to compare with is a failure
#
# @usage
#   scripts/guard-ingest.sh        # run from the site repo root before committing
#   # or wire it as a hook:
#   ln -sf ../../scripts/guard-ingest.sh .git/hooks/pre-commit
#
# @env INGEST_ORIGINALS  folder of the originals downloaded for this run
#                       (default: /tmp/gallery-ingest/originals; the tests set another)

set -euo pipefail

SCRIPTS="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
SITE="$(git rev-parse --show-toplevel)"
cd "$SITE"
ORIGINALS_DIR="${INGEST_ORIGINALS:-/tmp/gallery-ingest/originals}"

fail=0
shopt -s nocasematch # .JPG is an image too

mapfile -d '' STAGED < <(git diff --cached --name-only --diff-filter=ACMR -z)

if [ "${#STAGED[@]}" -eq 0 ]; then
  echo "guard-ingest: nothing staged, ok"
  exit 0
fi

for f in "${STAGED[@]}"; do
  case "$f" in
    src/content/fonts/*|src/content/streetarts/*|src/data/walk-distances.json|src/lib/countries.mjs) ;;
    *)
      echo "VIOLATION: staged file outside the content dirs: $f" >&2
      fail=1
      ;;
  esac
done

for f in "${STAGED[@]}"; do
  case "$f" in
    *.jpg|*.jpeg|*.png|*.webp|*.heic|*.heif)
      type="$(exiftool -s3 -FileType "$f" 2>/dev/null || true)"
      if [ "$type" != "JPEG" ]; then
        echo "VIOLATION: staged image is not a JPEG ($type): $f" >&2
        fail=1
        continue
      fi
      size="$(exiftool -s3 -ImageSize "$f" 2>/dev/null || true)"
      w="${size%%x*}"; h="${size#*x}"
      if [ -z "$w" ] || [ -z "$h" ] || [ "$w" -gt 1600 ] || [ "$h" -gt 1600 ]; then
        echo "VIOLATION: staged image larger than 1600px (${size:-unknown size}): $f" >&2
        fail=1
      fi
      ;;
  esac
done

images=()
for f in "${STAGED[@]}"; do
  case "$f" in *.jpg|*.jpeg|*.png|*.webp|*.heic|*.heif) images+=("$f") ;; esac
done
if [ "${#images[@]}" -gt 0 ]; then
  # Check what will be committed, which can differ from the file on disk.
  STAGED_COPY="$(mktemp -d)"
  trap 'rm -rf "$STAGED_COPY"' EXIT
  git checkout-index --prefix="$STAGED_COPY/" -- "${images[@]}"
  if ! node "$SCRIPTS/photo-metadata.mjs" "${images[@]/#/$STAGED_COPY/}" >&2; then
    echo "VIOLATION: a staged image carries more than dates and location (clean it, then git add it again)" >&2
    fail=1
  fi
fi

declare -A ORIGINALS=()
if [ -d "$ORIGINALS_DIR" ]; then
  while IFS= read -r -d '' orig; do
    ORIGINALS["$(sha256sum "$orig" | cut -d' ' -f1)"]=1
  done < <(find "$ORIGINALS_DIR" -maxdepth 1 -type f ! -name '.*' -print0)
fi
if [ "${#ORIGINALS[@]}" -eq 0 ]; then
  echo "VIOLATION: no originals in $ORIGINALS_DIR, cannot check that none is staged" >&2
  fail=1
fi
for f in "${STAGED[@]}"; do
  sum="$(sha256sum "$f" | cut -d' ' -f1)"
  if [ -n "${ORIGINALS[$sum]:-}" ]; then
    echo "VIOLATION: staged file is byte-identical to an inbox original: $f" >&2
    fail=1
  fi
done

if [ "$fail" -ne 0 ]; then
  echo "guard-ingest: FAILED" >&2
  exit 1
fi
echo "guard-ingest: ok (${#STAGED[@]} staged files)"
