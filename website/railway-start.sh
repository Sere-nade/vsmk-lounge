#!/bin/sh
set -eu

npx prisma migrate deploy
npx tsx scripts/bootstrap-owner.ts

IMPORT_MARKER="/data/.hlorenzi-5p1Gwf-imported"
if [ ! -f "$IMPORT_MARKER" ]; then
  echo "Importing VSMK Lounge 150cc - Season 13 from Hlorenzi..."
  npx tsx scripts/import-hlorenzi-seasons.ts --replace
  touch "$IMPORT_MARKER"
  echo "VSMK Season 13 import complete."
fi

exec npx next start --hostname 0.0.0.0 --port "${PORT:-3000}"
