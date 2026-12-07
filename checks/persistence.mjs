// Persistence: what is written survives a restart. Runs with no AI provider,
// so the assistant stays off and the inbox works by hand.
import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import {
  secretBindings,
  chatPath,
  postChat,
  readChat,
  visitorToken,
} from "./lib.mjs";

const runtime = await startRuntime({ bindings: secretBindings });
try {
  let owner = await (await runtime.context("owner")).newPage();
  await owner.goto("/assistant");
  await owner.getByTestId("business-name").fill("Harbor Street Bakery");
  await owner.getByTestId("assistant-enabled").click();
  await owner.getByTestId("save-assistant").click();
  await owner.getByTestId("add-knowledge").click();
  await owner.getByTestId("knowledge-title").fill("Opening hours");
  await owner
    .getByTestId("knowledge-content")
    .fill("Monday to Saturday 8am to 6pm.");
  await owner.getByTestId("knowledge-save").click();
  await expect(owner.getByTestId("knowledge-entry")).toHaveCount(1);
  const path = await chatPath(runtime, owner);
  const token = visitorToken("persist");
  expect(
    (
      await postChat(
        runtime,
        path,
        token,
        "Do you have rye bread today?",
        "Tom Baker",
      )
    ).status,
  ).toBe(201);

  // No model is set up: no answer, the question is held for a person and the page says why.
  await owner.goto("/");
  const row = owner
    .getByTestId("conversation-row")
    .filter({ hasText: "Tom Baker" });
  await expect(row).toBeVisible();
  await expect(row.getByTestId("needs-human")).toBeVisible();
  await owner.goto("/assistant");
  await expect(owner.getByTestId("ai-off")).toBeVisible();
  await owner.goto("/");
  await row.click();
  await owner
    .getByTestId("reply-input")
    .fill("Yes, two rye loaves left. Shall I hold one?");
  await owner.getByTestId("reply-send").click();
  await expect(
    owner.locator('[data-testid="message"][data-author="member"]'),
  ).toContainText("two rye loaves");
  const threadUrl = owner.url();

  await runtime.restart();

  const chat = await readChat(runtime, path, token);
  expect(chat.status).toBe(200);
  expect(chat.json.messages.map((m) => m.body)).toEqual([
    "Do you have rye bread today?",
    "Yes, two rye loaves left. Shall I hold one?",
  ]);
  owner = await (await runtime.context("owner")).newPage();
  await owner.goto(threadUrl);
  await expect(owner.locator('[data-testid="message"]')).toHaveCount(2);
  await owner.goto("/assistant");
  await expect(owner.getByTestId("business-name")).toHaveValue(
    "Harbor Street Bakery",
  );
  await expect(
    owner.getByTestId("knowledge-entry").filter({ hasText: "Opening hours" }),
  ).toBeVisible();
  await owner.goto("/contacts");
  await expect(
    owner.getByTestId("contact-row").filter({ hasText: "Tom Baker" }),
  ).toBeVisible();
  console.log("persistence: ok");
} finally {
  await runtime.close();
}
