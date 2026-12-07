import { and, asc, desc, eq, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  contactTags,
  contacts,
  conversations,
  members,
  notes,
} from "@/db/schema";
import { contactLabel, type Actor } from "./conversations";
import { newId, now, refuse } from "./util";

export const PAGE_SIZE = 25;

export const listInput = z
  .object({
    q: z.string().trim().max(200).optional(),
    tag: z.string().trim().max(40).optional(),
    sort: z.enum(["recent", "name", "created"]).optional(),
    page: z.number().int().min(1).max(10_000).optional(),
  })
  .strict();

export async function listContacts(input: z.infer<typeof listInput>) {
  const page = input.page ?? 1;
  const term = input.q ? `%${input.q.replace(/[%_]/g, "")}%` : null;
  const where = and(
    term
      ? or(
          like(contacts.name, term),
          like(contacts.email, term),
          like(contacts.phone, term),
        )
      : undefined,
    input.tag
      ? sql`exists (select 1 from ${contactTags} where ${contactTags.contactId} = ${contacts.id} and ${contactTags.tag} = ${input.tag})`
      : undefined,
  );
  const order =
    input.sort === "name"
      ? [
          asc(
            sql`coalesce(${contacts.name}, ${contacts.email}, ${contacts.phone})`,
          ),
        ]
      : input.sort === "created"
        ? [desc(contacts.createdAt)]
        : [desc(contacts.lastSeenAt)];
  const [rows, total, tags] = await Promise.all([
    db
      .select({
        id: contacts.id,
        name: contacts.name,
        email: contacts.email,
        phone: contacts.phone,
        channel: contacts.channel,
        lastSeenAt: contacts.lastSeenAt,
        tags: sql<
          string | null
        >`(select group_concat(${contactTags.tag}, ',') from ${contactTags} where ${contactTags.contactId} = ${contacts.id})`,
      })
      .from(contacts)
      .where(where)
      .orderBy(...order, asc(contacts.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ n: sql<number>`count(*)` })
      .from(contacts)
      .where(where)
      .get(),
    db
      .selectDistinct({ tag: contactTags.tag })
      .from(contactTags)
      .orderBy(asc(contactTags.tag)),
  ]);
  return {
    rows: rows.map((r) => ({
      ...r,
      label: contactLabel(r),
      tags: r.tags ? r.tags.split(",").sort() : [],
    })),
    total: total?.n ?? 0,
    page,
    pageSize: PAGE_SIZE,
    tags: tags.map((t) => t.tag),
  };
}

export async function getContact(id: string, viewer: Actor) {
  const contact = await db
    .select()
    .from(contacts)
    .where(eq(contacts.id, id))
    .get();
  if (!contact) return null;
  const [tags, convs, noteRows] = await Promise.all([
    db
      .select({ tag: contactTags.tag, source: contactTags.source })
      .from(contactTags)
      .where(eq(contactTags.contactId, id))
      .orderBy(asc(contactTags.tag)),
    db
      .select({
        id: conversations.id,
        channel: conversations.channel,
        status: conversations.status,
        subject: conversations.subject,
        lastMessageAt: conversations.lastMessageAt,
      })
      .from(conversations)
      .where(eq(conversations.contactId, id))
      .orderBy(desc(conversations.lastMessageAt)),
    db
      .select({
        id: notes.id,
        body: notes.body,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
        authorUserId: notes.authorUserId,
        author: members.email,
      })
      .from(notes)
      .leftJoin(members, eq(members.userId, notes.authorUserId))
      .where(eq(notes.contactId, id))
      .orderBy(desc(notes.createdAt)),
  ]);
  return {
    ...contact,
    label: contactLabel(contact),
    tags,
    conversations: convs,
    notes: noteRows.map(({ authorUserId, ...n }) => ({
      ...n,
      mine: authorUserId === viewer.id,
      canEdit: authorUserId === viewer.id || viewer.admin,
    })),
  };
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const updateInput = z
  .object({
    id: z.string().min(1).max(64),
    name: optionalText(120),
    email: optionalText(254).refine(
      (v) => v === null || z.string().email().safeParse(v).success,
      "Enter a valid email",
    ),
    phone: optionalText(30).transform((v) =>
      v ? v.replace(/[^0-9]/g, "") || null : null,
    ),
  })
  .strict();

export async function updateContact({
  id,
  ...change
}: z.infer<typeof updateInput>) {
  const [row] = await db
    .update(contacts)
    .set({ ...change, updatedAt: now() })
    .where(eq(contacts.id, id))
    .returning({ id: contacts.id });
  if (!row) refuse("Contact not found");
}

export const tagInput = z
  .object({
    contactId: z.string().min(1).max(64),
    tag: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "Write a tag")
      .max(40)
      .regex(/^[\p{L}\p{N} _-]+$/u, "Letters, numbers, spaces and dashes only"),
  })
  .strict();

export async function addTag({ contactId, tag }: z.infer<typeof tagInput>) {
  const contact = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.id, contactId))
    .get();
  if (!contact) refuse("Contact not found");
  await db
    .insert(contactTags)
    .values({ contactId, tag, source: "member", createdAt: now() })
    .onConflictDoNothing();
}

export async function removeTag({ contactId, tag }: z.infer<typeof tagInput>) {
  await db
    .delete(contactTags)
    .where(and(eq(contactTags.contactId, contactId), eq(contactTags.tag, tag)));
}

export const noteInput = z
  .object({
    contactId: z.string().min(1).max(64),
    body: z.string().trim().min(1, "Write a note").max(4000),
  })
  .strict();

export async function addNote(
  actor: Actor,
  { contactId, body }: z.infer<typeof noteInput>,
) {
  const contact = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.id, contactId))
    .get();
  if (!contact) refuse("Contact not found");
  const at = now();
  await db.insert(notes).values({
    id: newId(),
    contactId,
    authorUserId: actor.id,
    body,
    createdAt: at,
    updatedAt: at,
  });
}

export const editNoteInput = z
  .object({
    id: z.string().min(1).max(64),
    body: z.string().trim().min(1, "Write a note").max(4000),
  })
  .strict();

async function ownedNote(actor: Actor, id: string) {
  const note = await db.select().from(notes).where(eq(notes.id, id)).get();
  if (!note) refuse("Note not found");
  if (note.authorUserId !== actor.id && !actor.admin)
    refuse("Only the note's author or an admin can change it");
  return note;
}

export async function editNote(
  actor: Actor,
  { id, body }: z.infer<typeof editNoteInput>,
) {
  await ownedNote(actor, id);
  await db
    .update(notes)
    .set({ body, updatedAt: now() })
    .where(eq(notes.id, id));
}

export async function deleteNote(actor: Actor, id: string) {
  await ownedNote(actor, id);
  await db.delete(notes).where(eq(notes.id, id));
}
