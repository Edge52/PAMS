/**
 * Go-live: npm run setup:server. Settings checks (pure) and a real run twice on PGlite with the real migrations:
 * the second run changes nothing; demo accounts stop it unless removed with the typed confirmation.
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "../src/db/schema";
import type { DB } from "../src/db";
import { checkServerEnv, CONFIRM_REMOVE_DEMO, parseHospital, setupServer, temporaryPassword } from "./setup-server";
import { verifyPassword } from "../src/lib/auth/password";
import { passwordChangeRequired } from "../src/lib/auth/password-change";

vi.mock("server-only", () => ({}));

const good = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://hpams:Qw7rT2kLm9Xz4Vb8Np3s@db:5432/hpams",
  APP_SECRET: "kR8v2Lq9TzX4mW7pN3bY6sH1dF5gJ0cA+e/Uo=",
  SETUP_CODE: "tq83-plum-orbit",
  APP_URL: "https://pams.dgh.eg",
};

describe("settings check", () => {
  it("passes good settings", () => {
    expect(checkServerEnv(good)).toEqual({ problems: [], warnings: [] });
  });
  it("refuses missing or short APP_SECRET and example values", () => {
    expect(checkServerEnv({ ...good, APP_SECRET: undefined }).problems.join()).toMatch(/APP_SECRET is not set/);
    expect(checkServerEnv({ ...good, APP_SECRET: "x".repeat(20) }).problems.join()).toMatch(/32 or more/);
    expect(checkServerEnv({ ...good, APP_SECRET: "a".repeat(40) }).problems.join()).toMatch(/example value/);
    expect(checkServerEnv({ ...good, DATABASE_URL: "postgres://hpams:change-me-long-random@db:5432/hpams" }).problems.join()).toMatch(/database password/);
    expect(checkServerEnv({ ...good, SETUP_CODE: "choose-a-one-time-code" }).problems.join()).toMatch(/SETUP_CODE/);
    expect(checkServerEnv({ ...good, APP_URL: "https://pams.your-hospital.eg" }).problems.join()).toMatch(/APP_URL/);
    expect(checkServerEnv({ ...good, DEMO_MODE: "1" }).problems.join()).toMatch(/DEMO_MODE/);
  });
  it("needs PostgreSQL unless --embedded", () => {
    expect(checkServerEnv({ ...good, DATABASE_URL: undefined }).problems.join()).toMatch(/DATABASE_URL is not set/);
    expect(checkServerEnv({ ...good, DATABASE_URL: "pglite:./x" }).problems.join()).toMatch(/built-in database/);
    expect(checkServerEnv({ ...good, DATABASE_URL: "pglite:./x" }, { embedded: true }).problems).toEqual([]);
    expect(checkServerEnv({ ...good, DATABASE_URL: "mysql://a:b@c/d" }).problems.join()).toMatch(/postgres:\/\//);
  });
  it("warns about plain http and short database passwords", () => {
    const w = checkServerEnv({ ...good, APP_URL: "http://10.0.0.5", DATABASE_URL: "postgres://hpams:Kq82mz@db/hpams" }).warnings.join();
    expect(w).toMatch(/not https/);
    expect(w).toMatch(/short/);
    expect(checkServerEnv({ ...good, APP_URL: "http://localhost:3000" }).warnings).toEqual([]);
  });
  it("reads hospitals and makes strong temporary passwords", () => {
    expect(parseHospital("LPH=La Plaza Hospital")).toEqual({ code: "LPH", name: "La Plaza Hospital" });
    expect(parseHospital("Dar Al Gamal Hospital")).toEqual({ code: "DAGH", name: "Dar Al Gamal Hospital" });
    expect(() => parseHospital("=x")).toThrow();
    const p = temporaryPassword();
    expect(p).toMatch(/^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/);
    expect(temporaryPassword()).not.toBe(p);
  });
});

describe("setup on a fresh database", () => {
  let client: PGlite;
  let d: DB;
  const log = vi.fn();
  const opts = { hospitals: [parseHospital("DGH=Dar Al Gamal Hospital")], admin: { name: "Hisham Ali", email: "IT@dgh.eg" }, cadDir: "", log };

  beforeAll(async () => {
    client = new PGlite();
    d = drizzle(client, { schema, casing: "snake_case" }) as unknown as DB;
    await migrate(d as never, { migrationsFolder: path.resolve(__dirname, "..", "drizzle") });
  }, 180_000);
  afterAll(async () => { await client?.close(); });

  it("loads reference data, the hospital with examples and the administrator; a second run changes nothing", async () => {
    const first = await setupServer(d, opts);
    expect(first.password).toBeTruthy();
    expect(first.changed.join("\n")).toMatch(/reference data added/);
    const [admin] = await d.select().from(schema.users).where(eq(schema.users.email, "it@dgh.eg"));
    expect(admin.role).toBe("ADMIN");
    expect(await verifyPassword(first.password!, admin.passwordHash)).toBe(true);
    expect(await passwordChangeRequired(d, admin.id)).toBe(true);
    const [fac] = await d.select().from(schema.facilities);
    expect(fac.code).toBe("DGH");
    const qc = await d.select().from(schema.imagingQcTemplates).where(eq(schema.imagingQcTemplates.facilityId, fac.id));
    const drl = await d.select().from(schema.doseReferenceLevels).where(eq(schema.doseReferenceLevels.facilityId, fac.id));
    expect(qc.length).toBeGreaterThan(0);
    expect(drl.length).toBeGreaterThan(0);
    expect([...qc, ...drl].every((r) => r.isExample)).toBe(true);
    // No demo data: no assets, tenders, demo accounts.
    const n = async (t: string) => Number((await d.execute<{ n: number }>(sql.raw(`select count(*)::int as n from ${t}`))).rows[0].n);
    expect(await n("assets")).toBe(0);
    expect(await n("projects")).toBe(0);
    expect(await n("users")).toBe(1);
    expect((await d.select().from(schema.deviceTypes)).length).toBeGreaterThan(100);

    const second = await setupServer(d, opts);
    expect(second).toEqual({ changed: [], password: null });
    expect(log.mock.calls.flat().join("\n")).toMatch(/already there\. Password not changed/);
    const [again] = await d.select().from(schema.users).where(eq(schema.users.id, admin.id));
    expect(again.passwordHash).toBe(admin.passwordHash);
  }, 180_000);

  it("stops when demo accounts exist, and removes them only after the typed confirmation", async () => {
    await d.insert(schema.users).values({ name: "Demo", email: "viewer@demo.hpams", role: "VIEWER", passwordHash: "x" });
    await expect(setupServer(d, opts)).rejects.toThrow(/demo account/);
    await expect(setupServer(d, { ...opts, forceRemoveDemo: true, ask: async () => "yes" })).rejects.toThrow(/Not confirmed/);
    expect((await d.select().from(schema.users).where(eq(schema.users.email, "viewer@demo.hpams"))).length).toBe(1);
    const r = await setupServer(d, { ...opts, forceRemoveDemo: true, ask: async () => CONFIRM_REMOVE_DEMO });
    expect(r.changed.join()).toMatch(/demo accounts: 1 removed/);
    expect((await d.select().from(schema.users).where(eq(schema.users.email, "viewer@demo.hpams"))).length).toBe(0);
    expect(r.password).toBeNull();
  }, 180_000);
});
