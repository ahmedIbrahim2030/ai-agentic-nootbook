import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  authId: text("auth_id").notNull().unique(),
  name: text("name"),
  displayName: text("display_name"),
  email: text("email").notNull().unique(),
  plan: text("plan").default("free").notNull(),
  subscriptionStatus: text("subscription_status").default("inactive").notNull(),
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
  aiUsageCount: integer("ai_usage_count").default(0).notNull(),
  aiPageCount: integer("ai_page_count").default(0).notNull(),
  usagePeriodStart: timestamp("usage_period_start").defaultNow().notNull(),
  preferences: jsonb("preferences").$type<{
    theme?: "system" | "light" | "dark";
    emailProductUpdates?: boolean;
    emailTips?: boolean;
  }>().default({}).notNull(),
  connectBaseUrl: text("connect_base_url"),
  connectModel: text("connect_model"),
  connectApiKey: text("connect_api_key"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const notebooks = pgTable("notebooks", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  coverId: text("cover_id").notNull(),
  coverKey: text("cover_key"),
  templateId: text("template_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  ownerUpdatedIndex: index("notebooks_user_updated_idx").on(
    table.userId,
    table.updatedAt,
  ),
}));

export const notebookPages = pgTable("notebook_pages", {
  id: text("id").primaryKey(),
  notebookId: integer("notebook_id")
    .notNull()
    .references(() => notebooks.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  templateId: text("template_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  notebookPositionIndex: uniqueIndex("notebook_pages_notebook_position_idx").on(
    table.notebookId,
    table.position,
  ),
}));

export const notebookShares = pgTable("notebook_shares", {
  id: serial("id").primaryKey(),
  notebookId: integer("notebook_id")
    .notNull()
    .references(() => notebooks.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  email: text("email"),
  permission: text("permission").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  notebookIndex: index("notebook_shares_notebook_idx").on(table.notebookId),
}));

export const notebookPageElements = pgTable("notebook_page_elements", {
  id: text("id").primaryKey(),
  pageId: text("page_id")
    .notNull()
    .references(() => notebookPages.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  kind: text("kind").notNull(),
  x: doublePrecision("x").notNull(),
  y: doublePrecision("y").notNull(),
  width: doublePrecision("width").notNull(),
  height: doublePrecision("height").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  pagePositionIndex: uniqueIndex("notebook_page_elements_page_position_idx").on(
    table.pageId,
    table.position,
  ),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Notebook = typeof notebooks.$inferSelect;
export type NewNotebook = typeof notebooks.$inferInsert;
export type NotebookPage = typeof notebookPages.$inferSelect;
export type NotebookPageElement = typeof notebookPageElements.$inferSelect;
