import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as contacts from "@/server/contacts";
import * as reminders from "@/server/reminders";
import { memberMiddleware } from "./middleware";

const id = z.object({ id: z.string().min(1).max(64) }).strict();

export const listContacts = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.listInput.parse(data))
  .handler(({ data }) => contacts.listContacts(data));

export const getContact = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => id.parse(data))
  .handler(async ({ data, context }) => {
    const contact = await contacts.getContact(data.id, context.actor);
    if (!contact) return null;
    return {
      ...contact,
      // The viewer's own reminders only.
      reminders: await reminders.listReminders(context.actor.id, {
        contactId: data.id,
        status: "pending",
      }),
    };
  });

export const updateContact = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.updateInput.parse(data))
  .handler(({ data }) => contacts.updateContact(data));

export const addTag = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.tagInput.parse(data))
  .handler(({ data }) => contacts.addTag(data));

export const removeTag = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.tagInput.parse(data))
  .handler(({ data }) => contacts.removeTag(data));

export const addNote = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.noteInput.parse(data))
  .handler(({ data, context }) => contacts.addNote(context.actor, data));

export const editNote = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.editNoteInput.parse(data))
  .handler(({ data, context }) => contacts.editNote(context.actor, data));

export const deleteNote = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => id.parse(data))
  .handler(({ data, context }) => contacts.deleteNote(context.actor, data.id));
