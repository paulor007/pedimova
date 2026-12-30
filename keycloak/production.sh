#!/usr/bin/env bash
# Starts Keycloak with the secrets it finds in /run/secrets. Keycloak reads its
# settings, and the ${...} of the realm file, from the environment of its own
# process: they get there from here, and docker inspect does not show them.
#
# The realm file has a value for development after each name. One secret
# missing would put that value in production, so the server does not start.
set -euo pipefail

for name in \
  KC_DB_PASSWORD \
  PEDIMOVA_INVENTORY_SERVICE_SECRET \
  PEDIMOVA_ORDER_SERVICE_SECRET \
  PEDIMOVA_ADMIN_PASSWORD \
  PEDIMOVA_ATENDENTE_PASSWORD \
  PEDIMOVA_ESTOQUISTA_PASSWORD \
  PEDIMOVA_FINANCEIRO_PASSWORD; do
  if [ ! -f "/run/secrets/$name" ] || [ ! -s "/run/secrets/$name" ]; then
    echo "The secret $name is missing or empty: see production/README.md" >&2
    exit 1
  fi
  export "$name=$(< "/run/secrets/$name")"
done

# An account is locked for a while after too many wrong passwords. Not in the
# public demonstration (compose.demo.yaml, ADR 0039): everybody has the same
# four accounts, and whoever wanted to would close the door to the others. There
# the login page shows the password too; anywhere else it never learns of one.
export PEDIMOVA_ACCOUNT_LOCK=true
unset PEDIMOVA_DEMO_PASSWORD
if [ "${PEDIMOVA_PUBLIC_DEMO:-off}" = on ]; then
  export PEDIMOVA_ACCOUNT_LOCK=false
  export PEDIMOVA_DEMO_PASSWORD="$PEDIMOVA_ADMIN_PASSWORD"
fi

# Any other name of the realm that this script does not know of.
while read -r name; do
  if [ -z "${!name:-}" ]; then
    echo "The realm asks for $name, and nothing gives it a value" >&2
    exit 1
  fi
done < <(grep -o '\${[A-Z_]*' /opt/keycloak/data/import/pedimova-realm.json | cut -c3- | sort -u)

exec /opt/keycloak/bin/kc.sh start --optimized --import-realm
