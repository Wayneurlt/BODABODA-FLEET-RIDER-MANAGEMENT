# Deploying EndeshaPay on Contabo (test environment)

One Contabo VPS runs everything:

```
phone/laptop ──HTTPS──▶ Caddy (ports 80/443, automatic certificates)
                          ├─ app.<domain>    → owner app   (static files)  + /api → API
                          ├─ rider.<domain>  → rider app   (static files)  + /api → API
                          └─ admin.<domain>  → admin console (static files) + /api → API
                        API container (NestJS) ──▶ Neon Postgres (Frankfurt)
                        uploads → /srv/bodamanager/storage on the VPS disk
```

Files in this folder: `docker-compose.yml` (API + Caddy), `Caddyfile` (domains, HTTPS, caching), `env.example` (every setting).

---

## 1. Buy and prepare the pieces

1. **Contabo VPS**: *Cloud VPS 10* or bigger (4 vCPU / 8 GB RAM is plenty for testing).
   - **Region: Germany (Nuremberg or Düsseldorf).** Neon is in Frankfurt, so every database query stays around 5 ms instead of the ~180 ms you see from Kenya. This matters a lot for speed.
   - **Image: Ubuntu 24.04.** Add your SSH public key when ordering.
2. **A domain** you control (e.g. `endeshapay.com`). In its DNS, create three **A records** pointing at the VPS IP address:
   `app`, `rider`, `admin` → `<VPS IP>`. Wait until `ping app.<domain>` answers with the VPS IP.
3. **A separate Neon database for testers.** In the Neon console create a new branch (or project) called `testing`, so testers never touch your development data. Copy two connection strings from *Connect*:
   - with *Connection pooling* **on** → this is `DATABASE_URL` (host contains `-pooler`)
   - with *Connection pooling* **off** → this is `DIRECT_URL`
   Pick the Frankfurt region (`eu-central-1`) if you create a new project.

## 2. Secure the server (first login)

```bash
ssh root@<VPS IP>

# a normal user with sudo; log in as this user from now on
adduser deploy && usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# firewall: only SSH and web
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# updates, and a 4 GB swap file so the front-end builds never run out of memory
apt update && apt -y upgrade && apt -y install git unattended-upgrades
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Then edit `/etc/ssh/sshd_config`, set `PasswordAuthentication no` and `PermitRootLogin no`, and run `systemctl restart ssh`. **Before closing the root session, check in a second terminal that `ssh deploy@<VPS IP>` works.**

## 3. Install Docker and Node.js

As `deploy`:

```bash
# Docker Engine + Compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker deploy && newgrp docker

# Node 22 (builds the front-ends and runs migrations)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs
node -v   # v22.x
```

## 4. Get the code

```bash
sudo mkdir -p /srv/bodamanager && sudo chown deploy:deploy /srv/bodamanager
cd /srv/bodamanager
git clone https://github.com/Wayneurlt/BODABODA-FLEET-RIDER-MANAGEMENT.git app
cd app
git checkout main
```

The repository is public, so cloning needs no credentials. If you make it private later, add a GitHub *deploy key* for the server.

## 5. Settings and secrets

```bash
cd /srv/bodamanager/app/deploy/contabo
cp env.example .env
chmod 600 .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # run twice
nano .env
```

Fill in **every** value:
- the three domains and your e-mail,
- `DATABASE_URL` / `DIRECT_URL` from step 1 (keep the single quotes),
- the two generated secrets for `JWT_ACCESS_SECRET` and `FILE_URL_SIGNING_SECRET`,
- `CORS_ORIGINS` with your real domains,
- a private `SEED_DEFAULT_PASSWORD` (if you will load demo data).

`.env` is ignored by git; never commit it.

## 6. Folder for uploaded files

Receipts, rider photos and documents are stored on the VPS disk:

```bash
sudo mkdir -p /srv/bodamanager/storage
sudo chown 10001:10001 /srv/bodamanager/storage   # the API runs as uid 10001
```

## 7. Install dependencies, migrate, build the apps

```bash
cd /srv/bodamanager/app
set -a; . deploy/contabo/.env; set +a      # load the settings into this shell

npm ci                                      # also builds shared packages + Prisma client
npm run db:deploy                           # create/upgrade tables in the Neon testing database
npm run build -w @endeshapay/owner
npm run build -w @endeshapay/rider
npm run build -w @endeshapay/admin
```

Each `build` writes static files to `apps/<app>/.output/public`, which Caddy serves.

**Optional: demo data** (two businesses, riders, payments) so testers have something to look at:

```bash
npm run db:seed     # uses SEED_ADMIN_EMAIL and SEED_DEFAULT_PASSWORD from .env
```

Skip it if testers will register their own business at `https://app.<domain>/register`.

## 8. Start everything

```bash
cd /srv/bodamanager/app/deploy/contabo
docker compose up -d --build
docker compose ps                    # api and caddy "running"; api turns "healthy" after ~30 s
docker compose logs -f caddy         # watch the HTTPS certificates being issued, Ctrl+C to leave
```

## 9. Check it works

