# EndeshaPay on the shared VPS

**Live:** https://endeshapay.com (landing page), https://app.endeshapay.com (owners),
https://rider.endeshapay.com (riders) and https://admin.endeshapay.com (platform console).

The VPS (13.140.146.53, Contabo) also runs **another product**, the book store
(moreseenpublishers.com, in `/root/book_store`). Its nginx owns ports 80/443 and also serves
EndeshaPay. Keep that in mind before changing anything on the server.

`deploy/contabo/` is the guide for a server of our own. This folder is the setup that is actually live.

## How a request travels

```
phone ──HTTPS──▶ book store nginx (TLS, ports 80/443)
                   ├─ /api/*  ──▶ bodamanager-api:4000   (NestJS, Neon database)
                   └─ else    ──▶ bodamanager-web:80     (Caddy: picks the site by domain)
```

The book store's nginx and our two containers share the Docker network `bodamanager-edge`.

## Where things are on the server

| Path | What |
|---|---|
| `/srv/bodamanager/app` | git checkout of `main` (the auto-deploy builds here) |
| `/srv/bodamanager/.env` | secrets and domains, chmod 600, never in git |
| `/srv/bodamanager/docker-compose.yml`, `Caddyfile` | copied from this folder on each deploy |
| `/srv/bodamanager/site/{owner,rider,admin,landing}` | the published sites |
| `/srv/bodamanager/storage` | uploads (receipts, photos, documents). **Back this up.** |
| `/srv/bodamanager/nginx/bodamanager.conf` | our site file inside the book store's nginx |
| `/srv/bodamanager/certbot/` | Let's Encrypt certificate (one certificate for all 5 names) |
| `/srv/bodamanager/deploy.log` | what every deploy did |
| `/root/book_store/docker-compose.override.yml` | the only addition to the book store: mounts our site file, certificate and network into its nginx |

Server paths, the image `bodamanager-api` and the network keep the old name on purpose: renaming
them would mean downtime for nothing.

## Releasing: just push to `main`

Every 2 minutes `bodamanager-deploy.timer` runs `autodeploy.sh`. When `main` has a new commit it:

1. installs and builds the four sites and the API image (at low priority, so the book store stays fast);
2. checks `/srv/bodamanager/.env` against the new API's rules (`env-check.js`): a missing or
   unsafe setting stops the release here, named in the log;
3. applies database migrations;
4. starts the new API. **If it isn't healthy within 3 minutes, the previous API is put back** and the release stops;
5. publishes the sites. A build in progress is never served, and old asset files are kept for
   2 weeks so phones on the previous release keep working;
6. updates the nginx site file, but only if it changed and `nginx -t` passes.

A push is live about 6–10 minutes later. If any step fails, the live version stays as it was, and
that commit is not retried (the next push is).

```bash
tail -f /srv/bodamanager/deploy.log                      # watch a release
cat /srv/bodamanager/state/deployed                      # commit that is live
/srv/bodamanager/app/deploy/endeshapay/autodeploy.sh --force   # retry / redeploy now
systemctl list-timers bodamanager-deploy.timer           # next check
```

**CI gate.** Set `CI_GATE=on` in `/srv/bodamanager/deploy.conf` to deploy only commits whose
GitHub checks passed. It's off for now because GitHub Actions doesn't run on this account
("account is locked due to a billing issue"), so every commit would wait forever.

**Migrations run before the new API starts**, and they are not undone if it fails, so keep them
backward compatible: add first, remove in a later release.

## Install the auto-deploy (once)

```bash
cp /srv/bodamanager/app/deploy/endeshapay/bodamanager-deploy.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now bodamanager-deploy.timer
```

## Certificates

Renewed by cron at 03:17 every night (`/srv/bodamanager/renew-certs.sh`: certbot in webroot
mode, then `nginx -t` and a reload). To add a domain, add an A record to 13.140.146.53, add the
name to `nginx/bodamanager.conf` (the port-80 block first), deploy, then re-run certbot with
every `-d` name and `--cert-name bodamanager --expand`.

