# ETRACS end-to-end test (fake ETRACS, throwaway databases)

Never touches the live database or the real ETRACS: the gateway runs in-process against its fake
ETRACS, and office-app runs against `office_app_e2e` (the script refuses any other database).

```bash
# gateway dev Postgres + throwaway databases
cd /home/cto/etracs-gateway && docker compose -f docker-compose.dev.yml -p etracs-gateway-dev up -d
docker exec etracs-gateway-dev-gateway-db-dev-1 psql -U gateway -d postgres -c "CREATE DATABASE etracs_gateway_e2e" -c "CREATE DATABASE office_app_e2e"
DATABASE_URL=postgresql://gateway:gateway@localhost:5441/etracs_gateway_e2e pnpm exec prisma migrate deploy
cd /home/cto/ctoApp/office-app && DATABASE_URL=postgresql://gateway:gateway@localhost:5441/office_app_e2e npx prisma migrate deploy

# 1) gateway + fake ETRACS (leave running)
cd /home/cto/etracs-gateway && TEST_DATABASE_URL=postgresql://gateway:gateway@localhost:5441/etracs_gateway_e2e LOG_LEVEL=warn \
  npx tsx /home/cto/ctoApp/office-app/scripts/etracs-e2e/gateway-harness.mts
# 2) the test
cd /home/cto/ctoApp/office-app && DATABASE_URL=postgresql://gateway:gateway@localhost:5441/office_app_e2e \
  npx tsx scripts/etracs-e2e/office-e2e.ts 2>&1 | grep -v prisma:query
```
Restart the harness before each run (each run registers a webhook).
