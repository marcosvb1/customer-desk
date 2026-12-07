import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { messages, visitorSessions } from "@/db/schema";
import { getSettings } from "./settings";
import { safeEqual, sha256Hex } from "./util";

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,100}$/;

/** The settings when `key` is the install's live chat link, else null. */
export async function openChat(key: string) {
  const settings = await getSettings();
  if (!settings.chatEnabled || !safeEqual(key, settings.chatKey)) return null;
  return settings;
}

export async function visitorConversation(token: string) {
  const tokenHash = await sha256Hex(token);
  const session = await db
    .select({ conversationId: visitorSessions.conversationId })
    .from(visitorSessions)
    .where(eq(visitorSessions.tokenHash, tokenHash))
    .get();
  return { tokenHash, conversationId: session?.conversationId ?? null };
}

/** What a visitor sees of their own thread: who wrote it, never which member. */
export async function visitorMessages(conversationId: string | null) {
  if (!conversationId) return [];
  return db
    .select({
      id: messages.id,
      author: messages.author,
      body: messages.body,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt), asc(messages.id));
}
