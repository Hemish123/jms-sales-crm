import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  boolean,
  numeric,
  integer,
  jsonb,
  date,
  index,
} from "drizzle-orm/pg-core";

// ---------- Enums ----------
export const roleEnum = pgEnum("role", ["admin", "sales", "telesales"]);

export const leadStageEnum = pgEnum("lead_stage", [
  "new",
  "contacted",
  "follow_up",
  "qualified",
  "proposal_sent",
  "commercial_sent",
  "negotiation",
  "won",
  "lost",
]);

export const temperatureEnum = pgEnum("temperature", ["cold", "warm", "hot"]);

export const leadSourceEnum = pgEnum("lead_source", [
  "chat",
  "voice",
  "form",
  "card_scan",
  "referral",
  "website",
  "event",
  "other",
]);

export const activityTypeEnum = pgEnum("activity_type", [
  "note",
  "call",
  "meeting",
  "email",
  "whatsapp",
  "stage_change",
  "system",
]);

export const docCategoryEnum = pgEnum("doc_category", [
  "deck",
  "case_study",
  "brochure",
  "template_commercial",
  "template_sow",
  "other",
]);

export const proposalKindEnum = pgEnum("proposal_kind", ["intro", "commercial"]);
export const draftStatusEnum = pgEnum("draft_status", ["draft", "sent"]);
export const sowStatusEnum = pgEnum("sow_status", ["draft", "sent", "signed", "declined"]);
export const milestoneStatusEnum = pgEnum("milestone_status", ["pending", "invoiced", "paid"]);
export const invoiceStatusEnum = pgEnum("invoice_status", [
  "draft",
  "sent",
  "partially_paid",
  "paid",
  "cancelled",
]);
export const paymentModeEnum = pgEnum("payment_mode", ["bank_transfer", "upi", "cheque", "card", "other"]);

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

// ---------- Users & auth ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  phone: text("phone"),
  role: roleEnum("role").notNull().default("sales"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: created(),
});

/** OAuth tokens saved at SSO login so the CRM can send mail as the user (Graph / Gmail). */
export const oauthTokens = pgTable("oauth_tokens", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "microsoft-entra-id" | "google"
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------- Customer master ----------
export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(), // legal / company name
  gstin: text("gstin"),
  pan: text("pan"),
  billingAddress: text("billing_address"),
  city: text("city"),
  state: text("state"),
  stateCode: text("state_code"), // 2-digit GST state code e.g. "27" Maharashtra
  pincode: text("pincode"),
  country: text("country").default("India"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  industry: text("industry"),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: created(),
});

// ---------- Lead master ----------
export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contactName: text("contact_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    companyName: text("company_name"),
    designation: text("designation"),
    city: text("city"),
    website: text("website"),
    source: leadSourceEnum("source").notNull().default("form"),
    requirement: text("requirement"), // what the lead wants / first conversation
    estimatedValue: money("estimated_value"),
    stage: leadStageEnum("stage").notNull().default("new"),
    temperature: temperatureEnum("temperature").notNull().default("warm"),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id),
    customerId: uuid("customer_id").references(() => customers.id),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    lostReason: text("lost_reason"),
    cardImageKey: text("card_image_key"),
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("leads_owner_idx").on(t.ownerId), index("leads_stage_idx").on(t.stage)],
);

export const activities = pgTable(
  "activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id),
    type: activityTypeEnum("type").notNull().default("note"),
    summary: text("summary").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: created(),
  },
  (t) => [index("activities_lead_idx").on(t.leadId)],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    assigneeId: uuid("assignee_id")
      .notNull()
      .references(() => users.id),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    note: text("note"),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("follow_ups_assignee_idx").on(t.assigneeId, t.done)],
);

// ---------- Document repository ----------
export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  category: docCategoryEnum("category").notNull().default("deck"),
  fileKey: text("file_key").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  uploadedById: uuid("uploaded_by_id").references(() => users.id),
  createdAt: created(),
});