1. Open `https://app.<domain>`, `https://rider.<domain>` and `https://admin.<domain>`: each shows its sign-in page with a padlock.
2. Sign in as an owner, upload a receipt photo on a payment, then run `docker compose restart api` and confirm the photo still opens (proves uploads persist).
3. On a phone, open the rider site, sign in, and use *Add to Home screen*.
4. `docker compose ps` shows the API as `healthy` (Docker checks its health endpoint every 30 s).

## 10. Send it to testers

Send each tester the link for their role and an account:
- **Owners**: `https://app.<domain>`; they can register at `/register`, or use a seeded owner.
- **Riders**: `https://rider.<domain>`; the owner creates the rider and gets a temporary password to pass on.
- **Admin** (you only): `https://admin.<domain>`.

**Forgot password does not send SMS or e-mail yet.** The reset code only appears in the API log. If a tester is stuck:

```bash
docker compose logs api | grep "Password reset token"
```

A rider can also ask their owner, who can reset the rider's password from the rider's page in the owner app. Owners and admins have no such fallback yet, so use the log.

## 11. Releasing an update

```bash
cd /srv/bodamanager/app
git pull
set -a; . deploy/contabo/.env; set +a
npm ci
npm run db:deploy
npm run build -w @endeshapay/owner && npm run build -w @endeshapay/rider && npm run build -w @endeshapay/admin
cd deploy/contabo && docker compose up -d --build
```

Caddy serves the new front-end files immediately; `index.html` and `sw.js` are never cached, so phones pick up the new version on their next visit.

## 12. Texts (SMS) and e-mails

Password reset codes, a new rider's login and (if an owner turns it on) payment reminders. Each
channel is off until its key is in `.env`; nothing else depends on them.

**SMS with SMS Leopard** (recommended):
1. At app.smsleopard.com → API keys, create a **live** key (sandbox keys send nothing). Copy the key
   and the secret: the secret is shown only once.
2. Put them in `.env` as `SMSLEOPARD_API_KEY` and `SMSLEOPARD_API_SECRET`. Texts go out as
   `SMS_Leopard` until your own sender name is approved; then set `SMSLEOPARD_SENDER_ID`.
3. Top up credit in the SMS Leopard dashboard.

**Or SMS with textbee** (sends from an Android phone you own; no sender-ID paperwork):
1. Use a spare Android phone with its **own Safaricom SIM** and an SMS bundle. Keep it charged,
   on Wi-Fi or data, somewhere safe. If it is off, texts wait and reset codes arrive late.
2. Sign up at textbee.dev, install the textbee app on the phone and link it (the dashboard shows a QR code).
3. In the dashboard: create an API key, and copy the phone's id from **Devices**.
4. Put them in `.env` as `TEXTBEE_API_KEY` and `TEXTBEE_DEVICE_ID`.

Keep it to account messages. Bulk marketing from a personal line can get the SIM blocked.

**E-mail with Resend:**
1. Sign up at resend.com, add your domain under **Domains** and create the DNS records it lists
   at your DNS provider. Wait until Resend shows the domain as verified.
2. Create an API key (sending access is enough) and put it in `.env` as `RESEND_API_KEY`.
3. Set `MAIL_FROM` to an address on that domain, e.g. `EndeshaPay <no-reply@your-domain>`.

Then restart the API (`docker compose up -d api`), open the admin console → **Texts & emails**,
check both show **On**, and send yourself a test of each. Failures are listed on the same page.

## 13. Backups and monitoring

- **Database:** Neon keeps point-in-time history (check the retention for your plan in the Neon console).
- **Uploads:** back up `/srv/bodamanager/storage` daily, for example with Contabo's *Snapshots* or a nightly `rsync`/`restic` to another machine. Without this, a lost VPS means lost receipts.
- **Logs:** `docker compose logs --tail 200 api`.
- **Uptime:** a free monitor (UptimeRobot, Better Stack) pointed at `https://app.<domain>` e-mails you if the site goes down.

## Things not to change without thinking

- **One API container only.** Background jobs (daily obligations, subscription expiry, reminders) run inside the API. Scaling to two would run them twice; if you ever scale, set `JOBS_ENABLED=false` on the extra containers.
- **Don't publish port 4000.** The API is reached only through Caddy; the firewall allows just 22, 80 and 443.
- **Putting Cloudflare (or another proxy) in front of Caddy** adds a second hop: the API trusts exactly one proxy, so its sign-in rate limit would see Cloudflare's addresses instead of real users'. Keep DNS-only (grey cloud) unless the API's `trust proxy` setting is updated first.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Caddy can't get a certificate | DNS A records not pointing at the VPS yet, or ports 80/443 blocked: `ufw status`. |
| API keeps restarting | `docker compose logs api`: usually a missing/invalid value in `.env` (it says which). |
| "Invalid environment configuration" | Same: fix the named variable in `.env`, then `docker compose up -d`. |
| `npm run db:deploy` hangs | `DIRECT_URL` is missing or still has `-pooler` in the host. |
| Uploads fail with permission errors | Re-run `sudo chown 10001:10001 /srv/bodamanager/storage`. |
| Build killed / out of memory | Check the swap file exists: `swapon --show`. |
