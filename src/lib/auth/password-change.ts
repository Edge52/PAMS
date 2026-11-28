/**
 * "Change your password first" (go-live): a temporary password (from `npm run setup:server`, a new user or an
 * administrator's reset) must be replaced at the next sign-in. The mark is a row in app_settings
 * (`pwchange:<user id>`), so no table change is needed. While it is there, requireUser() sends the person to
 * /account/password and route handlers refuse. Changing the password removes it.
 * Relative imports, takes the database as an argument: the setup script and tests use it outside Next.js.
 */
import { eq } from "drizzle-orm";
import type { DB } from "../../db";
import { appSettings } from "../../db/schema";

export const PASSWORD_CHANGE_PATH = "/account/password";
export const passwordChangeKey = (userId: number) => `pwchange:${userId}`;

type Writer = Pick<DB, "insert">;

export async function requirePasswordChange(d: Writer, userId: number): Promise<void> {
  await d.insert(appSettings).values({ key: passwordChangeKey(userId), value: true }).onConflictDoNothing();
}

/** True when a mark was removed (the person had a temporary password). */
export async function clearPasswordChange(d: Pick<DB, "delete">, userId: number): Promise<boolean> {
  const gone = await d.delete(appSettings).where(eq(appSettings.key, passwordChangeKey(userId))).returning({ key: appSettings.key });
  return gone.length > 0;
}

export async function passwordChangeRequired(d: Pick<DB, "select">, userId: number): Promise<boolean> {
  const [row] = await d.select({ key: appSettings.key }).from(appSettings).where(eq(appSettings.key, passwordChangeKey(userId)));
  return !!row;
}
