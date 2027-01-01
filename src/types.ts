export type FieldType = "string" | "number" | "boolean" | "object" | "array" | "null";

export type InteractionType = "http_response" | "http_request" | "event";

export type FieldEnumValue = string | number | boolean;

export interface SchemaField {
  name: string;
  type: FieldType;
  required: boolean;
  nullable?: boolean;
  unionTypes?: FieldType[];
  enum?: FieldEnumValue[];
  format?: string;
  deprecated?: boolean;
  sunsetDate?: string;
  replacementField?: string;
  children?: SchemaField[];
  items?: SchemaField;
}

export interface ContractSchema {
  service: string;
  endpoint: string;
  interactionType?: InteractionType;
  rootType?: "object" | "array";
  environment?: string;
  version: string;
  fields: SchemaField[];
}

export interface ConsumerUsage {
  id?: string;
  consumerService: string;
  producerService: string;
  endpoint: string;
  interactionType?: InteractionType;
  environment?: string;
  fieldsUsed: string[];
  lastReportedAt?: string | Date;
}

export type ChangeKind =
  | "field_added"
  | "field_removed"
  | "type_changed"
  | "required_removed"
  | "required_added"
  | "nullable_added"
  | "nullable_removed"
  | "enum_value_removed"
  | "enum_value_added"
  | "format_changed"
  | "union_type_removed"
  | "union_type_added"
  | "root_type_changed";

export type ChangeSeverity = "breaking" | "non_breaking" | "additive";

export interface DiffChange {
  path: string;
  kind: ChangeKind;
  severity: ChangeSeverity;
  affectedConsumers: string[];
  detail: string;
}

export interface ServiceOwnership {
  service: string;
  ownerTeam: string | null;
  contactEmail: string | null;
  slackChannel: string | null;
  repoUrl?: string | null;
}

export interface StaleConsumerWarning {
  consumerService: string;
  producerService: string;
  endpoint: string;
  lastReportedAt: string;
  daysSinceLastReport: number;
  thresholdDays: number;
}

export type DriftKind =
  | "undeclared_field"
  | "type_mismatch"
  | "unexpected_null"
  | "missing_required";

export interface RuntimeDriftEvent {
  kind: DriftKind;
  path: string;
  expected?: string;
  actual?: string;
  occurrences?: number;
}

export type DeprecationStatus = "ready_to_remove" | "in_migration" | "overdue";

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
  status: DeprecationStatus;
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

export interface DiffResult {
  checkId?: string;
  service: string;
  endpoint: string;
  fromVersion: string;
  toVersion: string;
  changes: DiffChange[];
  verdict: "pass" | "fail";
  affectedConsumerDetails?: ServiceOwnership[];
  migrationSteps?: string[];
  staleConsumers?: StaleConsumerWarning[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  apiKey: string;
  checklistProgress: Record<string, boolean>;
  checklistCompleted: boolean;
  githubConnected?: boolean;
  githubUsername?: string | null;
  githubAvatarUrl?: string | null;
  alertWebhookUrl?: string;
  consumerTtlDays?: number;
  staleTelemetryDays?: number;
  createdAt: string | Date;
}

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}
