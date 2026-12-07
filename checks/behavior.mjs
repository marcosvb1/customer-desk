// Behavior: every frozen feature's main path, through the packaged release.
import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import {
  fakeGateway,
  fakeCalls,
  chatPath,
  postChat,
  readChat,
  visitorToken,
  signWhatsApp,
  poll,
} from "./lib.mjs";

const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
yesterday.setUTCHours(12, 0, 0, 0);
const y = yesterday.toISOString();

const runtime = await startRuntime({
  ...fakeGateway,
  // A wholesale enquiry that arrived by email yesterday, for the email reply and the daily summary.
  setup: async ({ mf }) => {
    const db = await mf.getD1Database("DB", "validation-app");
    await db.batch([
      db
        .prepare(
          "INSERT INTO contacts (id, name, email, channel, created_at, updated_at, last_seen_at) VALUES ('c-daniel', 'Daniel Kim', 'daniel@example.net', 'email', ?1, ?1, ?1)",
        )
        .bind(y),
      db
        .prepare(
          "INSERT INTO contact_tags (contact_id, tag, source, created_at) VALUES ('c-daniel', 'lead', 'ai', ?1)",
        )
        .bind(y),
      db
        .prepare(
          "INSERT INTO conversations (id, contact_id, channel, status, mode, needs_human, subject, thread_key, last_message_at, created_at) VALUES ('conv-daniel', 'c-daniel', 'email', 'open', 'ai', 0, 'Wholesale bread order', 'email:daniel@example.net|wholesale bread order', ?1, ?1)",
        )
        .bind(y),
      db
        .prepare(
          "INSERT INTO messages (id, conversation_id, author, body, created_at) VALUES ('m-daniel', 'conv-daniel', 'customer', 'Hello, could you supply 30 sourdough loaves every Friday for our cafe?', ?1)",
        )
        .bind(y),
    ]);
  },
});

