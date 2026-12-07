import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { EmptyState } from "@/client/components/EmptyState";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/client/components/ui/tabs";
import { Textarea } from "@/client/components/ui/textarea";
import { CHANNEL_LABELS, formatWhen } from "@/client/lib/format";
import { useAction, usePolling } from "@/client/lib/useAction";
import {
  answerQuestion,
  dismissQuestion,
  listQuestions,
} from "@/serverFunctions/questions";

const STATUSES = ["open", "answered", "dismissed"] as const;

export const Route = createFileRoute("/questions")({
  validateSearch: z.object({
    status: z.enum(STATUSES).optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ status: search.status ?? "open" }),
  loader: ({ deps }) => listQuestions({ data: deps }),
  head: () => ({ meta: [{ title: "Questions · Customer Desk" }] }),
  component: Questions,
});

function Questions() {
  const rows = Route.useLoaderData();
  const status = Route.useSearch().status ?? "open";
  const navigate = Route.useNavigate();
  const { run, pending } = useAction();
  const [answering, setAnswering] = useState<(typeof rows)[number] | null>(
    null,
  );
  const [answer, setAnswer] = useState("");
  usePolling(10000);

  async function send() {
    if (!answering) return;
    const done = await run(
      "answer",
      () => answerQuestion({ data: { id: answering.id, answer } }),
      { success: "Answer sent" },
    );
    if (done) {
      setAnswering(null);
      setAnswer("");
    }
  }

  return (
    <MemberShell>
      <PageHeader
        title="Questions"
        description="What the assistant couldn't answer. Your answer goes to the customer and the assistant learns it."
      />
      <Tabs
        value={status}
        onValueChange={(value) =>
          navigate({ search: { status: value === "open" ? undefined : value } })
        }
      >
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="answered">Answered</TabsTrigger>
          <TabsTrigger value="dismissed">Dismissed</TabsTrigger>
        </TabsList>
      </Tabs>
      {rows.length === 0 ? (
        <EmptyState
          title={
            status === "open" ? "No open questions" : `No ${status} questions`
          }
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {rows.map((q) => (
            <li
              key={q.id}
              data-testid="question-row"
              className="space-y-2 px-4 py-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{q.question}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Link
                  to="/conversations/$id"
                  params={{ id: q.conversationId }}
                  className="underline-offset-4 hover:underline"
                >
                  {q.contact}
                </Link>
                <Badge variant="outline">{CHANNEL_LABELS[q.channel]}</Badge>
                <span suppressHydrationWarning>{formatWhen(q.createdAt)}</span>
              </div>
              {q.answer ? (
                <p className="text-sm whitespace-pre-wrap">{q.answer}</p>
              ) : null}
              {q.status === "open" ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    data-testid="answer-question"
                    onClick={() => {
                      setAnswer("");
                      setAnswering(q);
                    }}
                  >
                    Answer
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="dismiss-question"
                    pending={pending === `dismiss-${q.id}`}
                    onClick={() =>
                      run(`dismiss-${q.id}`, () =>
                        dismissQuestion({ data: { id: q.id } }),
                      )
                    }
                  >
                    Dismiss
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={answering !== null}
        onOpenChange={(open) => {
          if (!open && pending !== "answer") setAnswering(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Answer</DialogTitle>
            <DialogDescription>{answering?.question}</DialogDescription>
          </DialogHeader>
          <Textarea
            data-testid="question-answer"
            aria-label="Answer"
            rows={4}
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
          <DialogFooter>
            <Button
              data-testid="question-answer-send"
              disabled={!answer.trim()}
              pending={pending === "answer"}
              onClick={() => void send()}
            >
              Send and save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MemberShell>
  );
}
