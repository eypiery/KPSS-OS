#!/usr/bin/env bash
#
# Local container smoke test (§M9.6 CONTAINER TEST). Builds the immutable image, starts it
# against a disposable local PostgreSQL, checks /health/live + /health/ready, verifies a
# graceful SIGTERM exit, and asserts the image carries no obvious real secret. It also runs
# a PRODUCTION-shaped container (§M9.6 R3/R4): a dedicated migration credential, and the
# auth probe explicitly enabled — the probe must still be unreachable. It then points the
# migration / verify-at-head JDBC path at an accept-and-stall TCP endpoint (§M9.6 migration
# network boundedness) and asserts the container exits FINITELY instead of hanging on an
# unbounded pgjdbc socket read; and finally it gives the migration and runtime JDBC URLs a
# ?socketTimeout=0 query property (which pgjdbc would honour over the foundation's finite
# driver property) and asserts the container FAILS CLOSED as invalid configuration before
# any connection (§M9.6 JDBC-URL timeout-precedence). Zero cost, no hosted resource, cleans
# up after itself.
#
# Usage (from the repo root):  bash services/spring-platform/scripts/container-smoke.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$REPO_ROOT"

IMAGE="kpss-spring-platform:smoke-$$"
NET="kpss-spring-smoke-$$"
DB="kpss-spring-smoke-db-$$"
APP="kpss-spring-smoke-app-$$"
APP_ACCT="kpss-spring-smoke-acct-$$"
APP_PROD="kpss-spring-smoke-prod-$$"
STALL="kpss-spring-smoke-stall-$$"
APP_MIG_STALL="kpss-spring-smoke-mig-stall-$$"
APP_VERIFY_STALL="kpss-spring-smoke-verify-stall-$$"
APP_MIG_URLOVERRIDE="kpss-spring-smoke-mig-url-$$"
APP_RT_URLOVERRIDE="kpss-spring-smoke-rt-url-$$"
PORT=18080
PORT_PROD=18081
PORT_ACCT=18082

