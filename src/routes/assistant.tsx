import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import {
  SettingsCard,
  SettingsCardFooter,
  SettingsRow,
  SettingsSection,
} from "@/client/components/SettingsSection";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Switch } from "@/client/components/ui/switch";
import { Textarea } from "@/client/components/ui/textarea";
import { errorMessage } from "@/client/lib/format";
import { useAction } from "@/client/lib/useAction";
import {
  deleteKnowledge,
  getAssistant,
  importWebsite,
  saveAssistant,
  saveKnowledge,
} from "@/serverFunctions/assistant";

export const Route = createFileRoute("/assistant")({
  loader: () => getAssistant(),
  head: () => ({ meta: [{ title: "Assistant · Customer Desk" }] }),
  component: Assistant,
});

const SOURCE_LABELS = {
  manual: null,
  website: "From website",
  learned: "Learned",
} as const;

function Assistant() {
  const data = Route.useLoaderData();
  const { admin } = data;
  const { run, pending } = useAction();
  const [form, setForm] = useState({
    businessName: data.businessName,
    instructions: data.instructions,
    enabled: data.enabled,
  });
  const [editing, setEditing] = useState<{
    id?: string;
    title: string;
    content: string;
  } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  async function importSite() {
    setImportError(null);
    setImporting(true);
    try {
      const { added } = await importWebsite({ data: { url } });
      setUrl("");
      await run("refresh", async () => {}, {
        success: `Added ${added} ${added === 1 ? "entry" : "entries"}`,
      });
    } catch (error) {
      setImportError(errorMessage(error));
    } finally {
      setImporting(false);
    }
  }

  return (
    <MemberShell>
      <PageHeader
        title="Assistant"
        description={
          <Badge
            variant={data.enabled ? "success" : "secondary"}
            data-testid="assistant-status"
          >
            {data.enabled ? "On" : "Off"}
          </Badge>
        }
      />

      {data.enabled && data.aiStatus === "not_configured" ? (
        <Alert data-testid="ai-off">
          <AlertTitle>No AI provider is set up</AlertTitle>
          <AlertDescription>
            New messages wait for a person until an admin runs{" "}
            <code>pnpm everyapp provider add openrouter</code>.
          </AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection title="Settings">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run("settings", () => saveAssistant({ data: form }), {
              success: "Saved",
            });
          }}
        >
          <SettingsCard>
            <SettingsRow label="Answer customers" htmlFor="assistant-enabled">
              <Switch
                id="assistant-enabled"
                data-testid="assistant-enabled"
                checked={form.enabled}
                disabled={!admin}
                onCheckedChange={(enabled) => setForm({ ...form, enabled })}
              />
            </SettingsRow>
            <SettingsRow label="Business name" htmlFor="business-name">
              <Input
                id="business-name"
                data-testid="business-name"
                className="sm:w-72"
                value={form.businessName}
                disabled={!admin}
                onChange={(e) =>
                  setForm({ ...form, businessName: e.target.value })
                }
              />
            </SettingsRow>
            <SettingsRow
              label="Instructions"
              description="Tone, and what to leave to a person."
              htmlFor="assistant-instructions"
              stacked
            >
              <Textarea
                id="assistant-instructions"
                data-testid="assistant-instructions"
                rows={4}
                value={form.instructions}
                disabled={!admin}
                onChange={(e) =>
                  setForm({ ...form, instructions: e.target.value })
                }
              />
            </SettingsRow>
            {admin ? (
              <SettingsCardFooter>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="save-assistant"
                  pending={pending === "settings"}
                >
                  Save
                </Button>
              </SettingsCardFooter>
            ) : null}
          </SettingsCard>
        </form>
      </SettingsSection>

      <SettingsSection
        title="Knowledge"
        description="The assistant answers only from these entries."
        action={
          admin ? (
            <Button
              size="sm"
              data-testid="add-knowledge"
              onClick={() => setEditing({ title: "", content: "" })}
            >
              Add entry
            </Button>
          ) : null
        }
      >
        {admin ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void importSite();
            }}
          >
            <Label htmlFor="website-url">Learn from a web page</Label>
            <div className="flex gap-2">
              <Input
                id="website-url"
                data-testid="website-url"
                type="url"
                placeholder="https://yourbusiness.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <Button
                type="submit"
                variant="outline"
                data-testid="import-website"
                disabled={!url.trim()}
                pending={importing}
              >
                Read page
              </Button>
            </div>
            {importError ? (
              <Alert variant="destructive" data-testid="import-error">
                <AlertDescription>{importError}</AlertDescription>
              </Alert>
            ) : null}
          </form>
        ) : null}
        {data.entries.length === 0 ? (
          <EmptyState
            title="No knowledge yet"
            description={
              admin
                ? "Add entries by hand or read them from your website."
                : "An admin adds what the assistant may say."
            }
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            {data.entries.map((entry) => (
              <li
                key={entry.id}
                data-testid="knowledge-entry"
                className="space-y-1 px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{entry.title}</span>
                  {SOURCE_LABELS[entry.source] ? (
                    <Badge variant="outline">
                      {SOURCE_LABELS[entry.source]}
                    </Badge>
                  ) : null}
                  {admin ? (
                    <span className="ml-auto flex gap-1">
                      <Button
                        size="xs"
                        variant="ghost"
                        data-testid="edit-knowledge"
                        onClick={() => setEditing(entry)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        data-testid="delete-knowledge"
                        onClick={() => setDeleting(entry.id)}
                      >
                        Delete
                      </Button>
                    </span>
                  ) : null}
                </div>
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {entry.content}
                </p>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && pending !== "entry") setEditing(null);
        }}
      >
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!editing) return;
              const entry = editing;
              if (
                await run("entry", () =>
                  saveKnowledge({
                    data: {
                      ...(entry.id ? { id: entry.id } : {}),
                      title: entry.title,
                      content: entry.content,
                    },
                  }),
                )
              )
                setEditing(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {editing?.id ? "Edit entry" : "New entry"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="knowledge-title">Title</Label>
              <Input
                id="knowledge-title"
                data-testid="knowledge-title"
                placeholder="Opening hours"
                value={editing?.title ?? ""}
                onChange={(e) =>
                  editing && setEditing({ ...editing, title: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="knowledge-content">Content</Label>
              <Textarea
                id="knowledge-content"
                data-testid="knowledge-content"
                rows={6}
                value={editing?.content ?? ""}
                onChange={(e) =>
                  editing && setEditing({ ...editing, content: e.target.value })
                }
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                data-testid="knowledge-save"
                disabled={!editing?.title.trim() || !editing?.content.trim()}
                pending={pending === "entry"}
              >
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {deleting ? (
        <ConfirmDialog
          title="Delete this entry?"
          confirmLabel="Delete"
          destructive
          pending={pending === "delete"}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await run("delete", () =>
              deleteKnowledge({ data: { id: deleting } }),
            );
            setDeleting(null);
          }}
        />
      ) : null}
    </MemberShell>
  );
}
