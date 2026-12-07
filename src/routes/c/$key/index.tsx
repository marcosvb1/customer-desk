import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";

// The hosted chat page customers open from the business's website. Public:
// it talks only to /c/$key/messages with the token this browser keeps.
export const Route = createFileRoute("/c/$key/")({
  ssr: false,
  head: () => ({ meta: [{ title: "Chat" }] }),
  component: Chat,
});

interface ChatMessage {
  id: string;
  author: "customer" | "ai" | "member";
  body: string;
  createdAt: string;
}

function visitorToken(key: string): string {
  const name = `chat-visitor:${key}`;
  let token = localStorage.getItem(name);
  if (!token) {
    token =
      crypto.randomUUID().replaceAll("-", "") +
      crypto.randomUUID().replaceAll("-", "");
    localStorage.setItem(name, token);
  }
  return token;
}

function Chat() {
  const { key } = Route.useParams();
  const [token] = useState(() => visitorToken(key));
  const [state, setState] = useState<"loading" | "ready" | "closed">("loading");
  const [business, setBusiness] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/c/${encodeURIComponent(key)}/messages`, {
      headers: { "x-visitor-token": token },
    }).catch(() => null);
    if (!response) return;
    if (response.status === 404) {
      setState("closed");
      return;
    }
    if (!response.ok) return;
    const data = (await response.json()) as {
      businessName: string;
      messages: ChatMessage[];
    };
    setBusiness(data.businessName);
    setMessages((current) =>
      current.length === data.messages.length &&
      current.at(-1)?.id === data.messages.at(-1)?.id
        ? current
        : data.messages,
    );
    setState("ready");
  }, [key, token]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 2500);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send() {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    const response = await fetch(`/c/${encodeURIComponent(key)}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-visitor-token": token },
      body: JSON.stringify({
        body: text,
        ...(name.trim() ? { name: name.trim() } : {}),
      }),
    }).catch(() => null);
    setSending(false);
    if (!response || !response.ok) {
      const data = (await response?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(data?.error ?? "Your message wasn't sent. Try again.");
      return;
    }
    setText("");
    await load();
  }

  if (state === "closed") {
    return (
      <main className="flex h-dvh items-center justify-center p-6 text-center text-muted-foreground">
        This chat isn't available.
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-dvh max-w-xl flex-col">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <h1 className="font-semibold">{business || "Chat with us"}</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {state === "loading" ? null : messages.length === 0 ? (
          <p className="pt-8 text-center text-sm text-muted-foreground">
            Ask us anything. We'll answer here.
          </p>
        ) : (
          <ol className="space-y-3">
            {messages.map((m) => (
              <li
                key={m.id}
                data-testid="chat-message"
                data-author={m.author}
                className={`flex ${m.author === "customer" ? "justify-end" : "justify-start"}`}
              >
                <p
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${
                    m.author === "customer"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted"
                  }`}
                >
                  {m.body}
                </p>
              </li>
            ))}
          </ol>
        )}
        <div ref={end} />
      </div>
      <form
        className="shrink-0 space-y-2 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {messages.length === 0 && state === "ready" ? (
          <Input
            data-testid="chat-name"
            aria-label="Your name"
            placeholder="Your name (optional)"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
        ) : null}
        <div className="flex items-end gap-2">
          <Textarea
            data-testid="chat-input"
            aria-label="Message"
            placeholder="Write a message"
            rows={2}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <Button
            type="submit"
            data-testid="chat-send"
            disabled={!text.trim()}
            pending={sending}
          >
            Send
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </form>
    </main>
  );
}
