import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  contacts,
  conversations,
  messages,
  visitorSessions,
} from "@/db/schema";
import type { Channel } from "./conversations";
import { newId, now } from "./util";

export interface Inbound {
  channel: Channel;
  /** Who and where on the channel: the next message with the same key continues the thread. */
  threadKey: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  subject?: string | null;
  body: string;
  externalId?: string | null;
  /** A website-chat visitor's token hash, bound to the conversation it opens. */
  visitorHash?: string | null;
  /** A known conversation to continue (a chat visitor's own). */
  conversationId?: string | null;
}

/**
 * Store a customer's message: continue their thread or open one, and make
 * them a contact the first time. Null when the channel already delivered it.
 */
export async function recordInbound(
  input: Inbound,
): Promise<{ conversationId: string; messageId: string } | null> {
  if (input.externalId) {
    const seen = await db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.externalId, input.externalId))
      .get();
    if (seen) return null;
  }
  const at = now();
  const messageId = newId();
  const existing = input.conversationId
    ? await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, input.conversationId))
        .get()
    : await db
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.threadKey, input.threadKey),
            eq(conversations.channel, input.channel),
          ),
        )
        .orderBy(desc(conversations.lastMessageAt))
        .get();
  const message = (conversationId: string) =>
    db.insert(messages).values({
      id: messageId,
      conversationId,
      author: "customer",
      body: input.body,
      externalId: input.externalId ?? null,
      createdAt: at,
    });
  try {
    if (existing) {
      await db.batch([
        message(existing.id),
        db
          .update(conversations)
          .set({ lastMessageAt: at, status: "open" })
          .where(eq(conversations.id, existing.id)),
        db
          .update(contacts)
          .set({ lastSeenAt: at })
          .where(eq(contacts.id, existing.contactId)),
      ]);
      return { conversationId: existing.id, messageId };
    }
    const known = input.email
      ? await db
          .select()
          .from(contacts)
          .where(eq(contacts.email, input.email))
          .get()
      : input.phone
        ? await db
            .select()
            .from(contacts)
            .where(eq(contacts.phone, input.phone))
            .get()
        : undefined;
    const contactId = known?.id ?? newId();
    const conversationId = newId();
    await db.batch([
      known
        ? db
            .update(contacts)
            .set({
              lastSeenAt: at,
              ...(!known.name && input.name ? { name: input.name } : {}),
            })
            .where(eq(contacts.id, contactId))
        : db.insert(contacts).values({
            id: contactId,
            name: input.name || null,
            email: input.email || null,
            phone: input.phone || null,
            channel: input.channel,
            createdAt: at,
            updatedAt: at,
            lastSeenAt: at,
          }),
      db.insert(conversations).values({
        id: conversationId,
        contactId,
        channel: input.channel,
        subject: input.subject ?? null,
        threadKey: input.threadKey,
        lastMessageAt: at,
        createdAt: at,
      }),
      message(conversationId),
      ...(input.visitorHash
        ? [
            db.insert(visitorSessions).values({
              tokenHash: input.visitorHash,
              conversationId,
              createdAt: at,
            }),
          ]
        : []),
    ]);
    return { conversationId, messageId };
  } catch (error) {
    // A channel retry racing the first delivery hits the unique external id.
    if (input.externalId && /UNIQUE/i.test(String(error))) return null;
    throw error;
  }
}
