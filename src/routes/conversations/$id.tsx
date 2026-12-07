import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Textarea } from "@/client/components/ui/textarea";
import { CHANNEL_LABELS, formatWhen } from "@/client/lib/format";
import { useAction, usePolling } from "@/client/lib/useAction";
import {
  getConversation,
  handBack,
  sendReply,
  setConversationStatus,
  takeOver,
} from "@/serverFunctions/inbox";

export const Route = createFileRoute("/conversations/$id")({
  loader: async ({ params }) => {
    const conversation = await getConversation({ data: { id: params.id } });
    if (!conversation) throw notFound();
    return conversation;
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: `${loaderData?.contact.label ?? "Conversation"} · Customer Desk`,
      },
    ],
  }),
  component: Thread,
});

function Thread() {
  const c = Route.useLoaderData();
  const { run, pending } = useAction();
  const [reply, setReply] = useState("");
  const last = useRef<HTMLLIElement>(null);
  usePolling(2500);
  useEffect(() => {
    last.current?.scrollIntoView({ block: "end" });
  }, [c.messages.length]);
  const id = c.id;
  const mine = c.assigneeUserId === c.viewer.id;
  const handledBy = c.mode === "human" ? (c.assignee ?? "a team member") : null;

  async function send() {
    const done = await run("reply", () =>
      sendReply({ data: { id, body: reply } }),
    );
    if (done) setReply("");
  }

  return (
    <MemberShell>
      <PageHeader
        backLink={
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Inbox
          </Link>
        }
        title={c.contact.label}
        description={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{CHANNEL_LABELS[c.channel]}</Badge>
            <Badge
              variant={c.status === "open" ? "success" : "secondary"}
              data-testid="conversation-status"
            >
              {c.status === "open" ? "Open" : "Closed"}
            </Badge>
            <Badge variant="soft" data-testid="conversation-mode">
              {handledBy ? `Handled by ${handledBy}` : "Assistant"}
            </Badge>
            {c.needsHuman ? (
              <Badge variant="warning">Needs a person</Badge>
            ) : null}
            {c.subject ? <span>{c.subject}</span> : null}
            <Link
              to="/contacts/$id"
              params={{ id: c.contact.id }}
              className="underline-offset-4 hover:underline"
            >
              Contact
            </Link>
          </div>
        }
        actions={
          <>
            {c.mode === "ai" || (!mine && c.viewer.admin) ? (
              <Button
                size="sm"
                data-testid="take-over"
                pending={pending === "take"}
                onClick={() => run("take", () => takeOver({ data: { id } }))}
              >
                Take over
              </Button>
            ) : null}
            {c.mode === "human" && (mine || c.viewer.admin) ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="hand-back"
                pending={pending === "back"}
                onClick={() => run("back", () => handBack({ data: { id } }))}
              >
                Hand back to assistant
              </Button>
            ) : null}
            {c.status === "open" ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="close-conversation"
                pending={pending === "status"}
                onClick={() =>
                  run("status", () =>
                    setConversationStatus({ data: { id, status: "closed" } }),
                  )
                }
              >
                Close
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                data-testid="reopen-conversation"
                pending={pending === "status"}
                onClick={() =>
                  run("status", () =>
                    setConversationStatus({ data: { id, status: "open" } }),
                  )
                }
              >
                Reopen
              </Button>
            )}
          </>
        }
      />

      <ol className="space-y-3">
        {c.messages.map((m, index) => {
          const fromCustomer = m.author === "customer";
          return (
            <li
              key={m.id}
              ref={index === c.messages.length - 1 ? last : undefined}
              data-testid="message"
              data-author={m.author}
              className={`flex ${fromCustomer ? "justify-start" : "justify-end"}`}
            >
              <div
                className={`max-w-[85%] space-y-1 rounded-xl border px-4 py-2.5 ${
                  fromCustomer
                    ? "border-border bg-card"
                    : m.author === "ai"
                      ? "border-transparent bg-muted"
                      : "border-transparent bg-primary/10"
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {fromCustomer
                      ? c.contact.label
                      : m.author === "ai"
                        ? "Assistant"
                        : (m.memberEmail ?? "Team")}
                  </span>
                  <span suppressHydrationWarning>
                    {formatWhen(m.createdAt)}
                  </span>
                </div>
                <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                {m.delivery === "failed" ? (
                  <p className="text-xs text-destructive">
                    Not delivered: {m.deliveryError}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Textarea
          data-testid="reply-input"
          aria-label="Reply"
          placeholder={
            c.viewer.mayReply
              ? `Reply by ${CHANNEL_LABELS[c.channel].toLowerCase()}`
              : `${handledBy} is handling this conversation`
          }
          value={reply}
          disabled={!c.viewer.mayReply}
          onChange={(event) => setReply(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void send();
            }
          }}
          rows={3}
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            data-testid="reply-send"
            disabled={!c.viewer.mayReply || !reply.trim()}
            pending={pending === "reply"}
          >
            Send
          </Button>
        </div>
      </form>
    </MemberShell>
  );
}
