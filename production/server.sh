#!/usr/bin/env bash
# Makes a new Ubuntu server ready for the platform (ADR 0038 and 0040). As
# root, or with sudo where the server has an ordinary account, as those of
# Google Cloud:
#
#   sudo bash production/server.sh
#
# Afterwards the server lets in only who has the key, answers from outside only
# on the ports of SSH, HTTP and HTTPS, installs its own security updates, and
# has Docker. It may run again: what is already so stays as it is.
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
stop() {
  echo "$*" >&2
  exit 1
}

[ "$(id -u)" = 0 ] || stop "Run it as root"
# shellcheck source=/dev/null
. /etc/os-release
[[ "$ID" == ubuntu && "$VERSION" == *LTS* ]] || stop "It knows Ubuntu LTS only, and this is $PRETTY_NAME"

# Without a key, closing the passwords would close the server to everybody. Who
# came as root goes on so; who came with an ordinary account closes root's.
who="${SUDO_USER:-root}"
keys="$(getent passwd "$who" | cut -d: -f6)/.ssh/authorized_keys"
ssh-keygen -lf "$keys" > /dev/null 2>&1 || stop "There is no key in $keys. Put yours there first"
if [ "$who" = root ]; then root=prohibit-password; else root=no; fi

say "Updates (some minutes)"
# A server just made may still be installing its own.
if command -v cloud-init > /dev/null; then cloud-init status --wait > /dev/null || true; fi
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt() { apt-get -qq -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confold "$@" > /dev/null; }
apt update
apt upgrade
apt install ca-certificates curl gnupg openssl ufw unattended-upgrades

# From here on, the security ones install themselves. One that needs the server
# to restart waits for 4 a.m. in Brasília, and the containers come back with it.
timedatectl set-timezone Etc/UTC
cat > /etc/apt/apt.conf.d/52pedimova << 'END'
// Written by production/server.sh
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "07:00";
END

say "Who comes in"
# The first value found is the one that counts, and 00 comes before the file in
# which the company of the server may allow passwords.
cat > /etc/ssh/sshd_config.d/00-pedimova.conf << END
# Written by production/server.sh
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin $root
X11Forwarding no
END
mkdir -p /run/sshd
sshd -t
systemctl try-reload-or-restart ssh
settings="$(sshd -T -C "user=$who,host=localhost,addr=127.0.0.1")"
# SSH writes the older name of prohibit-password.
for setting in "passwordauthentication no" "kbdinteractiveauthentication no" "pubkeyauthentication yes" "permitrootlogin ${root/prohibit-password/without-password}"; do
  grep -qx "$setting" <<< "$settings" || stop "SSH does not say: $setting"
done
echo "Only with the key, as $who"

say "What answers from outside"
# A port that a container publishes does not go through these rules: what keeps
# the others closed is compose.production.yaml, which publishes only the door.
ufw default deny incoming > /dev/null
ufw default allow outgoing > /dev/null
while read -r port; do ufw allow "$port/tcp" comment "SSH" > /dev/null; done < <(sed -n 's/^port //p' <<< "$settings")
for port in 80/tcp 443/tcp 443/udp; do ufw allow "$port" comment "The door" > /dev/null; done
ufw --force enable > /dev/null
ufw status

say "Docker"
mkdir -p /etc/docker
# An update of Docker does not take the containers down.
[ -e /etc/docker/daemon.json ] || echo '{ "live-restore": true }' > /etc/docker/daemon.json
if ! docker compose version > /dev/null 2>&1; then
  # From who makes it: the one of Ubuntu may be too old for the Compose file.
  key="$(mktemp)"
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o "$key"
  prints="$(gpg --show-keys --with-colons "$key" 2> /dev/null | awk -F: '$1 == "pub" { main = 1 } $1 == "fpr" && main { print $10; main = 0 }')"
  [ "$prints" = 9DC858229FC7DD38854AE2D88D81803C0EBFCD88 ] || stop "This is not the key of Docker"
  install -D -m 644 "$key" /etc/apt/keyrings/docker.asc
  rm "$key"
  cat > /etc/apt/sources.list.d/docker.sources << END
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
END
  apt update
  apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker > /dev/null 2>&1
docker --version
docker compose version

say "Ready"
echo "Before closing this window, open another one and see that the key lets you in."
if [ -e /run/reboot-required ]; then echo "An update waits for the server to restart: run reboot."; fi
