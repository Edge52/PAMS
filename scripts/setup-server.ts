/**
 * Clean start for a real server (go-live).
 *
 *   npm run setup:server -- --hospital="LPH=La Plaza Hospital" --admin-name="Hisham Ali" --admin-email=it@hospital.eg
 *   docker compose exec app npm run setup:server -- …same flags…
 *
 * 1. Checks the settings (DATABASE_URL, APP_SECRET, SETUP_CODE, APP_URL…) and refuses values copied from
 *    .env.example or that look like the demo.
 * 2. Applies the database migrations.
 * 3. Loads reference data only: device catalogue, department types, BOQ standard sets and rules, quick-start rules,
 *    default approval rules, starting exchange rates, the equipment library. Room standards, failure codes and the
 *    reference figures are built into the app. Each new hospital gets the example imaging QC templates and example
 *    DRLs, saved as examples to be replaced. Never demo hospitals, users, assets, tenders or history.
 * 4. Adds the hospitals (code=name; a hospital with a drawing in seed-data/cad/ gets its floors and rooms, no equipment).
 * 5. Creates the first administrator with a random temporary password, printed once. It must be changed at the
 *    first sign-in.
 *
 * Safe to run again: it adds only what is missing and says when nothing changed. It stops if the database has demo
 * accounts, unless --force-remove-demo is given (then it asks you to type a confirmation first).
 * Other flags: --embedded (allow the built-in database, for one laptop), --help.
 */
import { randomInt } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { and, eq, like, or, sql } from "drizzle-orm";
import type { DB } from "../src/db";
import { activityLog, appSettings, buildings, doseReferenceLevels, facilities, imagingQcTemplates, sessions, users } from "../src/db/schema";

type Env = Record<string, string | undefined>;
export type EnvCheck = { problems: string[]; warnings: string[] };

const DEMO_DOMAIN = "@demo.hpams";
export const CONFIRM_REMOVE_DEMO = "REMOVE DEMO ACCOUNTS";

/** Values from .env.example, the demo or a tutorial. */
export function looksLikePlaceholder(v: string): boolean {
  const s = v.trim().toLowerCase();
  if (["password", "secret", "postgres", "hpams", "demo", "demo1234", "test", "admin", "changeme"].includes(s)) return true;
  return /change-?me|your-|example|placeholder|choose-a|demo|xxxx|<.*>/.test(s);
}

/** Pure: what is wrong with the server's settings (problems stop the setup; warnings are printed). */
export function checkServerEnv(env: Env, opts: { embedded?: boolean } = {}): EnvCheck {
  const problems: string[] = [], warnings: string[] = [];
  const url = env.DATABASE_URL ?? "";
  if (!url) {
    if (!opts.embedded) problems.push("DATABASE_URL is not set. With Docker it is set for you; without Docker put it in .env.");
  } else if (url.startsWith("pglite:")) {
    if (!opts.embedded) problems.push("DATABASE_URL points at the built-in database (pglite:). A server needs PostgreSQL. For one laptop, add --embedded.");
  } else {
    let pw = "";
    try {
      const u = new URL(url);
      if (!/^postgres(ql)?:$/.test(u.protocol)) problems.push("DATABASE_URL must start with postgres:// or postgresql://.");
      pw = decodeURIComponent(u.password);
    } catch { problems.push("DATABASE_URL is not a valid address (postgres://user:password@host:5432/database)."); }
    if (!pw) warnings.push("DATABASE_URL has no password in it. Fine only if the database checks access another way.");
    else if (looksLikePlaceholder(pw)) problems.push("The database password (POSTGRES_PASSWORD) is still the example value. Choose a long random one.");
    else if (pw.length < 16) warnings.push("The database password is short. Use 16 or more random letters and digits.");
  }
  const secret = env.APP_SECRET ?? "";
  if (!secret) problems.push("APP_SECRET is not set. Make one with: openssl rand -base64 48");
  else if (secret.length < 32) problems.push(`APP_SECRET is ${secret.length} characters; it needs 32 or more (openssl rand -base64 48).`);
  else if (looksLikePlaceholder(secret) || new Set(secret).size < 10) problems.push("APP_SECRET looks like an example value. Make a random one: openssl rand -base64 48");
  if (env.SETUP_CODE && looksLikePlaceholder(env.SETUP_CODE)) problems.push("SETUP_CODE is still the example value. Choose your own (or any long random code).");
  const appUrl = env.APP_URL ?? "";
  if (!appUrl) warnings.push("APP_URL is not set: QR labels and emails need the site's address (https://…).");
  else if (looksLikePlaceholder(appUrl) || appUrl.includes("your-hospital")) problems.push("APP_URL is still the example address. Set it to this site's https address.");
  else if (appUrl.startsWith("http://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(appUrl)) warnings.push("APP_URL is not https. Use https for a real server.");
  if (env.DEMO_MODE === "1") problems.push("DEMO_MODE=1 is set. That is for the demo only; remove it.");
  if (env.SMTP_URL && looksLikePlaceholder(env.SMTP_URL)) problems.push("SMTP_URL is still the example value. Set the real mailbox or leave it empty.");
  if (env.NODE_ENV !== "production" && !opts.embedded) warnings.push("NODE_ENV is not production (the Docker image sets it).");
  return { problems, warnings };
}

export type Hospital = { code: string; name: string };

/** "LPH=La Plaza Hospital" or "La Plaza Hospital" (code from the initials). Pure. */
export function parseHospital(s: string): Hospital {
  const t = s.trim();
  const eq = t.indexOf("=");
  const name = (eq > 0 ? t.slice(eq + 1) : t).trim();
  const raw = eq > 0 ? t.slice(0, eq) : name.split(/\s+/).map((w) => w[0] ?? "").join("");
  const code = raw.toUpperCase().replace(/[^A-Z0-9_.-]/g, "").slice(0, 32);
  if (!name || name.length < 2) throw new Error(`Give the hospital's name (got "${s}").`);
  if (!/^[A-Z0-9][A-Z0-9_.-]*$/.test(code)) throw new Error(`Give the hospital a code of letters and digits: --hospital="CODE=${name}".`);
  return { code, name };
}

/** A random temporary password: 4 groups of 5 letters and digits (no look-alikes), about 100 bits. */
export function temporaryPassword(): string {
  const abc = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXY2346789";
  return Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => abc[randomInt(abc.length)]).join("")).join("-");
}

