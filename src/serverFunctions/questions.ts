import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as questions from "@/server/questions";
import { memberMiddleware } from "./middleware";

export const listQuestions = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => questions.listInput.parse(data))
  .handler(({ data }) => questions.listQuestions(data.status));

export const answerQuestion = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => questions.answerInput.parse(data))
  .handler(({ data, context }) =>
    questions.answerQuestion(context.actor, data),
  );

export const dismissQuestion = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) =>
    z
      .object({ id: z.string().min(1).max(64) })
      .strict()
      .parse(data),
  )
  .handler(({ data, context }) =>
    questions.dismissQuestion(context.actor, data.id),
  );
