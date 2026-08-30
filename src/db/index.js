import pg from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const connectionString =
  process.env.DATABASE_URL ||
  "postgres://contractguard:password@localhost:5432/contractguard";

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 3000,
});

export async function initDb() {
  const client = await pool.connect();
  try {
    const schemaSqlPath = path.join(__dirname, "schema.sql");
    const sql = fs.readFileSync(schemaSqlPath, "utf-8");
    await client.query(sql);
    console.log("PostgreSQL schema initialized successfully.");
  } finally {
    client.release();
  }
}
