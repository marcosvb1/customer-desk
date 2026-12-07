import { createMiddleware } from "@tanstack/react-start";
import { isAdmin } from "@every-app/sdk/server";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { ensureMember } from "@/server/members";
import { refuse } from "@/server/util";

/**
 * The signed-in member, recorded on first sight, with `admin` from the
 * Gateway's role. Every server function runs behind it.
 */
export const memberMiddleware = createMiddleware({ type: "function" })
  .middleware([ensureUserMiddleware])
  .server(async ({ next, context }) => {
    await ensureMember(context.user);
    const actor = { id: context.user.id, admin: isAdmin(context.user) };
    return next({ context: { actor } });
  });

/** Members who aren't admins are refused. */
export const adminMiddleware = createMiddleware({ type: "function" })
  .middleware([memberMiddleware])
  .server(async ({ next, context }) => {
    if (!context.actor.admin) refuse("Only admins can change this");
    return next();
  });
