#!/usr/bin/env bash
# Run as root on production after staging these files in /tmp/ignyte-alert-install.
set -euo pipefail
source_dir=/tmp/ignyte-alert-install
test "$(id -u)" -eq 0
test -f /etc/ignyte/maintenance-alert.env
test -f /etc/ignyte/production.env
test -x /opt/ignyte/current/node
for name in maintenance-alert.mjs ignyte-maintenance-alert.service ignyte-maintenance-alert.timer; do
  test -f "$source_dir/$name"
done
install -d -o root -g ignyte -m 0755 /opt/ignyte/maintenance
install -d -o ignyte -g ignyte -m 0750 /var/lib/ignyte
install -o root -g ignyte -m 0644 "$source_dir/maintenance-alert.mjs" /opt/ignyte/maintenance/maintenance-alert.mjs
install -o root -g root -m 0644 "$source_dir/ignyte-maintenance-alert.service" /etc/systemd/system/ignyte-maintenance-alert.service
install -o root -g root -m 0644 "$source_dir/ignyte-maintenance-alert.timer" /etc/systemd/system/ignyte-maintenance-alert.timer
systemctl daemon-reload
systemctl start ignyte-maintenance-alert.service
systemctl enable --now ignyte-maintenance-alert.timer
systemctl is-active --quiet ignyte-maintenance-alert.timer
echo 'Ignyte maintenance alert timer installed and initial healthy check passed'
