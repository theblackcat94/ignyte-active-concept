#!/usr/bin/env bash
# Run on AWS Lightsail as root after staging ignyte-aws-production.nginx.conf.
set -euo pipefail
test "$(id -u)" -eq 0
site=/etc/nginx/sites-available/dev.ignyteactive.com
staged=/tmp/ignyte-aws-production.nginx.conf
test -f "$site" && test -f "$staged"
test "$(readlink -f /etc/nginx/sites-enabled/dev.ignyteactive.com)" = "$site"
backup=$(mktemp /etc/nginx/sites-available/dev.ignyteactive.com.rollback.XXXXXX)
cp -p "$site" "$backup"
rollback() {
  cp -p "$backup" "$site"
  nginx -t
  systemctl reload nginx
}
trap rollback ERR
install -o root -g root -m 0644 "$staged" "$site"
nginx -t
systemctl reload nginx
sleep 2
test "$(curl -k -sS -o /dev/null -w '%{http_code}' --resolve ignyteactive.com:443:127.0.0.1 https://ignyteactive.com/)" = 200
test "$(curl -k -sS -o /dev/null -w '%{http_code}' --resolve dev.ignyteactive.com:443:127.0.0.1 https://dev.ignyteactive.com/old-path)" = 301
test "$(curl -k -sS -o /dev/null -w '%{http_code}' -X POST --resolve dev.ignyteactive.com:443:127.0.0.1 https://dev.ignyteactive.com/api/stripe/webhook/)" = 410
trap - ERR
rm -f -- "$backup"
echo 'AWS production host healthy; retired dev GET redirects and POST returns 410'
