import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { integrationStatus } from "@every-app/sdk/server";
import { z } from "zod";
import { rotateChatKey, getSettings, updateSettings } from "@/server/settings";
import { whatsappConfigured } from "@/server/whatsapp";
import { adminMiddleware, memberMiddleware } from "./middleware";

async function emailReady(): Promise<boolean> {
  try {
    const status = await integrationStatus({ env, provider: "email" });
    return Boolean((status as { ready?: boolean }).ready);
  } catch {
    return false;
  }
}

export const getChannels = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    const settings = await getSettings();
    // The app's own origin, from the request it was reached on.
    const origin = new URL(getRequest().url).origin;
    return {
      admin: context.actor.admin,
      chat: {
        enabled: settings.chatEnabled,
        link: `${origin}/c/${settings.chatKey}`,
      },
      email: {
        sending: await emailReady(),
        address: settings.emailAddress,
        lastAt: settings.emailLastAt,
      },
      whatsapp: {
        on: whatsappConfigured(),
        webhookUrl: `${origin}/hooks/whatsapp`,
      },
    };
  });

export const setChatEnabled = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator((data: unknown) =>
    z.object({ enabled: z.boolean() }).strict().parse(data),
  )
  .handler(({ data }) => updateSettings({ chatEnabled: data.enabled }));

export const rotateChatLink = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .handler(() => rotateChatKey());
