#!/usr/bin/env bash
# Looks at the platform from outside, as whoever visits it does:
#
#   bash production/check.sh https://pedimova.example.com
#
# It enters no account and changes nothing. It is what .github/workflows/
# watch.yml runs every hour, and deploy.sh after a version goes up.
set -uo pipefail

address="${1:-}"
address="${address%/}"
[[ "$address" =~ ^https://[a-z0-9.-]+$ ]] || {
  echo "Which address? Such as https://pedimova.example.com" >&2
  exit 2
}
host="${address#https://}"
failed=0

# The status of the answer, then its first 200 kB. Without an answer, 000.
ask() { curl --silent --max-time 20 --write-out '\n%{http_code}' "$@" | tail -c 200000; }

expect() { # what, status, pattern, address
  local answer status
  answer="$(ask "$4")"
  status="${answer##*$'\n'}"
  if [ "$status" = "$2" ] && grep -q -- "$3" <<< "$answer"; then
    echo "ok      $1"
  else
    echo "FAILED  $1: $4 answered $status"
    failed=1
  fi
}

expect "The screens" 200 '<div id="root">' "$address/entrar"
expect "The API asks who is there" 401 '' "$address/api/orders"
expect "The login is of this address" 200 "\"issuer\":\"$address/realms/pedimova\"" \
  "$address/realms/pedimova/.well-known/openid-configuration"
expect "HTTP leads to HTTPS" 308 '' "http://$host/"

# Caddy renews it a month before the end: two weeks left mean that it could not.
until="$(openssl s_client -connect "$host:443" -servername "$host" < /dev/null 2> /dev/null |
  openssl x509 -noout -enddate 2> /dev/null | cut -d= -f2)"
days=$((($(date -d "${until:-1970-01-01}" +%s) - $(date +%s)) / 86400))
# The one Caddy makes for tests lives twelve hours.
if [ "$days" -ge 14 ] || [[ "$host" == *.localhost && "$days" -ge 0 && -n "$until" ]]; then
  echo "ok      The certificate has $days days left"
else
  echo "FAILED  The certificate: ${until:-none}"
  failed=1
fi

exit "$failed"
