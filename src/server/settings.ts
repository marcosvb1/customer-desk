import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { now, randomKey } from "./util";

export type Settings = typeof appSettings.$inferSelect;

/** The install's settings row, made on first use with a fresh chat link. */
export async function getSettings(): Promise<Settings> {
  const found = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .get();
  if (found) return found;
  await db
    .insert(appSettings)
    .values({ id: 1, chatKey: randomKey(), updatedAt: now() })
    .onConflictDoNothing();
  return (await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .get())!;
}

export async function updateSettings(
  change: Partial<Omit<Settings, "id" | "updatedAt">>,
) {
  await getSettings();
  await db
    .update(appSettings)
    .set({ ...change, updatedAt: now() })
    .where(eq(appSettings.id, 1));
}

export function rotateChatKey() {
  return updateSettings({ chatKey: randomKey() });
}
