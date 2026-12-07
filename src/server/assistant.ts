import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  contactTags,
  contacts,
  conversations,
  knowledgeEntries,
  messages,
  openQuestions,
} from "@/db/schema";
import { completeJson } from "./ai";
import { deliver } from "./delivery";
import { getSettings, updateSettings } from "./settings";
import { newId, now } from "./util";

export const AUTO_TAGS = ["lead", "appointment", "order", "support"] as const;
const KNOWLEDGE_LIMIT = 40_000;

export interface AssistantAnswer {
  known: boolean;
  answer: string;
  tags: string[];
  question: string | null;
}

/** The model's reply, or null when it isn't the shape asked for. */
export function readAnswer(json: unknown): AssistantAnswer | null {
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown>;
  if (typeof o.answer !== "string" || !o.answer.trim()) return null;
  const tags = Array.isArray(o.tags)
    ? o.tags.filter((t): t is string =>
        (AUTO_TAGS as readonly unknown[]).includes(t),
      )
    : [];
  return {
    known: o.known !== false,
    answer: o.answer.trim().slice(0, 4000),
    tags: [...new Set(tags)],
    question:
      typeof o.question === "string" && o.question.trim()
        ? o.question.trim().slice(0, 500)
        : null,
  };
}

export async function knowledgeText(): Promise<string> {
  const entries = await db
    .select({
      title: knowledgeEntries.title,
      content: knowledgeEntries.content,
    })
    .from(knowledgeEntries)
    .orderBy(desc(knowledgeEntries.updatedAt));
  let text = "";
  for (const e of entries) {
    const piece = `## ${e.title}\n${e.content}\n\n`;
    if (text.length + piece.length > KNOWLEDGE_LIMIT) break;
    text += piece;
  }
  return text.trim();
}

function systemPrompt(
  business: string,
  instructions: string,
  knowledge: string,
) {
  return [
    `You answer customers for ${business || "a small business"} on its behalf.`,
    "Use ONLY the facts in the KNOWLEDGE below. Never invent prices, hours, products, policies or promises.",
    "Always write in the same language as the customer's latest message.",
    "If the KNOWLEDGE does not answer the latest message, or the business's instructions say a person should handle it, set known to false and write a short, friendly answer telling the customer that a person from the team will follow up here.",
    "Greetings and thanks need no knowledge: answer them with known true.",
    'Reply with one JSON object: {"known": boolean, "answer": string, "tags": string[], "question": string|null}.',
    `tags: those that fit what the customer said so far, from ${AUTO_TAGS.join(", ")} (lead: interested in buying; appointment: wants to book or visit; order: placing or asking about an order; support: needs help or information).`,
    "question: when known is false, the customer's question in one short sentence; otherwise null.",
    instructions ? `\nTHE BUSINESS'S INSTRUCTIONS:\n${instructions}` : "",
    `\nKNOWLEDGE:\n${knowledge || "(empty)"}`,
  ].join("\n");
}

/**
 * Answer the conversation's latest customer message when the assistant is
 * on and the conversation is the assistant's. A message nobody will answer
 * automatically is flagged for a person.
 */
export async function answerConversation(
  conversationId: string,
): Promise<void> {
  const conv = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .get();
  if (!conv || conv.status === "closed" || conv.mode === "human") return;
  const settings = await getSettings();
  const flag = () =>
    db
      .update(conversations)
      .set({ needsHuman: true })
      .where(eq(conversations.id, conversationId));
  if (!settings.assistantEnabled) {
    await flag();
    return;
  }
  const thread = await db
    .select({ author: messages.author, body: messages.body })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(20);
  thread.reverse();
  const latest = thread.at(-1);
  if (!latest || latest.author !== "customer") return;
  const transcript = thread
    .slice(0, -1)
    .map(
      (m) => `${m.author === "customer" ? "Customer" : "Business"}: ${m.body}`,
    )
    .join("\n");
  const result = await completeJson([
    {
      role: "system",
      content: systemPrompt(
        settings.businessName,
        settings.instructions,
        await knowledgeText(),
      ),
    },
    {
      role: "user",
      content: `${transcript ? `CONVERSATION SO FAR:\n${transcript}\n\n` : ""}LATEST CUSTOMER MESSAGE:\n${latest.body}`,
    },
  ]);
  if (!result.ok) {
    await updateSettings({
      aiStatus:
        result.reason === "not_configured" ? "not_configured" : "failed",
      aiStatusAt: now(),
    });
    await flag();
    return;
  }
  const answer = readAnswer(result.json);
  if (!answer) {
    await updateSettings({ aiStatus: "failed", aiStatusAt: now() });
    await flag();
    return;
  }
  // A person took over or closed it while the model was writing.
  const current = await db
    .select({ mode: conversations.mode, status: conversations.status })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .get();
  if (!current || current.mode === "human" || current.status === "closed")
    return;
  const contact = (await db
    .select()
    .from(contacts)
    .where(eq(contacts.id, conv.contactId))
    .get())!;
  const sent = await deliver(
    {
      channel: conv.channel,
      subject: conv.subject,
      email: contact.email,
      phone: contact.phone,
    },
    answer.answer,
  );
  const at = now();
  await db.batch([
    db.insert(messages).values({
      id: newId(),
      conversationId,
      author: "ai",
      body: answer.answer,
      delivery: sent.delivery,
      deliveryError: sent.deliveryError,
      createdAt: at,
    }),
    db
      .update(conversations)
      .set({ lastMessageAt: at, ...(answer.known ? {} : { needsHuman: true }) })
      .where(eq(conversations.id, conversationId)),
    ...answer.tags.map((tag) =>
      db
        .insert(contactTags)
        .values({ contactId: conv.contactId, tag, source: "ai", createdAt: at })
        .onConflictDoNothing(),
    ),
    ...(answer.known
      ? []
      : [
          db.insert(openQuestions).values({
            id: newId(),
            conversationId,
            question: answer.question ?? latest.body.slice(0, 500),
            createdAt: at,
          }),
        ]),
  ]);
  if (settings.aiStatus !== "ok")
    await updateSettings({ aiStatus: "ok", aiStatusAt: at });
}
