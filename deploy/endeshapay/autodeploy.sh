#!/usr/bin/env bash
# EndeshaPay auto-deploy. Runs on the VPS every 2 minutes (bodamanager-deploy.timer) and ships
# origin/main whenever it changes:
#   build everything -> migrate -> new API (health-checked; the old one comes back if it fails)
#   -> publish the four sites -> apply config changes.
# Anything that fails leaves the live version running and is logged to /srv/bodamanager/deploy.log.
# A failed commit is not retried; the next push is. Retry by hand: autodeploy.sh --force
#
# Settings (optional) in /srv/bodamanager/deploy.conf:
#   CI_GATE=on   only deploy commits whose GitHub checks passed (off while Actions is unavailable)
#
# Everything runs inside main(), which bash reads whole before running: `git reset` may rewrite
# this file mid-deploy without confusing the run in progress.
set -Eeuo pipefail

ROOT=/srv/bodamanager
APP=$ROOT/app
STATE=$ROOT/state
REPO_API=https://api.github.com/repos/Wayneurlt/BODABODA-FLEET-RIDER-MANAGEMENT
SITES=(owner rider admin landing)
NGINX=book_store-nginx-1

log() { echo "[$(date '+%F %T')] $*"; }

# GitHub check runs for a commit: success | pending | failure
ci_state() {
  curl -fsS -H 'Accept: application/vnd.github+json' "$REPO_API/commits/$1/check-runs" 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      try {
        const runs = JSON.parse(s).check_runs ?? [];
        if (!runs.length || runs.some((r) => r.status !== "completed")) return console.log("pending");
        const bad = runs.some((r) => !["success", "skipped", "neutral"].includes(r.conclusion));
        console.log(bad ? "failure" : "success");
      } catch { console.log("pending"); }
    });' || echo pending
}

publish_site() { # app name: copy the build into site/<app> without a moment of missing files
  local src=$APP/apps/$1/.output/public dst=$ROOT/site/$1
  [ -d "$src" ] || { log "  no build for $1, skipped"; return 0; }
  mkdir -p "$dst/_nuxt"
  # New hashed files first, then the entry files that point at them. Old hashed files stay for
  # two weeks so a phone still running the previous release can lazy-load its pages.
  [ -d "$src/_nuxt" ] && rsync -a "$src/_nuxt/" "$dst/_nuxt/"
  rsync -a --delete --exclude '/_nuxt/' "$src/" "$dst/"
  find "$dst/_nuxt" -type f -mtime +14 -delete
}

wait_healthy() {
  local s=""
  for _ in $(seq 1 60); do
    s=$(docker inspect -f '{{.State.Health.Status}}' bodamanager-api-1 2>/dev/null || true)
    [ "$s" = healthy ] && return 0
    sleep 3
  done
  return 1
}

