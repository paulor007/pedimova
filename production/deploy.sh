#!/usr/bin/env bash
# Puts a version of the platform on the air (ADR 0040), and the one before it
# back if the new one does not work. As root, on the server:
#
#   bash production/deploy.sh 1.0.0
#
# The images are those that GitHub Actions published for the tag v1.0.0. It is
# also what GitHub Actions calls, through the account of deploy-access.sh.
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
stop() {
  echo "$*" >&2
  exit 1
}

platform() { docker compose --progress quiet "$@"; }

# From the .env of the server.
setting() { sed -n "s/^$1=//p" .env | tail -1; }

# The files and the settings of a version. This script may change with them: it
# is all in memory by then.
take() { # commit, version
  git -c advice.detachedHead=false checkout --quiet "$1" &&
    sed -i "s/^PEDIMOVA_VERSION=.*/PEDIMOVA_VERSION=$2/" .env
}

# Bash does not stop at an error inside the condition of an if, which is where
# this runs: each step says by itself that the next one depends on it.
raise() {
  if [[ "$(setting COMPOSE_FILE)" == *compose.demo.yaml* ]]; then
    bash demo/recreate.sh || return 1
  else
    platform up --detach --no-build --wait --wait-timeout 1200 --remove-orphans || return 1
  fi
  # The door reads its files when it starts, and Docker does not see them change.
  platform up --detach --no-build --wait --force-recreate --no-deps door
}

# The door has just started: its certificate may take a moment.
works() {
  for _ in 1 2 3 4 5 6; do
    if bash production/check.sh "https://$(setting PEDIMOVA_DOMAIN)"; then return 0; fi
    sleep 10
  done
  return 1
}

# The images of the versions that nobody comes back to.
tidy() { # version, version
  local image
  image="$(setting PEDIMOVA_IMAGE)"
  docker images --format '{{.Repository}}:{{.Tag}}' "${image:-pedimova}" |
    grep -v -e "-$1\$" -e "-$2\$" | xargs --no-run-if-empty docker rmi > /dev/null || true
}

main() {
  local version="${1:-}" before from
  [ "$(id -u)" = 0 ] || stop "Run it as root"
  # It may come from another computer: only what looks like a version goes on.
  [[ "$version" =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}(-[a-z]{1,8}\.[0-9]{1,4})?$ ]] ||
    stop "Which version? Such as 1.0.0"
  cd "$(dirname "$0")/.."
  [ -f .env ] || stop "There is no .env here: see production/README.md"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || stop "Somebody changed the files of this folder: see git status"
  exec 8> /run/lock/pedimova-deploy.lock
  flock -n 8 || stop "Another version is going up"
  [ "$(systemctl is-active pedimova-demo 2> /dev/null)" != activating ] ||
    stop "The demonstration is being made anew. Try again in five minutes"
  # If whoever called it goes away, it goes on to the end, and the file tells.
  trap '' HUP
  exec > >(trap '' HUP && tee --output-error=warn --append /var/log/pedimova-deploy.log) 2>&1

  say "Version $version, $(date -u '+%Y-%m-%d %H:%M')"
  git fetch --quiet --tags origin
  git rev-parse --quiet --verify "v$version^{commit}" > /dev/null || stop "There is no version $version"
  before="$(setting PEDIMOVA_VERSION)"
  from="$(git rev-parse HEAD)"

  # With all the images here, the platform stops for as little as it can.
  if ! { take "v$version" "$version" && platform pull --quiet; }; then
    take "$from" "$before"
    stop "The images of $version did not come. Nothing changed: $before is still on the air"
  fi
  if raise && works; then
    tidy "$version" "$before"
    say "Version $version is on the air"
    return
  fi

  say "It does not work: back to $before"
  if take "$from" "$before" && raise && works; then
    stop "The version $version did not work, and $before is on the air again"
  fi
  stop "The version $before did not come back either. See production/OPERACAO.md"
}

main "$@"
exit
