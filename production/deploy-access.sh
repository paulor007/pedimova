#!/usr/bin/env bash
# Lets GitHub Actions put a version on the air, and nothing else (ADR 0040).
# As root, once, with the public part of a key made only for this:
#
#   bash production/deploy-access.sh "ssh-ed25519 AAAA… publicacao"
#
# The account it makes has no password and no terminal: whatever comes with
# that key becomes the version given to deploy.sh.
set -euo pipefail

stop() {
  echo "$*" >&2
  exit 1
}

[ "$(id -u)" = 0 ] || stop "Run it as root"
key="${1:-}"
[[ "$key" =~ ^(ssh|ecdsa)-[a-z0-9-]+\ [A-Za-z0-9+/=]+(\ [A-Za-z0-9@._-]+)?$ ]] || stop "This is not the public part of a key"
ssh-keygen -lf - > /dev/null 2>&1 <<< "$key" || stop "The key is not whole"
script="$(cd "$(dirname "$0")" && pwd)/deploy.sh"
account=pedimova-deploy

id "$account" > /dev/null 2>&1 || useradd --system --create-home --shell /bin/sh "$account"
home="$(getent passwd "$account" | cut -d: -f6)"
# Of root, the whole folder, and only to be read: the account cannot change its
# keys, nor put others in their place.
install -d -m 750 -o root -g "$account" "$home" "$home/.ssh"
# shellcheck disable=SC2016 # SSH fills in that name when the key comes in.
printf 'restrict,command="sudo -n /usr/bin/bash %s \\"$SSH_ORIGINAL_COMMAND\\"" %s\n' "$script" "$key" > "$home/.ssh/authorized_keys"
chown "root:$account" "$home/.ssh/authorized_keys"
chmod 640 "$home/.ssh/authorized_keys"

rule="$(mktemp)"
printf '# Written by production/deploy-access.sh\n%s ALL=(root) NOPASSWD: /usr/bin/bash %s *\n' "$account" "$script" > "$rule"
visudo -cqf "$rule" || stop "sudo does not accept the rule"
install -m 440 "$rule" /etc/sudoers.d/pedimova-deploy
rm "$rule"

echo "The key may put a version on the air, and nothing else"
echo "The server itself, for PEDIMOVA_HOST_KEY:"
cut -d' ' -f1-2 /etc/ssh/ssh_host_ed25519_key.pub
