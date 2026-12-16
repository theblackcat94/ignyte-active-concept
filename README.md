# IGNYTE custom storefront

A responsive Next.js concept for Ignyte Active, built in the brand's charcoal, cream and flame orange palette. It draws on the shopping patterns of activewear stores while using original layout, copy and concept imagery.

## Run locally

Requires Node.js 20.9 or newer.

```powershell
npm install
npm run dev
```

Open `http://127.0.0.1:3000`. The dev server binds to `127.0.0.1` only.

To build and run the self hosted application locally:

```powershell
npm run build
npm run start
```

The server binds to `127.0.0.1:3000`. A production host needs HTTPS and a reverse proxy.

## Existing GitHub Pages preview

The existing concept on `main` remains at `https://theblackcat94.github.io/ignyte-active-concept/`. This commerce branch uses server API routes and cannot run on GitHub Pages. Do not merge it into `main` until the new hosting and launch plan is ready.

## Build machine deployment preview

The custom site is built on `internetremovals@100.120.9.34` and deployed to the separate Linode at `172.105.186.242`. The Linode already hosts another site on port 3000; Ignyte uses its own systemd service on `127.0.0.1:3210`. The build machine and Linode both run Ubuntu 24.04. Run `bash deploy/install-build-node.sh` once on the build machine to install a checksum-verified, app-only Node 22.23.4 binary. The deployment package includes that binary instead of changing either server's system Node.

The build checkout is `/home/internetremovals/SERVER/NEXT/IGNYTE`. Fetch the release ref, create a clean detached temporary worktree at the exact commit, then run `bash deploy/build-and-deploy.sh <full-commit-sha>` from it. The script builds a Next.js standalone package, rejects credential-like files, transfers it over the existing build-machine SSH path, installs an isolated release, and probes the local app. The Linode's `/opt/ignyte/current` symlink supports rollback if the new release fails its health check.

For the **live** `ignyteactive.com` site, build and deploy with `BUILD_ENV_FILE=/home/internetremovals/.config/ignyte/live-domain.env bash deploy/build-and-deploy.sh <full-commit-sha>`. This owner-only file contains the live site URL, Stripe live key, and live webhook secret. The default `build.env` still describes the old preview domain and must never be used for the live site. The deployment script rejects production installs unless an explicit environment file selects the real domain and live Stripe settings. Check `/api/payment/status/` after every live deploy; it must report `stripe`, `production`, and `available: true` before checkout is reopened.

Meta tracking uses IGNYTE's existing dataset `1156356513884040` on the live domain. PageView, ViewContent, AddToCart and InitiateCheckout use matching browser Pixel and server Conversions API event IDs. Purchase uses the verified Stripe webhook and the paid checkout return page with the order ID as their shared event ID; unpaid orders do not emit Purchase. Add `META_CONVERSIONS_ACCESS_TOKEN` to the owner-only `live-domain.env` to enable server events, then redeploy the same commit. Never commit or print the token. For a controlled Events Manager test, `META_TEST_EVENT_CODE` may be set temporarily in that file and must be removed after testing. The browser Pixel can be blocked by browser privacy controls; verify received and deduplicated events in the IGNYTE dataset before relying on campaign reporting.

### AWS Lightsail staging

The separate `ignyte-staging` Lightsail instance is in Sydney with static IPv4 `54.253.19.1`. Keep live DNS on Linode. Build a staging release from a clean worktree using an owner-only `staging.env` copied from `build.env` with `NEXT_PUBLIC_SITE_URL` set to `https://dev.ignyteactive.com`. Put sandbox-only eWAY settings (`EWAY_API_KEY`, `EWAY_API_PASSWORD`, `EWAY_ENVIRONMENT=sandbox`) in `staging.env` only, never in `build.env` or Git. These settings are passed only to the staging server; the checkout does not use them until the eWAY integration is implemented. Use `BUILD_ENV_FILE=/home/internetremovals/.config/ignyte/staging.env DEPLOY_SSH_TARGET=ubuntu@54.253.19.1 DEPLOY_SSH_IDENTITY=/home/internetremovals/.ssh/ignyte_lightsail_deploy DEPLOY_REMOTE_PREFIX=sudo bash deploy/build-and-deploy.sh <full-commit-sha>`. This installs the same app service on Lightsail without modifying the Linode deployment. The staging build emits `noindex` metadata. The staging server uses the same Supabase project until a separate staging project is configured, so do not create test orders or alter product data there without coordinating with the team.

