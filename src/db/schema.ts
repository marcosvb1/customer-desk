import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

// Timestamps are ISO strings written by the app, so they sort as text.

/** Each member the Gateway signed in, keyed by the Gateway's user id. */
export const members = sqliteTable("members", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull(),
  dailySummary: integer("daily_summary", { mode: "boolean" })
    .notNull()
    .default(false),
  lastSummaryOn: text("last_summary_on"),
  createdAt: text("created_at").notNull(),
});

/** The install's one row of settings: the assistant and the chat link. */
export const appSettings = sqliteTable("app_settings", {
  id: integer("id").primaryKey(),
  businessName: text("business_name").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  assistantEnabled: integer("assistant_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  aiStatus: text("ai_status"),
  aiStatusAt: text("ai_status_at"),
  chatEnabled: integer("chat_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  chatKey: text("chat_key").notNull(),
  emailAddress: text("email_address"),
  emailLastAt: text("email_last_at"),
  updatedAt: text("updated_at").notNull(),
});

export const contacts = sqliteTable(
  "contacts",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    email: text("email"),
    phone: text("phone"),
    channel: text("channel", { enum: ["chat", "email", "whatsapp"] }).notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (t) => [index("contacts_last_seen").on(t.lastSeenAt)],
);

export const contactTags = sqliteTable(
  "contact_tags",
  {
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
    source: text("source", { enum: ["ai", "member"] }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.tag] })],
);

export const conversations = sqliteTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: ["chat", "email", "whatsapp"] }).notNull(),
    status: text("status", { enum: ["open", "closed"] })
      .notNull()
      .default("open"),
    mode: text("mode", { enum: ["ai", "human"] })
      .notNull()
      .default("ai"),
    assigneeUserId: text("assignee_user_id"),
    needsHuman: integer("needs_human", { mode: "boolean" })
      .notNull()
      .default(false),
    subject: text("subject"),
    // Who and where the customer is on the channel: a visitor's thread, an
    // email sender and subject, a WhatsApp number.
    threadKey: text("thread_key").notNull(),
    lastMessageAt: text("last_message_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("conversations_last").on(t.lastMessageAt),
    index("conversations_thread").on(t.threadKey),
  ],
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    author: text("author", { enum: ["customer", "ai", "member"] }).notNull(),
    memberUserId: text("member_user_id"),
    body: text("body").notNull(),
    // The channel's own id for an inbound message, so a retry is stored once.
    externalId: text("external_id").unique(),
    delivery: text("delivery", { enum: ["sent", "failed"] }),
    deliveryError: text("delivery_error"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("messages_conversation").on(t.conversationId, t.createdAt)],
);

/** A website-chat visitor's browser, by the hash of the token it keeps. */
export const visitorSessions = sqliteTable("visitor_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
});

export const knowledgeEntries = sqliteTable("knowledge_entries", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  source: text("source", { enum: ["manual", "website", "learned"] }).notNull(),
  updatedBy: text("updated_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const openQuestions = sqliteTable(
  "open_questions",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    status: text("status", { enum: ["open", "answered", "dismissed"] })
      .notNull()
      .default("open"),
    answer: text("answer"),
    answeredBy: text("answered_by"),
    createdAt: text("created_at").notNull(),
    closedAt: text("closed_at"),
  },
  (t) => [index("questions_status").on(t.status, t.createdAt)],
);

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    authorUserId: text("author_user_id").notNull(),
    body: text("body").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("notes_contact").on(t.contactId)],
);

export const reminders = sqliteTable(
  "reminders",
  {
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id").notNull(),
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    dueAt: text("due_at").notNull(),
    status: text("status", { enum: ["pending", "done"] })
      .notNull()
      .default("pending"),
    notifiedAt: text("notified_at"),
    notifyResult: text("notify_result", { enum: ["sent", "not_sent"] }),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("reminders_owner").on(t.ownerUserId, t.status),
    index("reminders_due").on(t.status, t.dueAt),
  ],
);
