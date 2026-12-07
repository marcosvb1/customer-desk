import { env } from "cloudflare:workers";
import {
  aiBaseUrl,
  createGatewayFetch,
  gatewayRefusal,
  refusalFromError,
} from "@every-app/sdk/server";

export const MODEL = "openai/gpt-4.1-mini";

export type ChatMessage = { role: "system" | "user"; content: string };

export type AiResult =
  | { ok: true; json: unknown }
  | { ok: false; reason: "not_configured" | "failed"; detail: string };

const NOT_CONFIGURED = new Set([
  "ai_provider_not_configured",
  "ai_default_not_configured",
  "integration_not_configured",
  "provider_not_allowed",
]);

/** One JSON-answer chat completion through the Gateway's OpenRouter proxy. */
export async function completeJson(messages: ChatMessage[]): Promise<AiResult> {
  try {
    const orgId = (env as { EVERY_APP_ORG_ID?: string }).EVERY_APP_ORG_ID;
    const gatewayFetch = createGatewayFetch({
      env,
      for: { background: true, ...(orgId ? { organizationId: orgId } : {}) },
    });
    const response = await gatewayFetch(
      `${aiBaseUrl("openrouter")}/chat/completions`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          messages,
          temperature: 0.2,
          response_format: { type: "json_object" },
        }),
      },
    );
    const refusal = await gatewayRefusal(response.clone());
    if (refusal) {
      return {
        ok: false,
        reason: NOT_CONFIGURED.has(refusal.code) ? "not_configured" : "failed",
        detail: refusal.code,
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        reason: "failed",
        detail: `status ${response.status}`,
      };
    }
    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    return { ok: true, json: parseJsonLoose(content) };
  } catch (error) {
    const refusal = refusalFromError(error);
    if (refusal) {
      return {
        ok: false,
        reason: NOT_CONFIGURED.has(refusal.code) ? "not_configured" : "failed",
        detail: refusal.code,
      };
    }
    return {
      ok: false,
      reason: "failed",
      detail: error instanceof Error ? error.message : "unknown error",
    };
  }
}

/** The JSON object in a model's answer, even when wrapped in a code fence. */
export function parseJsonLoose(content: string): unknown {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1));
  } catch {
    return null;
  }
}
