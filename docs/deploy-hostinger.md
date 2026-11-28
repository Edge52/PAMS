# Putting PAMS on a Hostinger VPS

PAMS needs a **VPS** (virtual private server). Hostinger's Web and Cloud hosting plans can't run it: they have no
PostgreSQL, and they stop a Node.js app after a quiet period, which would stop the hourly alerts and the nightly backup.
On a VPS, PAMS runs exactly as rehearsed in [deploy.md](deploy.md) › *First install*: the app, PostgreSQL 16, Caddy
(HTTPS) and the nightly backup, all in Docker.

Before you buy: Hostinger has no data centre in Egypt. Egypt's Personal Data Protection Law (151/2020) asks for a
licence to keep personal data abroad. PAMS mainly holds equipment and staff records, but check with the hospital's
legal adviser first.

## 1. Buy and set up the VPS (Hostinger dashboard)

1. Choose a **KVM VPS** plan with at least 2 vCPU and 4 GB RAM (KVM 2 or higher is plenty for one hospital).
2. **Location:** Germany (Frankfurt) is the closest to Egypt.
3. **Operating system:** the *Ubuntu with Docker* template (Docker comes installed). Plain Ubuntu 24.04 also works;
   then install Docker with `curl -fsSL https://get.docker.com | sh`.
4. Set a strong root password, and add your SSH key if you have one.
5. **Firewall** (VPS › Security › Firewall): allow ports 22 (SSH), 80 and 443 only.
6. Note the server's **IP address**.

## 2. Point a domain at it

In your domain's DNS (Hostinger › Domains › DNS, or wherever the domain is), add an **A record**:
`pams.your-hospital.eg` → the VPS IP address. Wait until `ping pams.your-hospital.eg` answers with that IP (minutes to
a few hours). Caddy gets the HTTPS certificate by itself once the name points at the server.

## 3. Get the app onto the server

Open the browser terminal (VPS › Terminal) or SSH in: `ssh root@<IP>`.

```bash
adduser pams && usermod -aG docker pams && su - pams     # run the app as a normal user, not root
git clone https://github.com/Edge52/PAMS.git hospital-pams && cd hospital-pams
```

The repository is private, so GitHub asks for a sign-in. Use a **fine-grained personal access token** with read-only
access to this one repository (GitHub › Settings › Developer settings), not your password. For updates later,
`git pull` asks again; or add a read-only deploy key instead.

## 4. Install

Follow [deploy.md](deploy.md) › **First install**, steps 1 to 5, with `DOMAIN=pams.your-hospital.eg`:

1. `cp .env.example .env`, make the secrets with `openssl`, fill in `.env`, `chmod 600 .env`,
   `mkdir -p backups && sudo chown 1000:1000 backups`.
2. `docker compose up -d --build` (first build: a few minutes), then `curl -s https://<DOMAIN>/api/health`.
3. `docker compose exec app npm run setup:server -- --hospital="LPH=La Plaza Hospital" --admin-name="…" --admin-email=…`
   — write down the temporary password it prints.
4. Open `https://<DOMAIN>`, sign in, set your own password, turn on two-step sign-in for administrators.
5. Run the first backup.

Keep a copy of `.env` (above all `APP_SECRET`) somewhere safe off the server. Without it, saved sign-in secrets can't
be read after a restore.

## 5. Backups on Hostinger

- The nightly backup writes to `~/hospital-pams/backups` on the VPS. Set the **off-site copy** too
  ([deploy.md](deploy.md) › *Off-site backup*) so a copy leaves the server every night.
- Hostinger's own weekly VPS backup and snapshots are a useful extra, not a replacement: they restore the whole server
  to a past week.
- Take a **snapshot** (VPS › Snapshots) before each update.
- Do the [deploy.md](deploy.md) › **Restore test** once before go-live, and then every month (go-live checklist F).

## 6. Updating

```bash
cd ~/hospital-pams && git pull && docker compose up -d --build
```

The app backs up the database and applies new database changes on start. Check **Administration › Backups** and
`/api/health` afterwards.

## 7. Email

Set `SMTP_URL` and `MAIL_FROM` in `.env` for notifications, the daily digest and password resets. A Hostinger email
mailbox works (SMTP host `smtp.hostinger.com`, port 465). Note that Hostinger keeps mailboxes in France and Germany.
Then run `docker compose up -d` again.

## Not rehearsed

The Docker build and the containers were not rehearsed in our workspace, which can't download Docker images. Everything
else in *First install* was. On the VPS, `docker compose ps` should show every service `healthy` or `running`. If the
build fails, `docker compose logs app` shows why.
