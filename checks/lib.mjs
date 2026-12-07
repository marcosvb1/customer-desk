// Shared pieces for the release checks: local values for the declared
// WhatsApp secrets, a fake Gateway that answers model and mail calls, and a
// way to replay a captured server-function call as another role.
import { createHmac } from "node:crypto";
import { expect } from "/home/user/oss-new/control/runtime/index.mjs";

export const WHATSAPP = {
  WHATSAPP_ACCESS_TOKEN: "local-test-access-token",
  WHATSAPP_APP_SECRET: "local-test-app-secret",
  WHATSAPP_VERIFY_TOKEN: "local-test-verify-token",
  WHATSAPP_PHONE_NUMBER_ID: "1234567890",
};

export const secretBindings = Object.fromEntries(
  Object.entries(WHATSAPP).map(([name, value]) => [
    name,
    { type: "text", value },
  ]),
);

export function signWhatsApp(body) {
  return (
    "sha256=" +
    createHmac("sha256", WHATSAPP.WHATSAPP_APP_SECRET)
      .update(body)
      .digest("hex")
  );
}

// A Gateway that answers the model with canned JSON chosen from the latest
// customer message, accepts mail, and records every call.
const FAKE_GATEWAY = `const calls = [];
function reply(content) {
  return Response.json({ id: "c1", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(content) } }] });
}
export default { async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === "/__calls") return Response.json(calls);
  const body = request.method === "GET" ? null : await request.text();
  calls.push({ method: request.method, path: url.pathname, body });
  if (url.pathname.includes("/email/")) return Response.json({ messageId: "msg-" + calls.length, status: "delivered" });
  if (url.pathname.includes("/api/ai/") && url.pathname.endsWith("/chat/completions")) {
    const last = JSON.parse(body).messages.at(-1).content;
    const latest = (last.split("LATEST CUSTOMER MESSAGE:")[1] ?? last).toLowerCase();
    if (latest.includes("opening hours") || latest.includes("open on")) return reply({ known: true, answer: "We're open Monday to Saturday, 8am to 6pm, and Sunday 9am to 2pm.", tags: ["support"], question: null });
    if (latest.includes("delivery free")) return reply({ known: true, answer: "Airport delivery is free on orders over $60.", tags: ["order"], question: null });
    if (latest.includes("birthday cake")) return reply({ known: true, answer: "Yes, we make custom birthday cakes. Order at least 48 hours ahead; a 20 cm cake starts at $45.", tags: ["order", "lead"], question: null });
    return reply({ known: false, answer: "Good question. Someone from our team will get back to you here shortly.", tags: ["lead"], question: "Do you deliver to the airport?" });
  }
  const code = "integration_not_configured";
  return Response.json({ error: "Service Unavailable", code, message: "Not configured here." }, { status: 503, headers: { "x-everyapp-error": code } });
} };`;

export const fakeGateway = {
  bindings: {
    ...secretBindings,
    EVERY_APP_GATEWAY: { type: "worker", worker: "fake-gateway" },
  },
  workers: [
    {
      config: {
        name: "fake-gateway",
        compatibilityDate: "2026-06-01",
        manifest: {
          mainModule: "g.mjs",
          modules: { "g.mjs": { type: "esm", contents: FAKE_GATEWAY } },
        },
      },
    },
  ],
};

export async function fakeCalls(runtime) {
  return (
    await (
      await runtime.mf.getWorker("fake-gateway")
    ).fetch("http://gateway/__calls")
  ).json();
}

/** Run `action` in the page and return the server-function POST it made. */
export async function captureServerFn(page, action) {
  const [request] = await Promise.all([
    page.waitForRequest(
      (r) => r.url().includes("/_serverFn/") && r.method() === "POST",
    ),
    action(),
  ]);
  const url = new URL(request.url());
  const headers = { ...(await request.allHeaders()) };
  for (const name of Object.keys(headers))
    if (/^(cookie|host|content-length|:)/i.test(name)) delete headers[name];
  return { path: url.pathname + url.search, headers, body: request.postData() };
}

/** Replay a captured call as `role` and expect a refusal. */
export async function expectRefused(runtime, call, role, label) {
  const response = await runtime.fetch(call.path, {
    role,
    method: "POST",
    headers: call.headers,
    body: call.body,
  });
  const text = await response.text();
  if (response.ok && !/"error"|Error|refused|not allowed|Only/i.test(text)) {
    throw new Error(
      `${label}: ${role} was not refused (${response.status}): ${text.slice(0, 300)}`,
    );
  }
  return text;
}

/** The hosted chat link shown on the channels page, as a path. */
export async function chatPath(runtime, page) {
  await page.goto("/channels");
  const link = page.getByTestId("chat-link");
  await expect(link).toContainText(runtime.hostname);
  return new URL((await link.textContent()).trim()).pathname;
}

export function visitorToken(seed) {
  return `visitor-${seed}-${"x".repeat(24)}`;
}

export async function postChat(runtime, path, token, body, name) {
  return runtime.fetch(`${path}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-visitor-token": token },
    body: JSON.stringify({ body, ...(name ? { name } : {}) }),
  });
}

export async function readChat(runtime, path, token) {
  const response = await runtime.fetch(`${path}/messages`, {
    headers: { "x-visitor-token": token },
  });
  return {
    status: response.status,
    json: response.status === 200 ? await response.json() : null,
  };
}

export async function poll(fn, { timeout = 15000, interval = 250 } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error("Timed out waiting for a condition");
}
