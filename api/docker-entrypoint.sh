#!/bin/sh
set -eu

cd /app/api

mkdir -p /app/api/dbdata /app/api/uploads

echo "[deploy] Generando cliente Prisma..."
npx prisma generate

echo "[deploy] Aplicando esquema a la base de datos..."
npx prisma db push

if [ ! -f /app/api/dbdata/.gestor ]; then
  echo "[deploy] Creando usuario gestor del panel de control (solo la primera vez)..."
  npx tsx prisma/seed-gestor.ts
  touch /app/api/dbdata/.gestor
fi

if [ ! -f /app/api/dbdata/.admin ]; then
  echo "[deploy] Creando usuario administrador del panel de control (solo la primera vez)..."
  npx tsx prisma/seed-admin.ts
  touch /app/api/dbdata/.admin
fi

if [ "${SEED_DEMO:-false}" = "true" ] && [ ! -f /app/api/dbdata/.seeded ]; then
  echo "[deploy] Sembrando datos demo (solo la primera vez)..."
  npx tsx prisma/seed.ts
  touch /app/api/dbdata/.seeded
fi

echo "[deploy] Iniciando API en :${PORT:-4000}"
exec npm start
