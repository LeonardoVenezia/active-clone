import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  RunFailureSummary,
  StepFailureDetail,
} from "../reliability/types";
import type { TemplateDiagnostic } from "../template-diagnostics";
import type { IntegrationType } from "../types/integration";
import { generateId } from "../utils/id";

// Better Auth tables
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  // Anonymous user tracking
  isAnonymous: boolean("is_anonymous").default(false),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  // better-auth organization plugin: the org active in this session
  activeOrganizationId: text("active_organization_id"),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
});

// Workflow visibility type
export type WorkflowVisibility = "private" | "public";

// Workflows table with user association
export const workflows = pgTable("workflows", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  name: text("name").notNull(),
  description: text("description"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  nodes: jsonb("nodes").notNull().$type<any[]>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  edges: jsonb("edges").notNull().$type<any[]>(),
  visibility: text("visibility")
    .notNull()
    .default("private")
    .$type<WorkflowVisibility>(),
  // Listening for integration events (e.g. a Mercado Pago payment).
  // Off by default; only workflows with this on are started by events.
  active: boolean("active").notNull().default(false),
  // Proyecto al que pertenece. Null sólo en filas viejas sin migrar.
  projectId: text("project_id"),
  // Versión publicada: lo que corren los disparadores. `nodes` y `edges` de
  // arriba son el borrador. Null = nunca se publicó, y se ejecuta el borrador
  // como siempre.
  publishedVersionId: text("published_version_id"),
  publishedAt: timestamp("published_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Per-flow sharing: creator grants individual users edit access to a flow
export const workflowShares = pgTable(
  "workflow_shares",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id),
    sharedWithUserId: text("shared_with_user_id")
      .notNull()
      .references(() => users.id),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workflow_shares_pair_unique").on(
      table.workflowId,
      table.sharedWithUserId
    ),
  ]
);

// Workflow templates: private per-user snapshots that can be imported into new workflows
export const workflowTemplates = pgTable("workflow_templates", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  description: text("description"),
  // The workflow this template was saved from (informational only; the
  // snapshot below is self-contained and survives workflow deletion)
  sourceWorkflowId: text("source_workflow_id"),
  // Organization scope. null = personal template (only the owner sees it).
  // Set when orgs/workspaces ship: templates with an org_id are visible to
  // all members of that organization and never outside it.
  orgId: text("org_id"),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  nodes: jsonb("nodes").notNull().$type<any[]>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  edges: jsonb("edges").notNull().$type<any[]>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// better-auth organization plugin tables (companies and their members)
export const organizations = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  memberCap: integer("member_cap"),
  createdAt: timestamp("created_at").notNull(),
});

export const members = pgTable("member", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  // "owner" | "admin" | "member" (member = worker)
  role: text("role").notNull().default("member"),
  createdAt: timestamp("created_at").notNull(),
});

export const invitations = pgTable("invitation", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organizations.id),
  email: text("email").notNull(),
  role: text("role"),
  status: text("status").notNull().default("pending"),
  expiresAt: timestamp("expires_at").notNull(),
  inviterId: text("inviter_id")
    .notNull()
    .references(() => users.id),
});

// Integrations table for storing user credentials
export const integrations = pgTable("integrations", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  type: text("type").notNull().$type<IntegrationType>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - encrypted credentials stored as JSON
  config: jsonb("config").notNull().$type<any>(),
  // Whether this integration was created via OAuth (managed by app) vs manual entry
  isManaged: boolean("is_managed").default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Versiones publicadas de un flujo. Publicar copia el borrador acá; correr
// usa la versión publicada, no el lienzo que alguien está editando.
export const workflowVersions = pgTable(
  "workflow_versions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id),
    // Número visible, 1, 2, 3… por flujo.
    version: integer("version").notNull(),
    // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
    nodes: jsonb("nodes").notNull().$type<any[]>(),
    // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
    edges: jsonb("edges").notNull().$type<any[]>(),
    note: text("note"),
    publishedByUserId: text("published_by_user_id"),
    publishedAt: timestamp("published_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workflow_versions_workflow_version_unique").on(
      table.workflowId,
      table.version
    ),
  ]
);

// Workflow executions table to track workflow runs
export const workflowExecutions = pgTable("workflow_executions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  workflowId: text("workflow_id")
    .notNull()
    .references(() => workflows.id),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status")
    .notNull()
    .$type<"pending" | "running" | "success" | "error" | "cancelled">(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  input: jsonb("input").$type<Record<string, any>>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  output: jsonb("output").$type<any>(),
  error: text("error"),
  // Cómo arrancó la corrida: manual, webhook, horario, evento de integración o
  // un reintento desde un paso. Null en las corridas viejas.
  triggerKind: text("trigger_kind"),
  // Versión publicada que corrió esta ejecución (null si corrió el borrador).
  workflowVersionId: text("workflow_version_id"),
  workflowVersion: integer("workflow_version"),
  // Reintento desde un paso: corrida original y paso por el que arranca.
  retryOfExecutionId: text("retry_of_execution_id"),
  retryFromNodeId: text("retry_from_node_id"),
  // Qué paso falló, contado para una persona (no el JSON del proveedor).
  failure: jsonb("failure").$type<RunFailureSummary>(),
  // Última vez que se avisó por mail que este flujo falla.
  notifiedAt: timestamp("notified_at"),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  duration: text("duration"), // Duration in milliseconds
});

