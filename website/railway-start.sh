#!/bin/sh
set -eu

npx prisma migrate deploy
npx tsx scripts/bootstrap-owner.ts

exec npx next start --hostname 0.0.0.0 --port "${PORT:-3000}"
