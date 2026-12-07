// Just enough MIME to read a customer's email: the headers that thread it
// and the first text part of the body.

export interface ParsedEmail {
  fromAddress: string | null;
  fromName: string | null;
  subject: string;
  messageId: string | null;
  text: string;
}

function splitHead(raw: string): [string, string] {
  const match = /\r?\n\r?\n/.exec(raw);
  if (!match) return [raw, ""];
  return [raw.slice(0, match.index), raw.slice(match.index + match[0].length)];
}

function headers(head: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!map.has(name)) map.set(name, line.slice(i + 1).trim());
  }
  return map;
}

function charsetDecode(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function base64Bytes(value: string): Uint8Array {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const binary = atob(clean);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function quotedPrintableBytes(value: string): Uint8Array {
  const soft = value.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < soft.length; i++) {
    const c = soft[i]!;
    if (c === "=" && /^[0-9A-Fa-f]{2}$/.test(soft.slice(i + 1, i + 3))) {
      out.push(parseInt(soft.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      for (const b of new TextEncoder().encode(c)) out.push(b);
    }
  }
  return Uint8Array.from(out);
}

/** RFC 2047 encoded words, as in `=?UTF-8?B?...?=`. */
export function decodeWords(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(
      /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
      (_, charset: string, enc: string, text: string) => {
        try {
          const bytes =
            enc.toUpperCase() === "B"
              ? base64Bytes(text)
              : quotedPrintableBytes(text.replace(/_/g, " "));
          return charsetDecode(bytes, charset);
        } catch {
          return text;
        }
      },
    );
}

function param(value: string, name: string): string | null {
  const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, "i").exec(value);
  return m ? (m[2] ?? m[1]!) : null;
}

function decodeBody(body: string, h: Map<string, string>): string {
  const encoding = (h.get("content-transfer-encoding") ?? "").toLowerCase();
  const charset = param(h.get("content-type") ?? "", "charset") ?? "utf-8";
  if (encoding === "base64") return charsetDecode(base64Bytes(body), charset);
  if (encoding === "quoted-printable")
    return charsetDecode(quotedPrintableBytes(body), charset);
  return body;
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function textOf(
  head: string,
  body: string,
  depth = 0,
): { text: string | null; html: string | null } {
  const h = headers(head);
  const type = (h.get("content-type") ?? "text/plain").toLowerCase();
  if (type.startsWith("multipart/") && depth < 5) {
    const boundary = param(h.get("content-type") ?? "", "boundary");
    if (!boundary) return { text: null, html: null };
    let text: string | null = null;
    let html: string | null = null;
    for (const part of body.split(`--${boundary}`).slice(1)) {
      if (part.startsWith("--")) break;
      const [ph, pb] = splitHead(part.replace(/^\r?\n/, ""));
      const found = textOf(ph, pb, depth + 1);
      text ??= found.text;
      html ??= found.html;
    }
    return { text, html };
  }
  if (/attachment/i.test(h.get("content-disposition") ?? ""))
    return { text: null, html: null };
  if (type.startsWith("text/plain"))
    return { text: decodeBody(body, h), html: null };
  if (type.startsWith("text/html"))
    return { text: null, html: decodeBody(body, h) };
  return { text: null, html: null };
}

/** Drop the quoted earlier messages a mail client adds under a reply. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (
      /^On .+wrote:\s*$/.test(line) ||
      /^-{2,}\s*Original Message/i.test(line)
    )
      break;
    if (line.startsWith(">")) continue;
    out.push(line);
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseAddress(value: string): {
  address: string | null;
  name: string | null;
} {
  const decoded = decodeWords(value);
  const angle = /^(.*)<([^>]+)>/.exec(decoded);
  const address = (angle ? angle[2]! : decoded).trim().toLowerCase();
  const name = angle ? angle[1]!.trim().replace(/^"|"$/g, "").trim() : "";
  return {
    address: /^[^\s@]+@[^\s@]+$/.test(address) ? address : null,
    name: name || null,
  };
}

export function parseEmail(raw: string): ParsedEmail {
  const [head, body] = splitHead(raw);
  const h = headers(head);
  const from = parseAddress(h.get("from") ?? "");
  const { text, html } = textOf(head, body);
  return {
    fromAddress: from.address,
    fromName: from.name,
    subject: decodeWords(h.get("subject") ?? "").trim(),
    messageId: h.get("message-id")?.replace(/[<>]/g, "").trim() || null,
    text: stripQuoted(text ?? (html ? htmlToText(html) : "")),
  };
}

/** The subject a reply keeps: without Re:, Fwd: and the like. */
export function threadSubject(subject: string): string {
  return subject
    .replace(/^(\s*(re|fwd?|aw|sv|antw|r)\s*(\[\d+\])?\s*:\s*)+/i, "")
    .trim()
    .toLowerCase();
}
