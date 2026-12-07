#!/usr/bin/env bash
#
# Admin console theme lab: builds the keycloak-themes extension (which
# includes phasetwo-ui) and runs a throwaway Keycloak with it, so the admin
# console style variants can be compared with the "Theme lab" switcher.
#
#   ./theme-lab.sh up        build, then create and start Keycloak
#   ./theme-lab.sh rebuild   rebuild the jar and restart Keycloak (keeps data)
#   ./theme-lab.sh down      remove the container (data is discarded)
#   ./theme-lab.sh logs      follow Keycloak's log
#
# Environment:
#   PORT=8457            host port
#   HOST=localhost       hostname you will browse to. Anything other than
#                        localhost serves HTTPS with a self-signed certificate,
#                        because the admin console needs a secure context and
#                        only localhost counts as one over plain http.
#   ADMIN_PASSWORD=admin password for the "admin" user
#   SKIP_BUILD=1         reuse the jar already in target/
#
set -euo pipefail

PORT="${PORT:-8457}"
HOST="${HOST:-localhost}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-admin}"
CONTAINER=phasetwo-ui-theme-lab
IMAGE=phasetwo-ui-theme-lab:dev

DOCKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DOCKER_DIR/../../.." && pwd)"
STATE_DIR="$REPO_ROOT/target/theme-lab"

log() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

require() {
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null || die "'$cmd' is required but not on PATH"
  done
}

find_jar() {
  ls -t "$REPO_ROOT"/target/keycloak-themes-*-SNAPSHOT.jar 2>/dev/null | head -1
}

build_jar() {
  if [[ "${SKIP_BUILD:-}" == 1 && -n "$(find_jar)" ]]; then
    log "Skipping build, using $(basename "$(find_jar)")"
    return
  fi
  require mvn java
  log "Building keycloak-themes (Maven runs the phasetwo-ui pnpm build; first run takes a few minutes)"
  (cd "$REPO_ROOT" && mvn -q -DskipTests package)
  [[ -n "$(find_jar)" ]] || die "build finished but no target/keycloak-themes-*-SNAPSHOT.jar was found"
}

# Keycloak runs from a copy of the jar, never from target/ directly: a Maven
# build rewrites target/*.jar in place, and a running Keycloak reading it
# fails with "ZipFile invalid LOC header" and serves a blank console.
stage_jar() {
  mkdir -p "$STATE_DIR"
  cp "$(find_jar)" "$STATE_DIR/keycloak-themes.jar"
}

scheme() { [[ "$HOST" == localhost ]] && echo http || echo https; }
base_url() { echo "$(scheme)://$HOST:$PORT/auth"; }

wait_ready() {
  log "Waiting for Keycloak"
  for _ in $(seq 1 90); do
    if curl -skf -o /dev/null "$(scheme)://127.0.0.1:$PORT/auth/realms/master"; then
      return
    fi
    sleep 2
  done
  docker logs --tail 50 "$CONTAINER" >&2 || true
  die "Keycloak did not become ready"
}

kcadm() {
  docker exec "$CONTAINER" /opt/keycloak/bin/kcadm.sh "$@"
}

configure() {
  log "Configuring the master realm and the admin user"
  kcadm config credentials --server http://localhost:8080/auth --realm master \
    --user temp-admin --password "$(cat "$STATE_DIR/bootstrap-password")" >/dev/null
  kcadm update realms/master -s adminTheme=phasetwo-ui
  # A permanent admin, so the console doesn't show the "temporary admin" banner.
  kcadm create users -r master -s username=admin -s enabled=true \
    -s email=admin@example.com -s emailVerified=true \
    -s firstName=Theme -s lastName=Lab >/dev/null
  kcadm set-password -r master --username admin --new-password "$ADMIN_PASSWORD"
  kcadm add-roles -r master --uusername admin --rolename admin
}

