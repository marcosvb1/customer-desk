import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { answerConversation } from "@/server/assistant";
import { sendDailySummaries, sendDueReminders } from "@/server/cron";
import { recordInbound } from "@/server/inbound";
import { parseEmail, threadSubject } from "@/server/mime";
import { updateSettings } from "@/server/settings";
import { now } from "@/server/util";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401).
const app = everyApp<Env>(async (request) => tanstackEntry.fetch(request));

const MAX_EMAIL_BYTES = 2_000_000;

export default {
  ...app,

  /** Mail to the app's inbound address opens or continues a conversation. */
  async email(
    message: ForwardableEmailMessage,
    _env: Env,
    ctx: ExecutionContext,
  ) {
    if (message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject("Message too large");
      return;
    }
    const raw = await new Response(message.raw).text();
    const mail = parseEmail(raw);
    const from = mail.fromAddress ?? message.from.toLowerCase();
    if (!from || !mail.text) return;
    // Don't answer bounces and auto-replies.
    if (/^(mailer-daemon|postmaster|no-?reply)@/i.test(from)) return;
    if (
      /auto-(replied|generated)/i.test(
        message.headers.get("auto-submitted") ?? "",
      )
    )
      return;
    await updateSettings({
      emailAddress: message.to.toLowerCase(),
      emailLastAt: now(),
    });
    const stored = await recordInbound({
      channel: "email",
      threadKey: `email:${from}|${threadSubject(mail.subject)}`,
      name: mail.fromName,
      email: from,
      subject: mail.subject || null,
      body: mail.text.slice(0, 20_000),
      externalId: mail.messageId ? `email:${mail.messageId}` : null,
    });
    if (stored) ctx.waitUntil(answerConversation(stored.conversationId));
  },

  async scheduled(
    controller: ScheduledController,
    _env: Env,
    ctx: ExecutionContext,
  ) {
    if (controller.cron === "0 7 * * *") ctx.waitUntil(sendDailySummaries());
    else ctx.waitUntil(sendDueReminders());
  },
};