cleanup() {
  docker rm -f "$APP" >/dev/null 2>&1 || true
  docker rm -f "$APP_ACCT" >/dev/null 2>&1 || true
  docker rm -f "$APP_PROD" >/dev/null 2>&1 || true
  docker rm -f "$APP_MIG_STALL" >/dev/null 2>&1 || true
  docker rm -f "$APP_VERIFY_STALL" >/dev/null 2>&1 || true
  docker rm -f "$APP_MIG_URLOVERRIDE" >/dev/null 2>&1 || true
  docker rm -f "$APP_RT_URLOVERRIDE" >/dev/null 2>&1 || true
  docker rm -f "$STALL" >/dev/null 2>&1 || true
  docker rm -f "$DB" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  docker rmi "$IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[smoke] building image $IMAGE"
DOCKER_BUILDKIT=1 docker build -f services/spring-platform/Dockerfile -t "$IMAGE" .

echo "[smoke] non-root check"
RUN_USER="$(docker run --rm --entrypoint sh "$IMAGE" -c 'id -u')"
[ "$RUN_USER" != "0" ] || { echo "[smoke] FAIL: container runs as root"; exit 1; }

echo "[smoke] secret scan of image layers"
if docker run --rm --entrypoint sh "$IMAGE" -c 'strings /app/app.jar 2>/dev/null | grep -Eiq "SUPABASE_SERVICE_ROLE|BEGIN (RSA|EC|OPENSSH) PRIVATE KEY"'; then
  echo "[smoke] FAIL: image jar appears to contain a secret marker"; exit 1
fi

docker network create "$NET" >/dev/null
echo "[smoke] starting disposable postgres:17"
docker run -d --name "$DB" --network "$NET" \
  -e POSTGRES_DB=kpss_platform -e POSTGRES_USER=kpss -e POSTGRES_PASSWORD=kpss_smoke_pw \
  postgres:17-alpine >/dev/null
for i in $(seq 1 30); do
  docker exec "$DB" pg_isready -U kpss >/dev/null 2>&1 && break
  sleep 1
done

# Wave 2 W2-B — provision the Account Lifecycle runtime login role BEFORE any migration runs,
# so V003's conditional GRANT wires it (schema USAGE + table DML; SELECT+INSERT-only audit).
echo "[smoke] provisioning the Account Lifecycle runtime role (infra step)"
docker exec "$DB" psql -U kpss -d kpss_platform -v ON_ERROR_STOP=1 -c \
  "DROP ROLE IF EXISTS kpss_account_lifecycle_app; CREATE ROLE kpss_account_lifecycle_app LOGIN PASSWORD 'kpss_smoke_acct_pw';" >/dev/null

echo "[smoke] starting the app container (non-production, runtime-fallback migration)"
docker run -d --name "$APP" --network "$NET" -p "$PORT:8080" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_ENV=development \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null

live=""
for i in $(seq 1 40); do
  live="$(curl -fsS "http://127.0.0.1:$PORT/health/live" 2>/dev/null || true)"
  [ -n "$live" ] && break
  sleep 1
done
[ -n "$live" ] || { echo "[smoke] FAIL: /health/live never came up"; docker logs "$APP" | tail -40; exit 1; }
echo "[smoke] /health/live OK: $live"

ready=""
for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health/ready" || true)"
  [ "$code" = "200" ] && { ready="ok"; break; }
  sleep 1
done
[ -n "$ready" ] || { echo "[smoke] FAIL: /health/ready never reached 200"; docker logs "$APP" | tail -40; exit 1; }
echo "[smoke] /health/ready OK (200)"

# ---------------------------------------------------------------------------
# Wave 2 W2-B — the Account Lifecycle bounded context ENABLED in the OCI image.
# Its OWN non-privileged runtime role (already provisioned above, and granted by
# V003 during the first app's migration), its OWN logical schema, its readiness
# check wired into /health/ready.
# ---------------------------------------------------------------------------
echo "[smoke] starting the app with the Account Lifecycle context enabled"
docker run -d --name "$APP_ACCT" --network "$NET" -p "$PORT_ACCT:8080" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_ACCOUNT_DATASOURCE_USERNAME=kpss_account_lifecycle_app \
  -e KPSS_PLATFORM_ACCOUNT_DATASOURCE_PASSWORD=kpss_smoke_acct_pw \
  -e KPSS_PLATFORM_ENV=development \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null

acct_ready=""
for i in $(seq 1 40); do
  body="$(curl -fsS "http://127.0.0.1:$PORT_ACCT/health/ready" 2>/dev/null || true)"
  case "$body" in
    *'"account_lifecycle":"ok"'*) acct_ready="ok"; break ;;
  esac
  sleep 1
done
[ -n "$acct_ready" ] || { echo "[smoke] FAIL: account-enabled /health/ready never reported account_lifecycle:ok"; docker logs "$APP_ACCT" | tail -50; exit 1; }
# the account role/URL/password must never appear in the health body
echo "$body" | grep -Eq "kpss_account_lifecycle_app|jdbc:postgresql|kpss_smoke_acct_pw" \
  && { echo "[smoke] FAIL: account health body leaked a credential/URL"; exit 1; }
echo "[smoke] Account Lifecycle context OK — /health/ready carries account_lifecycle:ok, no leak"
docker rm -f "$APP_ACCT" >/dev/null 2>&1 || true

echo "[smoke] SIGTERM graceful shutdown"
START="$(date +%s)"
docker stop -t 25 "$APP" >/dev/null
END="$(date +%s)"
EXIT_CODE="$(docker inspect -f '{{.State.ExitCode}}' "$APP")"
echo "[smoke] container exited code=$EXIT_CODE in $((END-START))s"
[ "$EXIT_CODE" = "0" ] || [ "$EXIT_CODE" = "143" ] || { echo "[smoke] FAIL: non-graceful exit ($EXIT_CODE)"; exit 1; }
[ "$((END-START))" -lt 25 ] || { echo "[smoke] FAIL: shutdown did not drain within the grace period"; exit 1; }

