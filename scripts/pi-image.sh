#!/bin/bash
# Builds the image pi works in, manifest-app-pi:<pi's version>, and asks the pi in it for its version.
# From packages/server/src/builders/pi/kit alone. It needs Docker, Node, npm and Alpine's own packages, and
# takes a few minutes the first time. Run it again after any change to that folder.
#
#   bash scripts/pi-image.sh
set -euo pipefail

KIT="$(cd "$(dirname "$0")/.." && pwd)/packages/server/src/builders/pi/kit"
VERSION=$(sed -n 's/.*pi-coding-agent@\([0-9.]*\).*/\1/p' "$KIT/Dockerfile")
IMAGE="manifest-app-pi:$VERSION"

# Which kit it is of: our server takes no image of another (builders/pi/place.ts).
HASH=$(node "$KIT/../kit-hash.mjs")
docker build --tag "$IMAGE" --label "manifest-app.kit=$HASH" "$KIT"

# Named and labelled as everything of pi's is, so whatever sweeps those finds it.
FOUND=$(docker run --rm --name "mfa-pi-kit-version-$$" --label manifest-app.builder=pi --memory 1g \
  "$IMAGE" pi --version)
if [ "$FOUND" != "$VERSION" ]; then
  echo "$IMAGE has pi $FOUND, not $VERSION" >&2
  exit 1
fi

# The database the app is tried on, by its digest: our server never fetches an image while somebody waits.
MONGO=$(grep -o "mongodb/[^']*@sha256:[0-9a-f]*" "$KIT/../images.ts")
docker image inspect "$MONGO" >/dev/null 2>&1 || docker pull "$MONGO"
echo "$IMAGE is ready"
