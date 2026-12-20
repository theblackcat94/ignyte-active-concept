# Live maintenance fallback

The production NGINX server serves `deploy/ignyte-maintenance.html` directly
when the local Next.js upstream returns HTTP 502, 503 or 504. It replies with
HTTP 503, `Retry-After: 300`, `Cache-Control: no-store` and `noindex`. The page
has no external CSS, fonts, JavaScript or image dependencies. NGINX remains
available while the `ignyte.service` process restarts.

`deploy/install-maintenance.sh` installs the page and NGINX snippet on the
production server. It first starts a separate NGINX instance bound to
`127.0.0.1:18081` with a deliberately unavailable upstream and confirms the
branded page is returned with HTTP 503. It then adds the include to only the
`ignyteactive.com` HTTPS server block, tests NGINX, reloads it and checks the
live homepage. The installer is repeatable and retains a rollback copy until
the live check passes.

For planned maintenance, stop `ignyte.service` after checkout and background
jobs have been paused by the operator. NGINX will show this page. Start the
service and verify the homepage and payment health endpoint to restore the
store. Do not use a live order to test the fallback.

This fallback covers **application failure on the existing server**. It cannot
show a page if the server, its network, DNS or NGINX itself is unavailable.
That requires an independent host or CDN failover and an external health
checker. The current Cloudflare DNS-only records do not provide that failover.

## Email alerts

`ignyte-maintenance-alert.timer` checks the public homepage every 30 seconds
using a process outside Next.js. Two consecutive non-200 checks trigger one
outage email to the three addresses in the owner-managed
`/etc/ignyte/maintenance-alert.env`. A subsequent HTTP 200 triggers one
recovery email. State is retained in `/var/lib/ignyte` so a restart does not
repeat an alert. The script uses the existing SES settings in
`/etc/ignyte/production.env`. Run it with `--test-email` to check SES delivery
without simulating an outage or changing its state.

The checker runs on the production server. If that entire server is down, it
cannot send an alert; independent server-wide monitoring would require a
separate provider or host.
