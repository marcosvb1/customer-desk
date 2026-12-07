// Authorization: private paths, public routes, ownership, admin-only actions,
// and no sign-in of the app's own (X001).
import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import {
  secretBindings,
  WHATSAPP,
  signWhatsApp,
  captureServerFn,
  expectRefused,
  chatPath,
  postChat,
  readChat,
  visitorToken,
} from "./lib.mjs";

const runtime = await startRuntime({ bindings: secretBindings });
try {
  await runtime.assertPrivateAccess([
    "/",
    "/questions",
    "/contacts",
    "/reminders",
    "/assistant",
    "/channels",
  ]);

  // X001: no sign-in, sign-up or password page of the app's own.
  for (const route of [
    "/login",
    "/signin",
    "/signup",
    "/register",
    "/logout",
    "/reset-password",
  ]) {
    const anonymous = await runtime.fetch(route);
    expect([401, 403]).toContain(anonymous.status);
    const member = await runtime.fetch(route, { role: "member" });
    expect(member.status).toBe(404);
  }
  const anonymousHome = await runtime.fetch("/");
  expect([401, 403]).toContain(anonymousHome.status);
  expect(anonymousHome.headers.get("location") ?? "").not.toMatch(
    /login|signin/,
  );

  const owner = await (await runtime.context("owner")).newPage();
  const member = await (await runtime.context("member")).newPage();
  const path = await chatPath(runtime, owner);

  // Public chat: only the visitor's own thread, nothing else.
  expect(
    (await readChat(runtime, "/c/not-a-real-key", visitorToken("a"))).status,
  ).toBe(404);
  expect(
    (await postChat(runtime, "/c/not-a-real-key", visitorToken("a"), "hi"))
      .status,
  ).toBe(404);
  expect((await runtime.fetch(`${path}/messages`)).status).toBe(400);
  expect((await postChat(runtime, path, "short", "hi")).status).toBe(400);
  expect(
    (await postChat(runtime, path, visitorToken("a"), "x".repeat(5000))).status,
  ).toBe(400);
  expect(
    (
      await postChat(
        runtime,
        path,
        visitorToken("a"),
        "My order number is 4411, I'm Ana",
        "Ana",
      )
    ).status,
  ).toBe(201);
  expect(
    (
      await postChat(
        runtime,
        path,
        visitorToken("b"),
        "Ben here, question about bread",
        "Ben",
      )
    ).status,
  ).toBe(201);
  const a = await readChat(runtime, path, visitorToken("a"));
  const b = await readChat(runtime, path, visitorToken("b"));
  expect(JSON.stringify(a.json)).toContain("4411");
  expect(JSON.stringify(a.json)).not.toContain("Ben here");
  expect(JSON.stringify(b.json)).not.toContain("4411");
  expect(
    (await readChat(runtime, path, visitorToken("c"))).json.messages,
  ).toEqual([]);
  for (const forbidden of [
    "owner@example.test",
    "member@example.test",
    "contactId",
    "conversationId",
    "email",
  ]) {
    expect(JSON.stringify(a.json)).not.toContain(forbidden);
  }
  // Members' pages and server functions stay closed to visitors.
  expect([401, 403]).toContain((await runtime.fetch("/contacts")).status);

  // WhatsApp webhook: signed posts only, verify token only.
  const body = JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: "1555", profile: { name: "Mallory" } }],
              messages: [
                {
                  id: "wamid.X",
                  from: "1555",
                  type: "text",
                  text: { body: "forged" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  expect(
    (
      await runtime.fetch("/hooks/whatsapp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await runtime.fetch("/hooks/whatsapp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": "sha256=" + "0".repeat(64),
        },
        body,
      })
    ).status,
  ).toBe(401);
  expect(
    (
      await runtime.fetch(
        "/hooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123",
      )
    ).status,
  ).toBe(403);
  const verified = await runtime.fetch(
    `/hooks/whatsapp?hub.mode=subscribe&hub.verify_token=${WHATSAPP.WHATSAPP_VERIFY_TOKEN}&hub.challenge=8675309`,
  );
  expect(verified.status).toBe(200);
  expect(await verified.text()).toBe("8675309");
  await owner.goto("/");
  await expect(
    owner.getByTestId("conversation-row").filter({ hasText: "Mallory" }),
  ).toHaveCount(0);
  expect(
    (
      await runtime.fetch("/hooks/whatsapp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": signWhatsApp(body),
        },
        body,
      })
    ).status,
  ).toBe(200);

  // Admin-only: assistant settings, knowledge and channels.
  await owner.goto("/assistant");
  await owner.getByTestId("business-name").fill("Corner Deli");
  const saveSettings = await captureServerFn(owner, () =>
    owner.getByTestId("save-assistant").click(),
  );
  await expect(owner.getByTestId("business-name")).toHaveValue("Corner Deli");
  await owner.getByTestId("add-knowledge").click();
  await owner.getByTestId("knowledge-title").fill("Parking");
  await owner
    .getByTestId("knowledge-content")
    .fill("Free parking behind the shop.");
  const addKnowledge = await captureServerFn(owner, () =>
    owner.getByTestId("knowledge-save").click(),
  );
  await expect(
    owner.getByTestId("knowledge-entry").filter({ hasText: "Parking" }),
  ).toBeVisible();
  await member.goto("/assistant");
  await expect(
    member.getByTestId("knowledge-entry").filter({ hasText: "Parking" }),
  ).toBeVisible();
  await expect(member.getByTestId("save-assistant")).toHaveCount(0);
  await expect(member.getByTestId("add-knowledge")).toHaveCount(0);
  await expectRefused(
    runtime,
    {
      ...saveSettings,
      body: saveSettings.body.replace("Corner Deli", "Hijacked"),
    },
    "member",
    "save assistant",
  );
  await expectRefused(runtime, addKnowledge, "member", "add knowledge");
  await owner.reload();
  await expect(owner.getByTestId("business-name")).toHaveValue("Corner Deli");
  await expect(owner.getByTestId("knowledge-entry")).toHaveCount(1);

  await owner.goto("/channels");
  await owner.getByTestId("rotate-chat-link").click();
  const rotate = await captureServerFn(owner, () =>
    owner.getByRole("button", { name: "Replace link" }).click(),
  );
  await expect(owner.getByTestId("chat-link")).not.toContainText(path);
  const current = await owner.getByTestId("chat-link").textContent();
  await member.goto("/channels");
  await expect(member.getByTestId("rotate-chat-link")).toHaveCount(0);
  await expectRefused(runtime, rotate, "member", "rotate chat link");
  await owner.reload();
  await expect(owner.getByTestId("chat-link")).toHaveText(current);

  // Takeover: only the assignee or an admin replies.
  await owner.goto("/");
  await owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Ana" })
    .click();
  await owner.getByTestId("take-over").click();
  await expect(owner.getByTestId("conversation-mode")).toContainText(
    "owner@example.test",
  );
  await owner
    .getByTestId("reply-input")
    .fill("Thanks Ana, checking order 4411 now.");
  const reply = await captureServerFn(owner, () =>
    owner.getByTestId("reply-send").click(),
  );
  await expect(
    owner.locator('[data-testid="message"][data-author="member"]'),
  ).toContainText("order 4411");
  await member.goto(owner.url());
  await expect(member.getByTestId("reply-send")).toBeDisabled();
  await expect(member.getByTestId("hand-back")).toHaveCount(0);
  await expectRefused(
    runtime,
    {
      ...reply,
      body: reply.body.replace("checking order 4411 now", "member sneaking in"),
    },
    "member",
    "reply while taken over",
  );
  await owner.reload();
  await expect(
    owner.locator('[data-testid="message"]').filter({ hasText: "sneaking" }),
  ).toHaveCount(0);

  // Notes: only the author or an admin edits or deletes.
  await owner.goto("/contacts");
  await owner
    .getByTestId("contact-row")
    .filter({ hasText: "Ana" })
    .getByRole("link")
    .first()
    .click();
  const contactUrl = owner.url();
  await member.goto(contactUrl);
  await member.getByTestId("note-input").fill("Member note about Ana's order.");
  await member.getByTestId("add-note").click();
  await expect(member.getByTestId("note")).toContainText("Member note");
  await owner.getByTestId("note-input").fill("Owner note: VIP customer.");
  await owner.getByTestId("add-note").click();
  const ownerNote = owner.getByTestId("note").filter({ hasText: "Owner note" });
  await ownerNote.getByTestId("delete-note").click();
  const deleteNote = await captureServerFn(owner, () =>
    owner.getByRole("button", { name: "Delete" }).click(),
  );
  await expect(ownerNote).toHaveCount(0);
  await owner.getByTestId("note-input").fill("Owner note: VIP customer.");
  await owner.getByTestId("add-note").click();
  await member.reload();
  const seenByMember = member
    .getByTestId("note")
    .filter({ hasText: "Owner note" });
  await expect(seenByMember).toBeVisible();
  await expect(seenByMember.getByTestId("delete-note")).toHaveCount(0);
  await expect(seenByMember.getByTestId("edit-note")).toHaveCount(0);
  const newOwnerNoteId = await seenByMember.getAttribute("data-note-id");
  const oldId = JSON.parse(JSON.stringify(deleteNote.body)).match(
    /[0-9a-f]{8}-[0-9a-f-]{27}/,
  )[0];
  await expectRefused(
    runtime,
    { ...deleteNote, body: deleteNote.body.replace(oldId, newOwnerNoteId) },
    "member",
    "delete another's note",
  );
  await owner.reload();
  await expect(
    owner.getByTestId("note").filter({ hasText: "Owner note" }),
  ).toBeVisible();
  // An admin may delete the member's note.
  const memberNote = owner
    .getByTestId("note")
    .filter({ hasText: "Member note" });
  await memberNote.getByTestId("delete-note").click();
  await owner.getByRole("button", { name: "Delete" }).click();
  await expect(memberNote).toHaveCount(0);

  // Reminders are private to their creator.
  await owner.getByTestId("reminder-text").fill("Owner's private follow-up");
  await owner.getByTestId("reminder-due").fill("2030-01-05T09:00");
  await owner.getByTestId("add-reminder").click();
  await owner.goto("/reminders");
  const ownerReminder = owner
    .getByTestId("reminder-row")
    .filter({ hasText: "Owner's private follow-up" });
  await expect(ownerReminder).toBeVisible();
  const done = await captureServerFn(owner, () =>
    ownerReminder.getByTestId("reminder-done").click(),
  );
  await expect(ownerReminder).toHaveCount(0);
  await member.goto("/reminders?status=done");
  await expect(member.getByTestId("reminder-row")).toHaveCount(0);
  await member.goto(contactUrl);
  await expect(member.getByTestId("reminder-row")).toHaveCount(0);
  // Replaying the owner's change as the member touches nothing of the owner's.
  await owner.goto("/reminders?status=done");
  const restore = owner
    .getByTestId("reminder-row")
    .filter({ hasText: "Owner's private follow-up" })
    .getByTestId("reminder-reopen");
  const reopen = await captureServerFn(owner, () => restore.click());
  await owner.goto("/reminders");
  await expect(
    owner
      .getByTestId("reminder-row")
      .filter({ hasText: "Owner's private follow-up" }),
  ).toBeVisible();
  await expectRefused(runtime, done, "member", "complete another's reminder");
  await owner.reload();
  await expect(
    owner
      .getByTestId("reminder-row")
      .filter({ hasText: "Owner's private follow-up" }),
  ).toBeVisible();
  void reopen;
  console.log("authorization: ok");
} finally {
  await runtime.close();
}
