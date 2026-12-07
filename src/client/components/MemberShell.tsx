import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";
import { Button } from "@/client/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu";

const LINKS = [
  { to: "/", label: "Inbox" },
  { to: "/questions", label: "Questions" },
  { to: "/contacts", label: "Contacts" },
  { to: "/reminders", label: "Reminders" },
  { to: "/assistant", label: "Assistant" },
  { to: "/channels", label: "Channels" },
] as const;

const LINK_CLASS =
  "text-sm text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-medium data-[status=active]:text-foreground";

/** The frame of every member page: the starter's AppShell with the app's sections. */
export function MemberShell({ children }: { children: ReactNode }) {
  return (
    <AppShell
      nav={
        <>
          <nav
            className="hidden items-center gap-4 md:flex"
            aria-label="Sections"
          >
            {LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                activeOptions={{ exact: link.to === "/", includeSearch: false }}
                className={LINK_CLASS}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="sm" aria-label="Sections">
                    <Menu />
                    Menu
                  </Button>
                }
              />
              <DropdownMenuContent align="start">
                {LINKS.map((link) => (
                  <DropdownMenuItem
                    key={link.to}
                    render={<Link to={link.to} />}
                  >
                    {link.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </>
      }
    >
      {children}
    </AppShell>
  );
}
