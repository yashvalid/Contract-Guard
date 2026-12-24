import { pool } from "../db/index.js";
import { endpointsMatch } from "../diff/engine.js";
import { analyzeUnusedFields, type UnusedFieldsReport } from "../diff/unused.js";
import { matchEndpointPath } from "../mock/generator.js";
import type {
  ConsumerUsage,
  ContractSchema,
  DiffResult,
  InteractionType,
  SchemaField,
} from "../types.js";

export interface ServiceOwnershipInput {
  ownerTeam?: string;
  contactEmail?: string;
  slackWebhookUrl?: string;
  slackChannel?: string;
}

export interface ServiceRecord {
  id: string;
  user_id: string;
  name: string;
  repo_url: string | null;
  owner_team: string | null;
  contact_email: string | null;
  slack_webhook_url: string | null;
  slack_channel: string | null;
  ownerTeam?: string | null;
  contactEmail?: string | null;
  slackWebhookUrl?: string | null;
  slackChannel?: string | null;
  created_at: Date | string;
  contract_count?: number;
  consumer_count?: number;
}

function withOwnershipAliases(row: ServiceRecord): ServiceRecord {
  return {
    ...row,
    ownerTeam: row.owner_team ?? null,
    contactEmail: row.contact_email ?? null,
    slackWebhookUrl: row.slack_webhook_url ?? null,
    slackChannel: row.slack_channel ?? null,
  };
}

export interface ContractRecord {
  id: string;
  service_id: string;
  service_name: string;
  endpoint: string;
  interaction_type: InteractionType;
  version: string;
  schema: ContractSchema;
  created_at: Date | string;
}

export interface CheckRecord {
  id: string;
  service_id: string;
  service_name: string;
  endpoint: string;
  from_version: string | null;
  to_version: string;
  verdict: "pass" | "fail";
  diff_result: DiffResult;
  triggered_by: string | null;
  created_at: Date | string;
}

interface ConsumerUsageRow {
  id: string;
  consumer_service: string;
  producer_service: string;
  endpoint: string;
  interaction_type: InteractionType;
  fields_used: string[] | null;
  field_timestamps: Record<string, string> | string | null;
  last_reported_at: Date | string;
}

export async function registerService(
  userId: string,
  name: string,
  repoUrl?: string,
  ownership?: ServiceOwnershipInput
): Promise<ServiceRecord> {
  const hasRepo = repoUrl !== undefined;
  const hasOwnerTeam = ownership?.ownerTeam !== undefined;
  const hasContactEmail = ownership?.contactEmail !== undefined;
  const hasSlackWebhook = ownership?.slackWebhookUrl !== undefined;
  const hasSlackChannel = ownership?.slackChannel !== undefined;

  const res = await pool.query<ServiceRecord>(
    `INSERT INTO services (user_id, name, repo_url, owner_team, contact_email, slack_webhook_url, slack_channel)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id, name) DO UPDATE SET
       repo_url = CASE WHEN $8 THEN EXCLUDED.repo_url ELSE services.repo_url END,
       owner_team = CASE WHEN $9 THEN EXCLUDED.owner_team ELSE services.owner_team END,
       contact_email = CASE WHEN $10 THEN EXCLUDED.contact_email ELSE services.contact_email END,
       slack_webhook_url = CASE WHEN $11 THEN EXCLUDED.slack_webhook_url ELSE services.slack_webhook_url END,
       slack_channel = CASE WHEN $12 THEN EXCLUDED.slack_channel ELSE services.slack_channel END
     RETURNING *`,
    [
      userId,
      name,
      repoUrl?.trim() || null,
      ownership?.ownerTeam?.trim() || null,
      ownership?.contactEmail?.trim() || null,
      ownership?.slackWebhookUrl?.trim() || null,
      ownership?.slackChannel?.trim() || null,
      hasRepo,
      hasOwnerTeam,
      hasContactEmail,
      hasSlackWebhook,
      hasSlackChannel,
    ]
  );
  return withOwnershipAliases(res.rows[0]);
}

