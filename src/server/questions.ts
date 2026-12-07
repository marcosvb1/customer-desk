import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  contacts,
  conversations,
  knowledgeEntries,
  openQuestions,
} from "@/db/schema";
import { addStaffMessage, contactLabel, type Actor } from "./conversations";
import { newId, now, refuse } from "./util";

export const listInput = z
  .object({ status: z.enum(["open", "answered", "dismissed"]) })
  .strict();

export async function listQuestions(
  status: z.infer<typeof listInput>["status"],
) {
  const rows = await db
    .select({
      id: openQuestions.id,
      question: openQuestions.question,
      answer: openQuestions.answer,
      status: openQuestions.status,
      createdAt: openQuestions.createdAt,
      conversationId: openQuestions.conversationId,
      channel: conversations.channel,
      name: contacts.name,
      email: contacts.email,
      phone: contacts.phone,
    })
    .from(openQuestions)
    .innerJoin(
      conversations,
      eq(conversations.id, openQuestions.conversationId),
    )
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .where(eq(openQuestions.status, status))
    .orderBy(desc(openQuestions.createdAt))
    .limit(200);
  return rows.map(({ name, email, phone, ...r }) => ({
    ...r,
    contact: contactLabel({ name, email, phone }),
  }));
}

export const answerInput = z
  .object({
    id: z.string().min(1).max(64),
    answer: z.string().trim().min(1, "Write an answer").max(4000),
  })
  .strict();

async function openQuestion(id: string) {
  const q = await db
    .select()
    .from(openQuestions)
    .where(and(eq(openQuestions.id, id), eq(openQuestions.status, "open")))
    .get();
  if (!q) refuse("This question is no longer open");
  return q;
}

/** Send the answer to the customer and keep it as learned knowledge. */
export async function answerQuestion(
  actor: Actor,
  { id, answer }: z.infer<typeof answerInput>,
) {
  const q = await openQuestion(id);
  await addStaffMessage(actor, { id: q.conversationId, body: answer });
  const at = now();
  await db.batch([
    db
      .update(openQuestions)
      .set({ status: "answered", answer, answeredBy: actor.id, closedAt: at })
      .where(eq(openQuestions.id, id)),
    db.insert(knowledgeEntries).values({
      id: newId(),
      title: q.question.slice(0, 200),
      content: answer,
      source: "learned",
      updatedBy: actor.id,
      createdAt: at,
      updatedAt: at,
    }),
  ]);
}

export async function dismissQuestion(actor: Actor, id: string) {
  await openQuestion(id);
  await db
    .update(openQuestions)
    .set({ status: "dismissed", answeredBy: actor.id, closedAt: now() })
    .where(eq(openQuestions.id, id));
}
