import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { EmptyState } from "@/client/components/EmptyState";
import { FilterSelect } from "@/client/components/FilterSelect";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { CHANNEL_LABELS, formatWhen } from "@/client/lib/format";
import { usePolling } from "@/client/lib/useAction";
import { listConversations } from "@/serverFunctions/inbox";

const search = z.object({
  channel: z.enum(["chat", "email", "whatsapp"]).optional().catch(undefined),
  status: z.enum(["open", "closed"]).optional().catch(undefined),
  needs: z.coerce.number().optional().catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: search,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    listConversations({
      data: {
        channel: deps.channel,
        status: deps.status,
        needs: deps.needs === 1 ? true : undefined,
      },
    }),
  head: () => ({ meta: [{ title: "Inbox · Customer Desk" }] }),
  component: Inbox,
});

function Inbox() {
  const rows = Route.useLoaderData();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  usePolling(5000);
  const filtered = Boolean(filters.channel || filters.status || filters.needs);
  const set = (change: Partial<z.infer<typeof search>>) =>
    navigate({ search: (prev) => ({ ...prev, ...change }) });

  return (
    <MemberShell>
      <PageHeader title="Inbox" />
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          label="Channel"
          testId="filter-channel"
          value={filters.channel ?? "all"}
          items={[
            { value: "all", label: "All channels" },
            { value: "chat", label: CHANNEL_LABELS.chat },
            { value: "email", label: CHANNEL_LABELS.email },
            { value: "whatsapp", label: CHANNEL_LABELS.whatsapp },
          ]}
          onChange={(v) =>
            set({ channel: v === "all" ? undefined : (v as "chat") })
          }
        />
        <FilterSelect
          label="Status"
          testId="filter-status"
          value={filters.status ?? "all"}
          items={[
            { value: "all", label: "Open and closed" },
            { value: "open", label: "Open" },
            { value: "closed", label: "Closed" },
          ]}
          onChange={(v) =>
            set({ status: v === "all" ? undefined : (v as "open") })
          }
        />
        <Button
          size="sm"
          variant={filters.needs === 1 ? "secondary" : "outline"}
          aria-pressed={filters.needs === 1}
          onClick={() => set({ needs: filters.needs === 1 ? undefined : 1 })}
        >
          Needs a person
        </Button>
      </div>
      {rows.length === 0 ? (
        filtered ? (
          <EmptyState
            kind="filtered"
            title="No conversations match"
            action={
              <Button
                variant="outline"
                size="sm"
                render={<Link to="/" search={{}} />}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            media="rows"
            title="No conversations yet"
            description="Messages from your chat link, email and WhatsApp appear here."
            action={
              <Button
                variant="outline"
                size="sm"
                render={<Link to="/channels" />}
              >
                Set up channels
              </Button>
            }
          />
        )
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                to="/conversations/$id"
                params={{ id: row.id }}
                data-testid="conversation-row"
                className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/50"
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 truncate font-medium">
                    {row.contact}
                  </span>
                  <Badge variant="outline">{CHANNEL_LABELS[row.channel]}</Badge>
                  {row.needsHuman ? (
                    <Badge variant="warning" data-testid="needs-human">
                      Needs a person
                    </Badge>
                  ) : null}
                  {row.status === "closed" ? (
                    <Badge variant="secondary">Closed</Badge>
                  ) : null}
                  <span
                    className="ml-auto shrink-0 text-xs text-muted-foreground"
                    suppressHydrationWarning
                  >
                    {formatWhen(row.lastMessageAt)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="min-w-0 truncate">
                    {row.subject ? `${row.subject} · ` : ""}
                    {row.preview}
                  </span>
                  {row.mode === "human" && row.assignee ? (
                    <span className="ml-auto shrink-0 text-xs">
                      {row.assignee}
                    </span>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </MemberShell>
  );
}
