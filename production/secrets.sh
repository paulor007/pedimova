#!/usr/bin/env bash
# Draws the secrets of production, one file each, in the folder given:
#
#   production/secrets.sh /etc/pedimova/secrets
#
# The list is the one of compose.production.yaml. A secret that already has a
# file stays as it is, so the script may run again after an update that brings a
# new one. It prints names only, never a value.
set -euo pipefail

folder="${1:?usage: production/secrets.sh <folder, out of the repository>}"
repository="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$folder"
folder="$(cd "$folder" && pwd)"
if [[ "$folder/" == "$repository"/* ]]; then
  rmdir "$folder" 2> /dev/null || true
  echo "The folder of the secrets cannot be inside the repository" >&2
  exit 1
fi

# Nobody else on the server opens the folder. The files can be read by any
# account because each container reads its own with an account of no one, and
# sees only the ones it was given.
chmod 700 "$folder"

# shellcheck disable=SC2016 # The text is of the Compose file, to be found as it is.
names="$(sed -n 's|^ *file: ${PEDIMOVA_SECRETS[^}]*}/||p' "$repository/compose.production.yaml" | tr -d '\r')"
[ -n "$names" ]
for name in $names; do
  # Without the file, Docker mounts an empty folder that it creates in its place.
  if [ -d "$folder/$name" ]; then rmdir "$folder/$name"; fi
  if [ -s "$folder/$name" ]; then
    echo "kept   $name"
    continue
  fi
  # A person types the password of an account; the others are for programs.
  case "$name" in
    account-*) bytes=12 ;;
    *) bytes=32 ;;
  esac
  value="$(openssl rand -hex "$bytes")"
  printf '%s' "$value" > "$folder/$name"
  chmod 444 "$folder/$name"
  echo "drawn  $name"
done
