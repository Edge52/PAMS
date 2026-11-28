# Running Hospital PAMS

Two ways, same app:

| | On a laptop | On a server (cloud or in the hospital) |
|---|---|---|
| For | trying it, a single user, working offline | the hospital team, several users at once |
| Database | embedded (a folder on the laptop) | PostgreSQL |
| Start | double-click a launcher, or `npm run demo` / `npm run local` | `docker compose up -d` |
| Address | http://localhost:3000 | https://your-domain |
| Backups | `npm run backup` (app stopped) | automatic, daily |

## Laptop

Needs Node.js 22+ ([nodejs.org](https://nodejs.org)).

- **Start demo.command** (or `npm run demo`) — the demo hospital, La Plaza in 3D, tenders, assets and one demo account
  per role (password `demo1234`, listed on the sign-in page). Data in `.pglite`. Delete that folder to start the demo over.
  The demo always uses its own embedded database, even if a `.env` names a real one.
- **Start Hospital PAMS.command** (or `npm run local`) — your own data, starting from the device catalogue, BOQ
  standards and default approval rules. The first visit asks you to create the administrator. Data in `.pglite-data`:
  this folder *is* your database — back it up (`npm run backup` while the app is stopped).

Only that laptop can open the app. To let colleagues on the same network use it, start it with `LAN=1 npm run local`
(then anyone on the network can reach the sign-in page, so use real passwords).

On a Mac, the first double-click may be blocked as "from an unidentified developer": right-click the file, choose
Open, then Open again. After that a double-click works.

The first start installs packages and builds the app (a few minutes); later starts take seconds and only rebuild
after an update. Keep the window open while you use the app; close it or press Ctrl+C to stop.

## Server (recommended for real use)

Any Linux server with Docker (a cloud VM with 2 vCPU / 4 GB RAM is plenty for one hospital), a domain name pointing
at it, and ports 80 and 443 open.

On Hostinger, start with [deploy-hostinger.md](deploy-hostinger.md). Follow **First install** below. In short: fill in `.env`, `docker compose up -d --build`, then
`docker compose exec app npm run setup:server` to add the hospitals and the first administrator. (Opening
`https://<DOMAIN>/setup` with the `SETUP_CODE` still works too, as long as no administrator exists.) Add the other users under
**Administration › Users** and check **Administration › Approval rules & settings**.

### First install

1. **Settings.** On the server:
   ```bash
   git clone <this repository> hospital-pams && cd hospital-pams     # or copy the folder
   cp .env.example .env
   openssl rand -hex 24          # use for POSTGRES_PASSWORD (letters and digits only)
   openssl rand -hex 8           # use for SETUP_CODE
   openssl rand -base64 48       # use for APP_SECRET; keep a copy with the backups, never change it
   ```
   In `.env` set (remove the `#`): `DOMAIN`, `POSTGRES_PASSWORD`, `SETUP_CODE`, `APP_SECRET`,
   `APP_URL=https://<DOMAIN>`; optionally `SMTP_URL` and `MAIL_FROM`. `docker compose` refuses to start without the first
   four. Then `chmod 600 .env` and `mkdir -p backups && sudo chown 1000:1000 backups`.
2. **Start.** `docker compose up -d --build`. The first build takes a few minutes. The app applies the migrations and
   the reference data on start. Check: `docker compose ps` (all `healthy` / `running`) and
   `curl -s https://<DOMAIN>/api/health` → `{"ok":true,"db":"ok",…}`.
3. **Set up.** One command adds the hospitals and the first administrator:
   ```bash
   docker compose exec app npm run setup:server -- \
     --hospital="LPH=La Plaza Hospital" --admin-name="Full Name" --admin-email=it@your-hospital.eg
   ```
   - It first checks the settings and stops on anything copied from `.env.example` or from the demo (a short or
     example `APP_SECRET`, the example database password, `SETUP_CODE` or `APP_URL`, `DEMO_MODE=1`).
   - It applies the migrations and loads **reference data only**: device catalogue, department types, BOQ standard
     sets and rules, quick-start rules, default approval rules, starting exchange rates and the equipment library
     (room standards, failure codes and reference figures are built into the app). It never loads demo hospitals,
     users, assets, tenders or history.
   - `--hospital="CODE=Name"` (repeat for each hospital). A hospital whose code or name matches a drawing in
     `seed-data/cad/` (La Plaza: `LPH`) gets its floors, rooms and departments, with no equipment. Each new hospital gets
     the example imaging QC templates and example DRLs, marked as examples: adapt or replace them before use.
   - It prints the administrator's **temporary password once**. Sign in with it; the app then asks for a new password
     before anything else. (The same now applies to a new user's first password and to an administrator's reset.)
   - Without the flags it asks the questions. Running it again changes nothing and says "Nothing to change".
   - If the database has demo accounts (`…@demo.hpams`), it stops. Start from an empty database instead. Only if you
     must keep that database: add `--force-remove-demo` and type `REMOVE DEMO ACCOUNTS` when asked (accounts that
     history points at are switched off with no password). Other demo records stay, so an empty database is better.
4. **Check.** Open `https://<DOMAIN>`, sign in, choose your password. The sign-in page lists no demo accounts (they
   are shown only when `npm run demo` sets `DEMO_MODE=1`). Then set *Administration › Settings › Sign-in* to require
   two-step sign-in for administrators.
5. **First backup.** `docker compose exec backup sh -c 'RUN_ONCE=1 sh /nightly-backup.sh'`, then `ls -l backups/`:
   a `hpams-….dump` and an `uploads-….tar.gz`. Do the **Restore test** below once on a spare machine.

Without Docker the same command runs as `npm run setup:server -- …` with `DATABASE_URL`, `APP_SECRET`, `APP_URL` and
`NODE_ENV=production` in `.env`. For a single laptop with the built-in database add `--embedded`.

What runs: the app, PostgreSQL 16, Caddy (gets and renews the HTTPS certificate), and a backup job
(`scripts/nightly-backup.sh`) that writes a database dump and an archive of uploaded files to `./backups` every 24
hours, keeping 14 days. Each dump is checked with `pg_restore --list` before it counts; old backups are removed only
after a good run, so a failing job never empties the folder. The result of the last run is in `backups/.nightly-status`;
**Administration › Backups** shows it, and administrators get a notification (and an email, when email is set up) when
the nightly backup fails or the newest good database backup is more than two days old. Copy `./backups` off the
server regularly (another machine, or object storage) — a backup on the same disk doesn't survive losing that disk.
The nightly job can do that for you: see **Off-site backup** below.

**Administration › Backups** lists the same folder (the app sees it as `/data/backups`): the age of the last database
backup, a restore check that each file opens, downloads, and **Back up now**, which runs `pg_dump`. The image includes
the PostgreSQL client with the same major version as the database (16), so its dumps restore with the database
container's `pg_restore`; for a PostgreSQL 17 server (Supabase) set `PG_CLIENT_MAJOR=17` in `.env` before building. The app runs as user 1000, so let it
write there once: `mkdir -p backups && sudo chown 1000:1000 backups`. Without Docker, install the PostgreSQL client tools
(`pg_dump` at least as new as the server) or point `PG_DUMP_PATH` at one; the connection comes from `DATABASE_URL` and
`DATABASE_SSL`, and the password is never put on the command line. Files made from the page are named like the
nightly ones (`hpams-YYYYMMDD-HHMM.dump`, UTC time) with the uploads as a `.zip`. Backup files are readable by
their owner only (0600); the nightly job hands its files to the app's user (`APP_UID`, default 1000).

**Updates.** On every start the app applies new database migrations. Before it does, it writes a copy of the database
(`hpams-premigrate-….dump`) to the backup folder, and it takes a lock so two app containers starting together don't
migrate at the same time. If that copy fails, the app doesn't start and nothing is changed; fix the cause, or set
`MIGRATE_BACKUP=0` to go on without the copy. Every optional setting in `.env` (assistant key, Microsoft/Google
sign-in, database SSL and pool size, `ALERTS_DISABLED` on a second instance) is passed to the app container.

**Fonts.** The font files ship with the app (`src/app/fonts`) and are served by it, so neither the site nor the build
needs to reach Google.

Updating: `git pull` (or copy the new folder) and `docker compose up -d --build`. Database changes are applied on start.
Reference data (device catalogue, BOQ standards, department types) is only added on start, never overwritten, so your
edits to device life, PPM intervals, BOQ rules and the default standard set survive updates. To deliberately reload it
from `seed-data/`: `docker compose exec app npx tsx scripts/seed.ts --only=none --refresh-reference`.

### Off-site backup

After each good run the nightly job can copy the new dump and uploads archive to another place. Set these in `.env`
(all optional; empty `BACKUP_REMOTE_KIND` = off), then `docker compose up -d`:

| Setting | S3-compatible store | Another server (rsync) |
| --- | --- | --- |
| `BACKUP_REMOTE_KIND` | `s3` | `rsync` |
| `BACKUP_REMOTE_URL` | `https://<endpoint>/<bucket>[/<folder>]`, e.g. `https://s3.eu-central-1.amazonaws.com/pams-backups/dgh` | `user@host:/path` (over ssh) or a folder mounted into the backup container |
| `BACKUP_REMOTE_REGION` | the bucket's region (default `us-east-1`) | — |
| `BACKUP_REMOTE_ACCESS_KEY`, `BACKUP_REMOTE_SECRET_KEY` | a key that may only write to that bucket | — |
| `BACKUP_REMOTE_SSH_KEY` | — | path of a private key inside the container, e.g. `/ssh/id_ed25519` |

- S3 uploads are signed with AWS Signature V4 by `curl`, so AWS S3, Wasabi, Backblaze B2, Cloudflare R2 and MinIO
  all work (path-style URL: endpoint, then bucket). Give the key write access only, and set the bucket's own
  lifecycle rule to delete old copies (the job never deletes anything off site).
- rsync over ssh: make a key pair, put the public key in the target's `authorized_keys`, put the private key in
  `./backup-ssh/` (readable by root only) and add `- ./backup-ssh:/ssh:ro` to the backup service's volumes. The host
  key is remembered on the first copy (`backups/.remote-known-hosts`).
- `curl` or `rsync` is installed in the backup container the first time it's needed, so the container needs internet
  access once (to the Debian package mirror).
- The result goes to `backups/.remote-status`. **Administration › Backups** shows the last copy and where it went
  (never the keys); a failed copy notifies administrators, and the local backup is kept either way.

### Health check

`GET /api/health` answers without signing in: `{"ok":true,"db":"ok","version":"0.1.0","time":"…"}`, or status 503 with
`"db":"down"` when the database doesn't answer. Docker's health check (the image and `docker-compose.yml`) uses it; point
a load balancer or an uptime monitor at it too. It shows nothing else.

### Server errors

Errors the server meets (a page that fails, a form that can't be saved) are written to the database and listed under
**Administration › System errors** with the time, page, message and the digest code the user saw; the stack trace is
shown to administrators only. Entries are kept for 90 days. Nothing is sent outside the server.

### Restore

```bash
docker compose stop app
docker compose exec -T db pg_restore -U hpams -d hpams --clean --if-exists < backups/hpams-YYYYMMDD-HHMM.dump
docker compose run --rm -v "$PWD/backups:/b" --entrypoint sh app -c "cd /data/uploads && tar -xzf /b/uploads-YYYYMMDD-HHMM.tar.gz"
# or, for an uploads .zip made with Back up now:
# docker compose run --rm -v "$PWD/backups:/b" --entrypoint sh app -c "cd /data/uploads && unzip -o /b/uploads-YYYYMMDD-HHMM.zip"
docker compose start app
```

Test a restore on a spare machine once, before you rely on it.

### Restore test

Do this once on a spare machine (or a copy of the server) with a recent backup copied into its `backups/` folder:

```bash
# a fresh install, set up as in First install (steps 1–3); then put the real data back:
docker compose stop app
docker compose exec -T db psql -U hpams -d postgres -c "DROP DATABASE hpams WITH (FORCE)" -c "CREATE DATABASE hpams OWNER hpams"
docker compose exec -T db pg_restore -U hpams -d hpams --clean --if-exists < backups/hpams-YYYYMMDD-HHMM.dump
docker compose run --rm -v "$PWD/backups:/b" --entrypoint sh app -c "cd /data/uploads && tar -xzf /b/uploads-YYYYMMDD-HHMM.tar.gz"
docker compose start app
curl -s https://<DOMAIN>/api/health                   # {"ok":true,"db":"ok",…}
```

Then sign in with a real account, open a few assets and an attached file, and run
`docker compose exec app npm run setup:server -- …the same flags…`: it should say "Nothing to change". The restored
database keeps its own users and passwords (not the spare machine's administrator), and `APP_SECRET` must be the
server's own, or everyone with two-step sign-in has to set it up again.

### What was rehearsed (go-live, November 2026)

On the build machine Docker could not pull images (`postgres:16`, `node:22-bookworm-slim`, `caddy:2`), so the
containers themselves were not run. Rehearsed instead, end to end, with the same steps and commands the containers run:
`docker compose config` with a fresh `.env`; `next build` and the image's exact prune step; start with the image's
start command (`tsx scripts/migrate.ts && tsx scripts/seed.ts --only=none && next start`, `NODE_ENV=production`)
against an empty PostgreSQL 16; `npm run setup:server` (settings refused with a short `APP_SECRET`; two hospitals,
one from the La Plaza drawing; a second run said "Nothing to change"); `/api/health`; signing in with Playwright
(no demo accounts on the sign-in page, every page sent to *Choose a new password* until changed, then the new
password works); `scripts/nightly-backup.sh` with `RUN_ONCE=1` and `npm run backup`; dropping and recreating the
database and the uploads folder; `pg_restore` from the nightly dump and the uploads archive; restart; the same counts
(users, hospitals, rooms, device types, QC templates), the same administrator and the uploaded file back, and
signing in again. Still to do on the real server: the Docker build and pulls, Caddy's certificate, the backup
container's own schedule, and the restore commands above through `docker compose`.

### Without Docker

Node.js 22+ and PostgreSQL 15+: set `DATABASE_URL` in `.env`, then `npm ci && npm run build && npm run db:migrate &&
npm run db:seed -- --only=none && npm start`, behind a reverse proxy that provides HTTPS (nginx, Caddy, IIS). Set
`SETUP_CODE` (required: on a server with PostgreSQL and `NODE_ENV=production`, setup stays locked without it), and
`TRUST_PROXY=1` when the proxy sets X-Forwarded-For. Run it as a
service (systemd, PM2 or NSSM on Windows) and schedule `npm run backup`.

After the first sign-in, set *Admin › Settings › Sign-in* to require two-step sign-in at least for administrators.
Set `APP_SECRET` in `.env` first (32+ random characters, e.g. `openssl rand -base64 48`): the two-step secrets are then
stored encrypted. Keep a copy of it with the database backups and never change it; secrets saved before it was set
are encrypted the next time each person signs in with a code.
The app sends its own security headers (content policy, no framing, HSTS when `APP_URL` is https); don't add a
second `Content-Security-Policy` at the proxy.

### On Supabase (database and Microsoft / Google sign-in)

PAMS can use a Supabase project as its database, and Supabase Auth for "Sign in with Microsoft / Google". Supabase only
confirms who someone is: they get in only if an **active PAMS user with the same email** exists, and they get that
user's role, hospitals and departments. Password sign-in keeps working, so keep at least one administrator password.

**Database.** In Supabase › Connect, copy the *Session pooler* connection string (port 5432; it works over IPv4 and
keeps the long-lived connections PAMS uses). Then in `.env`:

```
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
DATABASE_SSL=require          # encrypted; checks the certificate (use no-verify only to test)
DATABASE_SSL_CA=/path/prod-ca-2021.crt   # optional: Supabase's CA from Database settings › SSL
DATABASE_POOL_MAX=10
```

Run `npm run db:migrate` once, then `npm run db:seed -- --only=none` and open `/setup` to create the first
administrator. Backups (`npm run backup`) need `pg_dump` 15+ on the server; Supabase also keeps its own daily backups.

**Sign-in.** In Supabase › Authentication › Providers, turn on *Azure* (Microsoft Entra ID) and/or *Google* with the
client ID and secret from your Entra app registration or Google Cloud project, using the callback URL Supabase shows.
Under Authentication › URL configuration add `https://<your PAMS address>/auth/callback` to the redirect URLs. Then:

```
APP_URL=https://pams.example.org
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon / publishable key>
SUPABASE_PROVIDERS=azure,google   # the buttons to show
```

Restart PAMS; the sign-in page shows the buttons. Add each person in Administration › Users with the email they use
at Microsoft or Google (the password can be anything long; they won't need it).

## Read-only access for BI tools (Power BI)

The database has read-only views for reporting tools, all named `bi_…` (`bi_assets`, `bi_work_orders`,
`bi_downtime`, `bi_ppm`, `bi_purchase_orders`, `bi_invoices`, `bi_offers`, `bi_budget_lines`, `bi_facilities`,
`bi_departments`). They come with the wave 40 migration; the SQL is in `docs/bi-views.sql`. They leave out
passwords, two-step secrets, e-mail addresses, phone numbers and notes; people appear by name only.

**Prices are in the views** (purchase costs, order, invoice and offer values; sealed two-envelope offers stay empty).
Anyone with the BI account sees prices and every hospital, so give it only to people who may see both.

Create a role that can only read the `bi_` views (run as the database owner, e.g. `docker compose exec db psql -U hpams hpams`):

```sql
CREATE ROLE pams_bi LOGIN PASSWORD 'a-long-random-password';
REVOKE ALL ON SCHEMA public FROM pams_bi;
GRANT CONNECT ON DATABASE hpams TO pams_bi;
GRANT USAGE ON SCHEMA public TO pams_bi;
DO $$ DECLARE v text; BEGIN
  FOR v IN SELECT viewname FROM pg_views WHERE schemaname = 'public' AND viewname LIKE 'bi\_%' LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO pams_bi', v);
  END LOOP;
END $$;
ALTER ROLE pams_bi SET default_transaction_read_only = on;
ALTER ROLE pams_bi SET statement_timeout = '60s';
```

Run the `DO` block again after an update that adds views. The role gets no rights on the tables themselves, so
`SELECT * FROM users` fails for it. Views run with their owner's rights, which is why the role needs nothing more.

Connect Power BI Desktop: **Get data › PostgreSQL database**, server `<host>:5432` (or the Supabase session pooler
address), database `hpams`, **Import** mode; sign in with *Database* credentials `pams_bi` and its password; tick the
`bi_` views. With Supabase or any server outside the hospital network, keep SSL on (Power BI needs the server's
certificate to be trusted on the PC). The Docker setup doesn't publish port 5432: open it only to the BI PCs (a
firewall rule or a VPN), never to the internet. For scheduled refresh in the Power BI service, install the
on-premises data gateway on a PC that can reach the database.

## Security checklist before going live

- HTTPS only (Caddy does this in the Docker setup). Set `APP_URL` to the https address.
- Don't load demo data (`--only=none`; the Docker image does this, and `npm run setup:server` refuses a database
  with demo accounts). Demo accounts are never added to a database that already has real users, and the sign-in page
  lists them only when `DEMO_MODE=1` (set by `npm run demo` alone).
- One account per person; switch accounts off when people leave (Administration › Users).
- Restrict facility access for users who work in one hospital only.
- Keep the server updated and backups copied off it.

## Going live at a hospital (La Plaza pilot)

1. **Server**: follow *First install* above on the cloud VM, with the hospital's domain (e.g. `pams.laplaza-hospital.eg`)
   pointing at it. `--hospital="LPH=La Plaza Hospital"` loads the building from its drawing at the same time.
2. **Building** (only for a hospital not given to `setup:server`): load the floors, rooms and departments from the CAD
   import, without demo equipment:
   ```bash
   docker compose exec app npx tsx scripts/load-buildings.ts
   ```
   (`npm run cad:load` without Docker.) It skips a hospital that already exists, so it is safe to run again.
3. **Email** from the hospital's domain: put the mailbox's SMTP address in `.env`, then `docker compose up -d`, and
   switch email on under **Administration › Approval rules & settings**. Typical settings:
   - Microsoft 365: `SMTP_URL=smtp://pams%40laplaza-hospital.eg:PASSWORD@smtp.office365.com:587`
   - Google Workspace: `SMTP_URL=smtps://pams%40laplaza-hospital.eg:APP-PASSWORD@smtp.gmail.com:465` (an app password)
   - The hospital's own mail server: ask IT for the host, port and a mailbox for the system.
   - `MAIL_FROM="Hospital PAMS <pams@laplaza-hospital.eg>"`. Write `@` in the user name as `%40`.
   - **SMS / WhatsApp (optional)**: set `NOTIFY_WEBHOOK_URL` (and `NOTIFY_WEBHOOK_TOKEN`) to a gateway or a small relay
     that takes an HTTP POST with JSON `{"to": "+2010…", "name": "…", "text": "PAMS: …", "kind": "fault_escalated",
     "link": "https://…"}` and the header `Authorization: Bearer <token>`. No vendor is built in: most SMS and WhatsApp
     Business providers accept a webhook like this, or IT can run a few lines of relay. Only safety notices (recalls,
     no backup left, incidents, fault reports nobody picked up) are sent, to people with a phone number on their
     account. A failed send is logged; the in-app notice stays.
4. **People**: add each user under **Administration › Users** with their role and hospital. The biomedical engineer
   who assigns jobs needs the *Biomedical engineer* role.
5. **Equipment**: register it with **Assets › Import** (Excel), **Bulk placement** or **Register asset**. Fill
   **Device catalogue › Makes and models** first (or let *Add the makes and models in the register* build it after an
   import), so makes and models are spelt one way; then set preferred models under **Fleet & standardisation**.
6. **Labels**: print QR labels from the register (select, then *Print labels*). Scanning one opens the device page with
   *Report a fault*.
7. Check the security list above, and that the nightly backups are copied off the server.
