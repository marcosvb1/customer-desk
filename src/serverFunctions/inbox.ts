import { createServerFn } from "@tanstack/react-start";
import * as conversations from "@/server/conversations";
import { memberMiddleware } from "./middleware";

export const listConversations = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.listInput.parse(data))
  .handler(({ data }) => conversations.listConversations(data));

export const getConversation = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.idInput.parse(data))
  .handler(async ({ data, context }) => {
    const found = await conversations.getConversation(data.id);
    if (!found) return null;
    const { actor } = context;
    return {
      ...found,
      viewer: {
        id: actor.id,
        admin: actor.admin,
        mayReply:
          found.mode !== "human" ||
          !found.assigneeUserId ||
          found.assigneeUserId === actor.id ||
          actor.admin,
      },
    };
  });

export const sendReply = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.replyInput.parse(data))
  .handler(({ data, context }) =>
    conversations.addStaffMessage(context.actor, data),
  );

export const takeOver = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.idInput.parse(data))
  .handler(({ data, context }) =>
    conversations.takeOver(context.actor, data.id),
  );

export const handBack = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.idInput.parse(data))
  .handler(({ data, context }) =>
    conversations.handBack(context.actor, data.id),
  );

export const setConversationStatus = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => conversations.statusInput.parse(data))
  .handler(({ data }) => conversations.setStatus(data));
