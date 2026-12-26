export type FieldType = "string" | "number" | "boolean" | "object" | "array" | "null";

export type InteractionType = "http_response" | "http_request" | "event";

export type ToastType = "success" | "danger" | "warning" | "info";

export interface ToastState {
  visible: boolean;
  message: string;
  type: ToastType;
}

export interface SchemaField {
  name: string;
  type: FieldType;
  required: boolean;
  nullable?: boolean;
  enum?: Array<string | number | boolean>;
  format?: string;
  deprecated?: boolean;
  sunsetDate?: string;
  replacementField?: string;
  children?: SchemaField[];
  items?: SchemaField;
}

export interface DeprecatedFieldEntry {
  service: string;
  endpoint: string;
  interactionType: InteractionType;
  version: string;
  path: string;
  type: FieldType;
  sunsetDate: string | null;
  daysUntilSunset: number | null;
  replacementField: string | null;
  totalEndpointConsumers: number;
  remainingConsumers: string[];
  migratedConsumers: string[];
  activeConsumerCount: number;
  migratedCount: number;
  status: "ready_to_remove" | "in_migration" | "overdue";
  readyToRemove: boolean;
}

export interface DeprecationsReport {
  summary: {
    totalDeprecated: number;
    readyToRemoveCount: number;
    inMigrationCount: number;
    overdueCount: number;
  };
  fields: DeprecatedFieldEntry[];
}

export interface StaleConsumerWarning {
  consumerService: string;
  producerService: string;
  endpoint: string;
  lastReportedAt: string;
  daysSinceLastReport: number;
  thresholdDays: number;
}

export interface RuntimeDriftItem {
  id: string;
  consumerService: string;
  producerService: string;
  endpoint: string;
  interactionType: InteractionType;
  environment: string;
  contractVersion: string | null;
  kind: "undeclared_field" | "type_mismatch" | "unexpected_null" | "missing_required";
  path: string;
  expected: string | null;
  actual: string | null;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface DashboardUser {
  id: string;
  name: string;
  email: string;
  apiKey: string;
  checklistProgress?: Record<string, boolean>;
  checklistCompleted?: boolean;
  githubConnected?: boolean;
  githubUsername?: string | null;
  githubAvatarUrl?: string | null;
  alertWebhookUrl?: string;
  consumerTtlDays?: number;
  staleTelemetryDays?: number;
  createdAt?: string;
}

export interface ServiceOwnership {
  service: string;
  ownerTeam: string | null;
  contactEmail: string | null;
  slackChannel: string | null;
  repoUrl?: string | null;
}

export interface ServiceItem {
  id: string;
  name: string;
  repo_url?: string | null;
  owner_team?: string | null;
  contact_email?: string | null;
  slack_webhook_url?: string | null;
  slack_channel?: string | null;
  ownerTeam?: string | null;
  contactEmail?: string | null;
  slackWebhookUrl?: string | null;
  slackChannel?: string | null;
  contract_count?: number;
  contractCount?: number;
  consumer_count?: number;
  consumerCount?: number;
  created_at?: string;
}

export interface ContractItem {
  id: string;
  service_name?: string;
  endpoint: string;
  interaction_type?: InteractionType;
  version: string;
  schema?: {
    service?: string;
    endpoint?: string;
    interactionType?: InteractionType;
    version?: string;
    fields?: SchemaField[];
  };
  created_at?: string;
}

export interface ConsumerUsageItem {
  id: string;
  consumerService: string;
  producerService: string;
  endpoint: string;
  interactionType?: InteractionType;
  fieldsUsed: string[];
  lastReportedAt?: string;
}

export interface DiffChange {
  path: string;
  kind: string;
  severity: "breaking" | "non_breaking" | "additive";
  affectedConsumers?: string[];
  detail: string;
}

export interface CheckItem {
  id: string;
  service_id?: string;
  service_name?: string;
  endpoint: string;
  from_version?: string | null;
  to_version: string;
  verdict: "pass" | "fail";
  diff_result?: {
    changes?: DiffChange[];
    verdict?: "pass" | "fail";
    fromVersion?: string;
    toVersion?: string;
    affectedConsumerDetails?: ServiceOwnership[];
    migrationSteps?: string[];
    staleConsumers?: StaleConsumerWarning[];
  };
  triggered_by?: string | null;
  created_at?: string;
}

export interface GitHubStatus {
  configured: boolean;
  connected: boolean;
  username: string | null;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  owner?: string;
  htmlUrl: string;
  description: string | null;
  private: boolean;
  defaultBranch: string;
  updatedAt: string;
}
