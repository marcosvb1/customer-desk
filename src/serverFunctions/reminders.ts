import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getMember, setDailySummary } from "@/server/members";
import * as reminders from "@/server/reminders";
import { memberMiddleware } from "./middleware";

export const listReminders = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) =>
    z
      .object({ status: z.enum(["pending", "done"]) })
      .strict()
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const member = await getMember(context.actor.id);
    return {
      reminders: await reminders.listReminders(context.actor.id, data),
      dailySummary: member?.dailySummary ?? false,
    };
  });

export const createReminder = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => reminders.createInput.parse(data))
  .handler(({ data, context }) =>
    reminders.createReminder(context.actor.id, data),
  );

export const setReminderStatus = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => reminders.setStatusInput.parse(data))
  .handler(({ data, context }) =>
    reminders.setReminderStatus(context.actor.id, data),
  );

export const deleteReminder = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) =>
    z
      .object({ id: z.string().min(1).max(64) })
      .strict()
      .parse(data),
  )
  .handler(({ data, context }) =>
    reminders.deleteReminder(context.actor.id, data.id),
  );

export const setSummary = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) =>
    z.object({ on: z.boolean() }).strict().parse(data),
  )
  .handler(({ data, context }) => setDailySummary(context.actor.id, data.on));
