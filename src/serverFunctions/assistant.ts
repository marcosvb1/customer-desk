import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as knowledge from "@/server/knowledge";
import { getSettings, updateSettings } from "@/server/settings";
import { adminMiddleware, memberMiddleware } from "./middleware";

export const getAssistant = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    const settings = await getSettings();
    return {
      admin: context.actor.admin,
      businessName: settings.businessName,
      instructions: settings.instructions,
      enabled: settings.assistantEnabled,
      aiStatus: settings.aiStatus,
      entries: await knowledge.listKnowledge(),
    };
  });

const settingsInput = z
  .object({
    businessName: z.string().trim().max(120),
    instructions: z.string().trim().max(4000),
    enabled: z.boolean(),
  })
  .strict();

export const saveAssistant = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator((data: unknown) => settingsInput.parse(data))
  .handler(async ({ data }) => {
    await updateSettings({
      businessName: data.businessName,
      instructions: data.instructions,
      assistantEnabled: data.enabled,
    });
  });

export const saveKnowledge = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator((data: unknown) => knowledge.entryInput.parse(data))
  .handler(({ data, context }) => knowledge.saveEntry(context.actor.id, data));

export const deleteKnowledge = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator((data: unknown) =>
    z
      .object({ id: z.string().min(1).max(64) })
      .strict()
      .parse(data),
  )
  .handler(({ data }) => knowledge.deleteEntry(data.id));

export const importWebsite = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator((data: unknown) => knowledge.importInput.parse(data))
  .handler(({ data, context }) =>
    knowledge.importFromWebsite(context.actor.id, data.url),
  );
