# 08 Operations runbook

What to do after launch to keep the site safe and running. All commands run from `RealEstateProject/ocean9-platform` on the server.

```bash
# shortcut used below
C="docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production"
```

## Daily and weekly checks

| When | Check |
|---|---|
| Daily (automatic) | Backup job ran. Uptime monitor is green |
| Weekly | Disk usage (`df -h`, `docker system df`). Look at the audit log (Console > Admin) for odd activity. Check the oldest backup can be restored (see below) |
| Monthly | `sudo apt update && sudo apt upgrade`. Rebuild the image to pick up Node security fixes (`./deploy/deploy.sh`). Run `npm audit` in a dev copy |

## Backups

Two things must be backed up: the **database** and the **uploads** (photos and private documents).

### Database

With a **managed PostgreSQL** (recommended), turn on the provider's automated daily snapshots and point-in-time recovery, and test a restore. `backend/scripts/backup.mjs` (`pg_dump`, custom format, keeps the newest `BACKUP_KEEP` files, default 14) is an extra portable copy.

With the bundled `db` container:

```bash
# on the server
mkdir -p backups
$C exec -T db pg_dump -U ocean9 -Fc ocean9 > backups/ocean9-$(date +%Y%m%d-%H%M%S).dump
```

`./deploy/deploy.sh` takes this dump automatically before each deploy. **A backup on the same server is not enough.** Copy the dumps off the server, to another machine or to object storage.

Daily schedule (`crontab -e` on the server):

```cron
# 02:00 database backup, then copy to a remote location
0 2 * * * cd /home/deploy/<repo>/RealEstateProject/ocean9-platform && docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production exec -T db pg_dump -U ocean9 -Fc ocean9 > backups/ocean9-$(date +\%Y\%m\%d).dump 2>> /var/log/ocean9-backup.log
```

Then add an off-server copy, for example `rclone sync` of the backups folder to S3 or another provider, or a provider "snapshot" of the whole server. Choose one and write down which in `10-go-live-checklist.md`.

### Uploads

```bash
# archive the uploads volume
docker run --rm -v <project>_ocean9-uploads:/data -v "$PWD":/out alpine tar czf /out/uploads-$(date +%F).tgz -C /data .
```

Volume names are prefixed with the compose project name. Check with `docker volume ls`. Copy the archive off the server too. Documents are legal records: treat their loss as serious.

### Restore (practise this once before launch)

1. Stop the app: `$C stop app`
2. Restore into the database container (this replaces the data):
   ```bash
   $C up -d db
   $C exec -T db dropdb -U ocean9 --if-exists ocean9 && $C exec -T db createdb -U ocean9 ocean9
   $C exec -T db pg_restore -U ocean9 -d ocean9 --no-owner < backups/ocean9-YYYYMMDD-HHMMSS.dump
   ```
3. Start: `$C start app`, then check `/api/health` and open a property.
4. Test the restore on a staging copy first. **An untested backup is not a backup.**

## Monitoring

| Need | Suggestion |
|---|---|
| Is the site up? | An external uptime monitor on `https://<domain>/api/health`, alert by email or SMS. UptimeRobot, Better Stack and similar have free tiers |
| Errors in code | Add Sentry (or similar) to `backend/src/middleware/errorHandler.ts` and `frontend/src/main.tsx`. **Not built in.** Today errors only go to the container log |
| Server health | Provider dashboard alerts for CPU, memory and especially **disk** |
| Certificates | Caddy renews automatically. Monitor the HTTPS expiry date in the uptime tool as a safety net |

## Logs

The API writes one plain-text line per request: `<request id> <METHOD> <url> <status> <ms> <role#userid or anon>`. It does not log request bodies or passwords. In development mode the OTP is printed by the SMS adapter; that never happens in production.

```bash
$C logs --tail=200 app          # recent
$C logs -f app                  # follow
$C logs --since=1h app | grep '"status":5'   # server errors in the last hour
$C logs caddy                   # certificate and proxy problems
```

Docker keeps logs without a size limit by default. Limit them by adding to the `app` service in `docker-compose.yml`:

```yaml
    logging:
      driver: json-file
      options: { max-size: "10m", max-file: "5" }
```

## Incident response

| Symptom | First actions |
|---|---|
| Site down | `$C ps`, `$C logs --tail=100 app`. Try `$C restart app`. If it refuses to start, read the first error: a bad `.env.production` (weak `JWT_SECRET`, `OTP_DEV_MODE=true`) is the common cause |
| HTTPS error | `$C logs caddy`. Check the DNS A record still points to the server and ports 80 and 443 are open ([07](07-domain-dns-ssl.md)) |
| Disk full | `df -h`, `docker system df`. Prune old images: `docker image prune -a`. Delete old local backups. Grow the disk. Uploads are the usual cause |
| Bad deploy | Roll back: `git checkout <previous-tag> && ./deploy/deploy.sh`. If a migration broke data, restore the pre-deploy backup |
| OTP SMS not arriving | Check provider dashboard and DLT template status. Check `$C logs app` for "SMS provider error". Staff can still sign in with email and password |
| Suspected account misuse | Console > Admin: deactivate the user. Review the audit log and the property document access log. Change `JWT_SECRET` to sign everyone out (all users must log in again) |
| Suspected data leak | Take the site offline (`$C stop app`), keep logs, rotate secrets, and involve your lawyer. DPDP rules have notification duties. See [10](10-go-live-checklist.md) |

After any incident write down: what happened, the time, the cause, the fix, and what stops it happening again.

## Updating and rollback

```bash
./deploy/deploy.sh
```

Takes a backup, pulls, rebuilds, restarts, waits for health. See [06](06-deployment-hosting.md). Tag releases (`git tag v0.1.1 && git push --tags`) so rollback targets are clear. Deploy outside working hours: restarting causes a few seconds of downtime.

## Staff and customer support

- **Add or deactivate staff:** Console > Admin > Users (admin only). Deactivate people the same day they leave.
- **Reset a staff password:** the API supports it (`PATCH /api/console/admin/users/:id` with `{"password": "..."}`) but **the Admin screen has no button for it yet**, so call the API with an admin token or add the button ([09](09-change-guide.md)). Staff should change it after first sign in.
- **Customer cannot get an OTP:** check the phone number is 10 digits, check the SMS provider, and the rate limit (10 OTP requests per 15 minutes).
- **Customer asks for their data or deletion:** there is no self-service delete in this build. Handle it manually with your lawyer. Property records and the audit log are permanent by design, so decide what "delete" means in the Privacy text before launch ([10](10-go-live-checklist.md)).
- **Load many properties at once:** Console > Admin > Import (admin only). Download the template, fill it in a spreadsheet, save as CSV, press Preview, fix any rows marked Error, then Import. Nothing is saved while any row has an error, and sending the same file again skips rows already loaded (matched on `external_ref`). Add any missing cities or localities under Masters first. Details in [03](03-api.md).
- **Wrong data on a property:** CRM or management edits it in the console. The change is recorded in the audit log.

## Internal-use period before Phase 2

The MVP plan asks to run the platform with the team and a few trusted customers first. During this period:

1. Enter the real current properties through the real workflow. Do not skip steps.
2. Keep a list of every place staff go back to WhatsApp, Excel or phone calls. Each item is a gap to fix.
3. Review weekly: how long each workflow step takes (compare to the deadlines), which documents are always missing, which leads go cold.
4. Only then start Phase 2 items (tiers, subscriptions, broker and developer portals). Hooks already exist: see [09](09-change-guide.md).
