import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { CopyButton } from "@/client/components/CopyButton";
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
import { formatWhen } from "@/client/lib/format";
import { useAction } from "@/client/lib/useAction";
import {
  getChannels,
  rotateChatLink,
  setChatEnabled,
} from "@/serverFunctions/channels";

export const Route = createFileRoute("/channels")({
  loader: () => getChannels(),
  head: () => ({ meta: [{ title: "Channels · Customer Desk" }] }),
  component: Channels,
});

function Status({ on, testId }: { on: boolean; testId: string }) {
  return (
    <Badge variant={on ? "success" : "secondary"} data-testid={testId}>
      {on ? "On" : "Off"}
    </Badge>
  );
}

function Value({ testId, children }: { testId: string; children: string }) {
  return (
    <code
      data-testid={testId}
      className="min-w-0 rounded-md bg-muted px-2 py-1 text-xs break-all"
    >
      {children}
    </code>
  );
}

function Channels() {
  const { admin, chat, email, whatsapp } = Route.useLoaderData();
  const { run, pending } = useAction();
  const [rotating, setRotating] = useState(false);

  return (
    <MemberShell>
      <PageHeader title="Channels" />

      <SettingsSection
        title="Website chat"
        description="Link to it from your website. Visitors don't need an account."
        action={<Status on={chat.enabled} testId="chat-status" />}
      >
        <SettingsCard>
          <SettingsRow label="Chat link" stacked>
            <Value testId="chat-link">{chat.link}</Value>
            <CopyButton value={chat.link} successMessage="Link copied" />
          </SettingsRow>
          {admin ? (
            <>
              <SettingsRow label="Accept new chats" htmlFor="chat-enabled">
                <Switch
                  id="chat-enabled"
                  data-testid="chat-enabled"
                  checked={chat.enabled}
                  onCheckedChange={(enabled) =>
                    run("enabled", () => setChatEnabled({ data: { enabled } }))
                  }
                />
              </SettingsRow>
              <SettingsRow
                label="Replace the link"
                description="The current link stops working, and visitors on it lose their chat."
              >
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="rotate-chat-link"
                  onClick={() => setRotating(true)}
                >
                  New link
                </Button>
              </SettingsRow>
            </>
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Email"
        action={<Status on={email.sending} testId="email-status" />}
      >
        <SettingsCard>
          <SettingsRow
            label="Receiving at"
            description={
              email.address && email.lastAt
                ? `Last message ${formatWhen(email.lastAt)}`
                : "Nothing received yet. An admin routes an address to this app with pnpm everyapp email set --inbound support@yourdomain.com."
            }
          >
            {email.address ? (
              <Value testId="email-address">{email.address}</Value>
            ) : null}
          </SettingsRow>
          {!email.sending ? (
            <SettingsRow
              label="Sending"
              description="Off until the Gateway has an email sender. Replies to email conversations, reminders and summaries aren't sent until then."
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="WhatsApp"
        action={<Status on={whatsapp.on} testId="whatsapp-status" />}
      >
        <SettingsCard>
          <SettingsRow label="Webhook callback URL" stacked>
            <Value testId="whatsapp-webhook-url">{whatsapp.webhookUrl}</Value>
            <CopyButton
              value={whatsapp.webhookUrl}
              successMessage="URL copied"
            />
          </SettingsRow>
          {!whatsapp.on ? (
            <SettingsRow
              label="Setup"
              description="An admin adds your WhatsApp Business Cloud API details with pnpm everyapp configure."
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>

      {rotating ? (
        <ConfirmDialog
          title="Replace the chat link?"
          confirmLabel="Replace link"
          pending={pending === "rotate"}
          onClose={() => setRotating(false)}
          onConfirm={async () => {
            await run("rotate", () => rotateChatLink());
            setRotating(false);
          }}
        >
          Update it wherever you've shared it.
        </ConfirmDialog>
      ) : null}
    </MemberShell>
  );
}
