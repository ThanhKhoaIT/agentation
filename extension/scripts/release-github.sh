#!/usr/bin/env bash
# Publish the extension on GitHub Releases (public repo), instead of a bucket.
#
#   EXTENSION_KEY=~/secrets/agentation-extension.pem \
#   EXTENSION_GITHUB_REPO=owner/repo \
#   pnpm --filter agentation-extension release:github
#
# Two releases are used, so the repo's other releases (npm package, MCP server)
# never get in the way:
#   extension-v<version>  one per version, holds agentation-<version>.crx
#   extension-update      fixed, holds update.xml (replaced on every release)
# Chrome checks:
#   https://github.com/<repo>/releases/download/extension-update/update.xml
#
# Build the npm package first (pnpm build at the repo root): the extension
# bundles it. The release commit must already be pushed to the repo.
set -euo pipefail

: "${EXTENSION_KEY:?Set EXTENSION_KEY to the private key path}"
: "${EXTENSION_GITHUB_REPO:?Set EXTENSION_GITHUB_REPO to owner/repo (public)}"

cd "$(dirname "$0")/.."
REPO="$EXTENSION_GITHUB_REPO"
VERSION="$(node -p "require('./manifest.json').version")"
TAG="extension-v$VERSION"
UPDATE_TAG="extension-update"
DOWNLOAD="https://github.com/$REPO/releases/download"
TARGET="$(git rev-parse HEAD)"

if gh release view "$TAG" -R "$REPO" >/dev/null 2>&1; then
  echo "Release $TAG already exists: bump the version in manifest.json first" >&2
  exit 1
fi
if ! gh api "repos/$REPO/commits/$TARGET" >/dev/null 2>&1; then
  echo "Commit $TARGET is not on $REPO yet: push it first" >&2
  exit 1
fi

EXTENSION_KEY="$EXTENSION_KEY" \
EXTENSION_UPDATE_URL="$DOWNLOAD/$UPDATE_TAG/update.xml" \
EXTENSION_CRX_URL="$DOWNLOAD/$TAG/agentation-%VERSION%.crx" \
  bash scripts/pack-crx.sh

gh release create "$TAG" "release/agentation-$VERSION.crx" -R "$REPO" --target "$TARGET" \
  --latest=false --title "Chrome extension $VERSION" \
  --notes "Agentation Chrome extension $VERSION. Installed browsers update through $DOWNLOAD/$UPDATE_TAG/update.xml."

if ! gh release view "$UPDATE_TAG" -R "$REPO" >/dev/null 2>&1; then
  gh release create "$UPDATE_TAG" -R "$REPO" --target "$TARGET" --latest=false \
    --title "Chrome extension updates" \
    --notes "update.xml for self-hosted installs of the Chrome extension. Always points to the newest extension-v* release."
fi
gh release upload "$UPDATE_TAG" release/update.xml -R "$REPO" --clobber

echo "Published $TAG; update.xml → $DOWNLOAD/$UPDATE_TAG/update.xml"
