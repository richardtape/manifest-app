/**
 * The database's image, exactly: a tag may move, and a digest does not. scripts/pi-image.sh reads it here. pi's own is
 * named by its kit (kit-hash.mjs). `mongodb/mongodb-community-server:7.0.28-ubi8`.
 */
export const DATABASE =
  'mongodb/mongodb-community-server@sha256:56d07a0227ceeb04ba763bfe5681660c465114d2f6fb943e8e8f3718134b5436'