up() {
  require docker curl openssl
  if docker inspect "$CONTAINER" >/dev/null 2>&1; then
    die "container $CONTAINER already exists; use 'rebuild' to pick up changes or 'down' first"
  fi
  build_jar
  stage_jar

  log "Building the Keycloak image"
  docker build -q -f "$DOCKER_DIR/Dockerfile" -t "$IMAGE" "$REPO_ROOT" >/dev/null

  mkdir -p "$STATE_DIR"
  openssl rand -hex 16 >"$STATE_DIR/bootstrap-password"

  local publish=(-p "127.0.0.1:$PORT:8080")
  local tls_args=()
  local tls_mount=()
  if [[ "$HOST" != localhost ]]; then
    log "Generating a self-signed certificate for $HOST"
    mkdir -p "$STATE_DIR/tls"
    openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
      -keyout "$STATE_DIR/tls/key.pem" -out "$STATE_DIR/tls/cert.pem" \
      -subj "/CN=$HOST" -addext "subjectAltName=DNS:$HOST,DNS:localhost,IP:127.0.0.1" 2>/dev/null
    chmod 644 "$STATE_DIR/tls/key.pem" "$STATE_DIR/tls/cert.pem"
    publish=(-p "$PORT:8443")
    tls_mount=(-v "$STATE_DIR/tls:/tls:ro")
    tls_args=(--https-certificate-file=/tls/cert.pem --https-certificate-key-file=/tls/key.pem)
  fi

  log "Starting Keycloak ($CONTAINER)"
  # The staged jar is bind-mounted over the one baked into the image, so
  # 'rebuild' only needs to swap it while the container is stopped.
  docker run -d --name "$CONTAINER" "${publish[@]}" \
    -e KC_BOOTSTRAP_ADMIN_USERNAME=temp-admin \
    -e KC_BOOTSTRAP_ADMIN_PASSWORD="$(cat "$STATE_DIR/bootstrap-password")" \
    -e KC_HTTP_RELATIVE_PATH=/auth \
    -v "$DOCKER_DIR/realm-export.json:/opt/keycloak/data/import/realm-export.json:ro" \
    -v "$STATE_DIR/keycloak-themes.jar:/opt/keycloak/providers/keycloak-themes-dev.jar:ro" \
    ${tls_mount[@]+"${tls_mount[@]}"} \
    "$IMAGE" start-dev --import-realm \
    --hostname="$(base_url)" \
    --spi-theme-cache-themes=false --spi-theme-static-max-age=-1 \
    --spi-theme-admin-default=phasetwo-ui \
    ${tls_args[@]+"${tls_args[@]}"} >/dev/null

  wait_ready
  configure

  cat <<EOF

Theme lab is running.

  Admin console  $(base_url)/admin/master/console/?p2-theme-lab=1
  Login          admin / $ADMIN_PASSWORD

Use the "Theme lab" button (bottom right) to switch styles. The link turns
the lab on in that browser; ?p2-theme-lab=0 turns it off. Without it the
console shows the shipped style (Edge). The imported
"phasetwo-ui" realm has sample data; pick it from the realm selector.
EOF
  if [[ "$HOST" != localhost ]]; then
    echo "The certificate is self-signed: accept the browser warning once."
  fi
}

rebuild() {
  require docker curl
  docker inspect "$CONTAINER" >/dev/null 2>&1 || die "no $CONTAINER container; run 'up' first"
  build_jar
  log "Restarting Keycloak"
  docker stop "$CONTAINER" >/dev/null
  stage_jar
  docker start "$CONTAINER" >/dev/null
  wait_ready
  echo "Rebuilt. Reload $(base_url)/admin/master/console/"
}

down() {
  require docker
  docker rm -f "$CONTAINER" >/dev/null 2>&1 && log "Removed $CONTAINER" || log "$CONTAINER was not running"
}

case "${1:-}" in
  up) up ;;
  rebuild) rebuild ;;
  down) down ;;
  logs) docker logs -f "$CONTAINER" ;;
  *) sed -n '3,21p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
