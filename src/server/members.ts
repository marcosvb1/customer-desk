import { eq } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";
import { now } from "./util";

/** Create the member on first sight; keep their email in step with the Gateway's. */
export async function ensureMember(user: { id: string; email: string }) {
  await db
    .insert(members)
    .values({ userId: user.id, email: user.email, createdAt: now() })
    .onConflictDoUpdate({ target: members.userId, set: { email: user.email } });
}

export async function getMember(userId: string) {
  return (
    (await db.select().from(members).where(eq(members.userId, userId)).get()) ??
    null
  );
}

export async function setDailySummary(userId: string, on: boolean) {
  await db
    .update(members)
    .set({ dailySummary: on })
    .where(eq(members.userId, userId));
}
