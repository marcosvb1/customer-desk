import { and, asc, desc, eq, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contacts, reminders } from "@/db/schema";
import { contactLabel } from "./conversations";
import { newId, now, refuse } from "./util";

export const createInput = z
  .object({
    contactId: z.string().min(1).max(64),
    text: z.string().trim().min(1, "Write what to follow up on").max(500),
    dueAt: z.string().datetime({ message: "Pick a date and time" }),
  })
  .strict();

export async function createReminder(
  userId: string,
  input: z.infer<typeof createInput>,
) {
  const contact = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.id, input.contactId))
    .get();
  if (!contact) refuse("Contact not found");
  await db.insert(reminders).values({
    id: newId(),
    ownerUserId: userId,
    contactId: input.contactId,
    text: input.text,
    dueAt: new Date(input.dueAt).toISOString(),
    createdAt: now(),
  });
}

/** The user's own reminders, optionally for one contact. */
export async function listReminders(
  userId: string,
  filter: { status?: "pending" | "done"; contactId?: string },
) {
  const rows = await db
    .select({
      id: reminders.id,
      text: reminders.text,
      dueAt: reminders.dueAt,
      status: reminders.status,
      notifyResult: reminders.notifyResult,
      contactId: reminders.contactId,
      name: contacts.name,
      email: contacts.email,
      phone: contacts.phone,
    })
    .from(reminders)
    .innerJoin(contacts, eq(contacts.id, reminders.contactId))
    .where(
      and(
        eq(reminders.ownerUserId, userId),
        filter.status ? eq(reminders.status, filter.status) : undefined,
        filter.contactId
          ? eq(reminders.contactId, filter.contactId)
          : undefined,
      ),
    )
    .orderBy(
      filter.status === "done" ? desc(reminders.dueAt) : asc(reminders.dueAt),
    )
    .limit(500);
  const at = now();
  return rows.map(({ name, email, phone, ...r }) => ({
    ...r,
    contact: contactLabel({ name, email, phone }),
    due: r.status === "pending" && r.dueAt <= at,
  }));
}

export const setStatusInput = z
  .object({
    id: z.string().min(1).max(64),
    status: z.enum(["pending", "done"]),
  })
  .strict();

export async function setReminderStatus(
  userId: string,
  { id, status }: z.infer<typeof setStatusInput>,
) {
  const [row] = await db
    .update(reminders)
    .set({ status })
    .where(and(eq(reminders.id, id), eq(reminders.ownerUserId, userId)))
    .returning({ id: reminders.id });
  if (!row) refuse("Reminder not found");
}

export async function deleteReminder(userId: string, id: string) {
  const [row] = await db
    .delete(reminders)
    .where(and(eq(reminders.id, id), eq(reminders.ownerUserId, userId)))
    .returning({ id: reminders.id });
  if (!row) refuse("Reminder not found");
}

export function dueUnnotified(at: string) {
  return db
    .select({
      id: reminders.id,
      text: reminders.text,
      dueAt: reminders.dueAt,
      ownerUserId: reminders.ownerUserId,
      contactId: reminders.contactId,
      name: contacts.name,
      email: contacts.email,
      phone: contacts.phone,
    })
    .from(reminders)
    .innerJoin(contacts, eq(contacts.id, reminders.contactId))
    .where(
      and(
        eq(reminders.status, "pending"),
        lte(reminders.dueAt, at),
        isNull(reminders.notifiedAt),
      ),
    )
    .limit(100);
}
