#!/bin/bash
# Builds the image pi works in, asks the pi in it for its version, and prints its name.
# From packages/server/src/builders/pi/kit alone. It needs Docker, Node, npm and Alpine's own packages, and
# takes a few minutes the first time. Run it again after any change to that folder.
#
# The image is named by its kit, manifest-app-pi:<pi's version>-<the kit's hash>, so a server finds the one made
# from its own checkout, and two checkouts never take each other's. The newest has the plain name too,
# manifest-app-pi:<pi's version>, for people and other tools: no server of ours looks for that.
#
#   bash scripts/pi-image.sh
set -euo pipefail

KIT="$(cd "$(dirname "$0")/.." && pwd)/packages/server/src/builders/pi/kit"
ITS=$(node "$KIT/../kit-hash.mjs")
IMAGE=${ITS% *}
HASH=${ITS#* }
PLAIN=${IMAGE%-*}
VERSION=${PLAIN#*:}

# The label is on each container made from it too: so our log can say that one was made from another kit.
docker build --tag "$IMAGE" --label "manifest-app.kit=$HASH" "$KIT"

# Named and labelled as everything of pi's is, so whatever sweeps those finds it.
FOUND=$(docker run --rm --name "mfa-pi-kit-version-$$" --label manifest-app.builder=pi --memory 1g \
  "$IMAGE" pi --version)
if [ "$FOUND" != "$VERSION" ]; then
  echo "$IMAGE has pi $FOUND, not $VERSION" >&2
  exit 1
fi
docker tag "$IMAGE" "$PLAIN"

# The database the app is tried on, by its digest: our server never fetches an image while somebody waits.
MONGO=$(grep -o "mongodb/[^']*@sha256:[0-9a-f]*" "$KIT/../images.ts")
docker image inspect "$MONGO" >/dev/null 2>&1 || docker pull "$MONGO"
echo "$IMAGE is ready, and is $PLAIN too"
# The platform's rooms allow an image by its digest alone, which is no address: a line for its .env.
echo "For the platform's rooms: MANIFEST_ROOM_IMAGES=agent=$(docker image inspect --format '{{.Id}}' "$IMAGE")"