const COUNTED = ["department_types", "device_types", "standard_sets", "boq_rules", "device_companions", "approval_policies",
  "exchange_rates", "device_models", "facilities", "buildings", "floors", "rooms", "departments", "users", "imaging_qc_templates",
  "dose_reference_levels", "app_settings"] as const;

async function counts(d: DB): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of COUNTED) {
    const r = await d.execute<{ n: number }>(sql.raw(`select count(*)::int as n from "${t}"`));
    out[t] = Number(r.rows[0]?.n ?? 0);
  }
  return out;
}

/** Demo accounts that could still sign in. */
export async function demoAccounts(d: DB): Promise<{ id: number; email: string }[]> {
  return d.select({ id: users.id, email: users.email }).from(users)
    .where(and(like(users.email, `%${DEMO_DOMAIN}`), or(eq(users.active, true), sql`${users.passwordHash} is not null`)));
}

/** Removes demo accounts; one that history points at is switched off with no password instead. */
export async function removeDemoAccounts(d: DB): Promise<{ removed: number; switchedOff: number }> {
  let removed = 0, switchedOff = 0;
  for (const u of await demoAccounts(d)) {
    try {
      await d.transaction(async (tx) => {
        await tx.delete(sessions).where(eq(sessions.userId, u.id));
        await tx.delete(users).where(eq(users.id, u.id));
      });
      removed++;
    } catch {
      await d.delete(sessions).where(eq(sessions.userId, u.id));
      await d.update(users).set({ active: false, passwordHash: null, totpSecret: null, totpEnabledAt: null, backupCodeHashes: [], ssoSubject: null })
        .where(eq(users.id, u.id));
      switchedOff++;
    }
  }
  await d.delete(appSettings).where(eq(appSettings.key, "demoAccounts"));
  return { removed, switchedOff };
}

type CadFile = { name: string; facilityCode?: string; file: string };
function cadFiles(dir: string): CadFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => {
    const file = path.join(dir, f);
    // Only the head of the file is needed for the name and code.
    const head = readFileSync(file, "utf8").slice(0, 2000);
    const name = /"name"\s*:\s*"([^"]+)"/.exec(head)?.[1] ?? "";
    const facilityCode = /"facilityCode"\s*:\s*"([^"]+)"/.exec(head)?.[1];
    return { name, facilityCode, file };
  });
}

export type SetupOptions = {
  hospitals: Hospital[];
  admin: { name: string; email: string };
  forceRemoveDemo?: boolean;
  /** Asks a question and returns the typed answer (the confirmation for --force-remove-demo). */
  ask?: (question: string) => Promise<string>;
  log?: (s: string) => void;
  /** Folder of building drawings (default seed-data/cad); "" = none. */
  cadDir?: string;
  /** Keep the reference seed's own lines (default: hidden, the summary says what changed). */
  verbose?: boolean;
};
export type SetupResult = { changed: string[]; password: string | null };

