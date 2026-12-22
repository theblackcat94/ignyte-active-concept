#!/usr/bin/env bash
# Run on the independent server; never stops the store or sends incident mail.
set -euo pipefail
test "$(id -u)" -eq 0
set -a
# shellcheck disable=SC1091
source /etc/ignyte/maintenance-alert.env
set +a
state=/var/lib/ignyte/maintenance-alert-test-state.json
test ! -e "$state" && test ! -e "$state.next"
trap 'rm -f -- "$state" "$state.next"' EXIT
run_check() {
  runuser -u ignyte -- env \
    IGNYTE_MAINTENANCE_DRY_RUN=true \
    IGNYTE_MAINTENANCE_STATE_FILE="$state" \
    IGNYTE_MAINTENANCE_PROBE_URL="$1" \
    /usr/bin/node /opt/ignyte/maintenance/maintenance-alert.mjs
}
first=$(run_check http://127.0.0.1:9/)
second=$(run_check http://127.0.0.1:9/)
recovery=$(run_check https://ignyteactive.com/)
grep -q 'state: healthy; failures: 1' <<< "$first"
grep -q 'Ignyte outage alert sent' <<< "$second"
grep -q 'state: down; failures: 2' <<< "$second"
grep -q 'Ignyte recovery alert sent' <<< "$recovery"
grep -q 'state: healthy; failures: 0' <<< "$recovery"
echo 'Independent outage and recovery state transitions passed in dry-run mode'
