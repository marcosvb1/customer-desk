import { env } from "cloudflare:workers";
import { refusalFromError, sendEmail } from "@every-app/sdk/server";
import { getSettings } from "./settings";
import { sendWhatsApp, whatsappConfigured } from "./whatsapp";

export type Delivery = {
  delivery: "sent" | "failed";
  deliveryError: string | null;
};

export interface DeliveryTarget {
  channel: "chat" | "email" | "whatsapp";
  subject: string | null;
  email: string | null;
  phone: string | null;
}

export function background() {
  const orgId = (env as { EVERY_APP_ORG_ID?: string }).EVERY_APP_ORG_ID;
  return {
    background: true as const,
    ...(orgId ? { organizationId: orgId } : {}),
  };
}

export function replySubject(subject: string | null): string {
  const base = subject?.trim() || "Your message";
  return /^re:/i.test(base) ? base : `Re: ${base}`;
}

/** Send a reply back on the conversation's channel. Chat visitors read it from the page. */
export async function deliver(
  target: DeliveryTarget,
  body: string,
): Promise<Delivery> {
  if (target.channel === "chat")
    return { delivery: "sent", deliveryError: null };
  if (target.channel === "email") {
    if (!target.email)
      return { delivery: "failed", deliveryError: "No email address" };
    const settings = await getSettings();
    try {
      await sendEmail({
        env,
        for: background(),
        message: {
          to: target.email,
          subject: replySubject(target.subject),
          text: body,
          ...(settings.emailAddress ? { replyTo: settings.emailAddress } : {}),
        },
      });
      return { delivery: "sent", deliveryError: null };
    } catch (error) {
      const refusal = refusalFromError(error);
      return {
        delivery: "failed",
        deliveryError:
          refusal?.code === "integration_not_configured"
            ? "Email isn't set up"
            : (refusal?.code ?? "Email failed"),
      };
    }
  }
  if (!whatsappConfigured())
    return { delivery: "failed", deliveryError: "WhatsApp isn't set up" };
  if (!target.phone)
    return { delivery: "failed", deliveryError: "No phone number" };
  return sendWhatsApp(target.phone, body);
}
