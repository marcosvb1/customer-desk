import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { knowledgeEntries } from "@/db/schema";
import { completeJson } from "./ai";
import { newId, now, refuse, UserError } from "./util";

export const entryInput = z
  .object({
    id: z.string().min(1).max(64).optional(),
    title: z.string().trim().min(1, "Give it a title").max(200),
    content: z
      .string()
      .trim()
      .min(1, "Write what the assistant should know")
      .max(8000),
  })
  .strict();

export function listKnowledge() {
  return db
    .select({
      id: knowledgeEntries.id,
      title: knowledgeEntries.title,
      content: knowledgeEntries.content,
      source: knowledgeEntries.source,
      updatedAt: knowledgeEntries.updatedAt,
    })
    .from(knowledgeEntries)
    .orderBy(desc(knowledgeEntries.updatedAt));
}

export async function saveEntry(
  userId: string,
  { id, title, content }: z.infer<typeof entryInput>,
) {
  const at = now();
  if (id) {
    const [row] = await db
      .update(knowledgeEntries)
      .set({ title, content, updatedBy: userId, updatedAt: at })
      .where(eq(knowledgeEntries.id, id))
      .returning({ id: knowledgeEntries.id });
    if (!row) refuse("Entry not found");
    return row;
  }
  const [row] = await db
    .insert(knowledgeEntries)
    .values({
      id: newId(),
      title,
      content,
      source: "manual",
      updatedBy: userId,
      createdAt: at,
      updatedAt: at,
    })
    .returning({ id: knowledgeEntries.id });
  return row!;
}

export async function deleteEntry(id: string) {
  await db.delete(knowledgeEntries).where(eq(knowledgeEntries.id, id));
}

export const importInput = z
  .object({
    url: z
      .string()
      .trim()
      .url("Enter a full address, like https://example.com")
      .max(2000),
  })
  .strict();

const PAGE_LIMIT = 600_000;

/** The readable text of an HTML page. */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** Read a page of the business's site and turn it into knowledge entries. */
export async function importFromWebsite(userId: string, rawUrl: string) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    refuse("Enter a web address starting with https://");
  let text: string;
  try {
    const response = await fetch(url, {
      headers: { accept: "text/html,text/plain" },
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) refuse(`That page answered ${response.status}`);
    const type = response.headers.get("content-type") ?? "";
    if (!/html|text\/plain/.test(type)) refuse("That address isn't a web page");
    const html = (await response.text()).slice(0, PAGE_LIMIT);
    text = pageText(html).slice(0, 30_000);
  } catch (error) {
    if (error instanceof UserError) throw error;
    refuse("Couldn't read that page");
  }
  if (text.length < 40) refuse("That page has too little text to learn from");
  const result = await completeJson([
    {
      role: "system",
      content:
        'You turn a business\'s web page into knowledge entries a customer-service assistant answers from. Extract only facts stated on the page: products and services, prices, opening hours, location and contact details, delivery, booking, returns and other policies. One topic per entry, in the page\'s language. Reply with JSON: {"entries": [{"title": string, "content": string}]} with at most 20 entries.',
    },
    { role: "user", content: `PAGE ${url.toString()}:\n${text}` },
  ]);
  if (!result.ok)
    refuse(
      result.reason === "not_configured"
        ? "No AI provider is set up"
        : "The AI provider couldn't read the page",
    );
  const raw = (result.json as { entries?: unknown })?.entries;
  const entries = (Array.isArray(raw) ? raw : [])
    .map((e) => e as { title?: unknown; content?: unknown })
    .filter(
      (e): e is { title: string; content: string } =>
        typeof e.title === "string" &&
        typeof e.content === "string" &&
        Boolean(e.title.trim() && e.content.trim()),
    )
    .slice(0, 20);
  if (!entries.length) refuse("No facts were found on that page");
  const at = now();
  await db.insert(knowledgeEntries).values(
    entries.map((e) => ({
      id: newId(),
      title: e.title.trim().slice(0, 200),
      content: e.content.trim().slice(0, 8000),
      source: "website" as const,
      updatedBy: userId,
      createdAt: at,
      updatedAt: at,
    })),
  );
  return { added: entries.length };
}
