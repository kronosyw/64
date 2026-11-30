#!/bin/sh
set -e

# Vercel: Build 단계에서 DB URL이 없으면 migrate 건너뜀 (Runtime env는 빌드에 없을 수 있음).
# Neon/Prisma: migrate 는 DATABASE_URL_UNPOOLED 또는 POSTGRES_URL_NON_POOLING 권장.
if [ -n "$DATABASE_URL_UNPOOLED" ]; then
  export DATABASE_URL="$DATABASE_URL_UNPOOLED"
elif [ -n "$POSTGRES_URL_NON_POOLING" ]; then
  export DATABASE_URL="$POSTGRES_URL_NON_POOLING"
fi

if [ -n "$DATABASE_URL" ]; then
  echo "Running prisma migrate deploy..."
  if ! npx prisma migrate deploy; then
    echo "WARN: prisma migrate deploy failed. Check Vercel Build env (DATABASE_URL_UNPOOLED)."
    echo "Continuing next build so app updates can ship; run npm run db:deploy locally if needed."
  fi
else
  echo "Skipping prisma migrate deploy (no DATABASE_URL in build environment)."
fi

npx prisma generate
npx next build