try {
  const owner = await (await runtime.context("owner")).newPage();

  // F002: the admin sets up the assistant and its knowledge.
  await owner.goto("/assistant");
  await runtime.assertBackLink(owner);
  await owner.getByTestId("business-name").fill("Harbor Street Bakery");
  await owner
    .getByTestId("assistant-instructions")
    .fill("Be warm and brief. Hand custom wedding orders to a person.");
  await owner.getByTestId("assistant-enabled").click();
  await owner.getByTestId("save-assistant").click();
  await expect(owner.getByTestId("assistant-status")).toHaveText(/On/);
  await owner.reload();
  await expect(owner.getByTestId("business-name")).toHaveValue(
    "Harbor Street Bakery",
  );

  async function addEntry(title, content) {
    await owner.getByTestId("add-knowledge").click();
    await owner.getByTestId("knowledge-title").fill(title);
    await owner.getByTestId("knowledge-content").fill(content);
    await owner.getByTestId("knowledge-save").click();
    await expect(
      owner.getByTestId("knowledge-entry").filter({ hasText: title }),
    ).toBeVisible();
  }
  await addEntry(
    "Opening hours",
    "Monday to Saturday 8am to 6pm. Sunday 9am to 2pm.",
  );
  await addEntry(
    "Custom cakes",
    "Birthday cakes to order, 48 hours notice. 20 cm from $45.",
  );
  await addEntry("Spring promo", "Free coffee with any loaf until April.");
  const promo = owner
    .getByTestId("knowledge-entry")
    .filter({ hasText: "Spring promo" });
  await promo.getByTestId("edit-knowledge").click();
  await owner
    .getByTestId("knowledge-content")
    .fill("Free coffee with any loaf until May.");
  await owner.getByTestId("knowledge-save").click();
  await expect(promo).toContainText("until May");
  await promo.getByTestId("delete-knowledge").click();
  await owner.getByRole("button", { name: "Delete" }).click();
  await expect(promo).toHaveCount(0);
  // Reading a website that can't be reached is a state on the page.
  await owner.getByTestId("website-url").fill("https://bakery.invalid/");
  await owner.getByTestId("import-website").click();
  await expect(owner.getByTestId("import-error")).toBeVisible();

  // F004: the channels page shows each channel and the addresses to paste.
  const path = await chatPath(runtime, owner);
  await expect(owner.getByTestId("email-status")).toBeVisible();
  await expect(owner.getByTestId("whatsapp-status")).toHaveText(/On/);
  await expect(owner.getByTestId("whatsapp-webhook-url")).toHaveText(
    `http://${runtime.hostname}/hooks/whatsapp`,
  );

  // F004 + F002: a visitor writes on the hosted chat page and the assistant answers live.
  const visitorContext = await runtime.context(null);
  const visitor = await visitorContext.newPage();
  await visitor.goto(path);
  await visitor.getByTestId("chat-name").fill("Maya Lopez");
  await visitor
    .getByTestId("chat-input")
    .fill("Hi! What are your opening hours on Sunday?");
  await visitor.getByTestId("chat-send").click();
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="ai"]'),
  ).toContainText("Sunday 9am to 2pm");
  await visitor.reload();
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="customer"]'),
  ).toContainText("opening hours");

  // F003: a question the knowledge base can't answer is held for a person.
  await visitor
    .getByTestId("chat-input")
    .fill("Do you deliver to the airport?");
  await visitor.getByTestId("chat-send").click();
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="ai"]'),
  ).toHaveCount(2);
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="ai"]').last(),
  ).toContainText("get back to you");

  // F001: the shared inbox, newest first, filterable, flagged for a person.
  await owner.goto("/");
  const maya = owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Maya Lopez" });
  await expect(maya).toBeVisible();
  await expect(maya.getByTestId("needs-human")).toBeVisible();
  await expect(owner.getByTestId("conversation-row").first()).toContainText(
    "Maya Lopez",
  );
  await owner.goto("/?channel=email");
  await expect(owner.getByTestId("conversation-row")).toHaveCount(1);
  await expect(owner.getByTestId("conversation-row")).toContainText(
    "Daniel Kim",
  );
  await owner.goto("/?status=closed");
  await expect(owner.getByTestId("conversation-row")).toHaveCount(0);
  await owner.goto("/?needs=1");
  await expect(owner.getByTestId("conversation-row")).toHaveCount(1);

  // F003: answer the open question; the customer gets it live and it becomes knowledge.
  await owner.goto("/questions");
  const question = owner
    .getByTestId("question-row")
    .filter({ hasText: "Do you deliver to the airport?" });
  await expect(question).toBeVisible();
  await question.getByTestId("answer-question").click();
  await owner
    .getByTestId("question-answer")
    .fill("Yes, we deliver to the airport terminal for orders over $60.");
  await owner.getByTestId("question-answer-send").click();
  await expect(question).toHaveCount(0);
  await owner.goto("/questions?status=answered");
  await expect(
    owner.getByTestId("question-row").filter({ hasText: "airport terminal" }),
  ).toBeVisible();
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="member"]'),
  ).toContainText("airport terminal");
  await owner.goto("/assistant");
  await expect(
    owner
      .getByTestId("knowledge-entry")
      .filter({ hasText: "airport terminal" }),
  ).toContainText("Learned");
  // The learned entry goes to the model with the next question.
  const aiCallsBefore = (await fakeCalls(runtime)).filter((c) =>
    c.path.includes("/api/ai/"),
  ).length;
  await visitor.getByTestId("chat-input").fill("Is the airport delivery free?");
  await visitor.getByTestId("chat-send").click();
  await expect(
    visitor.locator('[data-testid="chat-message"][data-author="ai"]'),
  ).toHaveCount(3);
  const aiCalls = (await fakeCalls(runtime)).filter((c) =>
    c.path.includes("/api/ai/"),
  );
  expect(aiCalls.length).toBe(aiCallsBefore + 1);
  expect(aiCalls.at(-1).body).toContain("airport terminal for orders over $60");

  // F001: the thread, take over, live messages both ways, hand back, close and reopen.
  await owner.goto("/");
  await owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Maya Lopez" })
    .click();
  await expect(
    owner.locator('[data-testid="message"][data-author="customer"]').first(),
  ).toContainText("opening hours");
  await expect(
    owner.locator('[data-testid="message"][data-author="ai"]').first(),
  ).toBeVisible();
  await owner.getByTestId("take-over").click();
  await expect(owner.getByTestId("conversation-mode")).toContainText(
    "owner@example.test",
  );
  const callsBeforeHuman = (await fakeCalls(runtime)).filter((c) =>
    c.path.includes("/api/ai/"),
  ).length;
  await visitor
    .getByTestId("chat-input")
    .fill("Can I order a birthday cake for Saturday?");
  await visitor.getByTestId("chat-send").click();
  await expect(
    owner.locator('[data-testid="message"][data-author="customer"]').last(),
  ).toContainText("birthday cake for Saturday");
  await owner
    .getByTestId("reply-input")
    .fill(
      "Of course, Maya. A 20 cm chocolate cake is set aside for Saturday pickup.",
    );
  await owner.getByTestId("reply-send").click();
  await expect(
    visitor
      .locator('[data-testid="chat-message"][data-author="member"]')
      .last(),
  ).toContainText("chocolate cake is set aside");
  expect(
    (await fakeCalls(runtime)).filter((c) => c.path.includes("/api/ai/"))
      .length,
  ).toBe(callsBeforeHuman);
  await owner.getByTestId("hand-back").click();
  await expect(owner.getByTestId("conversation-mode")).toHaveText(/Assistant/);
  await owner.getByTestId("close-conversation").click();
  await expect(owner.getByTestId("conversation-status")).toHaveText(/Closed/);
  await owner.goto("/?status=closed");
  await expect(
    owner.getByTestId("conversation-row").filter({ hasText: "Maya Lopez" }),
  ).toBeVisible();
  await owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Maya Lopez" })
    .click();
  await owner.getByTestId("reopen-conversation").click();
  await expect(owner.getByTestId("conversation-status")).toHaveText(/Open/);
  const mayaUrl = owner.url();

  // F004: an email conversation is answered by email.
  await owner.goto("/");
  await owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Daniel Kim" })
    .click();
  await owner
    .getByTestId("reply-input")
    .fill(
      "Hi Daniel, yes: 30 sourdough loaves every Friday works. I'll send a price list today.",
    );
  await owner.getByTestId("reply-send").click();
  await expect(
    owner.locator('[data-testid="message"][data-author="member"]'),
  ).toContainText("30 sourdough loaves");
  const mail = await poll(async () =>
    (await fakeCalls(runtime)).find(
      (c) =>
        c.path.includes("/email/") && c.body.includes("daniel@example.net"),
    ),
  );
  expect(JSON.parse(mail.body).subject).toBe("Re: Wholesale bread order");

  // F004: WhatsApp messages arrive through the signed webhook.
  const hook = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [
                { wa_id: "15551234567", profile: { name: "Priya Shah" } },
              ],
              messages: [
                {
                  id: "wamid.TEST1",
                  from: "15551234567",
                  type: "text",
                  text: { body: "Are you open on Easter Monday?" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  for (let i = 0; i < 2; i++) {
    const delivered = await runtime.fetch("/hooks/whatsapp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signWhatsApp(hook),
      },
      body: hook,
    });
    expect(delivered.status).toBe(200);
  }
  await owner.goto("/?channel=whatsapp");
  const priya = owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Priya Shah" });
  await expect(priya).toBeVisible();
  await priya.click();
  await expect(
    owner.locator('[data-testid="message"][data-author="customer"]'),
  ).toHaveCount(1);

  // F005: contacts are made from every channel, tagged, searchable and editable.
  await owner.goto("/contacts");
  await expect(owner.getByTestId("contact-row")).toHaveCount(3);
  await owner.getByTestId("contact-search").fill("maya");
  await expect(owner.getByTestId("contact-row")).toHaveCount(1);
  await owner.goto("/contacts?tag=lead");
  await expect(
    owner.getByTestId("contact-row").filter({ hasText: "Daniel Kim" }),
  ).toBeVisible();
  await owner.goto("/contacts?sort=name");
  await expect(owner.getByTestId("contact-row").first()).toContainText(
    "Daniel Kim",
  );
  await owner.goto("/contacts");
  await owner
    .getByTestId("contact-row")
    .filter({ hasText: "Maya Lopez" })
    .getByRole("link")
    .first()
    .click();
  await expect(
    owner.getByTestId("contact-tag").filter({ hasText: "support" }),
  ).toBeVisible();
  await expect(owner.getByTestId("contact-conversation")).toHaveCount(1);
  await owner.getByTestId("contact-email").fill("maya.lopez@example.com");
  await owner.getByTestId("save-contact").click();
  await owner.getByTestId("add-tag").fill("wholesale");
  await owner.getByTestId("add-tag").press("Enter");
  await expect(
    owner.getByTestId("contact-tag").filter({ hasText: "wholesale" }),
  ).toBeVisible();
  await owner
    .getByTestId("contact-tag")
    .filter({ hasText: "support" })
    .getByRole("button")
    .click();
  await expect(
    owner.getByTestId("contact-tag").filter({ hasText: "support" }),
  ).toHaveCount(0);
  await owner.getByTestId("note-input").fill("Prefers pickup after 4pm.");
  await owner.getByTestId("add-note").click();
  await expect(owner.getByTestId("note")).toContainText(
    "Prefers pickup after 4pm.",
  );
  await owner.reload();
  await expect(owner.getByTestId("contact-email")).toHaveValue(
    "maya.lopez@example.com",
  );

  // F006: a reminder comes due, is mailed to its creator, then done.
  await owner
    .getByTestId("reminder-text")
    .fill("Call Maya to confirm the Saturday cake");
  await owner.getByTestId("reminder-due").fill("2026-01-05T09:00");
  await owner.getByTestId("add-reminder").click();
  await expect(owner.getByTestId("reminder-row")).toContainText("Call Maya");
  await runtime.scheduled("* * * * *");
  const reminderMail = await poll(async () =>
    (await fakeCalls(runtime)).find(
      (c) =>
        c.path.includes("/email/") && c.body.includes("Call Maya to confirm"),
    ),
  );
  expect(JSON.parse(reminderMail.body).to).toContain("owner@example.test");
  await owner.goto("/reminders");
  const reminder = owner
    .getByTestId("reminder-row")
    .filter({ hasText: "Call Maya" });
  await expect(reminder).toContainText("Emailed");
  await reminder.getByTestId("reminder-done").click();
  await expect(reminder).toHaveCount(0);
  await owner.goto("/reminders?status=done");
  await expect(
    owner.getByTestId("reminder-row").filter({ hasText: "Call Maya" }),
  ).toBeVisible();
  await owner.getByTestId("daily-summary").click();
  await expect(owner.getByTestId("daily-summary")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await runtime.scheduled("0 7 * * *");
  const summary = await poll(async () =>
    (await fakeCalls(runtime)).find(
      (c) => c.path.includes("/email/") && /summary/i.test(c.body),
    ),
  );
  const summaryBody = JSON.parse(summary.body);
  expect(summaryBody.to).toContain("owner@example.test");
  expect(summaryBody.text).toContain("Conversations: 1");
  expect(summaryBody.text).toContain("New leads: 1");

  // F004: the admin turns the chat link off and on, and replaces it.
  await owner.goto("/channels");
  await owner.getByTestId("chat-enabled").click();
  await expect
    .poll(
      async () => (await readChat(runtime, path, visitorToken("v1"))).status,
    )
    .toBe(404);
  await owner.getByTestId("chat-enabled").click();
  await expect
    .poll(
      async () => (await readChat(runtime, path, visitorToken("v1"))).status,
    )
    .toBe(200);
  await owner.getByTestId("rotate-chat-link").click();
  await owner.getByRole("button", { name: "Replace link" }).click();
  await expect(owner.getByTestId("chat-link")).not.toContainText(path);
  expect((await readChat(runtime, path, visitorToken("v1"))).status).toBe(404);
  const newPath = new URL(
    (await owner.getByTestId("chat-link").textContent()).trim(),
  ).pathname;
  expect(
    (await postChat(runtime, newPath, visitorToken("v2"), "Hello again"))
      .status,
  ).toBe(201);

  // Phone-sized smoke.
  const phone = await (
    await runtime.context("member", {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: "Inbox" })).toBeVisible();
  await expect(phone.getByTestId("conversation-row").first()).toBeVisible();
  const phoneVisitor = await (
    await runtime.context(null, {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  await phoneVisitor.goto(newPath);
  await expect(phoneVisitor.getByTestId("chat-input")).toBeVisible();

  // The journey's result: the conversation the team and the assistant handled.
  await owner.setViewportSize({ width: 1280, height: 800 });
  await owner.goto(mayaUrl);
  await expect(
    owner.locator('[data-testid="message"][data-author="member"]').last(),
  ).toContainText("chocolate cake");
  await runtime.screenshot(owner);
  console.log("behavior: ok");
} finally {
  await runtime.close();
}