## Push notifications

Phone notifications (Web Push) are on when `/srv/bodamanager/.env` has `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. Without them the API keeps in-app notifications and the
"Get alerts on this phone" card stays hidden. Make a key pair once:

    docker run --rm bodamanager-api:latest node apps/api/dist/config/env-secrets.js | grep ^VAPID_ >> /srv/bodamanager/.env

`VAPID_SUBJECT` is a `mailto:` address or an `https://` URL the push services can contact.

Keep the pair forever: changing it silently ends every phone's subscription (people have to
turn alerts on again). iPhones get push only from the app added to the Home Screen (iOS 16.4+).

## Texts (SMS) and e-mails

Reset codes, a new rider's login and optional payment reminders. Each channel is off until its key
is in `/srv/bodamanager/.env`; nothing else depends on them. Add, then restart the API:

    SMSLEOPARD_API_KEY=...     # app.smsleopard.com/api-keys → Create API Key (live, not sandbox)
    SMSLEOPARD_API_SECRET=...  # shown once when the key is created
    SMSLEOPARD_SENDER_ID=SMS_TEST   # change to your own sender name once SMS Leopard approves it
    # (or TEXTBEE_API_KEY / TEXTBEE_DEVICE_ID to send from an Android phone instead)
    RESEND_API_KEY=re_...      # resend.com → API Keys, after verifying endeshapay.com under Domains
    MAIL_FROM=EndeshaPay <no-reply@endeshapay.com>

Links in messages default to app./rider./admin.endeshapay.com (override with `OWNER_APP_URL`,
`RIDER_APP_URL`, `ADMIN_APP_URL`). SMS Leopard is used when both its keys are set; keep credit on
the account (the admin page shows what is left). Check both channels and send a test from the admin console →
**Texts & emails**. Step-by-step: deploy/contabo/README.md §12.

## Billing: owners pay per bike (Paystack)

Owners pay for each bike on its own, a month or a year at a time, by M-Pesa or card through
Paystack. A bike's month starts the day it is paid for (paid on 11 Dec, it runs to 11 Jan). After
the free trial a new bike is paid for straight after it is added, and the owner chooses which bikes
to pay for again. A bike not paid for keeps working for 3 days, then it is locked: it cannot get a
rider and its payments cannot be recorded. Nothing is charged or locked while billing is off.

1. Paystack dashboard → **Settings → API Keys & Webhooks**. Copy the **secret key** into
   `/srv/bodamanager/.env`, then restart the API:

       PAYSTACK_SECRET_KEY=sk_live_...   # sk_test_... to try it first; test payments move no money

2. On the same Paystack page set the **Webhook URL** to
   `https://app.endeshapay.com/api/v1/billing/paystack/webhook`. Payments then count even when an
   owner closes the payment page before coming back to the app.
3. Admin console → **Pricing**: set the price per bike a month and a year, and the free trial.
   One owner's special price, or free days for all their bikes: **Organisations → (owner) → Price and free days**.
4. Admin console → **Settings → Billing → Charge owners per bike**. Bikes of owners whose trial
   already ended are locked until paid for, so give them free days first.

Every Paystack payment is checked with Paystack before it counts, and is applied once (verify and
webhook can both arrive). Reminders go out at 9am, 3 days and 1 day before a trial ends or bikes run
out, and the day after (one message per owner, naming the bikes); the owner also gets a text if
texts are set up.

## Rules for the shared server

- Never publish ports from our containers: 80/443 belong to the book store's nginx.
- Run `docker exec book_store-nginx-1 nginx -t` before any reload of its nginx. A broken config
  takes **both** products down.
- Recreating the book store's nginx (`cd /root/book_store && docker compose up -d --no-deps --no-build nginx`)
  takes it offline for about 15 seconds. Do it only when needed.
- If the book store is ever redeployed with `-f docker-compose.yml`, the override file is skipped
  and EndeshaPay goes offline (the book store is unaffected). Run it again without `-f`.
- Keep a single API container: background jobs run inside it.
