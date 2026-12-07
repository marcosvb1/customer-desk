import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// An in-memory SQLite with the app's migrations stands in for D1.
const testDb = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return testDb.current;
  },
}));

const { recordInbound } = await import("./inbound");

beforeAll(async () => {
  const db = drizzle(createClient({ url: ":memory:" }), { schema });
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  });
  testDb.current = db;
});

const email = (subject: string, body: string, id: string) => ({
  channel: "email" as const,
  threadKey: `email:ana@example.net|${subject.toLowerCase()}`,
  name: "Ana",
  email: "ana@example.net",
  subject,
  body,
  externalId: `email:${id}`,
});

describe("recordInbound", () => {
  it("continues a thread by sender and subject, and stores a redelivery once", async () => {
    const first = await recordInbound(email("Cake order", "Hello", "m1"));
    const again = await recordInbound(email("Cake order", "Hello", "m1"));
    const reply = await recordInbound(email("Cake order", "Any news?", "m2"));
    const other = await recordInbound(
      email("Catering", "Different topic", "m3"),
    );
    expect(again).toBeNull();
    expect(reply!.conversationId).toBe(first!.conversationId);
    expect(other!.conversationId).not.toBe(first!.conversationId);
    const db = testDb.current as ReturnType<typeof drizzle<typeof schema>>;
    expect(await db.select().from(schema.contacts)).toHaveLength(1);
    expect(await db.select().from(schema.messages)).toHaveLength(3);
  });
});
