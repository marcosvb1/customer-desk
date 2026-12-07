import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contacts, conversations, members, messages } from "@/db/schema";
import { deliver } from "./delivery";
import { newId, now, refuse } from "./util";

export const CHANNELS = ["chat", "email", "whatsapp"] as const;
export type Channel = (typeof CHANNELS)[number];

export const listInput = z
  .object({
    channel: z.enum(CHANNELS).optional(),
    status: z.enum(["open", "closed"]).optional(),
    needs: z.boolean().optional(),
  })
  .strict();

export function contactLabel(c: {
  name: string | null;
  email: string | null;
  phone: string | null;
}): string {
  return c.name || c.email || (c.phone ? `+${c.phone}` : "Website visitor");
}

export async function listConversations(filter: z.infer<typeof listInput>) {
  const conditions = [
    filter.channel ? eq(conversations.channel, filter.channel) : undefined,
    filter.status ? eq(conversations.status, filter.status) : undefined,
    filter.needs ? eq(conversations.needsHuman, true) : undefined,
  ].filter(Boolean);
  const rows = await db
    .select({
      id: conversations.id,
      channel: conversations.channel,
      status: conversations.status,
      mode: conversations.mode,
      needsHuman: conversations.needsHuman,
      subject: conversations.subject,
      lastMessageAt: conversations.lastMessageAt,
      name: contacts.name,
      email: contacts.email,
      phone: contacts.phone,
      assignee: members.email,
      preview: sql<
        string | null
      >`(select ${messages.body} from ${messages} where ${messages.conversationId} = ${conversations.id} order by ${messages.createdAt} desc limit 1)`,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(members, eq(members.userId, conversations.assigneeUserId))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(conversations.lastMessageAt))
    .limit(200);
  return rows.map(({ name, email, phone, preview, ...row }) => ({
    ...row,
    contact: contactLabel({ name, email, phone }),
    preview: preview ? preview.slice(0, 140) : "",
  }));
}

async function findConversation(id: string) {
  return (
    (await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id))
      .get()) ?? null
  );
}

export async function getConversation(id: string) {
  const row = await db
    .select({
      conversation: conversations,
      contact: contacts,
      assignee: members.email,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(members, eq(members.userId, conversations.assigneeUserId))
    .where(eq(conversations.id, id))
    .get();
  if (!row) return null;
  const thread = await db
    .select({
      id: messages.id,
      author: messages.author,
      body: messages.body,
      delivery: messages.delivery,
      deliveryError: messages.deliveryError,
      createdAt: messages.createdAt,
      memberEmail: members.email,
    })
    .from(messages)
    .leftJoin(members, eq(members.userId, messages.memberUserId))
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt), asc(messages.id));
  return {
    ...row.conversation,
    assignee: row.assignee,
    contact: {
      id: row.contact.id,
      label: contactLabel(row.contact),
      email: row.contact.email,
      phone: row.contact.phone,
    },
    messages: thread,
  };
}

export interface Actor {
  id: string;
  admin: boolean;
}

function mayAct(
  conv: { mode: string; assigneeUserId: string | null },
  actor: Actor,
) {
  return (
    conv.mode !== "human" ||
    !conv.assigneeUserId ||
    conv.assigneeUserId === actor.id ||
    actor.admin
  );
}

export const replyInput = z
  .object({
    id: z.string().min(1).max(64),
    body: z.string().trim().min(1, "Write a reply").max(4000),
  })
  .strict();

/** A staff reply, sent back on the conversation's channel. */
export async function addStaffMessage(
  actor: Actor,
  { id, body }: z.infer<typeof replyInput>,
  options: { checkAssignee?: boolean } = { checkAssignee: true },
) {
  const conv = await findConversation(id);
  if (!conv) refuse("Conversation not found");
  if (options.checkAssignee !== false && !mayAct(conv, actor))
    refuse("Only the person handling this conversation or an admin can reply");
  const contact = (await db
    .select()
    .from(contacts)
    .where(eq(contacts.id, conv.contactId))
    .get())!;
  const result = await deliver(
    {
      channel: conv.channel,
      subject: conv.subject,
      email: contact.email,
      phone: contact.phone,
    },
    body,
  );
  const at = now();
  await db.batch([
    db.insert(messages).values({
      id: newId(),
      conversationId: id,
      author: "member",
      memberUserId: actor.id,
      body,
      delivery: result.delivery,
      deliveryError: result.deliveryError,
      createdAt: at,
    }),
    db
      .update(conversations)
      .set({ lastMessageAt: at, needsHuman: false })
      .where(eq(conversations.id, id)),
  ]);
  return result;
}

export const idInput = z.object({ id: z.string().min(1).max(64) }).strict();

export async function takeOver(actor: Actor, id: string) {
  const conv = await findConversation(id);
  if (!conv) refuse("Conversation not found");
  if (!mayAct(conv, actor))
    refuse("Someone else is handling this conversation");
  await db
    .update(conversations)
    .set({ mode: "human", assigneeUserId: actor.id, needsHuman: false })
    .where(eq(conversations.id, id));
}

export async function handBack(actor: Actor, id: string) {
  const conv = await findConversation(id);
  if (!conv) refuse("Conversation not found");
  if (conv.assigneeUserId && conv.assigneeUserId !== actor.id && !actor.admin)
    refuse(
      "Only the person handling this conversation or an admin can hand it back",
    );
  await db
    .update(conversations)
    .set({ mode: "ai", assigneeUserId: null })
    .where(eq(conversations.id, id));
}

export const statusInput = z
  .object({ id: z.string().min(1).max(64), status: z.enum(["open", "closed"]) })
  .strict();

export async function setStatus({ id, status }: z.infer<typeof statusInput>) {
  const conv = await findConversation(id);
  if (!conv) refuse("Conversation not found");
  await db
    .update(conversations)
    .set({ status, ...(status === "closed" ? { needsHuman: false } : {}) })
    .where(eq(conversations.id, id));
}