main() {
  local force=${1:-}
  mkdir -p "$STATE" "$ROOT/site"
  exec 9>"$STATE/deploy.lock"
  flock -n 9 || exit 0
  [ -f "$ROOT/deploy.conf" ] && . "$ROOT/deploy.conf"

  cd "$APP"
  git fetch -q origin main
  local sha current
  sha=$(git rev-parse origin/main)
  current=$(cat "$STATE/deployed" 2>/dev/null || echo none)
  if [ "$force" != --force ]; then
    [ "$sha" = "$current" ] && exit 0
    grep -qx "$sha" "$STATE/failed" 2>/dev/null && exit 0
  fi

  if [ "${CI_GATE:-off}" = on ]; then
    case $(ci_state "$sha") in
      pending)
        if [ "$(cat "$STATE/waiting" 2>/dev/null)" != "$sha" ]; then log "${sha:0:7}: waiting for CI"; echo "$sha" > "$STATE/waiting"; fi
        exit 0 ;;
      failure) log "${sha:0:7}: CI failed, not deploying"; echo "$sha" >> "$STATE/failed"; exit 0 ;;
    esac
  fi

  trap 'log "FAILED at line $LINENO; the live version is unchanged"; echo "$sha" >> "$STATE/failed"' ERR
  log "deploying ${sha:0:7} ($(git log -1 --format=%s "$sha"))"
  git reset -q --hard "$sha"

  log "  install"
  nice -n 15 npm ci --no-audit --no-fund --loglevel=error > "$STATE/npm.log" 2>&1 || { tail -30 "$STATE/npm.log"; false; }
  # The shared UI layer needs its .nuxt/ types before any app builds (harmless if done already).
  (cd packages/ui && nice -n 15 npx nuxi prepare > /dev/null)

  for a in "${SITES[@]}"; do
    [ -d "apps/$a" ] || continue
    log "  build $a"
    NODE_OPTIONS=--max-old-space-size=3072 nice -n 15 npm run build -w "apps/$a" > "$STATE/build-$a.log" 2>&1 || { tail -30 "$STATE/build-$a.log"; false; }
  done

  log "  api image"
  docker image inspect bodamanager-api:latest > /dev/null 2>&1 && docker tag bodamanager-api:latest bodamanager-api:previous
  nice -n 15 docker build -q -f deploy/api.Dockerfile -t bodamanager-api:latest -t "bodamanager-api:${sha:0:7}" . > /dev/null

  log "  check config"
  # The new API's own rules against the server's .env, through compose so it sees exactly what the
  # API will (quotes, NODE_ENV=production, COOKIE_SECURE). A bad value stops the release here,
  # before migrations, with the setting named (never its value).
  local check
  if ! check=$(cd "$ROOT" && docker compose run --rm --no-deps -T api node apps/api/dist/config/env-check.js 2>&1); then
    echo "$check" | grep -E '✗|would not start' | sed 's/^/    /'
    docker tag bodamanager-api:previous bodamanager-api:latest 2>/dev/null || true
    false
  fi

  log "  migrate"
  # Neon's free tier suspends the database when idle and the first connection can time out while
  # it wakes up (P1001), so allow a long connect timeout and a few attempts.
  local ok=0
  for attempt in 1 2 3 4; do
    if (set -a; . "$ROOT/.env"; set +a
        sep='?'; case $DIRECT_URL in *\?*) sep='&' ;; esac
        DIRECT_URL="${DIRECT_URL}${sep}connect_timeout=30" npm run db:deploy > "$STATE/migrate.log" 2>&1); then ok=1; break; fi
    log "    database not reachable (attempt $attempt), retrying"
    sleep 15
  done
  [ "$ok" = 1 ] || { tail -30 "$STATE/migrate.log"; false; }

  install -m 644 deploy/endeshapay/docker-compose.yml "$ROOT/docker-compose.yml"
  local caddy_changed=0
  cmp -s deploy/endeshapay/Caddyfile "$ROOT/Caddyfile" || { install -m 644 deploy/endeshapay/Caddyfile "$ROOT/Caddyfile"; caddy_changed=1; }

  log "  start api"
  (cd "$ROOT" && docker compose up -d api > /dev/null 2>&1)
  if ! wait_healthy; then
    log "  new API is not healthy; putting the previous one back"
    docker logs --tail 30 bodamanager-api-1 2>&1 | sed 's/^/    /'
    docker tag bodamanager-api:previous bodamanager-api:latest
    (cd "$ROOT" && docker compose up -d api > /dev/null 2>&1)
    false
  fi

  log "  publish sites"
  for a in "${SITES[@]}"; do publish_site "$a"; done
  (cd "$ROOT" && docker compose up -d web > /dev/null 2>&1)
  [ "$caddy_changed" = 1 ] && (cd "$ROOT" && docker compose restart web > /dev/null 2>&1)

  # The book store's nginx: only touched when our site file changed, and only if nginx -t passes.
  if ! cmp -s deploy/endeshapay/nginx/bodamanager.conf "$ROOT/nginx/bodamanager.conf"; then
    cp -a "$ROOT/nginx/bodamanager.conf" "$STATE/bodamanager.conf.prev"
    cat deploy/endeshapay/nginx/bodamanager.conf > "$ROOT/nginx/bodamanager.conf" # in place: it is bind-mounted
    if docker exec "$NGINX" nginx -t > /dev/null 2>&1; then
      docker exec "$NGINX" nginx -s reload > /dev/null 2>&1
      log "  nginx site file updated"
    else
      cat "$STATE/bodamanager.conf.prev" > "$ROOT/nginx/bodamanager.conf"
      log "  nginx rejected the new site file; kept the old one"
    fi
  fi

  trap - ERR
  echo "$sha" > "$STATE/deployed"
  # Keep :latest, :previous and the 3 newest commit tags.
  docker images bodamanager-api --format '{{.Tag}}' | grep -Ev '^(latest|previous)$' | tail -n +4 | xargs -r -I{} docker rmi -f "bodamanager-api:{}" > /dev/null 2>&1 || true
  docker image prune -f > /dev/null 2>&1 || true
  log "deployed ${sha:0:7}"
}

main "$@"
exit $?
