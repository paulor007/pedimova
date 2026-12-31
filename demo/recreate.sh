#!/usr/bin/env bash
# Makes the public demonstration anew (ADR 0039): empty databases, the accounts
# of the realm file, and the month of data of demo/scenario.ts.
#
#   bash demo/recreate.sh
#
# IT DELETES EVERY DATUM OF THE ENVIRONMENT, and so it runs only where
# compose.demo.yaml is in use. The certificate stays, and so does the door,
# which shows a page that says to wait. The server does it every day at 3 a.m.
# in Brasília (demo/schedule.sh).
set -euo pipefail
cd "$(dirname "$0")/.."

stop() {
  echo "$*" >&2
  exit 1
}

platform() { docker compose --progress quiet "$@"; }

config="$(platform config --format json)"
grep -q '"PEDIMOVA_PUBLIC_DEMO": "on"' <<< "$config" ||
  stop "This is not the public demonstration: compose.demo.yaml is not in COMPOSE_FILE. Nothing was changed."
project="$(sed -n 's/^  "name": "\(.*\)",$/\1/p' <<< "$config")"
[ -n "$project" ] || stop "Docker Compose does not say the name of the project"

# One at a time: the one of 3 a.m. and one that somebody asked for.
exec 9> "${TMPDIR:-/tmp}/$project-recreate.lock"
if command -v flock > /dev/null; then flock -n 9 || stop "It is already being made anew"; fi

say() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }
names="$(platform config --services)"
others="$(grep -vx 'door' <<< "$names")"
inside="$(grep -vx 'door\|frontend' <<< "$names")"

say "Taking down everything but the door"
# shellcheck disable=SC2086 # One word for each service.
platform rm --stop --force --volumes $others
for volume in $(platform config --volumes); do
  case "$volume" in
    # The certificate: asked for again every day, it would run into the limits.
    door-*) ;;
    *) docker volume rm --force "${project}_$volume" > /dev/null ;;
  esac
done

say "Starting the platform, with the screens still closed"
# shellcheck disable=SC2086
platform up --detach --quiet-pull --wait --no-build --wait-timeout 1200 $inside

say "Creating the data"
moments="$(mktemp)"
trap 'rm -f "$moments"' EXIT
platform --profile data run --rm --no-deps -T data > "$moments"

say "Writing the dates of the month"
# The databases protect what is history. Only this session goes past that, over
# data that nobody has seen yet.
for file in demo/dates/*.sql; do
  database="$(basename "$file" .sql)"
  # shellcheck disable=SC2016 # The container is the one that knows these names.
  {
    echo "BEGIN;"
    echo "SET LOCAL session_replication_role = replica;"
    echo "CREATE TEMP TABLE moment (what text, id text, step text, at timestamptz);"
    echo "COPY moment FROM stdin;"
    cat "$moments"
    echo '\.'
    cat "$file"
    echo "COMMIT;"
  } | platform exec -T "$database" sh -c \
    'exec psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
done

say "Opening the door"
platform up --detach --wait --no-build --wait-timeout 600
say "Ready"
