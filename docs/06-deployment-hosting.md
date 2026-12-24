# 06 Deployment and hosting

This takes you from a laptop to a live site on your own domain. Domain and HTTPS details are in [07](07-domain-dns-ssl.md).

> **Status of these files:** `deploy/Dockerfile`, `docker-compose.yml`, `Caddyfile` and `deploy.sh` were written but **could not be run in the build environment (no Docker)**. Do the first deployment on a staging server or a cheap test VM, fix anything that differs, then repeat for production.

## What runs where

One small Linux server runs three containers (or two, if you use a managed PostgreSQL):

| Container | What | Port |
|---|---|---|
| `app` | Node: API + website + public photos. Uploads in a Docker volume | 4000 (internal only) |
| `db` | PostgreSQL 16. Remove it and set `DATABASE_URL` if you use a managed database | 5432 (internal only) |
| `caddy` | Takes ports 80 and 443, gets and renews HTTPS certificates automatically, passes traffic to `app` | 80, 443 |

Volumes (they survive redeploys): `ocean9-pgdata` (the database), `ocean9-uploads` (photos and private documents), `caddy-data` (certificates).

## Hosting options

The PDFs don't name a host. Choose one that has a data centre in India for speed.

| Option | Good for | Cost level | Note |
|---|---|---|---|
| **A VPS in Mumbai or Bangalore** (DigitalOcean Bangalore, AWS Lightsail Mumbai, Hetzner is EU only, E2E Networks, Linode) | **Recommended start.** Matches this build exactly. One server, simple, cheap | Low | You manage the server (updates, backups) |
| AWS EC2 / Azure / GCP VM in India | Same as above with larger ecosystem | Low to medium | Same steps |
| A PaaS (Render, Railway, Fly.io) | Less server work | Low to medium | Use its managed PostgreSQL. Uploads need object storage or a persistent disk. Check the region. Not covered by these files |
| Managed Kubernetes | Many servers, high traffic | High | Overkill now. Needs object storage first |

**Minimum server:** 2 vCPU, 2 GB RAM, 40 GB disk, Ubuntu 22.04 or 24.04. Disk fills with photos and documents, so plan storage and backups (see [08](08-operations-runbook.md)).

The database is PostgreSQL, so the API can run as several containers once uploads move to object storage. Until then, **run one `app` container**, because uploads sit on a local volume.

## First deployment, step by step

1. **Create the server** (Ubuntu). Note its public IP. In the provider's firewall allow inbound **22, 80, 443** only.
2. **Point your domain at it** (A record to the IP). See [07](07-domain-dns-ssl.md). Do this first so HTTPS can be issued.
3. **Secure the server**: create a non-root user, enable SSH keys, disable password login, `sudo ufw allow 22,80,443/tcp && sudo ufw enable`, `sudo apt update && sudo apt upgrade`, enable `unattended-upgrades`.
4. **Install Docker**: follow https://docs.docker.com/engine/install/ubuntu/ (includes the Compose plugin). Add your user to the `docker` group.
5. **Get the code onto the server**: `git clone <your-repo-url> && cd <repo>/RealEstateProject/ocean9-platform`
6. **Create the settings file**:
   ```bash
   cp deploy/.env.production.example deploy/.env.production
   nano deploy/.env.production
   ```
   Fill: `DOMAIN`, `ACME_EMAIL`, `CORS_ORIGIN=https://<your domain>`, `JWT_SECRET` (`openssl rand -hex 48`), the SMS provider values, and keep `OTP_DEV_MODE=false`. The app will refuse to start otherwise.
7. **Build and start**:
   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
   ```
8. **Create the data and first admin** (no demo data):
   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production exec app \
     node dist/db/bootstrap.js admin@yourdomain.in "A-long-strong-password" "Your Name"
   ```
   This loads cities, localities, workflow steps and document checklists, and creates the admin. The database schema itself is created automatically when the app starts.
9. **Check it**: open `https://<your domain>/api/health` (should say `ok`), then the home page, then `/staff` and sign in. In **Console > Admin** create the real staff accounts. Remove nothing else: there is no demo data in production.
10. **Set up backups and monitoring** before you tell anyone: [08](08-operations-runbook.md).

## Updating the live site

```bash
cd <repo>/RealEstateProject/ocean9-platform
./deploy/deploy.sh
```

It takes a database backup, pulls the latest code, rebuilds, restarts, and waits for the health check. New migrations run automatically on start. Expect a few seconds of downtime during the restart.

**Rollback:** `git checkout <previous-commit-or-tag>` then `./deploy/deploy.sh`. A migration that already ran is not undone. For a bad migration, restore the pre-deploy backup (see runbook). Tag each release (`git tag v0.1.0`) so you know what to go back to.

## Environment variables

Defined and explained in `backend/.env.example`. Production ones are in `deploy/.env.production.example`.

| Variable | Meaning | Production value |
|---|---|---|
| `NODE_ENV` | Mode | `production` (set by compose) |
| `JWT_SECRET` | Signs login tokens | Long random. App refuses weak values |
| `JWT_EXPIRES_IN` | Login lifetime | `7d` |
| `CORS_ORIGIN` | Allowed browser origin(s) | `https://yourdomain` |
| `OTP_DEV_MODE` | Show OTP on screen | **`false`** |
| `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`, `SMS_TEMPLATE_ID` | SMS gateway. The built adapter targets the MSG91 Flow API | Your values |
| `TOKEN_RETENTION_PERCENT` | % of a declined token the company keeps | Your policy (default 5) |
| `DEFAULT_CITY` | City given to new sign-ups | `Mysore` |
| `POSTGRES_PASSWORD` | Password of the bundled `db` container (compose builds `DATABASE_URL` from it) | `openssl rand -hex 24` |
| `DATABASE_URL`, `DATABASE_SSL`, `DB_POOL_MAX` | PostgreSQL connection. Only set these yourself with a managed database (`DATABASE_SSL=true`) | Set by compose for the bundled `db` |
| `UPLOAD_DIR` | Where uploads live | Set by compose to the volume |

**SMS note:** in India, SMS needs a registered sender ID and an approved message template (DLT registration) with your provider. Start that early. It can take days. `services/sms.ts` was written against the MSG91 Flow API shape but **has not been tested against a live account**. Verify with a test number before launch.

## Running without Docker (alternative)

On any server with Node 20+ and a reachable PostgreSQL 14+ (for example AWS RDS):

```bash
npm ci && npm run build
NODE_ENV=production DATABASE_URL=postgres://user:pass@host:5432/ocean9 DATABASE_SSL=true JWT_SECRET=... OTP_DEV_MODE=false CORS_ORIGIN=https://yourdomain npm start
```

The server applies pending migrations on start. Keep it alive with `systemd` or `pm2`, and put Caddy or nginx in front for HTTPS. Create the admin with `npm run bootstrap:prod -w backend -- admin@you.in "password" "Name"`.

## CI

`.github/workflows/ci.yml` runs typecheck, tests (against a PostgreSQL service container) and build on every push and pull request. Move the `.github` folder to the repository root if your repository root is above `ocean9-platform` (GitHub only reads workflows from the repository root). Add automatic deploy later by adding an SSH step that runs `deploy.sh`.

## Scaling path (when you need it)

1. Move uploads to S3-compatible storage with a CDN (private bucket and signed URLs for documents).
2. Move the database to managed PostgreSQL ([02](02-data-model.md)).
3. Move the rate limiter to Redis.
4. Then run several `app` containers behind the proxy.
