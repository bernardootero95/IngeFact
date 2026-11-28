#!/bin/bash
# Respaldo diario de la BD de produccion a Backblaze B2.
# Cron (usuario ingefact):
#   0 3 * * * /home/ingefact/ingefact/deploy/backup.sh >> /home/ingefact/backup.log 2>&1
# Necesita en ~/ingefact/.env: POSTGRES_PASSWORD y HC_PING_URL (healthchecks.io:
# alerta si un dia no llega el ping). El remoto "b2" esta en la config de rclone.
# Como restaurar: deploy/README.md.
set -euo pipefail

cd /home/ingefact/ingefact
export $(grep -v '^#' .env | xargs)

DATE=$(date +%F)
FILENAME="ingefact-${DATE}.dump"
TMP="/tmp/${FILENAME}"

docker compose -f docker-compose.prod.yml exec -T -e PGPASSWORD="${POSTGRES_PASSWORD}" postgres \
  pg_dump -U ingefact -d ingefact --format=custom --compress=9 > "${TMP}"

rclone copy "${TMP}" "b2:ingefact-backups-prod/pg/$(date +%Y/%m)/"

rm "${TMP}"

# La URL no va en git: con ella cualquiera podria silenciar las alertas.
curl -fsS -m 10 --retry 5 "${HC_PING_URL:?falta HC_PING_URL en ~/ingefact/.env}" > /dev/null

echo "$(date '+%F %T') - Backup completado: ${FILENAME}"
