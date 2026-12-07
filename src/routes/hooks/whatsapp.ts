import { createFileRoute } from "@tanstack/react-router";
import { waitUntil } from "cloudflare:workers";
import { answerConversation } from "@/server/assistant";
import { recordInbound } from "@/server/inbound";
import { safeEqual } from "@/server/util";
import {
  parseWebhook,
  verifySignature,
  whatsappConfigured,
  whatsappEnv,
} from "@/server/whatsapp";

// Public: WhatsApp Cloud API's webhook. Off (404) until the WhatsApp
// feature's values are set; the subscription handshake needs the verify
// token, and every delivery the app secret's signature.

const MAX_BYTES = 1_000_000;

export const Route = createFileRoute("/hooks/whatsapp")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!whatsappConfigured())
          return new Response("Not found", { status: 404 });
        const url = new URL(request.url);
        const token = url.searchParams.get("hub.verify_token") ?? "";
        if (
          url.searchParams.get("hub.mode") !== "subscribe" ||
          !safeEqual(token, whatsappEnv().WHATSAPP_VERIFY_TOKEN!)
        )
          return new Response("Forbidden", { status: 403 });
        return new Response(url.searchParams.get("hub.challenge") ?? "", {
          headers: { "content-type": "text/plain" },
        });
      },
      POST: async ({ request }) => {
        if (!whatsappConfigured())
          return new Response("Not found", { status: 404 });
        const raw = await request.text();
        if (raw.length > MAX_BYTES)
          return new Response("Too large", { status: 413 });
        const ok = await verifySignature(
          raw,
          request.headers.get("x-hub-signature-256"),
          whatsappEnv().WHATSAPP_APP_SECRET!,
        );
        if (!ok) return new Response("Bad signature", { status: 401 });
        let payload: unknown;
        try {
          payload = JSON.parse(raw);
        } catch {
          return new Response("Bad JSON", { status: 400 });
        }
        for (const message of parseWebhook(payload)) {
          const stored = await recordInbound({
            channel: "whatsapp",
            threadKey: `whatsapp:${message.from}`,
            name: message.name,
            phone: message.from,
            body: message.body,
            externalId: `whatsapp:${message.id}`,
          });
          if (stored) waitUntil(answerConversation(stored.conversationId));
        }
        return Response.json({ ok: true });
      },
    },
  },
});
