# IGNYTE production resilience

## Current topology

`ignyteactive.com` and `www.ignyteactive.com` resolve to AWS Lightsail `54.253.19.1`. The AWS NGINX server proxies the live Next.js service on `127.0.0.1:3210`. `dev.ignyteactive.com` is retired: GET/HEAD redirect to the corresponding live URL, and other methods return 410 so old test webhooks cannot reach production.

`maintenance.ignyteactive.com` resolves directly to `192.46.221.243`. Its NGINX server serves `deploy/ignyte-maintenance.html` as a static page over HTTPS with no dependency on AWS, Next.js, Supabase, or Stripe. It is deliberately DNS-only in Cloudflare. The fallback page is publicly reachable even while the store is healthy.

**Automatic failover is pending Cloudflare deployment.** The proposed `deploy/ignyte-edge-worker.js` returns the AWS origin response while healthy. For failed browser navigation it fetches the independent page and returns HTTP 503 with `Retry-After` and no-store headers. For failed webhooks, APIs, and assets it preserves an error response so senders retry; it does not fake a successful checkout. It also redirects retired `dev` browser requests at the edge. To activate it, deploy this exact reviewed source, attach routes for apex, www and dev, then proxy those three DNS records through Cloudflare. Keep the backup hostname DNS-only. Validate traffic and checkout after each DNS change. Until then, an AWS-wide outage will not automatically show the backup page.

The independent `ignyte-maintenance-alert.timer` runs on `192.46.221.243` every 30 seconds. After two consecutive non-200 public homepage checks, it emails Jade, Marcus, and Zach once. It emails once on recovery and stores state at `/var/lib/ignyte/maintenance-alert-state.json`. Its SES settings and recipients live only in `/etc/ignyte/maintenance-alert.env` with owner/group access. `--test-email` sends a labelled test without changing outage state. `IGNYTE_MAINTENANCE_DRY_RUN=true`, a temporary probe URL, and a temporary state path permit failure/recovery logic tests without taking the site down or sending incident emails.

## Recovery checks

1. Check `https://ignyteactive.com/` and `/api/payment/status/` (Stripe production and available).
2. Check the AWS Lightsail instance, `nginx` and `ignyte` services, disk, and recent deployment logs.
3. Check `https://maintenance.ignyteactive.com/` separately. Do not point the live A record to the backup host as a routine fix: its static page cannot take payments.
4. Check the external `ignyte-maintenance-alert.timer` and its journal on `192.46.221.243`.
5. Confirm one recovery email and that the live store, checkout, and webhooks are responding before declaring the incident resolved.

## Safe tests

- Test the independent page by fetching its hostname directly and validating its TLS certificate and branded content.
- Test the AWS dev redirect with a GET and its old webhook endpoint with a POST; expect 301 and 410 respectively.
- Test SES using `node /opt/ignyte/maintenance/maintenance-alert.mjs --test-email` with the private environment loaded by the service account. This sends labelled test messages only.
- Test failure and recovery logic with the dry-run overrides and a loopback HTTP endpoint; leave the production site and its services running.
- Once the Worker is active, test the edge response against a deliberately failing path or a Worker preview before any controlled origin outage. Do not stop production to prove failover during trading.
