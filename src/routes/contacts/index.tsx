import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { EmptyState } from "@/client/components/EmptyState";
import { FilterSelect } from "@/client/components/FilterSelect";
import { MemberShell } from "@/client/components/MemberShell";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { CHANNEL_LABELS, formatWhen } from "@/client/lib/format";
import { listContacts } from "@/serverFunctions/contacts";

const search = z.object({
  q: z.string().max(200).optional().catch(undefined),
  tag: z.string().max(40).optional().catch(undefined),
  sort: z.enum(["recent", "name", "created"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

export const Route = createFileRoute("/contacts/")({
  validateSearch: search,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => listContacts({ data: deps }),
  head: () => ({ meta: [{ title: "Contacts · Customer Desk" }] }),
  component: Contacts,
});

function Contacts() {
  const { rows, total, page, pageSize, tags } = Route.useLoaderData();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: "/contacts/" });
  const [query, setQuery] = useState(filters.q ?? "");
  const pages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if ((filters.q ?? "") === query) return;
    const timer = setTimeout(
      () =>
        navigate({
          search: (prev) => ({
            ...prev,
            q: query || undefined,
            page: undefined,
          }),
          replace: true,
        }),
      250,
    );
    return () => clearTimeout(timer);
  }, [query, filters.q, navigate]);

  const filtered = Boolean(filters.q || filters.tag);

  return (
    <MemberShell>
      <PageHeader
        title="Contacts"
        description={`${total} ${total === 1 ? "contact" : "contacts"}`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          data-testid="contact-search"
          aria-label="Search contacts"
          placeholder="Search name, email or phone"
          className="h-7 w-64 max-w-full"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <FilterSelect
          label="Tag"
          value={filters.tag ?? "all"}
          items={[
            { value: "all", label: "All tags" },
            ...tags.map((t) => ({ value: t, label: t })),
          ]}
          onChange={(v) =>
            navigate({
              search: (prev) => ({
                ...prev,
                tag: v === "all" ? undefined : v,
                page: undefined,
              }),
            })
          }
        />
        <FilterSelect
          label="Sort"
          value={filters.sort ?? "recent"}
          items={[
            { value: "recent", label: "Last message" },
            { value: "created", label: "Newest" },
            { value: "name", label: "Name" },
          ]}
          onChange={(v) =>
            navigate({
              search: (prev) => ({
                ...prev,
                sort: v === "recent" ? undefined : (v as "name"),
                page: undefined,
              }),
            })
          }
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          kind={filtered ? "filtered" : "no-data"}
          title={filtered ? "No contacts match" : "No contacts yet"}
          description={
            filtered
              ? undefined
              : "Everyone who writes on any channel becomes a contact."
          }
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">
                  Email or phone
                </TableHead>
                <TableHead>Tags</TableHead>
                <TableHead className="hidden sm:table-cell">
                  Last message
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id} data-testid="contact-row">
                  <TableCell>
                    <Link
                      to="/contacts/$id"
                      params={{ id: c.id }}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {c.label}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {CHANNEL_LABELS[c.channel]}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {c.email ?? (c.phone ? `+${c.phone}` : "")}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <Badge key={t} variant="secondary">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell
                    className="hidden text-muted-foreground sm:table-cell"
                    suppressHydrationWarning
                  >
                    {formatWhen(c.lastSeenAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <span>
            Page {page} of {pages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() =>
              navigate({ search: (prev) => ({ ...prev, page: page - 1 }) })
            }
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() =>
              navigate({ search: (prev) => ({ ...prev, page: page + 1 }) })
            }
          >
            Next
          </Button>
        </div>
      ) : null}
    </MemberShell>
  );
}
