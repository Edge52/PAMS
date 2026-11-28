# Quick guide: Administrator

**What you do in PAMS:** you add users and roles, set approval rules and settings, load data, and look after
backups, errors and the audit log. You can do everything in the app.

**Where to start:** the *Dashboard*, then the *Setup* hub.

## Common jobs

**1. Add a user**
1. Open *Setup › Users* and press **Add user**.
2. Enter name, email, role, job title, phone and a temporary password. Choose their hospitals.
3. Press **Add user**. Many users? Use *Setup › Data imports › Users*.
4. When someone leaves, tick them in the list and press **Switch off selected**.

**2. Set approval rules and settings**
1. Open *Setup › Approval rules & settings*.
2. Set who approves what, the thresholds, delay penalties, tender timetable days and sign-in rules.
3. Press **Save settings**. Keep *Show demo accounts on the sign-in page* off.

**3. Load data from Excel**
1. Open *Setup › Data imports* and choose what to load (suppliers, contracts, users, PPM schedules, spare parts).
2. Press **Download template (.xlsx)**, fill it, upload it and press **Check**.
3. Read the report of every row. Press **Import** (for example *Import 12 suppliers*) to load the valid rows. Equipment is loaded at *Equipment › Import assets*.

**4. Add public holidays**
1. Open *Setup › Public holidays*. Enter each date and press **Save holiday**, or **Import** the template.
2. Add the Islamic holidays when the dates are announced.

**5. Back up and check**
1. Open *Setup › Backups*. Press **Back up now**.
2. Press **Check it opens** on a backup file. Keep a copy off the server.
3. To restore, follow *Restore* in [deploy.md](../deploy.md).

**6. Notifications and escalation**
1. Open *Setup › Notifications and escalation*. Set defaults per role, waiting times and deputies.
2. Press **Save escalation settings**.

**7. Watch the system**
1. *Setup › System errors*: errors the app recorded. Check weekly.
2. *Setup › Audit log*: who changed what, and when.
3. *Setup › API tokens*: keys for other systems. **Revoke** keys no longer used.

## Tips

- You get an alert when a backup fails or no good backup is two days old.
- Limit each user to the hospitals they work in. Give one account per person.
- Turn on the assistant in Settings only after the Anthropic key is on the server.
- Work through [go-live.md](../go-live.md) before going live.
- Press **?** for help.

**Who to ask:** IT (server, mail, domain); the project lead for PAMS changes.
