import { pool } from "../db/index.js";

export async function registerService(userId, name, repoUrl) {
  const res = await pool.query(
    `INSERT INTO services (user_id, name, repo_url)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, name) DO UPDATE SET repo_url = COALESCE(EXCLUDED.repo_url, services.repo_url)
     RETURNING *`,
    [userId, name, repoUrl || null]
  );
  return res.rows[0];
}

export async function publishContract(userId, serviceName, endpoint, interactionType, version, fields) {
  const service = await registerService(userId, serviceName);
  const contractSchema = {
    service: serviceName,
    endpoint,
    interactionType,
    version,
    fields,
  };

  const res = await pool.query(
    `INSERT INTO contracts (service_id, endpoint, interaction_type, version, schema)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (service_id, endpoint, interaction_type, version) DO UPDATE SET schema = EXCLUDED.schema
     RETURNING *`,
    [service.id, endpoint, interactionType, version, JSON.stringify(contractSchema)]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function getLatestContract(userId, serviceName, endpoint, interactionType) {
  const params = [userId, serviceName, endpoint];
  let query = `SELECT c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2 AND c.endpoint = $3`;

  if (interactionType) {
    params.push(interactionType);
    query += ` AND c.interaction_type = $${params.length}`;
  }

  query += ` ORDER BY c.created_at DESC LIMIT 1`;

  const res = await pool.query(query, params);
  if (res.rows.length === 0) return null;
  return typeof res.rows[0].schema === "string"
    ? JSON.parse(res.rows[0].schema)
    : res.rows[0].schema;
}

export async function reportConsumerUsage(userId, consumerService, producerService, endpoint, interactionType, fieldsUsed) {
  const consumer = await registerService(userId, consumerService);
  const producer = await registerService(userId, producerService);

  const res = await pool.query(
    `INSERT INTO consumer_usage (consumer_service_id, producer_service_id, endpoint, interaction_type, fields_used, last_reported_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (consumer_service_id, producer_service_id, endpoint, interaction_type)
     DO UPDATE SET
       fields_used = (SELECT ARRAY(SELECT DISTINCT unnest(consumer_usage.fields_used || EXCLUDED.fields_used))),
       last_reported_at = now()
     RETURNING *`,
    [consumer.id, producer.id, endpoint, interactionType, fieldsUsed]
  );
  return {
    ...res.rows[0],
    consumer_service_name: consumerService,
    producer_service_name: producerService,
  };
}

export async function getConsumerUsageForProducer(userId, producerService) {
  const res = await pool.query(
    `SELECT c.name as consumer_service, p.name as producer_service, u.endpoint, u.interaction_type, u.fields_used
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE p.user_id = $1 AND p.name = $2`,
    [userId, producerService]
  );
  return res.rows.map((row) => ({
    consumerService: row.consumer_service,
    producerService: row.producer_service,
    endpoint: row.endpoint,
    interactionType: row.interaction_type,
    fieldsUsed: row.fields_used,
  }));
}

export async function recordCheck(userId, serviceName, endpoint, fromVersion, toVersion, verdict, diffResult, triggeredBy) {
  const service = await registerService(userId, serviceName);

  const res = await pool.query(
    `INSERT INTO checks (service_id, endpoint, from_version, to_version, verdict, diff_result, triggered_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [service.id, endpoint, fromVersion, toVersion, verdict, JSON.stringify(diffResult), triggeredBy || null]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function listServices(userId) {
  const res = await pool.query(
    `SELECT s.*,
            (SELECT COUNT(*)::int FROM contracts c WHERE c.service_id = s.id) AS contract_count,
            (SELECT COUNT(*)::int FROM consumer_usage u WHERE u.producer_service_id = s.id) AS consumer_count
     FROM services s
     WHERE s.user_id = $1
     ORDER BY s.name ASC`,
    [userId]
  );
  return res.rows;
}

export async function getContractHistory(userId, serviceName) {
  const res = await pool.query(
    `SELECT c.*, s.name as service_name FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.user_id = $1 AND s.name = $2
     ORDER BY c.created_at DESC`,
    [userId, serviceName]
  );
  return res.rows.map((row) => ({
    ...row,
    schema: typeof row.schema === "string" ? JSON.parse(row.schema) : row.schema,
  }));
}

export async function getRecentChecks(userId, serviceName, endpoint) {
  let query = `SELECT chk.*, s.name as service_name FROM checks chk
               JOIN services s ON chk.service_id = s.id
               WHERE s.user_id = $1`;
  const params = [userId];

  if (serviceName) {
    params.push(serviceName);
    query += ` AND s.name = $${params.length}`;
  }
  if (endpoint) {
    params.push(endpoint);
    query += ` AND chk.endpoint = $${params.length}`;
  }

  query += ` ORDER BY chk.created_at DESC LIMIT 50`;

  const res = await pool.query(query, params);
  return res.rows.map((row) => ({
    ...row,
    diff_result: typeof row.diff_result === "string" ? JSON.parse(row.diff_result) : row.diff_result,
  }));
}

export async function getServiceGraph(userId) {
  const services = await listServices(userId);
  const nodes = services.map((s) => ({ id: s.name, repoUrl: s.repo_url }));

  const edgesRes = await pool.query(
    `SELECT c.name as source, p.name as target, u.endpoint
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
  }));
  return { nodes, edges };
}

export async function getConsumersMatrix(userId) {
  const res = await pool.query(
    `SELECT c.name as consumer, p.name as producer, u.endpoint
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE c.user_id = $1 AND p.user_id = $1`,
    [userId]
  );
  const matrix = {};
  for (const row of res.rows) {
    if (!matrix[row.consumer]) matrix[row.consumer] = {};
    if (!matrix[row.consumer][row.producer]) matrix[row.consumer][row.producer] = [];
    if (!matrix[row.consumer][row.producer].includes(row.endpoint)) {
      matrix[row.consumer][row.producer].push(row.endpoint);
    }
  }
  return matrix;
}
