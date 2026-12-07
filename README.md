# Customer Desk

One shared inbox for your website chat, email and WhatsApp, with an AI assistant that answers customers from your own business knowledge and hands off to your team when it can't.

Inspired by https://waplatforms.com

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- See every customer conversation in one inbox, filter it, reply by hand, take a conversation over from the assistant, hand it back, close and reopen it.
- Turn on an AI assistant, give it your business name and instructions, and teach it with knowledge entries you write or read from your website.
- Answer the questions the assistant couldn't, so the customer hears back and the assistant learns the answer.
- Share a hosted chat link, receive email at your inbound address and connect WhatsApp Business.
- Keep every customer as a contact with tags, notes and their conversations, searchable and sortable.
- Set private follow-up reminders that email you when due, and opt in to a daily summary email.

Left out: accounts and sign-in, which your Gateway handles; the phone voice agent; marketing content tools; Instagram and Messenger; store, payment and calendar integrations; billing and plans; an embeddable widget; voice notes, images and analytics.

## Setup

```sh
pnpm install
pnpm dev            # run locally
pnpm test           # unit tests
pnpm run deploy     # deploy behind your EveryApp Gateway
pnpm everyapp configure customer-desk
```

Everything below is optional; the inbox and the chat link work without it.

- AI assistant: an OpenRouter key on the Gateway (`pnpm everyapp provider add openrouter`). Writes the assistant's answers, tags contacts and reads web pages into knowledge.
- Email: the Gateway's email sender, for replies, reminders and summaries. To receive mail, route an address to the app with `pnpm everyapp email set --inbound support@yourdomain.com`.
- WhatsApp, from your Meta app with the WhatsApp product:
  - `WHATSAPP_PHONE_NUMBER_ID`: the number messages are sent from.
  - `WHATSAPP_ACCESS_TOKEN`: a system user token with `whatsapp_business_messaging`.
  - `WHATSAPP_APP_SECRET`: checks that webhook deliveries come from Meta.
  - `WHATSAPP_VERIFY_TOKEN`: generated for you; paste it into the webhook's Verify token, with `<app url>/hooks/whatsapp` as the callback URL.

The checks in `checks/` run against a packaged release with a stand-in Gateway; real model calls, mail delivery and the WhatsApp Cloud API were not exercised.

## Limitations

- The chat is a hosted page you link to; it can't be embedded in your site.
- Only text is handled: attachments, voice notes and images are ignored.
- Reading a website takes one page at a time.
- New messages appear by polling every few seconds.
- The daily summary goes out at 07:00 UTC and covers the previous UTC day.
