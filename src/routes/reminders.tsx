import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { EmptyState } from "@/client/components/EmptyState";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from "@/client/components/SettingsSection";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Switch } from "@/client/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/client/components/ui/tabs";
import { formatWhen } from "@/client/lib/format";
import { useAction } from "@/client/lib/useAction";
import {
  deleteReminder,
  listReminders,
  setReminderStatus,
  setSummary,
} from "@/serverFunctions/reminders";

export const Route = createFileRoute("/reminders")({
  validateSearch: z.object({
    status: z.enum(["pending", "done"]).optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ status: search.status ?? "pending" }),
  loader: ({ deps }) => listReminders({ data: deps }),
  head: () => ({ meta: [{ title: "Reminders · Customer Desk" }] }),
  component: Reminders,
});

function Reminders() {
  const { reminders, dailySummary } = Route.useLoaderData();
  const status = Route.useSearch().status ?? "pending";
  const navigate = Route.useNavigate();
  const { run, pending } = useAction();

  return (
    <MemberShell>
      <PageHeader
        title="Reminders"
        description="Only you see your reminders."
      />
      <Tabs
        value={status}
        onValueChange={(value) =>
          navigate({
            search: { status: value === "pending" ? undefined : value },
          })
        }
      >
        <TabsList>
          <TabsTrigger value="pending">Pending</TabsTrigger>
          <TabsTrigger value="done">Done</TabsTrigger>
        </TabsList>
      </Tabs>
      {reminders.length === 0 ? (
        <EmptyState
          title={
            status === "pending" ? "No pending reminders" : "Nothing done yet"
          }
          description={
            status === "pending" ? "Add one from a contact's page." : undefined
          }
          action={
            status === "pending" ? (
              <Button
                variant="outline"
                size="sm"
                render={<Link to="/contacts" />}
              >
                Contacts
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {reminders.map((r) => (
            <li
              key={r.id}
              data-testid="reminder-row"
              className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="font-medium">{r.text}</div>
                <Link
                  to="/contacts/$id"
                  params={{ id: r.contactId }}
                  className="text-muted-foreground underline-offset-4 hover:underline"
                >
                  {r.contact}
                </Link>
              </div>
              {r.notifyResult === "sent" ? (
                <Badge variant="success">Emailed</Badge>
              ) : null}
              {r.due ? <Badge variant="warning">Due</Badge> : null}
              <span
                className="text-xs text-muted-foreground"
                suppressHydrationWarning
              >
                {formatWhen(r.dueAt)}
              </span>
              {r.status === "pending" ? (
                <Button
                  size="xs"
                  variant="outline"
                  data-testid="reminder-done"
                  pending={pending === `status-${r.id}`}
                  onClick={() =>
                    run(`status-${r.id}`, () =>
                      setReminderStatus({ data: { id: r.id, status: "done" } }),
                    )
                  }
                >
                  Done
                </Button>
              ) : (
                <Button
                  size="xs"
                  variant="outline"
                  data-testid="reminder-reopen"
                  pending={pending === `status-${r.id}`}
                  onClick={() =>
                    run(`status-${r.id}`, () =>
                      setReminderStatus({
                        data: { id: r.id, status: "pending" },
                      }),
                    )
                  }
                >
                  Not done
                </Button>
              )}
              <Button
                size="xs"
                variant="ghost"
                data-testid="reminder-delete"
                pending={pending === `delete-${r.id}`}
                onClick={() =>
                  run(`delete-${r.id}`, () =>
                    deleteReminder({ data: { id: r.id } }),
                  )
                }
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}
      <SettingsSection title="Daily summary">
        <SettingsCard>
          <SettingsRow
            label="Email me a summary each morning"
            description="Yesterday's conversations, what the assistant and the team handled, new leads and open questions."
          >
            <Switch
              data-testid="daily-summary"
              aria-label="Daily summary"
              checked={dailySummary}
              onCheckedChange={(on) =>
                run("summary", () => setSummary({ data: { on } }))
              }
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
    </MemberShell>
  );
}
