import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "customer-desk",
  name: "Customer Desk",
  description:
    "A shared inbox for website chat, email and WhatsApp, with an AI assistant that answers from your business knowledge and a small customer CRM.",
  icon: "/icon.svg",
  access: "everyone",
  resources: {
    d1: ["DB"],
  },
  public: [
    // The hosted chat page, its data, and its files: customers write without signing in.
    { path: "/c/:key" },
    { path: "/c/:key/messages", methods: ["GET", "POST"] },
    // WhatsApp Cloud API delivers messages here (signed with the app secret).
    { path: "/hooks/whatsapp", methods: ["GET", "POST"] },
  ],
  publicAssets: ["/assets/**", "/icon.svg"],
  email: { inbound: true },
  providers: [
    {
      id: "openrouter",
      why: "Writes the assistant's answers, tags contacts and reads your website into knowledge entries.",
      docs: "https://openrouter.ai/settings/keys",
    },
  ],
  ai: { models: ["openai/gpt-4.1-mini"] },
  capabilities: {
    email: {
      access: "write",
      why: "Sends replies to email conversations, due reminders and the daily summary.",
    },
  },
  features: {
    assistant: {
      name: "AI assistant",
      why: "Answers customers from your knowledge base.",
      providers: ["openrouter"],
      steps: [
        "Add an OpenRouter key: `pnpm everyapp provider add openrouter`.",
      ],
    },
    email: {
      name: "Email",
      why: "Replies to email conversations and sends reminders and daily summaries.",
      capabilities: ["email"],
      steps: [
        "Set up the Gateway's sender: https://everyapp.com/docs/agent/setup/email",
        "To receive mail, route an address to the app: `pnpm everyapp email set --inbound support@yourdomain.com`.",
      ],
    },
    whatsapp: {
      name: "WhatsApp",
      why: "Receives and answers WhatsApp messages through your WhatsApp Business Cloud API app.",
      steps: [
        "Create a Meta app with the WhatsApp product: https://developers.facebook.com/apps",
        "In WhatsApp → Configuration, set the callback URL to {appUrl}/hooks/whatsapp, paste the verify token below, and subscribe to `messages`.",
      ],
      settings: [
        {
          name: "WHATSAPP_PHONE_NUMBER_ID",
          how: "WhatsApp → API Setup → Phone number ID",
        },
      ],
      secrets: [
        {
          name: "WHATSAPP_ACCESS_TOKEN",
          how: "A permanent system user token with whatsapp_business_messaging",
        },
        {
          name: "WHATSAPP_APP_SECRET",
          how: "App settings → Basic → App secret",
        },
        {
          name: "WHATSAPP_VERIFY_TOKEN",
          generate: true,
          how: "Paste this into the webhook's Verify token",
        },
      ],
    },
  },
});