After the app passes its localhost health check, install `deploy/ignyte-staging.nginx.conf` as `/tmp/ignyte-staging.nginx.conf` on Lightsail and run `sudo bash deploy/bootstrap-lightsail-staging.sh` there. This installs NGINX and Certbot and verifies the reverse proxy locally while web traffic remains blocked by the Lightsail firewall. Create an `A` record for `dev.ignyteactive.com` pointing to `54.253.19.1` (no `AAAA` record until IPv6 is configured deliberately). After DNS resolves, open HTTP/HTTPS in the Lightsail IPv4 firewall, issue a Let's Encrypt certificate with `certbot --nginx --redirect -d dev.ignyteactive.com`, and verify HTTPS. Add `https://dev.ignyteactive.com/account` and `https://dev.ignyteactive.com/account/reset` to Supabase Auth redirect URLs before testing sign-in and password reset. Keep SSH limited to the build machine and AWS browser SSH. Do not put the Supabase secret key in Git, the deployment archive, or DNS.

### Announcement and newsletter operations

Staff can open `/admin/announcement` to turn the bar on or off, edit the everyday and Black Friday messages and their site-relative links, select static or scrolling display, and choose which message is active. Save applies the settings to the storefront. `/?announcement=black-friday` previews the Black Friday draft without activating it. Settings are stored outside releases at `/var/lib/ignyte/announcement.json` on the Linode; include this small file in server backups. In local development they are stored in ignored `.local-data/announcement.json`.

Staff can open `/admin/home-hero` to reorder or hide homepage hero slides, edit headlines, eyebrow text, buttons and destinations, and upload desktop/mobile images or MP4 videos. Save publishes the configuration; the slides remain manually controlled and videos autoplay. Media is uploaded directly to Supabase Storage's `home-media` bucket, while the slide configuration is stored at `/var/lib/ignyte/home-hero.json` on the Linode (or ignored `.local-data/home-hero.json` locally). Include that JSON file with the announcement settings in server backups. The build machine business-data export includes the `home-media` bucket when it exists.

Staff can open `/admin/pdp-social` to curate the Instagram slider shown on the homepage and product pages. Public post/reel URLs link to Instagram. Until staff uploads matching thumbnails or videos, the cards use supplied Ignyte campaign images as editorial covers; they are not claimed to be snapshots of the linked posts. Staff can upload approved JPG, PNG, WebP or MP4 media to the existing `home-media` Supabase bucket, reorder or hide posts, and optionally limit a post to selected product slugs on PDPs. The first ten enabled posts are displayed. The configuration is stored at `/var/lib/ignyte/pdp-social.json` on each server (or ignored `.local-data/pdp-social.json` locally). Include this JSON file in server backups. Existing server configuration takes precedence over the code's starter set of ten posts.

The Instagram admin also supports Meta's Instagram Login authorization flow. Configure `META_INSTAGRAM_APP_ID`, `META_INSTAGRAM_APP_SECRET`, and `INSTAGRAM_OAUTH_REDIRECT_URI` in each server's private environment. Register the matching callback URL in the Meta developer app: `https://dev.ignyteactive.com/api/instagram/oauth/callback` for staging and `https://ignyteactive.com/api/instagram/oauth/callback` for production. Jade can then sign into the professional Instagram account from `/admin/pdp-social` and approve only `instagram_business_basic`; the resulting long-lived token is stored server-side in `/var/lib/ignyte/instagram-token.json` with owner-only permissions. Back up this file securely, and do not put the Meta app secret or user token in Git, a browser response, email, or chat. The old `IGNYTE_INSTAGRAM_ACCESS_TOKEN` setting remains supported as a server-only fallback.

