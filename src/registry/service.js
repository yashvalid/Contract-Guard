import { pool } from "../db/index.js";

export async function registerService(name, repoUrl) {
  const res = await pool.query(
    `INSERT INTO services (name, repo_url)
     VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET repo_url = COALESCE(EXCLUDED.repo_url, services.repo_url)
     RETURNING *`,
    [name, repoUrl || null]
  );
  return res.rows[0];
}

export async function publishContract(serviceName, endpoint, interactionType, version, fields) {
  const service = await registerService(serviceName);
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
     ON CONFLICT (service_id, endpoint, version) DO UPDATE SET schema = EXCLUDED.schema
     RETURNING *`,
    [service.id, endpoint, interactionType, version, JSON.stringify(contractSchema)]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function getLatestContract(serviceName, endpoint) {
  const res = await pool.query(
    `SELECT c.schema FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.name = $1 AND c.endpoint = $2
     ORDER BY c.created_at DESC LIMIT 1`,
    [serviceName, endpoint]
  );
  if (res.rows.length === 0) return null;
  return typeof res.rows[0].schema === "string"
    ? JSON.parse(res.rows[0].schema)
    : res.rows[0].schema;
}

export async function reportConsumerUsage(consumerService, producerService, endpoint, interactionType, fieldsUsed) {
  const consumer = await registerService(consumerService);
  const producer = await registerService(producerService);

  const res = await pool.query(
    `INSERT INTO consumer_usage (consumer_service_id, producer_service_id, endpoint, interaction_type, fields_used, last_reported_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (consumer_service_id, producer_service_id, endpoint)
     DO UPDATE SET fields_used = EXCLUDED.fields_used, last_reported_at = now()
     RETURNING *`,
    [consumer.id, producer.id, endpoint, interactionType, fieldsUsed]
  );
  return {
    ...res.rows[0],
    consumer_service_name: consumerService,
    producer_service_name: producerService,
  };
}

export async function getConsumerUsageForProducer(producerService) {
  const res = await pool.query(
    `SELECT c.name as consumer_service, p.name as producer_service, u.endpoint, u.interaction_type, u.fields_used
     FROM consumer_usage u
     JOIN services c ON u.consumer_service_id = c.id
     JOIN services p ON u.producer_service_id = p.id
     WHERE p.name = $1`,
    [producerService]
  );
  return res.rows.map((row) => ({
    consumerService: row.consumer_service,
    producerService: row.producer_service,
    endpoint: row.endpoint,
    interactionType: row.interaction_type,
    fieldsUsed: row.fields_used,
  }));
}

export async function recordCheck(serviceName, endpoint, fromVersion, toVersion, verdict, diffResult, triggeredBy) {
  const service = await registerService(serviceName);

  const res = await pool.query(
    `INSERT INTO checks (service_id, endpoint, from_version, to_version, verdict, diff_result, triggered_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [service.id, endpoint, fromVersion, toVersion, verdict, JSON.stringify(diffResult), triggeredBy || null]
  );
  return { ...res.rows[0], service_name: serviceName };
}

export async function listServices() {
  const res = await pool.query(`SELECT * FROM services ORDER BY name ASC`);
  return res.rows;
}

export async function getContractHistory(serviceName) {
  const res = await pool.query(
    `SELECT c.*, s.name as service_name FROM contracts c
     JOIN services s ON c.service_id = s.id
     WHERE s.name = $1
     ORDER BY c.created_at DESC`,
    [serviceName]
  );
  return res.rows.map((row) => ({
    ...row,
    schema: typeof row.schema === "string" ? JSON.parse(row.schema) : row.schema,
  }));
}

export async function getRecentChecks(serviceName, endpoint) {
  let query = `SELECT chk.*, s.name as service_name FROM checks chk
               JOIN services s ON chk.service_id = s.id`;
  const params = [];
  const conditions = [];

  if (serviceName) {
    params.push(serviceName);
    conditions.push(`s.name = $${params.length}`);
  }
  if (endpoint) {
    params.push(endpoint);
    conditions.push(`chk.endpoint = $${params.length}`);
  }

  if (conditions.length > 0) {
    query += ` WHERE ` + conditions.join(" AND ");
  }
  query += ` ORDER BY chk.created_at DESC LIMIT 50`;

  const res = await pool.query(query, params);
  return res.rows.map((row) => ({
    ...row,
    diff_result: typeof row.diff_result === "string" ? JSON.parse(row.diff_result) : row.diff_result,
  }));
}