/** The setup on an already migrated database. Exported for the tests. */
export async function setupServer(d: DB, o: SetupOptions): Promise<SetupResult> {
  const log = o.log ?? console.log;
  const email = o.admin.email.trim().toLowerCase(), adminName = o.admin.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Give the administrator's email address (--admin-email).");
  if (adminName.length < 2) throw new Error("Give the administrator's name (--admin-name).");
  if (email.endsWith(DEMO_DOMAIN)) throw new Error(`${DEMO_DOMAIN} addresses are for the demo. Use a real email address.`);
  if (!o.hospitals.length) throw new Error("Give at least one hospital (--hospital=\"CODE=Name\").");

  const demo = await demoAccounts(d);
  if (demo.length) {
    if (!o.forceRemoveDemo) throw new Error(`This database has ${demo.length} demo account(s) (…${DEMO_DOMAIN}), so it was made by the demo. Start with an empty database, or run again with --force-remove-demo to remove the demo accounts.`);
    const answer = o.ask ? await o.ask(`Type ${CONFIRM_REMOVE_DEMO} to remove ${demo.length} demo account(s): `) : "";
    if (answer.trim() !== CONFIRM_REMOVE_DEMO) throw new Error("Not confirmed. Nothing was changed.");
  }

  const before = await counts(d);
  const changed: string[] = [];

  if (demo.length) {
    const r = await removeDemoAccounts(d);
    changed.push(`demo accounts: ${r.removed} removed${r.switchedOff ? `, ${r.switchedOff} switched off (history refers to them)` : ""}`);
    log("Other demo records (hospital, tenders, assets) are not removed. For a clean start, use an empty database.");
  }

  // Reference data: insert-only, the same steps the app runs on every start.
  const { seedReference } = await import("./seed");
  const { ensureDefaultPolicies } = await import("../src/lib/approvals/defaults");
  const quiet = console.log;
  if (!o.verbose) console.log = () => {};
  try {
    await seedReference(d);
    await ensureDefaultPolicies(d);
  } finally { console.log = quiet; }

  // Hospitals
  const cad = o.cadDir === "" ? [] : cadFiles(o.cadDir ?? path.join(__dirname, "..", "seed-data", "cad"));
  for (const h of o.hospitals) {
    const [have] = await d.select({ id: facilities.id, code: facilities.code }).from(facilities)
      .where(or(eq(facilities.code, h.code), sql`lower(${facilities.name}) = ${h.name.toLowerCase()}`));
    if (have) { log(`Hospital ${h.name}: already there (${have.code}).`); continue; }
    const drawing = cad.find((c) => (c.facilityCode ?? "").toUpperCase() === h.code || c.name.toLowerCase() === h.name.toLowerCase());
    let facilityId: number;
    if (drawing) {
      const { importBuilding } = await import("./seed/cad");
      const b = JSON.parse(readFileSync(drawing.file, "utf8"));
      await importBuilding(d, { ...b, name: h.name, facilityCode: h.code }, { equipment: false });
      const [f] = await d.select({ id: facilities.id }).from(facilities).where(eq(facilities.code, h.code));
      facilityId = f.id;
      changed.push(`hospital ${h.code} ${h.name}, with floors and rooms from ${path.basename(drawing.file)} (no equipment)`);
    } else {
      const [f] = await d.insert(facilities).values({ code: h.code, name: h.name }).returning({ id: facilities.id });
      await d.insert(buildings).values({ facilityId: f.id, code: "B1", name: "Main building" });
      facilityId = f.id;
      changed.push(`hospital ${h.code} ${h.name}`);
    }
    await d.insert(activityLog).values({ entityType: "facility", entityId: facilityId, action: "created", summary: `${h.name} added by setup:server`, actor: "setup:server" });
    // Examples to adapt, marked as examples (the same rows "Add the examples" makes on the imaging QC and patient dose pages).
    const { EXAMPLE_TEMPLATES } = await import("../src/lib/assets/imaging-qc");
    const { EXAMPLE_DRLS, EXAMPLE_SOURCE } = await import("../src/lib/assets/patient-dose");
    await d.insert(imagingQcTemplates).values(EXAMPLE_TEMPLATES.map((t) => ({ facilityId, modality: t.modality, name: t.name, frequency: t.frequency, items: t.items, isExample: true })));
    await d.insert(doseReferenceLevels).values(EXAMPLE_DRLS.map((x) => ({ facilityId, modality: x.modality, examType: x.examType, ageGroup: "ADULT", quantity: x.quantity, value: x.value, source: EXAMPLE_SOURCE, isExample: true })))
      .onConflictDoNothing();
    changed.push(`${h.code}: ${EXAMPLE_TEMPLATES.length} example QC templates and ${EXAMPLE_DRLS.length} example DRLs (replace them before use)`);
  }

  // First administrator
  let password: string | null = null;
  const [same] = await d.select({ id: users.id, role: users.role, active: users.active }).from(users).where(sql`lower(${users.email}) = ${email}`);
  const admins = await d.select({ email: users.email }).from(users)
    .where(and(eq(users.role, "ADMIN"), eq(users.active, true), sql`${users.passwordHash} is not null`));
  if (same && same.role === "ADMIN" && same.active) log(`Administrator ${email}: already there. Password not changed.`);
  else if (same) throw new Error(`${email} already has an account that is not an active administrator. Change it under Administration › Users.`);
  else if (admins.length) log(`An administrator already exists (${admins.map((a) => a.email).join(", ")}). Add more people under Administration › Users. No account was added.`);
  else {
    const { hashPassword, passwordProblem } = await import("../src/lib/auth/password");
    const { requirePasswordChange } = await import("../src/lib/auth/password-change");
    do password = temporaryPassword(); while (passwordProblem(password, email));
    const [{ id }] = await d.insert(users).values({ name: adminName, email, role: "ADMIN", allFacilities: true, passwordHash: await hashPassword(password) }).returning({ id: users.id });
    await requirePasswordChange(d, id);
    await d.insert(activityLog).values({ entityType: "user", entityId: id, action: "created", summary: "First administrator added by setup:server", actor: "setup:server" });
    changed.push(`administrator ${adminName} <${email}>`);
  }

  const after = await counts(d);
  const grew = COUNTED.filter((t) => after[t] !== before[t] && !["app_settings", "users", "facilities", "buildings", "floors", "rooms", "departments", "imaging_qc_templates", "dose_reference_levels"].includes(t));
  if (grew.length) changed.unshift(`reference data added: ${grew.map((t) => `${t.replace(/_/g, " ")} +${after[t] - before[t]}`).join(", ")}`);
  return { changed, password };
}

