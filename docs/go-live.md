# Go-live checklist

Work through this list before Hospital PAMS is used for real at a hospital. Tick each box when it is done. Each
section has an owner and a line to sign. The technical steps are in [deploy.md](deploy.md): see its *First install*,
*Restore test* and *Security checklist before going live* sections.

Hospital: ______________________  Planned go-live date: ____________

---

## A. Decisions and checks

Owner: Director, with the biomedical lead

- [ ] **Law 182 figures** checked against the official Gazette: delay penalty steps and caps, legal minimum days per
  method, bid bond (1.5 %) and performance bond (5 %). They are in *Setup › Approval rules & settings*. The app's
  figures come from unofficial copies.
- [ ] **Imaging QC and patient dose** reviewed by a medical physicist: the example limits in *Safety & compliance ›
  Imaging QC* and the example reference levels (DRLs) in *Safety & compliance › Patient dose*. Replace every
  "Example" row with national or local figures.
- [ ] **Water limits**: the ISO 23500 edition for dialysis water agreed, and the sterilizer feed water limits set
  (*Buildings & 3D › Water quality*).
- [ ] **Room standards** confirmed by the biomedical and engineering teams (*Buildings & 3D › Room standards*; the
  figures are drafts). Agreed reference figures returned in `docs/reference-figures-review.xlsx`.
- [ ] **Roles** agreed: who has which role and which hospitals. Only Administrator, Director, Procurement and Finance
  see supplier prices. Check this list with the director.

Signed by: ______________________  Date: ____________

## B. Server and accounts

Owner: IT

- [ ] **Server** in Egypt or on the hospital's own premises (data stays in Egypt).
- [ ] **Domain and HTTPS** working (needed for phone cameras and sign-in). `APP_URL` set to the https address.
- [ ] **`APP_SECRET`** set (long and random) and kept safe.
- [ ] **Database password** long and random; the database port not open to the internet.
- [ ] **Mail server** set (`SMTP_URL`, `MAIL_FROM`), email switched on, and a test email received.
- [ ] Optional: **Microsoft or Google sign-in** set up and tried with a real account.
- [ ] Optional: **Anthropic API key** for the assistant, then switched on in Settings.
- [ ] **Off-site backup** set (`BACKUP_REMOTE_*`), and **one restore tested** on another machine (*Restore test* in
  deploy.md).
- [ ] **Data protection (Law 151 of 2020, PDPL)**: a named data-protection contact, and the hospital's duties (records,
  consent, keeping data in Egypt) checked. Check with your legal adviser.
- [ ] First administrator made with the `SETUP_CODE`; *Show demo accounts on the sign-in page* is off.

Signed by: ______________________  Date: ____________

## C. Real data

Owner: Biomedical lead (equipment), Administrator (users), Procurement and Finance (their parts)

- [ ] **Equipment register** imported (*Equipment › Import assets*), and *Reports › Data quality* shows no high
  problems.
- [ ] **Users** added with role, hospital and phone (*Setup › Users*, or *Setup › Data imports › Users*).
- [ ] **Suppliers** (*Setup › Data imports › Suppliers*).
- [ ] **Service contracts**, with the devices they cover (*Setup › Data imports › Service contracts*).
- [ ] **PPM schedules** (*Setup › Data imports › PPM schedules*) and device type checklists.
- [ ] **Spare parts** with minimum levels (*Setup › Data imports › Spare parts*).
- [ ] **Public holidays** for this year (*Setup › Public holidays*).
- [ ] **Budgets** for this year (*Pay › Budgets*).
- [ ] **Exchange rates**, current (*Pay › Exchange rates*).
- [ ] Optional: **drawings** (CAD import, `tools/cad/README.md`), the **national equipment guideline**
  (`/boq/standards/guideline`), **imaging volumes** (*Equipment › Import exam counts*).
- [ ] QR labels printed and stuck on devices (*Equipment › Asset labels*).

Signed by: ______________________  Date: ____________

## D. Pilot

Owner: Biomedical lead

- [ ] **One department** uses PAMS for 2 to 4 weeks: faults, jobs, PPM, rounds.
- [ ] **One purchase end to end**: request or BOQ, tender, offers, award, PO, receiving, acceptance, invoice, payment.
- [ ] **Feedback** collected from each role; problems fixed or listed with a date.

Signed by: ______________________  Date: ____________

## E. Launch day

Owner: Administrator

- [ ] **Training by role** done, with the quick guides in [guides/](guides/README.md).
- [ ] **No demo data** on the real server (no `@demo.hpams` accounts, no demo hospitals).
- [ ] **Alerts**: administrators get backup alerts; named people check *Setup › System errors*. Each person's
  notification choices set (*Setup › Notifications and escalation*).
- [ ] **Support contact** known to all staff (name, phone, email): ______________________

Signed by: ______________________  Date: ____________

## F. First month

Owner: Administrator, with the biomedical lead

- [ ] **Every week**: *Reports › Data quality* checked and fixed.
- [ ] **Every week**: *Setup › System errors* and *Setup › Backups* checked.
- [ ] **Every month**: a backup restore tested (*Restore test* in deploy.md).
- [ ] **Alerts reviewed**: too many or too few? Change waiting times and defaults in *Setup › Notifications and
  escalation*.
- [ ] End of month: review with the director.

Signed by: ______________________  Date: ____________
