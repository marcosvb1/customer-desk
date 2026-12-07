import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { sendEmail } from "@every-app/sdk/server";
import { db } from "@/db";
import {
  contactTags,
  members,
  messages,
  openQuestions,
  reminders,
} from "@/db/schema";
import { contactLabel } from "./conversations";
import { background } from "./delivery";
import { dueUnnotified } from "./reminders";
import { getSettings } from "./settings";
import { now } from "./util";

/** Mail each due reminder to its creator once, and mark it sent. */
export async function sendDueReminders(): Promise<void> {
  const due = await dueUnnotified(now());
  if (!due.length) return;
  const owners = await db
    .select({ userId: members.userId, email: members.email })
    .from(members)
    .where(
      inArray(members.userId, [...new Set(due.map((r) => r.ownerUserId))]),
    );
  const emailOf = new Map(owners.map((o) => [o.userId, o.email]));
  for (const reminder of due) {
    const to = emailOf.get(reminder.ownerUserId);
    let result: "sent" | "not_sent" = "not_sent";
    if (to) {
      try {
        await sendEmail({
          env,
          for: background(),
          message: {
            to,
            subject: `Reminder: ${reminder.text.slice(0, 120)}`,
            text: `${reminder.text}\n\nContact: ${contactLabel(reminder)}\nDue: ${reminder.dueAt.replace("T", " ").slice(0, 16)} UTC`,
          },
        });
        result = "sent";
      } catch {
        result = "not_sent";
      }
    }
    await db
      .update(reminders)
      .set({ notifiedAt: now(), notifyResult: result })
      .where(eq(reminders.id, reminder.id));
  }
}

export interface DaySummary {
  conversations: number;
  byAssistant: number;
  byTeam: number;
  newLeads: number;
  openQuestions: number;
}

/** Yesterday (UTC) in numbers. */
export async function summarize(day: string): Promise<DaySummary> {
  const from = `${day}T00:00:00.000Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const active = await db
    .select({
      id: messages.conversationId,
      staff: sql<number>`sum(case when ${messages.author} = 'member' then 1 else 0 end)`,
      ai: sql<number>`sum(case when ${messages.author} = 'ai' then 1 else 0 end)`,
    })
    .from(messages)
    .where(and(gte(messages.createdAt, from), lt(messages.createdAt, to)))
    .groupBy(messages.conversationId);
  const leads = await db
    .select({ n: sql<number>`count(*)` })
    .from(contactTags)
    .where(
      and(
        eq(contactTags.tag, "lead"),
        gte(contactTags.createdAt, from),
        lt(contactTags.createdAt, to),
      ),
    )
    .get();
  const open = await db
    .select({ n: sql<number>`count(*)` })
    .from(openQuestions)
    .where(eq(openQuestions.status, "open"))
    .get();
  return {
    conversations: active.length,
    byAssistant: active.filter((c) => c.ai > 0 && c.staff === 0).length,
    byTeam: active.filter((c) => c.staff > 0).length,
    newLeads: leads?.n ?? 0,
    openQuestions: open?.n ?? 0,
  };
}

export function summaryText(day: string, s: DaySummary, business: string) {
  return [
    `${business ? `${business}: ` : ""}${day}`,
    "",
    `Conversations: ${s.conversations}`,
    `Answered by the assistant alone: ${s.byAssistant}`,
    `Handled by your team: ${s.byTeam}`,
    `New leads: ${s.newLeads}`,
    `Open questions waiting: ${s.openQuestions}`,
  ].join("\n");
}

/** Mail yesterday's summary to each member who asked for it, once a day. */
export async function sendDailySummaries(at = new Date()): Promise<void> {
  const day = new Date(at.getTime() - 86_400_000).toISOString().slice(0, 10);
  const recipients = await db
    .select({
      userId: members.userId,
      email: members.email,
      last: members.lastSummaryOn,
    })
    .from(members)
    .where(eq(members.dailySummary, true));
  const pending = recipients.filter((r) => r.last !== day);
  if (!pending.length) return;
  const summary = await summarize(day);
  const { businessName } = await getSettings();
  const text = summaryText(day, summary, businessName);
  // Mark first, so a failure never mails the same day twice.
  await db
    .update(members)
    .set({ lastSummaryOn: day })
    .where(
      inArray(
        members.userId,
        pending.map((r) => r.userId),
      ),
    );
  for (const r of pending) {
    try {
      await sendEmail({
        env,
        for: background(),
        message: { to: r.email, subject: `Daily summary for ${day}`, text },
      });
    } catch {
      // Email isn't set up; the next day's run tries again.
    }
  }
}