# ---------------------------------------------------------------------------
# §M9.6 R3 + R4 — a PRODUCTION-shaped container: a DEDICATED migration credential
# (so a production startup migration does not fail closed), and the auth probe flag
# explicitly ON. The probe MUST still be unreachable, and readiness MUST be green.
# ---------------------------------------------------------------------------
echo "[smoke] starting a production-shaped container (dedicated migration cred, probe flag ON)"
docker run -d --name "$APP_PROD" --network "$NET" -p "$PORT_PROD:8080" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_MIGRATION_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_MIGRATION_DB_USER=kpss \
  -e KPSS_PLATFORM_MIGRATION_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_ENV=production \
  -e KPSS_PLATFORM_PROBE_ENABLED=true \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null

prod_ready=""
for i in $(seq 1 40); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT_PROD/health/ready" || true)"
  [ "$code" = "200" ] && { prod_ready="ok"; break; }
  sleep 1
done
[ -n "$prod_ready" ] || { echo "[smoke] FAIL: production-shaped /health/ready never reached 200"; docker logs "$APP_PROD" | tail -40; exit 1; }
echo "[smoke] production /health/ready OK (200) — dedicated migration credential path"

for p in /probe/whoami /probe/internal/ping /probe/idempotent; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT_PROD$p" || true)"
  [ "$code" = "404" ] || { echo "[smoke] FAIL: $p returned $code in production (probe fence breached)"; exit 1; }
done
echo "[smoke] production probe fence OK — /probe/* is 404 even with KPSS_PLATFORM_PROBE_ENABLED=true"
docker rm -f "$APP_PROD" >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
# §M9.6 migration network boundedness — the migration / verify-at-head JDBC path
# must fail within a FINITE client-side pgjdbc bound when the peer accepts TCP but
# never answers the PostgreSQL protocol. Without explicit connectTimeout /
# socketTimeout the container would hang forever on a socket read.
# ---------------------------------------------------------------------------
echo "[smoke] starting an accept-and-stall TCP endpoint (accepts, never speaks pg protocol)"
docker run -d --name "$STALL" --network "$NET" --entrypoint sh alpine:3 -c \
  'apk add --no-cache socat >/dev/null 2>&1 && exec socat -d TCP-LISTEN:5432,fork,reuseaddr SYSTEM:"sleep 86400"' >/dev/null
stall_ready=""
for i in $(seq 1 30); do
  if docker exec "$STALL" sh -c '(ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null) | grep -q ":5432"'; then
    stall_ready="ok"; break
  fi
  sleep 1
done
[ -n "$stall_ready" ] || { echo "[smoke] FAIL: the accept-and-stall endpoint never came up"; docker logs "$STALL" | tail -20; exit 1; }

assert_exits_finitely() {
  local name="$1" budget="$2" exited=""
  for i in $(seq 1 "$budget"); do
    running="$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null || echo missing)"
    [ "$running" = "false" ] && { exited="yes"; break; }
    sleep 1
  done
  [ -n "$exited" ] || {
    echo "[smoke] FAIL: $name did not exit within ${budget}s — migration network path is NOT finitely bounded";
    docker logs "$name" | tail -40; exit 1;
  }
  local code
  code="$(docker inspect -f '{{.State.ExitCode}}' "$name")"
  echo "[smoke] $name exited (code=$code) within ${budget}s"
}

echo "[smoke] R23 — production + run-on-startup=true + DEDICATED migration URL -> accept-and-stall"
docker run -d --name "$APP_MIG_STALL" --network "$NET" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_MIGRATION_DB_URL="jdbc:postgresql://$STALL:5432/kpss_platform" \
  -e KPSS_PLATFORM_MIGRATION_DB_USER=kpss \
  -e KPSS_PLATFORM_MIGRATION_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_MIGRATION_CONNECT_TIMEOUT=3s \
  -e KPSS_PLATFORM_MIGRATION_SOCKET_TIMEOUT=3s \
  -e KPSS_PLATFORM_ENV=production \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null
