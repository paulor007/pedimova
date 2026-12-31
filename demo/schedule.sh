#!/usr/bin/env bash
# Makes the server recreate the demonstration every day at 3 a.m. in Brasília
# (ADR 0039). As root, once:
#
#   bash demo/schedule.sh
#
# systemctl list-timers shows the next one, and journalctl -u pedimova-demo
# what the last one said.
set -euo pipefail

[ "$(id -u)" = 0 ] || {
  echo "Run it as root" >&2
  exit 1
}
folder="$(cd "$(dirname "$0")/.." && pwd)"

cat > /etc/systemd/system/pedimova-demo.service << END
# Written by demo/schedule.sh
[Unit]
Description=The demonstration of Pedimova, made anew
Requires=docker.service
After=docker.service network-online.target
# A start that fails is tried again, three times in an hour.
StartLimitIntervalSec=1h
StartLimitBurst=3

[Service]
Type=oneshot
ExecStart=/usr/bin/env bash "$folder/demo/recreate.sh"
Restart=on-failure
RestartSec=1min
# Past what the two waits of recreate.sh may take together.
TimeoutStartSec=45min
END

# An hour before the restart of the automatic updates (production/server.sh).
cat > /etc/systemd/system/pedimova-demo.timer << 'END'
# Written by demo/schedule.sh
[Unit]
Description=The demonstration of Pedimova, made anew every day

[Timer]
OnCalendar=*-*-* 03:00:00 America/Sao_Paulo
Persistent=true

[Install]
WantedBy=timers.target
END

systemctl daemon-reload
systemctl enable --now pedimova-demo.timer
systemctl list-timers pedimova-demo.timer --no-pager
