export const CHANNEL_LABELS = {
  chat: "Website chat",
  email: "Email",
  whatsapp: "WhatsApp",
} as const;

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    // Zod's validation errors arrive as a JSON list of issues.
    try {
      const issues = JSON.parse(error.message) as { message?: string }[];
      if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
    } catch {
      // Not JSON: the message itself.
    }
    return error.message;
  }
  return "That didn't work. Try again.";
}