assert_exits_finitely "$APP_MIG_STALL" 60
docker rm -f "$APP_MIG_STALL" >/dev/null 2>&1 || true

echo "[smoke] R24 — production + run-on-startup=false + RUNTIME DB URL -> accept-and-stall (verify-at-head)"
docker run -d --name "$APP_VERIFY_STALL" --network "$NET" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$STALL:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_DB_CONNECT_TIMEOUT_SECONDS=3 \
  -e KPSS_PLATFORM_DB_SOCKET_TIMEOUT_SECONDS=3 \
  -e KPSS_PLATFORM_MIGRATION_RUN_ON_STARTUP=false \
  -e KPSS_PLATFORM_ENV=production \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null
assert_exits_finitely "$APP_VERIFY_STALL" 60
docker rm -f "$APP_VERIFY_STALL" >/dev/null 2>&1 || true
docker rm -f "$STALL" >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
# §M9.6 JDBC-URL timeout-precedence — a JDBC URL carrying ?socketTimeout=0 (which
# pgjdbc would honour over the foundation's finite driver property) must be REJECTED
# as invalid configuration, BEFORE any physical connection. The container must exit
# fail-closed — NOT wait out a socket timeout.
# ---------------------------------------------------------------------------
echo "[smoke] R15b — production + dedicated migration URL contains ?socketTimeout=0 -> fail closed"
docker run -d --name "$APP_MIG_URLOVERRIDE" --network "$NET" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_MIGRATION_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform?socketTimeout=0" \
  -e KPSS_PLATFORM_MIGRATION_DB_USER=kpss \
  -e KPSS_PLATFORM_MIGRATION_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_ENV=production \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null
assert_exits_finitely "$APP_MIG_URLOVERRIDE" 45
docker logs "$APP_MIG_URLOVERRIDE" 2>&1 | grep -qi "reserved pgjdbc property" \
  || { echo "[smoke] FAIL: R15b did not fail closed on the reserved JDBC URL property"; docker logs "$APP_MIG_URLOVERRIDE" | tail -30; exit 1; }
echo "[smoke] R15b OK — dedicated migration URL ?socketTimeout=0 rejected as invalid configuration"
docker rm -f "$APP_MIG_URLOVERRIDE" >/dev/null 2>&1 || true

echo "[smoke] R16b — production + run-on-startup=false + runtime URL contains ?socketTimeout=0 -> fail closed"
docker run -d --name "$APP_RT_URLOVERRIDE" --network "$NET" \
  -e KPSS_PLATFORM_DB_URL="jdbc:postgresql://$DB:5432/kpss_platform?socketTimeout=0" \
  -e KPSS_PLATFORM_DB_USER=kpss \
  -e KPSS_PLATFORM_DB_PASSWORD=kpss_smoke_pw \
  -e KPSS_PLATFORM_MIGRATION_RUN_ON_STARTUP=false \
  -e KPSS_PLATFORM_ENV=production \
  -e KPSS_PLATFORM_JWKS_URI="https://kpss-os.smoke/.well-known/jwks.json" \
  -e KPSS_PLATFORM_JWT_ISSUER="https://kpss-os.smoke/auth/v1" \
  "$IMAGE" >/dev/null
assert_exits_finitely "$APP_RT_URLOVERRIDE" 45
docker logs "$APP_RT_URLOVERRIDE" 2>&1 | grep -qi "reserved pgjdbc property" \
  || { echo "[smoke] FAIL: R16b did not fail closed on the reserved JDBC URL property"; docker logs "$APP_RT_URLOVERRIDE" | tail -30; exit 1; }
echo "[smoke] R16b OK — runtime URL ?socketTimeout=0 rejected as invalid configuration"
docker rm -f "$APP_RT_URLOVERRIDE" >/dev/null 2>&1 || true

echo "[smoke] PASS"
