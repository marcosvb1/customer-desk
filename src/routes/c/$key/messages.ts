import { createFileRoute } from "@tanstack/react-router";
import { and, eq, gte, sql } from "drizzle-orm";
import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import { db } from "@/db";
import { messages } from "@/db/schema";
import { answerConversation } from "@/server/assistant";
import {
  openChat,
  TOKEN_PATTERN,
  visitorConversation,
  visitorMessages,
} from "@/server/chat";
import { recordInbound } from "@/server/inbound";

// Public: a visitor on the hosted chat page reads and writes their own
// thread. The thread is found only from the token their browser keeps, on
// the install's live chat link; nothing else is exposed.

const postBody = z
  .object({
    body: z.string().trim().min(1).max(2000),
    name: z.string().trim().max(120).optional(),
  })
  .strict();

const PER_TEN_MINUTES = 30;

async function context(request: Request, key: string) {
  const settings = await openChat(key);
  if (!settings)
    return { error: Response.json({ error: "Not found" }, { status: 404 }) };
  const token = request.headers.get("x-visitor-token") ?? "";
  if (!TOKEN_PATTERN.test(token))
    return {
      error: Response.json({ error: "Missing visitor token" }, { status: 400 }),
    };
  return { settings, visitor: await visitorConversation(token) };
}

export const Route = createFileRoute("/c/$key/messages")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const found = await context(request, params.key);
        if ("error" in found) return found.error;
        return Response.json(
          {
            businessName: found.settings.businessName,
            messages: await visitorMessages(found.visitor.conversationId),
          },
          { headers: { "cache-control": "no-store" } },
        );
      },
      POST: async ({ request, params }) => {
        const found = await context(request, params.key);
        if ("error" in found) return found.error;
        const parsed = postBody.safeParse(
          await request.json().catch(() => null),
        );
        if (!parsed.success)
          return Response.json(
            { error: "Write a message of up to 2000 characters" },
            { status: 400 },
          );
        const { conversationId, tokenHash } = found.visitor;
        if (conversationId) {
          const recent = await db
            .select({ n: sql<number>`count(*)` })
            .from(messages)
            .where(
              and(
                eq(messages.conversationId, conversationId),
                eq(messages.author, "customer"),
                gte(
                  messages.createdAt,
                  new Date(Date.now() - 600_000).toISOString(),
                ),
              ),
            )
            .get();
          if ((recent?.n ?? 0) >= PER_TEN_MINUTES)
            return Response.json(
              { error: "Too many messages. Try again in a few minutes." },
              { status: 429 },
            );
        }
        const stored = await recordInbound({
          channel: "chat",
          threadKey: `chat:${tokenHash}`,
          name: parsed.data.name || null,
          body: parsed.data.body,
          conversationId,
          visitorHash: conversationId ? null : tokenHash,
        });
        if (stored) waitUntil(answerConversation(stored.conversationId));
        return Response.json({ ok: true }, { status: 201 });
      },
    },
  },
});
