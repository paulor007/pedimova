#!/usr/bin/env bash
# Starts RabbitMQ with the exchanges, the queues and the accounts of
# rabbitmq/definitions.json, each account with the password of /run/secrets in
# place of the one of development, which is its own name. The result lives in
# memory only.
set -euo pipefail

definitions="$(< /etc/pedimova/definitions.json)"
accounts="$(grep -c '"password":' <<< "$definitions")"
changed=0
for secret in /run/secrets/rabbitmq-*-password; do
  account="${secret#/run/secrets/rabbitmq-}"
  account="${account%-password}"
  password="$(cat "$secret")"
  development="\"password\": \"$account\""
  if [ -z "$password" ] || [[ "$definitions" != *"$development"* ]]; then
    echo "The password of the account $account is empty, or the account is not in the definitions" >&2
    exit 1
  fi
  definitions="${definitions/"$development"/"\"password\": \"$password\""}"
  changed=$((changed + 1))
done
if [ "$changed" -ne "$accounts" ]; then
  echo "$accounts accounts in the definitions and $changed passwords in the secrets: see production/README.md" >&2
  exit 1
fi

install -o rabbitmq -g rabbitmq -m 0400 /dev/stdin /run/pedimova/definitions.json <<< "$definitions"
exec docker-entrypoint.sh rabbitmq-server
