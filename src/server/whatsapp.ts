import { env } from "cloudflare:workers";
import { safeEqual } from "./util";
import type { Delivery } from "./delivery";

type WhatsAppEnv = {
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
};

export function whatsappEnv(): WhatsAppEnv {
  return env as WhatsAppEnv;
}

export function whatsappConfigured(): boolean {
  const e = whatsappEnv();
  return Boolean(
    e.WHATSAPP_ACCESS_TOKEN &&
      e.WHATSAPP_APP_SECRET &&
      e.WHATSAPP_VERIFY_TOKEN &&
      e.WHATSAPP_PHONE_NUMBER_ID,
  );
}

/** Whether `header` (X-Hub-Signature-256) is the HMAC of the raw body under the app secret. */
export async function verifySignature(
  rawBody: string,
  header: string | null,
  secret: string,
): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody),
  );
  const hex = [...new Uint8Array(mac)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return safeEqual(hex, header.slice("sha256=".length).toLowerCase());
}

export interface WhatsAppInbound {
  id: string;
  from: string;
  name: string | null;
  body: string;
}

/** The text messages in a Cloud API webhook payload. */
export function parseWebhook(payload: unknown): WhatsAppInbound[] {
  const found: WhatsAppInbound[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return found;
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      for (const raw of messages) {
        const m = raw as {
          id?: unknown;
          from?: unknown;
          type?: unknown;
          text?: { body?: unknown };
        };
        if (typeof m.id !== "string" || typeof m.from !== "string") continue;
        if (m.type !== "text" || typeof m.text?.body !== "string") continue;
        const contact = contacts.find(
          (c) => (c as { wa_id?: unknown })?.wa_id === m.from,
        ) as { profile?: { name?: unknown } } | undefined;
        const name = contact?.profile?.name;
        found.push({
          id: m.id,
          from: m.from.replace(/[^0-9]/g, "").slice(0, 20),
          name: typeof name === "string" ? name.slice(0, 120) : null,
          body: m.text.body.slice(0, 4000),
        });
      }
    }
  }
  return found;
}

export async function sendWhatsApp(
  to: string,
  body: string,
): Promise<Delivery> {
  const e = whatsappEnv();
  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(e.WHATSAPP_PHONE_NUMBER_ID!)}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${e.WHATSAPP_ACCESS_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (response.ok) return { delivery: "sent", deliveryError: null };
    return {
      delivery: "failed",
      deliveryError: `WhatsApp answered ${response.status}`,
    };
  } catch {
    return {
      delivery: "failed",
      deliveryError: "WhatsApp couldn't be reached",
    };
  }
}