// ---------- Proposals (intro email + deck, and commercial) ----------
export const proposals = pgTable("proposals", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  kind: proposalKindEnum("kind").notNull(),
  status: draftStatusEnum("status").notNull().default("draft"),
  toEmail: text("to_email"),
  cc: text("cc"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  attachmentDocIds: jsonb("attachment_doc_ids").$type<string[]>().notNull().default([]),
  generatedFileKey: text("generated_file_key"), // commercial proposal file
  generatedFileName: text("generated_file_name"),
  amount: money("amount"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: created(),
});

// ---------- SOW, milestones, invoices, payments ----------
export const sows = pgTable("sows", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").references(() => customers.id),
  title: text("title").notNull(),
  scope: text("scope").notNull(),
  totalAmount: money("total_amount").notNull(),
  status: sowStatusEnum("status").notNull().default("draft"),
  fileKey: text("file_key"),
  fileName: text("file_name"),
  signToken: text("sign_token").unique(),
  signerEmail: text("signer_email"),
  signedName: text("signed_name"),
  signedAt: timestamp("signed_at", { withTimezone: true }),
  signedIp: text("signed_ip"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: created(),
});

export const milestones = pgTable("milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  sowId: uuid("sow_id").references(() => sows.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  percent: numeric("percent", { precision: 5, scale: 2, mode: "number" }),
  amount: money("amount").notNull(),
  dueDate: date("due_date", { mode: "string" }),
  status: milestoneStatusEnum("status").notNull().default("pending"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: created(),
});

export type InvoiceItem = { description: string; sac: string; qty: number; rate: number };

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: text("number").notNull().unique(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id),
  milestoneId: uuid("milestone_id").references(() => milestones.id),
  issueDate: date("issue_date", { mode: "string" }).notNull(),
  dueDate: date("due_date", { mode: "string" }),
  placeOfSupply: text("place_of_supply"), // state code
  items: jsonb("items").$type<InvoiceItem[]>().notNull(),
  gstRate: numeric("gst_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(18),
  subtotal: money("subtotal").notNull(),
  cgst: money("cgst").notNull().default(0),
  sgst: money("sgst").notNull().default(0),
  igst: money("igst").notNull().default(0),
  total: money("total").notNull(),
  amountPaid: money("amount_paid").notNull().default(0),
  status: invoiceStatusEnum("status").notNull().default("draft"),
  fileKey: text("file_key"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: created(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  amount: money("amount").notNull(),
  receivedOn: date("received_on", { mode: "string" }).notNull(),
  mode: paymentModeEnum("mode").notNull().default("bank_transfer"),
  reference: text("reference"),
  recordedById: uuid("recorded_by_id").references(() => users.id),
  createdAt: created(),
});

// ---------- Settings (company profile, GST, bank) ----------
export type CompanySettings = {
  name: string;
  gstin: string;
  pan?: string;
  address: string;
  state: string;
  stateCode: string;
  email: string;
  phone?: string;
  website?: string;
  bankName?: string;
  bankAccount?: string;
  bankIfsc?: string;
  bankBranch?: string;
  invoicePrefix: string;
  defaultGstRate: number;
  defaultSac: string;
  paymentTermsDays: number;
  invoiceTerms?: string;
  emailSignature?: string;
};

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ---------- AI chat ----------
export const chatThreads = pgTable("chat_threads", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New chat"),
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** One row per API message. `content` holds the exact Anthropic content blocks so history replays unchanged. */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => chatThreads.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // "user" | "assistant"
    content: jsonb("content").notNull(),
    /** UI cards produced in this turn (drafts to review, created leads...). */
    uiActions: jsonb("ui_actions").$type<UiAction[]>(),
    createdAt: created(),
  },
  (t) => [index("chat_messages_thread_idx").on(t.threadId, t.createdAt)],
);

export type UiAction =
  | { type: "lead"; leadId: string; label: string }
  | { type: "proposal_draft"; proposalId: string; label: string }
  | { type: "sow_draft"; sowId: string; label: string }
  | { type: "invoice_draft"; invoiceId: string; label: string };

export type User = typeof users.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type Sow = typeof sows.$inferSelect;
export type Milestone = typeof milestones.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