// Workflow execution logs to track individual node executions
export const workflowExecutionLogs = pgTable("workflow_execution_logs", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  executionId: text("execution_id")
    .notNull()
    .references(() => workflowExecutions.id),
  nodeId: text("node_id").notNull(),
  nodeName: text("node_name").notNull(),
  nodeType: text("node_type").notNull(),
  status: text("status")
    .notNull()
    .$type<"pending" | "running" | "success" | "error" | "waiting_approval">(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  input: jsonb("input").$type<any>(),
  // biome-ignore lint/suspicious/noExplicitAny: JSONB type - structure validated at application level
  output: jsonb("output").$type<any>(),
  warnings: jsonb("warnings").$type<TemplateDiagnostic[]>(),
  error: text("error"),
  // Intentos que necesitó el paso (1 = salió o falló al primer intento).
  attempts: integer("attempts").notNull().default(1),
  // Detalle de la falla: qué acción, qué parámetro, qué respondió el servicio
  // y el mismo error en lenguaje de negocio.
  failure: jsonb("failure").$type<StepFailureDetail>(),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  duration: text("duration"), // Duration in milliseconds
  timestamp: timestamp("timestamp").notNull().defaultNow(),
});

/**
 * Base de datos: la identidad de una colección de Datos de la empresa.
 *
 * Los registros NO se mueven: siguen en data_records (organization_id,
 * collection, key). Esta tabla le da a esa colección un id, un nombre visible y
 * un dueño, para que un workflow la referencie por id en vez de por nombre.
 */
export const dataBases = pgTable(
  "data_bases",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    organizationId: text("organization_id").notNull(),
    projectId: text("project_id"),
    name: text("name").notNull(),
    // Clave de la colección en data_records: la misma que hoy usa el nodo Datos.
    collection: text("collection").notNull(),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("data_bases_org_collection_unique").on(
      t.organizationId,
      t.collection
    ),
    index("data_bases_org_idx").on(t.organizationId),
  ]
);

export type FrontendAccess = "publico" | "clave" | "miembros";

/**
 * Frontend: una página con identidad propia de la empresa, fuera del workflow.
 *
 * `page` es la especificación json-render (el mismo formato que el nodo
 * Frontend guarda hoy). `workflowId` dice qué workflow corren sus botones. La
 * publicación vive en la misma fila: una página publicada tiene slug y está
 * activa; despublicar es poner active en false.
 */
export const frontends = pgTable(
  "frontends",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    organizationId: text("organization_id").notNull(),
    projectId: text("project_id"),
    name: text("name").notNull(),
    // Workflow que corre la página. Null hasta que se elige uno.
    workflowId: text("workflow_id"),
    // biome-ignore lint/suspicious/noExplicitAny: JSONB con la especificación validada por lib/render/spec.ts
    page: jsonb("page").$type<any>(),
    // Publicación. Slug único: es la URL propia (/f/<slug>).
    slug: text("slug").unique(),
    access: text("access")
      .notNull()
      .default("miembros")
      .$type<FrontendAccess>(),
    // Hash de la clave de acceso (nunca la clave). Sólo en modo "clave".
    passwordHash: text("password_hash"),
    publishedAt: timestamp("published_at"),
    active: boolean("active").notNull().default(false),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("frontends_org_idx").on(t.organizationId)]
);

// API Keys table for webhook authentication
/**
 * Proyecto: la unidad visible. Agrupa workflows, datos y frontend dentro de una
 * empresa, que queda como grupo de personas.
 */
export const projects = pgTable(
  "projects",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    organizationId: text("organization_id").notNull(),
    name: text("name").notNull(),
    createdByUserId: text("created_by_user_id"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("projects_organization_idx").on(t.organizationId)]
);

/**
 * Quién entra a qué proyecto. Sin fila no hay acceso, salvo dueño y admin de la
 * empresa, que entran a todos. El rol sigue siendo de la empresa.
 */
export const projectAccess = pgTable(
  "project_access",
  {
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    grantedByUserId: text("granted_by_user_id").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_access_user_idx").on(t.userId),
  ]
);