export async function publishContract(
  userId: string,
  serviceName: string,
  endpoint: string,
  interactionType: InteractionType,
  version: string,
  fields: SchemaField[]
): Promise<ContractRecord> {
  const service = await registerService(userId, serviceName);
  const contractSchema: ContractSchema = {
    service: serviceName,
    endpoint,
    interactionType,
    version,
    fields,
  };

  const res = await pool.query<ContractRecord>(
    `INSERT INTO contracts (service_id, endpoint, interaction_type, version, schema)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (service_id, endpoint, interaction_type, version) DO UPDATE SET schema = EXCLUDED.schema
     RETURNING *`,
    [service.id, endpoint, interactionType, version, JSON.stringify(contractSchema)]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function getLatestContract(
  userId: string,
  serviceName: string,
  endpoint: string,
  interactionType?: InteractionType
): Promise<ContractSchema | null> {
  const params: unknown[] = [userId, serviceName, endpoint];
  let query = `SELECT c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2 AND c.endpoint = $3`;

  if (interactionType) {
    params.push(interactionType);
    query += ` AND c.interaction_type = $${params.length}`;
  }

  query += ` ORDER BY c.created_at DESC LIMIT 1`;

  const res = await pool.query<{ schema: ContractSchema | string }>(query, params);
  if (res.rows.length > 0) {
    return typeof res.rows[0].schema === "string"
      ? (JSON.parse(res.rows[0].schema) as ContractSchema)
      : res.rows[0].schema;
  }

  // Fallback to canonical endpoint match (e.g. GET /users/{id} vs GET /users/:id vs /users/:id)
  const fallbackParams: unknown[] = [userId, serviceName];
  let fallbackQuery = `SELECT c.endpoint, c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2`;
  if (interactionType) {
    fallbackParams.push(interactionType);
    fallbackQuery += ` AND c.interaction_type = $${fallbackParams.length}`;
  }
  fallbackQuery += ` ORDER BY c.created_at DESC`;

  const fallbackRes = await pool.query<{ endpoint: string; schema: ContractSchema | string }>(
    fallbackQuery,
    fallbackParams
  );
  const matched = fallbackRes.rows.find((row) => endpointsMatch(row.endpoint, endpoint));
  if (!matched) return null;
  return typeof matched.schema === "string"
    ? (JSON.parse(matched.schema) as ContractSchema)
    : matched.schema;
}

export async function getContractForMock(
  userId: string,
  serviceName: string,
  endpointOrPath: string,
  options: {
    version?: string;
    interactionType?: InteractionType;
    method?: string;
  } = {}
): Promise<ContractSchema | null> {
  const parseSchema = (raw: ContractSchema | string): ContractSchema =>
    typeof raw === "string" ? (JSON.parse(raw) as ContractSchema) : raw;

  const exactParams: unknown[] = [userId, serviceName, endpointOrPath];
  let exactQuery = `SELECT c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2 AND c.endpoint = $3`;

  if (options.version) {
    exactParams.push(options.version);
    exactQuery += ` AND c.version = $${exactParams.length}`;
  }
  if (options.interactionType) {
    exactParams.push(options.interactionType);
    exactQuery += ` AND c.interaction_type = $${exactParams.length}`;
  }
  exactQuery += ` ORDER BY c.created_at DESC LIMIT 1`;

  const exactRes = await pool.query<{ schema: ContractSchema | string }>(exactQuery, exactParams);
  if (exactRes.rows.length > 0) {
    return parseSchema(exactRes.rows[0].schema);
  }

  const listParams: unknown[] = [userId, serviceName];
  let listQuery = `SELECT c.endpoint, c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2`;

  if (options.version) {
    listParams.push(options.version);
    listQuery += ` AND c.version = $${listParams.length}`;
  }
  if (options.interactionType) {
    listParams.push(options.interactionType);
    listQuery += ` AND c.interaction_type = $${listParams.length}`;
  }
  listQuery += ` ORDER BY c.created_at DESC`;

  const listRes = await pool.query<{ endpoint: string; schema: ContractSchema | string }>(
    listQuery,
    listParams
  );

  if (options.method) {
    const methodMatch = listRes.rows.find((row) =>
      matchEndpointPath(row.endpoint, endpointOrPath, options.method)
    );
    return methodMatch ? parseSchema(methodMatch.schema) : null;
  }

  const preferred =
    listRes.rows.find((row) => matchEndpointPath(row.endpoint, endpointOrPath, "GET")) ||
    listRes.rows.find((row) => matchEndpointPath(row.endpoint, endpointOrPath));

  return preferred ? parseSchema(preferred.schema) : null;
}

export function pruneStaleFields(
  fieldsUsed: string[] = [],
  fieldTimestamps: Record<string, string> | string = {},
  ttlDays = 30,
  nowMs = Date.now()
): { activeFields: string[]; activeTimestamps: Record<string, string> } {
  const cutoffMs = nowMs - ttlDays * 24 * 60 * 60 * 1000;
  const timestamps: Record<string, string> =
    typeof fieldTimestamps === "string"
      ? (JSON.parse(fieldTimestamps || "{}") as Record<string, string>)
      : fieldTimestamps || {};

  const activeFields: string[] = [];
  const activeTimestamps: Record<string, string> = {};

  for (const field of fieldsUsed) {
    const ts = timestamps[field];
    if (!ts) {
      // Legacy rows without per-field timestamps stay active
      activeFields.push(field);
      continue;
    }
    const parsedMs = Date.parse(ts);
    if (Number.isNaN(parsedMs) || parsedMs >= cutoffMs) {
      activeFields.push(field);
      activeTimestamps[field] = ts;
    }
  }

  return { activeFields, activeTimestamps };
}

export async function reportConsumerUsage(
  userId: string,
  consumerService: string,
  producerService: string,
  endpoint: string,
  interactionType: InteractionType,
  fieldsUsed: string[],
  ttlDays = 30
): Promise<Record<string, unknown>> {
  const consumer = await registerService(userId, consumerService);
  const producer = await registerService(userId, producerService);
  const nowIso = new Date().toISOString();

  const existingRes = await pool.query<{
    fields_used: string[] | null;
    field_timestamps: Record<string, string> | string | null;
  }>(
    `SELECT fields_used, field_timestamps FROM consumer_usage
     WHERE consumer_service_id = $1 AND producer_service_id = $2
       AND endpoint = $3 AND interaction_type = $4`,
    [consumer.id, producer.id, endpoint, interactionType]
  );

  const mergedMap: Record<string, string> = {};
  if (existingRes.rows.length > 0) {
    const row = existingRes.rows[0];
    const { activeFields, activeTimestamps } = pruneStaleFields(
      row.fields_used || [],
      row.field_timestamps || {},
      ttlDays
    );
    for (const f of activeFields) {
      mergedMap[f] = activeTimestamps[f] || nowIso;
    }
  }

  for (const f of fieldsUsed) {
    mergedMap[f] = nowIso;
  }

  const mergedFields = Object.keys(mergedMap);

  const res = await pool.query<Record<string, unknown>>(
    `INSERT INTO consumer_usage (consumer_service_id, producer_service_id, endpoint, interaction_type, fields_used, field_timestamps, last_reported_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (consumer_service_id, producer_service_id, endpoint, interaction_type)
     DO UPDATE SET
       fields_used = EXCLUDED.fields_used,
       field_timestamps = EXCLUDED.field_timestamps,
       last_reported_at = now()
     RETURNING *`,
    [
      consumer.id,
      producer.id,
      endpoint,
      interactionType,
      mergedFields,
      JSON.stringify(mergedMap),
    ]
  );
  return {
    ...res.rows[0],
    consumer_service_name: consumerService,
    producer_service_name: producerService,
  };
}

export async function getConsumerUsageForProducer(
  userId: string,
  producerService: string,
  ttlDays = 30
): Promise<ConsumerUsage[]> {
  const res = await pool.query<ConsumerUsageRow>(
    `SELECT u.id, c.name as consumer_service, p.name as producer_service,
            u.endpoint, u.interaction_type, u.fields_used, u.field_timestamps, u.last_reported_at
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE p.user_id = $1 AND p.name = $2
     ORDER BY u.last_reported_at DESC`,
    [userId, producerService]
  );
  return res.rows.map((row) => {
    const { activeFields } = pruneStaleFields(
      row.fields_used || [],
      row.field_timestamps || {},
      ttlDays
    );
    return {
      id: row.id,
      consumerService: row.consumer_service,
      producerService: row.producer_service,
      endpoint: row.endpoint,
      interactionType: row.interaction_type,
      fieldsUsed: activeFields,
      lastReportedAt: row.last_reported_at,
    };
  });
}

export async function listConsumerUsage(
  userId: string,
  producerService?: string,
  ttlDays = 30
): Promise<ConsumerUsage[]> {
  const params: unknown[] = [userId];
  let query = `SELECT u.id, c.name as consumer_service, p.name as producer_service,
                      u.endpoint, u.interaction_type, u.fields_used, u.field_timestamps, u.last_reported_at
               FROM consumer_usage u
               JOIN services c ON u.consumer_service_id = c.id
               JOIN services p ON u.producer_service_id = p.id
               WHERE p.user_id = $1`;
  if (producerService) {
    params.push(producerService);
    query += ` AND p.name = $${params.length}`;
  }
  query += ` ORDER BY u.last_reported_at DESC`;

  const res = await pool.query<ConsumerUsageRow>(query, params);
  return res.rows.map((row) => {
    const { activeFields } = pruneStaleFields(
      row.fields_used || [],
      row.field_timestamps || {},
      ttlDays
    );
    return {
      id: row.id,
      consumerService: row.consumer_service,
      producerService: row.producer_service,
      endpoint: row.endpoint,
      interactionType: row.interaction_type,
      fieldsUsed: activeFields,
      lastReportedAt: row.last_reported_at,
    };
  });
}

export async function deleteConsumerUsage(
  userId: string,
  usageId: string
): Promise<boolean> {
  const res = await pool.query<{ id: string }>(
    `DELETE FROM consumer_usage u
     USING services p
     WHERE u.id = $1 AND u.producer_service_id = p.id AND p.user_id = $2
     RETURNING u.id`,
    [usageId, userId]
  );
  return res.rows.length > 0;
}

export async function recordCheck(
  userId: string,
  serviceName: string,
  endpoint: string,
  fromVersion: string | null,
  toVersion: string,
  verdict: "pass" | "fail",
  diffResult: DiffResult,
  triggeredBy?: string
): Promise<CheckRecord> {
  const service = await registerService(userId, serviceName);

  const res = await pool.query<CheckRecord>(
    `INSERT INTO checks (service_id, endpoint, from_version, to_version, verdict, diff_result, triggered_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      service.id,
      endpoint,
      fromVersion,
      toVersion,
      verdict,
      JSON.stringify(diffResult),
      triggeredBy || null,
    ]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function listServices(userId: string): Promise<ServiceRecord[]> {
  const res = await pool.query<ServiceRecord>(
    `SELECT s.*,
            (SELECT COUNT(*)::int FROM contracts c WHERE c.service_id = s.id) AS contract_count,
            (SELECT COUNT(*)::int FROM consumer_usage u WHERE u.producer_service_id = s.id) AS consumer_count
     FROM services s
     WHERE s.user_id = $1
     ORDER BY s.name ASC`,
    [userId]
  );
  return res.rows.map(withOwnershipAliases);
}

export async function getContractHistory(
  userId: string,
  serviceName: string
): Promise<ContractRecord[]> {
  const res = await pool.query<Omit<ContractRecord, "schema"> & { schema: ContractSchema | string }>(
    `SELECT c.*, s.name as service_name FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2
     ORDER BY c.created_at DESC`,
    [userId, serviceName]
  );
  return res.rows.map((row) => ({
    ...row,
    schema:
      typeof row.schema === "string"
        ? (JSON.parse(row.schema) as ContractSchema)
        : row.schema,
  }));
}

export async function getRecentChecks(
  userId: string,
  serviceName?: string,
  endpoint?: string
): Promise<CheckRecord[]> {
  let query = `SELECT chk.*, s.name as service_name FROM checks chk
               JOIN services s ON chk.service_id = s.id
               WHERE s.user_id = $1`;
  const params: unknown[] = [userId];

  if (serviceName) {
    params.push(serviceName);
    query += ` AND s.name = $${params.length}`;
  }
  if (endpoint) {
    params.push(endpoint);
    query += ` AND chk.endpoint = $${params.length}`;
  }

  query += ` ORDER BY chk.created_at DESC LIMIT 50`;

  const res = await pool.query<
    Omit<CheckRecord, "diff_result"> & { diff_result: DiffResult | string }
  >(query, params);
  return res.rows.map((row) => ({
    ...row,
    diff_result:
      typeof row.diff_result === "string"
        ? (JSON.parse(row.diff_result) as DiffResult)
        : row.diff_result,
  }));
}

export async function getServiceGraph(userId: string): Promise<{
  nodes: {
    id: string;
    repoUrl: string | null;
    ownerTeam: string | null;
    contactEmail: string | null;
    slackChannel: string | null;
    contractCount: number;
  }[];
  edges: {
    source: string;
    target: string;
    endpoint: string;
    interactionType: InteractionType;
    fieldsUsed: string[];
    lastReportedAt: Date | string;
  }[];
}> {
  const services = await listServices(userId);
  const countRes = await pool.query<{ name: string; contract_count: number }>(
    `SELECT s.name, COUNT(DISTINCT c.endpoint)::int AS contract_count
     FROM services s
     LEFT JOIN contracts c ON c.service_id = s.id
     WHERE s.user_id = $1
     GROUP BY s.name`,
    [userId]
  );
  const countMap = new Map(countRes.rows.map((r) => [r.name, r.contract_count]));

  const nodes = services.map((s) => ({
    id: s.name,
    repoUrl: s.repo_url,
    ownerTeam: s.owner_team ?? null,
    contactEmail: s.contact_email ?? null,
    slackChannel: s.slack_channel ?? null,
    contractCount: countMap.get(s.name) || 0,
  }));

  const edgesRes = await pool.query<{
    source: string;
    target: string;
    endpoint: string;
    interaction_type: InteractionType;
    fields_used: string[] | null;
    last_reported_at: Date | string;
  }>(
    `SELECT c.name as source, p.name as target, u.endpoint, u.interaction_type, u.fields_used, u.last_reported_at
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE c.user_id = $1 AND p.user_id = $1`,
    [userId]
  );
  const edges = edgesRes.rows.map((r) => ({
    source: r.source,
    target: r.target,
    endpoint: r.endpoint,
    interactionType: r.interaction_type,
    fieldsUsed: r.fields_used || [],
    lastReportedAt: r.last_reported_at,
  }));
  return { nodes, edges };
}

export async function getUnusedFieldsReport(
  userId: string,
  serviceName?: string
): Promise<UnusedFieldsReport> {
  const params: unknown[] = [userId];
  let whereClause = "WHERE s.user_id = $1";
  if (serviceName) {
    params.push(serviceName);
    whereClause += ` AND s.name = $${params.length}`;
  }

  const latestRes = await pool.query<
    Omit<ContractRecord, "schema"> & { schema: ContractSchema | string }
  >(
    `SELECT DISTINCT ON (c.service_id, c.endpoint)
       c.*, s.name as service_name
     FROM contracts c
     JOIN services s ON c.service_id = s.id
     ${whereClause}
     ORDER BY c.service_id, c.endpoint, c.created_at DESC`,
    params
  );

  const latestContracts = latestRes.rows.map((row) => ({
    ...row,
    schema:
      typeof row.schema === "string"
        ? (JSON.parse(row.schema) as ContractSchema)
        : row.schema,
  }));

  const usageParams: unknown[] = [userId];
  let usageWhere = "WHERE p.user_id = $1";
  if (serviceName) {
    usageParams.push(serviceName);
    usageWhere += ` AND p.name = $${usageParams.length}`;
  }

  const usageRes = await pool.query<{
    consumer_service: string;
    producer_service: string;
    endpoint: string;
    interaction_type: InteractionType;
    fields_used: string[] | null;
    last_reported_at: Date | string;
  }>(
    `SELECT c.name as consumer_service, p.name as producer_service, u.endpoint, u.interaction_type, u.fields_used, u.last_reported_at
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     ${usageWhere}`,
    usageParams
  );

  const consumers: ConsumerUsage[] = usageRes.rows.map((row) => ({
    consumerService: row.consumer_service,
    producerService: row.producer_service,
    endpoint: row.endpoint,
    interactionType: row.interaction_type,
    fieldsUsed: row.fields_used || [],
    lastReportedAt: row.last_reported_at,
  }));

  return analyzeUnusedFields(latestContracts, consumers);
}

export async function getConsumersMatrix(
  userId: string
): Promise<Record<string, Record<string, string[]>>> {
  const res = await pool.query<{
    consumer: string;
    producer: string;
    endpoint: string;
  }>(
    `SELECT c.name as consumer, p.name as producer, u.endpoint
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE c.user_id = $1 AND p.user_id = $1`,
    [userId]
  );
  const matrix: Record<string, Record<string, string[]>> = {};
  for (const row of res.rows) {
    if (!matrix[row.consumer]) matrix[row.consumer] = {};
    if (!matrix[row.consumer][row.producer]) matrix[row.consumer][row.producer] = [];
    if (!matrix[row.consumer][row.producer].includes(row.endpoint)) {
      matrix[row.consumer][row.producer].push(row.endpoint);
    }
  }
  return matrix;
}