Consented newsletter signups are stored in Supabase and listed in `/admin/marketing`. AWS SES is the selected sending provider, but no sending is enabled yet. Before connecting it, the AWS owner must provide IAM access scoped to SES (without sharing keys in chat), choose an AWS Region, verify the sending domain and DNS records, request production sending access, and agree on the sender address, campaign approval process, and unsubscribe/bounce handling. Keep the subscriber list and suppression status in sync with Supabase. Do not enable campaigns until those steps are complete.

### Jacob catalogue import (October 2026)

`data/jacob-catalog-2026-10-27.json` maps 45 original **MEDIA READY** size SKUs plus the subsequently confirmed Espresso Seamless Sports Bra / L SKU to 16 product and colour listings. IGNYTE confirmed that formerly held SKU is Espresso and approved its AUD 60 price on 10 December 2026. The 92 prepared JPEGs are in `public/images/jacob-2026-10/`. Unconfirmed working-file galleries remain excluded. The supplied mobile campaign video is the first homepage slide on narrow screens; the existing desktop video remains in use until Jacob supplies his landscape edit.

After deploying a commit containing the JPEGs, run `node scripts/import-jacob-catalog.mjs --env-file /home/internetremovals/.config/ignyte/build.env` on the build machine from that exact checkout to review the plan. Run again with `--apply` to update Supabase. The importer preserves existing product IDs and available stock for matching sizes, creates newly approved sizes with 20 units in line with the store's current setup, and deactivates sizes absent from the approved SKU list. It uses the source planner's AUD prices plus the later confirmed Espresso/L price (GST inclusive per the store owner's instruction); Jacob's draft copy still needs commercial review. Existing order records are untouched. The importer is safe to rerun and never prints credentials.

Guest order requests require [the guest-order migration](supabase/migrations/202610270004_guest_orders.sql) after the first three migrations. Signed-in orders still reserve stock. Guest requests snapshot the current price and availability without reserving stock, and staff confirm stock and shipping before taking payment. The guest can reopen order details for 30 days only in the checkout browser, using an HttpOnly cookie. Transactional emails are not connected yet, so the confirmation page shows the order number and view link. Product pages use live catalogue names, colours, descriptions, photographs and availability for their metadata and structured data.

For the first deployment only, transfer `deploy/ignyte.nginx.conf` to `/tmp/ignyte.nginx.conf` on the Linode and run `deploy/bootstrap-nginx.sh` there. It creates a dedicated host for `ignyte.theblackcat94.com`, requests HTTPS with Certbot, and verifies the public site. Existing NGINX hosts are left alone.

Without Supabase settings at build time, this is a **preview** using the current concept catalogue; accounts and order submission remain unavailable. The build machine uses one owner-only `/home/internetremovals/.config/ignyte/build.env` file. Deployment exports only its public values to the Next.js build, then streams the complete file over SSH to `/etc/ignyte/production.env` on the Linode. The server-only key never enters the build environment or deployment archive. The publishable key must be present during the build to enable browser accounts. Never place credentials in Git, deployment archives, command arguments, or chat.

The project URL is `https://pyoskepqciqhnpgujtbs.supabase.co`. Get the **publishable key** and **secret/service role key** from Supabase Project Settings → API Keys. Create the build file on the build machine with `mkdir -p /home/internetremovals/.config/ignyte`, `umask 077`, then `nano /home/internetremovals/.config/ignyte/build.env`. It should contain exactly:

```text
NEXT_PUBLIC_SUPABASE_URL=https://pyoskepqciqhnpgujtbs.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
SUPABASE_SECRET_KEY=<secret key>
NEXT_PUBLIC_SITE_URL=https://ignyte.theblackcat94.com
```

The deployment script sets this file to mode `600` before use and installs the Linode copy as `root:ignyte` mode `640`, with rollback if the app fails its health check. Run [the initial migration](supabase/migrations/202610270001_commerce.sql), [the unpaid order migration](supabase/migrations/202610270002_unpaid_orders.sql), [the category and sale migration](supabase/migrations/202610270003_catalog_management.sql), and [the seed](supabase/seed.sql) in that order in the Supabase SQL Editor. Keep the seed's products as drafts with zero stock until real stock and pricing are verified. After the file and schema are ready, redeploy the exact commit from a clean build-machine worktree and test account confirmation and an order request with verified inventory. Do not send keys or the database password through chat.

## New store setup

  1. Use the new Supabase project for this custom store. Run [the initial migration](supabase/migrations/202610270001_commerce.sql), [the unpaid order migration](supabase/migrations/202610270002_unpaid_orders.sql), [the category and sale migration](supabase/migrations/202610270003_catalog_management.sql), then [the concept catalogue seed](supabase/seed.sql) in its SQL editor. The six copied products are unpublished drafts, all variants are inactive, and stock is zero. Review real sizes, SKUs, prices and stock in the admin before publishing.
2. Set the Supabase Auth site URL and allowed redirect URLs for the chosen HTTPS domain, including `/account` and `/account/reset`. Email confirmation should remain enabled. Create a team user through `/account`, then grant their role from the Supabase SQL editor with `insert into public.staff_members (user_id, role) select id, 'admin' from auth.users where email = 'team-member@example.com';`. Replace the example email. Never expose the secret key to a browser.
3. The `/checkout` page accepts an Australian delivery address and saves an **awaiting payment order request** without charging the customer. The customer sees a confirmation and account order history; staff can review it under `/admin/orders`. An admin can cancel an unpaid order and return reserved stock. Shipping is quoted separately. Email notifications are not wired yet, so staff must check the order list and contact the customer manually. Never fulfill an order until payment and shipping are confirmed outside this flow.
4. Stripe remains optional for a later card-payment launch. Its existing `/api/checkout` and webhook integration requires a test secret key, webhook signing secret, Australian shipping rate ID, and end-to-end test payments before it is used. The bag currently uses the unpaid order request flow.
5. Copy [.env.example](.env.example) to `.env.local` for local work and enter the Supabase project URL, publishable key, secret key, and local site URL. Keep `.env.local` private; never commit or paste the secret values into chat. Run `npm install`, `npm run build`, then `npm run start`. Test account confirmation, password reset, team editing, image upload, stock reservation, duplicate submission, cancellation, and order history.
6. Run `npm run reconcile:orders` on a scheduled job every few minutes on the server. It checks old pending Stripe sessions, completes paid orders, and releases stock from expired sessions. Orders with no linked Stripe session or unusual payment details require manual review; do not blindly release their stock.

Product and order data live in the new Supabase Postgres database. Account credentials are managed by Supabase Auth. Product images uploaded in the editor live in a public Supabase Storage bucket. Payment card details stay with Stripe. Server API routes validate team roles and payment webhooks before changing products or orders.

In `/admin`, edit each size's stock and availability. **Set each size to 20 & available** fills the current product's size rows; save the product to persist it. Product status is separate from size availability. The **On sale** checkbox opens a required sale price, which must be below the regular price. `/admin/categories` lets an admin add categories and edit their names, covers, order and visibility. A category with active products cannot be hidden.

## Included

- Responsive homepage with campaign hero, category discovery, product edit, brand story, and footer
- Category routes, filtering and sorting, search, wishlist and product detail routes
- Bag and wishlist with local browser storage; account and order history with Supabase Auth
- Original AI-generated campaign and product concept imagery under `public/images`

## Before launch

### Operations added October 2026

- `/admin/analytics` shows anonymous first-party event counts for the last 30 days. It does not identify visitors or replace a consent-aware analytics platform. The event table is capped at 10,000 rows in the dashboard view.
- `/admin/promotions` lets an admin configure percentage or fixed AUD discount codes with optional minimum spend, usage limit, start time and expiry. It shows each code's awaiting-payment and paid order uses, plus the proportion of a set limit used; cancelled orders are excluded. Checkout quotes the saving and the database validates/redemptions atomically on an order request. No live payment is taken.
- Australian orders of $100 or more after discounts have free shipping. `/admin/shipping` configures state rates for smaller orders. Those rates remain inactive until approved, so checkout quotes them manually. The team confirms the final amount before payment.
- A display-currency selector shows reference-rate estimates from Frankfurter. The actual product price and order request remain in AUD and Australian delivery only. The estimate is informational and can differ from card rates.
- `/support`, `/contact`, `/privacy`, and `/terms` belong to this site. The contact form stores messages for `/admin/support`; staff must monitor and reply by email until outbound notifications are connected. Custom legal copy is pending approval and the policy pages link to the existing Ignyte policies.
- `/admin/marketing` lists consented footer signups stored in Supabase. AWS SES is the selected sender; outgoing messages remain disabled until the sending identity and account are configured.

The Git repository and release archives protect application code. **They do not back up Supabase.** On the build machine, run a daily owner-only business-data export after deployment:

```bash
umask 077
mkdir -p /home/internetremovals/.local/share/ignyte-backups
cd /home/internetremovals/SERVER/NEXT/IGNYTE
IGNYTE_BACKUP_DIR=/home/internetremovals/.local/share/ignyte-backups \
  /home/internetremovals/.local/opt/node-v22.23.4-linux-x64/bin/node \
  --env-file=/home/internetremovals/.config/ignyte/build.env scripts/backup-store.mjs
```

The export includes business tables and the `product-media` bucket, plus `home-media` when present, including private order and contact data. Keep the directory mode `700`, do not commit it, and test restoration before relying on it. The Linode's `/var/lib/ignyte/*.json` settings require a separate server backup. This is **not a full PostgreSQL dump or an Auth backup**. Configure a full database backup and off-machine encrypted copy before the store takes live payments. Supabase Free does not provide automatic daily database backups. The build machine runs `deploy/run-backup.sh` from a stable checkout at 03:00 server time daily; monitor its log, failures and available disk space.

- Review the copied concept catalogue in the admin. It remains unpublished until the team activates products and variants with verified stock.
- Configure Supabase and verified inventory before testing order requests. Add Australian shipping rates, email notifications, and tested payment collection before fulfilling orders.
- Connect newsletter sending to AWS SES after the sending domain, production access, and unsubscribe handling are ready.
- Replace the concept campaign and product imagery with client-approved assets.
- Confirm shipping, returns, support, accessibility and privacy copy. Support currently links to the live contact page.
- Confirm the precise brand colour values; the current accent is `#ff4530`.

## Image provenance

The six files in `public/images` were generated for this local concept with the built-in image generation tool. No competitor images were copied. Prompt summaries:

- `campaign-hero.png`: two adult athletes in dark Ignyte-inspired activewear, dramatic charcoal studio and warm orange rim lighting, wide with left negative space.
- `campaign-studio.png`: adult athlete in espresso training set, pale concrete studio, natural editorial light.
- `campaign-training.png`: adult athlete in dark training wear, industrial gym doorway, late afternoon light.
- `product-leggings.png`: black technical leggings on a display mannequin, neutral catalog backdrop.
- `product-halter.png`: espresso halter training top on a display mannequin, neutral catalog backdrop.
- `product-shorts.png`: black technical training shorts on a display mannequin, neutral catalog backdrop.

All generated imagery is illustrative and must be reviewed before commercial use.
