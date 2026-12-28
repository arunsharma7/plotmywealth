#!/bin/sh
# Starts PocketBase, which serves the web app, the API and the admin dashboard on port 8080.
set -eu

DATA_DIR=/data
mkdir -p "$DATA_DIR"

if ! grep -q " $DATA_DIR " /proc/mounts; then
  echo "WARNING: $DATA_DIR is not mapped to the host. Accounts and plans will be LOST when this container is updated or removed." >&2
fi

run=""
if [ "$(id -u)" = 0 ]; then
  run="su-exec ${PUID:-99}:${PGID:-100}"
  # Only take ownership of an empty folder or one PocketBase already uses, never of a share mapped by mistake.
  if [ -z "$(ls -A "$DATA_DIR")" ] || [ -e "$DATA_DIR/data.db" ]; then
    chown -R "${PUID:-99}:${PGID:-100}" "$DATA_DIR"
  fi
fi

if ! $run test -w "$DATA_DIR"; then
  echo "ERROR: $DATA_DIR is not writable by user ${PUID:-99}:${PGID:-100}. Fix the folder's permissions or set PUID and PGID." >&2
  exit 1
fi

exec $run pocketbase serve \
  --http=0.0.0.0:8080 \
  --dir="$DATA_DIR" \
  --publicDir=/app/public \
  --migrationsDir=/app/pb_migrations \
  --hooksDir=/app/pb_hooks \
  --hooksWatch=false \
  --automigrate=false
