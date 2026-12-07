import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft, X } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import {
  SettingsCard,
  SettingsCardFooter,
  SettingsRow,
  SettingsSection,
} from "@/client/components/SettingsSection";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";
import { CHANNEL_LABELS, formatWhen } from "@/client/lib/format";
import { useAction } from "@/client/lib/useAction";
import {
  addNote,
  addTag,
  deleteNote,
  editNote,
  getContact,
  removeTag,
  updateContact,
} from "@/serverFunctions/contacts";
import { createReminder, setReminderStatus } from "@/serverFunctions/reminders";

export const Route = createFileRoute("/contacts/$id")({
  loader: async ({ params }) => {
    const contact = await getContact({ data: { id: params.id } });
    if (!contact) throw notFound();
    return contact;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.label ?? "Contact"} · Customer Desk` }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const c = Route.useLoaderData();
  const { run, pending } = useAction();
  const [details, setDetails] = useState({
    name: c.name ?? "",
    email: c.email ?? "",
    phone: c.phone ?? "",
  });
  const [tag, setTag] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reminder, setReminder] = useState({ text: "", due: "" });

  return (
    <MemberShell>
      <PageHeader
        backLink={
          <Link
            to="/contacts"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Contacts
          </Link>
        }
        title={c.label}
        description={`First wrote by ${CHANNEL_LABELS[c.channel].toLowerCase()}`}
      />

      <SettingsSection title="Details">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              "details",
              () => updateContact({ data: { id: c.id, ...details } }),
              { success: "Saved" },
            );
          }}
        >
          <SettingsCard>
            <SettingsRow label="Name" htmlFor="contact-name">
              <Input
                id="contact-name"
                data-testid="contact-name"
                className="sm:w-72"
                value={details.name}
                onChange={(e) =>
                  setDetails({ ...details, name: e.target.value })
                }
              />
            </SettingsRow>
            <SettingsRow label="Email" htmlFor="contact-email">
              <Input
                id="contact-email"
                type="email"
                data-testid="contact-email"
                className="sm:w-72"
                value={details.email}
                onChange={(e) =>
                  setDetails({ ...details, email: e.target.value })
                }
              />
            </SettingsRow>
            <SettingsRow label="Phone" htmlFor="contact-phone">
              <Input
                id="contact-phone"
                data-testid="contact-phone"
                className="sm:w-72"
                value={details.phone}
                onChange={(e) =>
                  setDetails({ ...details, phone: e.target.value })
                }
              />
            </SettingsRow>
            <SettingsCardFooter>
              <Button
                type="submit"
                size="sm"
                data-testid="save-contact"
                pending={pending === "details"}
              >
                Save
              </Button>
            </SettingsCardFooter>
          </SettingsCard>
        </form>
      </SettingsSection>

      <SettingsSection title="Tags">
        <div className="flex flex-wrap items-center gap-2">
          {c.tags.map((t) => (
            <Badge key={t.tag} variant="secondary" data-testid="contact-tag">
              {t.tag}
              <button
                type="button"
                aria-label={`Remove ${t.tag}`}
                className="cursor-pointer text-muted-foreground hover:text-foreground"
                onClick={() =>
                  run(`tag-${t.tag}`, () =>
                    removeTag({ data: { contactId: c.id, tag: t.tag } }),
                  )
                }
              >
                <X aria-hidden />
              </button>
            </Badge>
          ))}
          <Input
            data-testid="add-tag"
            aria-label="Add a tag"
            placeholder="Add a tag"
            className="h-7 w-40"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (
                await run("tag", () =>
                  addTag({ data: { contactId: c.id, tag } }),
                )
              )
                setTag("");
            }}
          />
        </div>
      </SettingsSection>

      <SettingsSection title="Conversations">
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {c.conversations.map((conv) => (
            <li key={conv.id}>
              <Link
                to="/conversations/$id"
                params={{ id: conv.id }}
                data-testid="contact-conversation"
                className="flex items-center gap-2 px-4 py-3 text-sm transition-colors hover:bg-muted/50"
              >
                <Badge variant="outline">{CHANNEL_LABELS[conv.channel]}</Badge>
                <span className="min-w-0 truncate">{conv.subject ?? ""}</span>
                {conv.status === "closed" ? (
                  <Badge variant="secondary">Closed</Badge>
                ) : null}
                <span
                  className="ml-auto text-xs text-muted-foreground"
                  suppressHydrationWarning
                >
                  {formatWhen(conv.lastMessageAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </SettingsSection>

      <SettingsSection title="Notes">
        <form
          className="space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await run("note", () =>
                addNote({ data: { contactId: c.id, body: note } }),
              )
            )
              setNote("");
          }}
        >
          <Textarea
            data-testid="note-input"
            aria-label="New note"
            placeholder="Write a note for the team"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              data-testid="add-note"
              disabled={!note.trim()}
              pending={pending === "note"}
            >
              Add note
            </Button>
          </div>
        </form>
        {c.notes.length ? (
          <ul className="space-y-2">
            {c.notes.map((n) => (
              <li
                key={n.id}
                data-testid="note"
                data-note-id={n.id}
                className="space-y-1 rounded-xl border border-border bg-card px-4 py-3"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {n.author ?? "Former member"}
                  </span>
                  <span suppressHydrationWarning>
                    {formatWhen(n.createdAt)}
                  </span>
                  {n.canEdit && editing?.id !== n.id ? (
                    <span className="ml-auto flex gap-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        data-testid="edit-note"
                        onClick={() => setEditing({ id: n.id, body: n.body })}
                      >
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        data-testid="delete-note"
                        onClick={() => setDeleting(n.id)}
                      >
                        Delete
                      </Button>
                    </span>
                  ) : null}
                </div>
                {editing?.id === n.id ? (
                  <div className="space-y-2">
                    <Textarea
                      aria-label="Note"
                      rows={2}
                      value={editing.body}
                      onChange={(e) =>
                        setEditing({ id: n.id, body: e.target.value })
                      }
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        pending={pending === "edit"}
                        onClick={async () => {
                          if (
                            await run("edit", () => editNote({ data: editing }))
                          )
                            setEditing(null);
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm whitespace-pre-wrap">{n.body}</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </SettingsSection>

      <SettingsSection title="My reminders">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const dueAt = new Date(reminder.due);
            if (Number.isNaN(dueAt.getTime())) return;
            if (
              await run("reminder", () =>
                createReminder({
                  data: {
                    contactId: c.id,
                    text: reminder.text,
                    dueAt: dueAt.toISOString(),
                  },
                }),
              )
            )
              setReminder({ text: "", due: "" });
          }}
        >
          <Input
            data-testid="reminder-text"
            aria-label="Follow up on"
            placeholder="Follow up on…"
            className="min-w-48 flex-1"
            value={reminder.text}
            onChange={(e) => setReminder({ ...reminder, text: e.target.value })}
          />
          <Input
            data-testid="reminder-due"
            aria-label="Due"
            type="datetime-local"
            className="w-auto"
            value={reminder.due}
            onChange={(e) => setReminder({ ...reminder, due: e.target.value })}
          />
          <Button
            type="submit"
            data-testid="add-reminder"
            disabled={!reminder.text.trim() || !reminder.due}
            pending={pending === "reminder"}
          >
            Add reminder
          </Button>
        </form>
        {c.reminders.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {c.reminders.map((r) => (
              <li
                key={r.id}
                data-testid="reminder-row"
                className="flex items-center gap-2 px-4 py-3 text-sm"
              >
                <span className="min-w-0 flex-1">{r.text}</span>
                {r.due ? <Badge variant="warning">Due</Badge> : null}
                <span
                  className="text-xs text-muted-foreground"
                  suppressHydrationWarning
                >
                  {formatWhen(r.dueAt)}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  data-testid="reminder-done"
                  onClick={() =>
                    run(`done-${r.id}`, () =>
                      setReminderStatus({ data: { id: r.id, status: "done" } }),
                    )
                  }
                >
                  Done
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </SettingsSection>

      {deleting ? (
        <ConfirmDialog
          title="Delete this note?"
          confirmLabel="Delete"
          destructive
          pending={pending === "delete"}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await run("delete", () => deleteNote({ data: { id: deleting } }));
            setDeleting(null);
          }}
        />
      ) : null}
    </MemberShell>
  );
}