/* ───────────────────── command line ───────────────────── */

function flag(args: string[], name: string): string[] {
  return args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
}

function allowServerOnlyImports() {
  const req = createRequire(__filename);
  const id = req.resolve("server-only");
  req.cache[id] = { id, filename: id, loaded: true, exports: {} } as unknown as NodeJS.Module;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) { console.log(readFileSync(__filename, "utf8").split("*/")[0]); return 0; }
  const env = process.env;
  const embedded = args.includes("--embedded");
  const check = checkServerEnv(env, { embedded });
  for (const w of check.warnings) console.log(`Note: ${w}`);
  if (check.problems.length) {
    console.error("Setup stopped. Fix these settings first (in .env, then restart the app):");
    for (const p of check.problems) console.error(`  - ${p}`);
    return 1;
  }
  const tty = process.stdin.isTTY;
  const rl = tty ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  const ask = async (q: string) => (rl ? rl.question(q) : "");
  try {
    let hospitals = flag(args, "hospital");
    let adminName = flag(args, "admin-name")[0] ?? "", adminEmail = flag(args, "admin-email")[0] ?? "";
    if (!hospitals.length && rl) hospitals = (await ask("Hospital(s), comma-separated (CODE=Name or just the name): ")).split(",").filter((s) => s.trim());
    if (!adminName && rl) adminName = await ask("First administrator's name: ");
    if (!adminEmail && rl) adminEmail = await ask("First administrator's email: ");
    const missing = [!hospitals.length && "--hospital=\"CODE=Name\"", !adminName.trim() && "--admin-name=\"…\"", !adminEmail.trim() && "--admin-email=…"].filter(Boolean);
    if (missing.length) { console.error(`Missing: ${missing.join(" ")}`); return 1; }

    allowServerOnlyImports();
    const { closeDb, db } = await import("../src/db");
    const { runMigrations } = await import("./migrate");
    try {
      await runMigrations();
      const r = await setupServer(db, { hospitals: hospitals.map(parseHospital), admin: { name: adminName, email: adminEmail },
        forceRemoveDemo: args.includes("--force-remove-demo"), ask, verbose: args.includes("--verbose") });
      if (!r.changed.length) console.log("\nNothing to change: this server is already set up.");
      else { console.log("\nDone:"); for (const c of r.changed) console.log(`  - ${c}`); }
      if (r.password) {
        console.log(`\nSign in at ${env.APP_URL || "the site's address"} as ${adminEmail.trim().toLowerCase()} with this temporary password.`);
        console.log("It is shown only now. The app asks for a new one at the first sign-in.\n");
        console.log(`    ${r.password}\n`);
      }
    } finally { await closeDb(); }
    return 0;
  } finally { rl?.close(); }
}

if (/setup-server\.ts$/.test(process.argv[1] ?? "")) {
  main().then((code) => process.exit(code)).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}