export const apiKeys = pgTable("api_keys", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => generateId()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name"), // Optional label for the API key
  keyHash: text("key_hash").notNull(), // Store hashed version of the key
  keyPrefix: text("key_prefix").notNull(), // Store first few chars for display (e.g., "wf_abc...")
  // Proyecto dueño de la clave. Null en las claves viejas de la cuenta: esas
  // resuelven el proyecto por membresía, como antes.
  organizationId: text("organization_id"),
  // Proyecto dueño de la clave. Manda sobre cualquier header del pedido.
  projectId: text("project_id"),
  // Alcances de la clave ("datos:leer", "workflows:escribir", ...). Vacío en
  // las claves viejas: valen todos menos los pasos bloqueados por la regla de plata.
  scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
  expiresAt: timestamp("expires_at"),
  createdByUserId: text("created_by_user_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

// Events received from integration webhooks (payments, orders, messages, ...).
// The unique (integration_id, external_id) pair drops retried deliveries.
export const integrationEvents = pgTable(
  "integration_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    integrationId: text("integration_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    type: text("type").notNull(), // integration type, e.g. "mercadopago"
    trigger: text("trigger").notNull(), // trigger slug, e.g. "payment-updated"
    externalId: text("external_id").notNull(),
    // biome-ignore lint/suspicious/noExplicitAny: JSONB type - provider-normalized payload
    data: jsonb("data").notNull().$type<Record<string, any>>(),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
    // Set when at least one workflow run was started for this event
    processedAt: timestamp("processed_at"),
  },
  (table) => [
    unique("integration_events_integration_external_unique").on(
      table.integrationId,
      table.externalId
    ),
  ]
);

// --- Billing (Paddle) -------------------------------------------------------
// Plans are data, not code: the defaults below are seeded by migration
// 0016_billing and can be changed per environment without a deploy.
export const billingPlans = pgTable("billing_plans", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  tagline: text("tagline").notNull().default(""),
  monthlyCents: integer("monthly_cents").notNull(),
  yearlyCents: integer("yearly_cents").notNull(),
  limits: jsonb("limits").notNull().$type<Record<string, number | null>>(),
  custom: boolean("custom").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// One row per company. `source` says who set it: Paddle (webhook) or a manual
// agreement made by hand. Manual rows never carry a Paddle subscription id.
export const companySubscriptions = pgTable("company_subscriptions", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  planCode: text("plan_code").notNull(),
  // trialing | active | past_due | paused | canceled | none
  status: text("status").notNull().default("active"),
  // month | year
  interval: text("interval").notNull().default("month"),
  // paddle | manual
  source: text("source").notNull().default("manual"),
  paddleSubscriptionId: text("paddle_subscription_id").unique(),
  paddleCustomerId: text("paddle_customer_id"),
  paddlePriceId: text("paddle_price_id"),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  limitsOverride:
    jsonb("limits_override").$type<Record<string, number | null>>(),
  note: text("note"),
  // Cuándo ocurrió el último evento de Paddle que aplicamos, para descartar
  // los que llegan fuera de orden.
  lastEventAt: timestamp("last_event_at"),
  updatedBy: text("updated_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Every webhook delivery is stored before it is applied, keyed by Paddle's
// event id, so a retry is a no-op and a failure can be replayed by hand.
export const billingEvents = pgTable("billing_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  organizationId: text("organization_id"),
  paddleSubscriptionId: text("paddle_subscription_id"),
  payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  processedAt: timestamp("processed_at"),
  error: text("error"),
});

export type BillingPlan = typeof billingPlans.$inferSelect;
export type CompanySubscription = typeof companySubscriptions.$inferSelect;

// Relations
export const workflowExecutionsRelations = relations(
  workflowExecutions,
  ({ one }) => ({
    workflow: one(workflows, {
      fields: [workflowExecutions.workflowId],
      references: [workflows.id],
    }),
  })
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Workflow = typeof workflows.$inferSelect;
export type NewWorkflow = typeof workflows.$inferInsert;
export type Integration = typeof integrations.$inferSelect;
export type NewIntegration = typeof integrations.$inferInsert;
export type WorkflowExecution = typeof workflowExecutions.$inferSelect;
export type NewWorkflowExecution = typeof workflowExecutions.$inferInsert;
export type WorkflowExecutionLog = typeof workflowExecutionLogs.$inferSelect;
export type NewWorkflowExecutionLog = typeof workflowExecutionLogs.$inferInsert;
/**
 * Historial de cambios por registro: quién cambió qué y cuándo.
 *
 * No es un sistema de auditoría: guarda el antes y el después de cada campo que
 * cambió, con quién lo hizo. El registro vive en data_records; esto es la lista
 * de cambios que se muestra al abrir un registro.
 */
export const dataRecordChanges = pgTable(
  "data_record_changes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId()),
    organizationId: text("organization_id").notNull(),
    // La colección de data_records a la que pertenece el registro.
    collection: text("collection").notNull(),
    recordKey: text("record_key").notNull(),
    // creado, actualizado o borrado.
    action: text("action").notNull(),
    actorUserId: text("actor_user_id"),
    // Nombre o correo de quien hizo el cambio, como estaba en ese momento.
    actorLabel: text("actor_label").notNull(),
    // [{ campo, antes, despues }]
    changes: jsonb("changes").notNull(),
    changedAt: timestamp("changed_at").notNull().defaultNow(),
  },
  (t) => [
    index("data_record_changes_record_idx").on(
      t.organizationId,
      t.collection,
      t.recordKey,
      t.changedAt
    ),
  ]
);

export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
