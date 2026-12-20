#!/usr/bin/env bash
# Run as root on the Ignyte production server after copying the two assets
# from this directory to /tmp/ignyte-maintenance-install/.
set -euo pipefail
source_dir=/tmp/ignyte-maintenance-install
site=/etc/nginx/sites-available/ignyteactive.com
snippet=/etc/nginx/snippets/ignyte-maintenance.conf
page=/var/www/ignyte-maintenance/_ignyte-maintenance.html
test "$(id -u)" -eq 0
test -f "$source_dir/ignyte-maintenance.html"
test -f "$source_dir/ignyte-maintenance.nginx.inc"
test -f "$site"
install -d -m 0755 /var/www/ignyte-maintenance /etc/nginx/snippets
install -m 0644 "$source_dir/ignyte-maintenance.html" "$page"
install -m 0644 "$source_dir/ignyte-maintenance.nginx.inc" "$snippet"

# Prove NGINX can serve the page when its upstream is unavailable, without
# stopping or redirecting the production storefront.
probe=$(mktemp -d /tmp/ignyte-maintenance-probe.XXXXXX)
cat > "$probe/nginx.conf" <<EOF
worker_processes 1;
pid $probe/nginx.pid;
error_log $probe/error.log;
events { worker_connections 64; }
http {
  access_log off;
  server {
    listen 127.0.0.1:18081;
    server_name localhost;
    include $snippet;
    location / { proxy_pass http://127.0.0.1:39999; }
  }
}
EOF
nginx -t -c "$probe/nginx.conf"
nginx -c "$probe/nginx.conf"
probe_status=$(curl --silent --show-error --max-time 5 -o "$probe/response" -w '%{http_code}' http://127.0.0.1:18081/)
nginx -s stop -c "$probe/nginx.conf"
test "$probe_status" = 503
grep -q 'WE.*BE' "$probe/response"
if [[ "$probe" == /tmp/ignyte-maintenance-probe.* ]]; then rm -rf -- "$probe"; fi

backup=$(mktemp /etc/nginx/sites-available/ignyteactive.com.backup.XXXXXX)
cp -p "$site" "$backup"
if ! grep -q 'include /etc/nginx/snippets/ignyte-maintenance.conf;' "$site"; then
  python3 - "$site" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
needle='    server_name ignyteactive.com;\n'
if s.count(needle)!=1: raise SystemExit('Expected exactly one production HTTPS server block')
p.write_text(s.replace(needle,needle+'    include /etc/nginx/snippets/ignyte-maintenance.conf;\n',1))
PY
fi
if ! nginx -t; then
  cp -p "$backup" "$site"
  nginx -t
  exit 1
fi
systemctl reload nginx
if [[ "$(curl --silent --show-error --max-time 10 -o /dev/null -w '%{http_code}' https://ignyteactive.com/)" != 200 ]]; then
  cp -p "$backup" "$site"
  nginx -t
  systemctl reload nginx
  echo 'Live health check failed; previous NGINX configuration restored' >&2
  exit 1
fi
rm -f -- "$backup"
echo 'Maintenance fallback installed; live storefront healthy'
