#!/usr/bin/env bash
# One-time migration on the independent server. Never print or commit secrets.
set -euo pipefail
test "$(id -u)" -eq 0
: "${IGNYTE_MAINTENANCE_ALERT_EMAILS:?Provide three comma-separated recipients}"
source_env=/etc/ignyte/production.env
target=/etc/ignyte/maintenance-alert.env
test -f "$source_env"
test ! -L "$source_env"
umask 077
tmp=$(mktemp /etc/ignyte/maintenance-alert.env.XXXXXX)
grep -E '^SES_(AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_SESSION_TOKEN|AWS_REGION|FROM_EMAIL)=' "$source_env" > "$tmp"
for name in SES_AWS_ACCESS_KEY_ID SES_AWS_SECRET_ACCESS_KEY SES_AWS_REGION SES_FROM_EMAIL; do
  grep -q "^${name}=" "$tmp"
done
printf 'IGNYTE_MAINTENANCE_ALERT_EMAILS=%s\n' "$IGNYTE_MAINTENANCE_ALERT_EMAILS" >> "$tmp"
chown root:ignyte "$tmp"
chmod 0640 "$tmp"
mv -f -- "$tmp" "$target"
echo 'Independent alert environment configured (values withheld)'
