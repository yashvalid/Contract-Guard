import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { pool } from "../db/index.js";
import type { User } from "../types.js";

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === "production"
    ? (() => {
        throw new Error("JWT_SECRET environment variable must be set in production");
      })()
    : "contractguard_dev_jwt_secret");
const JWT_EXPIRES_IN = "7d";

export interface JwtPayload {
  userId: string;
  email: string;
  name: string;
  iat?: number;
  exp?: number;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash?: string;
  api_key: string;
  checklist_progress: Record<string, boolean> | string | null;
  checklist_completed: boolean | null;
  github_access_token?: string | null;
  github_username?: string | null;
  github_avatar_url?: string | null;
  alert_webhook_url?: string | null;
  consumer_ttl_days?: number | string | null;
  stale_telemetry_days?: number | string | null;
  created_at: Date | string;
}

function getEncryptionKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY || JWT_SECRET;
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSecret(plaintext: string | null | undefined): string | null {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("enc:v1:")) return value; // backwards-compatible plaintext fallback
  const parts = value.split(":");
  if (parts.length !== 5) return null;
  const [, , ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Generate a cryptographically secure API key
 */
export function generateApiKey(): string {
  return `cg_live_${crypto.randomBytes(16).toString("hex")}`;
}

/**
 * Generate a JWT token for a user
 */
export function generateToken(user: { id: string; email: string; name: string }): string {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      name: user.name,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * Verify a JWT token
 */
export function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (typeof decoded === "string" || !decoded) return null;
    return decoded as JwtPayload;
  } catch {
    return null;
  }
}

function formatChecklistProgress(
  val: Record<string, boolean> | string | null | undefined
): Record<string, boolean> {
  if (!val) return {};
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as Record<string, boolean>;
    } catch {
      return {};
    }
  }
  return val;
}

/**
 * Register a new user account
 */
export async function registerUser({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: User; token: string }> {
  if (!name || !name.trim()) {
    throw new Error("Full name is required");
  }
  if (!email || !email.trim()) {
    throw new Error("Email address is required");
  }
  const cleanEmail = email.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    throw new Error("Invalid email format");
  }
  if (!password || password.length < 6) {
    throw new Error("Password must be at least 6 characters long");
  }

  const existing = await pool.query<{ id: string }>(
    "SELECT id FROM users WHERE LOWER(email) = LOWER($1)",
    [cleanEmail]
  );
  if (existing.rows.length > 0) {
    throw new Error("An account with this email already exists");
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);
  const apiKey = generateApiKey();

  const result = await pool.query<UserRow>(
    `INSERT INTO users (name, email, password_hash, api_key)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, api_key, checklist_progress, checklist_completed, created_at`,
    [name.trim(), cleanEmail, passwordHash, apiKey]
  );

  const user = result.rows[0];
  const token = generateToken(user);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      apiKey: user.api_key,
      checklistProgress: formatChecklistProgress(user.checklist_progress),
      checklistCompleted: Boolean(user.checklist_completed),
      createdAt: user.created_at,
    },
    token,
  };
}

/**
 * Authenticate existing user with email and password
 */
export async function loginUser({
  email,
  password,
}: {
  email: string;
  password: string;
}): Promise<{ user: User; token: string }> {
  if (!email || !password) {
    throw new Error("Email and password are required");
  }
  const cleanEmail = email.trim().toLowerCase();

  const result = await pool.query<UserRow>(
    "SELECT id, name, email, password_hash, api_key, checklist_progress, checklist_completed, created_at FROM users WHERE LOWER(email) = LOWER($1)",
    [cleanEmail]
  );

  if (result.rows.length === 0) {
    throw new Error("Invalid email or password");
  }

  const user = result.rows[0];
  const isMatch = await bcrypt.compare(password, user.password_hash || "");
  if (!isMatch) {
    throw new Error("Invalid email or password");
  }

  const token = generateToken(user);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      apiKey: user.api_key,
      checklistProgress: formatChecklistProgress(user.checklist_progress),
      checklistCompleted: Boolean(user.checklist_completed),
      createdAt: user.created_at,
    },
    token,
  };
}

function formatUserRow(u: UserRow): User {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    apiKey: u.api_key,
    checklistProgress: formatChecklistProgress(u.checklist_progress),
    checklistCompleted: Boolean(u.checklist_completed),
    githubConnected: Boolean(u.github_access_token),
    githubUsername: u.github_username || null,
    githubAvatarUrl: u.github_avatar_url || null,
    alertWebhookUrl: u.alert_webhook_url || "",
    consumerTtlDays: Number(u.consumer_ttl_days) || 30,
    staleTelemetryDays: Number(u.stale_telemetry_days) || 14,
    createdAt: u.created_at,
  };
}

const USER_SELECT_COLS = `id, name, email, api_key, checklist_progress, checklist_completed,
  github_access_token, github_username, github_avatar_url, alert_webhook_url, consumer_ttl_days, stale_telemetry_days, created_at`;

/**
 * Fetch user by ID
 */
export async function getUserById(id: string): Promise<User | null> {
  const result = await pool.query<UserRow>(
    `SELECT ${USER_SELECT_COLS} FROM users WHERE id = $1`,
    [id]
  );
  if (result.rows.length === 0) return null;
  return formatUserRow(result.rows[0]);
}

/**
 * Fetch user by API Key
 */
export async function getUserByApiKey(apiKey: string): Promise<User | null> {
  const result = await pool.query<UserRow>(
    `SELECT ${USER_SELECT_COLS} FROM users WHERE api_key = $1`,
    [apiKey]
  );
  if (result.rows.length === 0) return null;
  return formatUserRow(result.rows[0]);
}

export async function updateWorkspaceSettings(
  userId: string,
  {
    alertWebhookUrl,
    consumerTtlDays,
    staleTelemetryDays,
  }: {
    alertWebhookUrl?: string;
    consumerTtlDays?: number | string;
    staleTelemetryDays?: number | string;
  }
): Promise<User> {
  const cleanUrl =
    typeof alertWebhookUrl === "string" ? alertWebhookUrl.trim() || null : null;
  const ttl = Math.max(1, Math.min(365, Number(consumerTtlDays) || 30));
  const staleDays = Math.max(1, Math.min(365, Number(staleTelemetryDays) || 14));

  const result = await pool.query<UserRow>(
    `UPDATE users
     SET alert_webhook_url = $1,
         consumer_ttl_days = $2,
         stale_telemetry_days = $3
     WHERE id = $4
     RETURNING ${USER_SELECT_COLS}`,
    [cleanUrl, ttl, staleDays, userId]
  );
  if (result.rows.length === 0) throw new Error("User not found");
  return formatUserRow(result.rows[0]);
}

export async function saveGitHubConnection(
  userId: string,
  {
    accessToken,
    username,
    avatarUrl,
  }: { accessToken: string; username?: string | null; avatarUrl?: string | null }
): Promise<User> {
  const encryptedToken = encryptSecret(accessToken);
  const result = await pool.query<UserRow>(
    `UPDATE users
     SET github_access_token = $1,
         github_username = $2,
         github_avatar_url = $3
     WHERE id = $4
     RETURNING id, name, email, api_key, checklist_progress, checklist_completed,
               github_access_token, github_username, github_avatar_url, created_at`,
    [encryptedToken, username || null, avatarUrl || null, userId]
  );
  if (result.rows.length === 0) throw new Error("User not found");
  return formatUserRow(result.rows[0]);
}

export async function getGitHubToken(
  userId: string
): Promise<{ accessToken: string | null; username: string | null } | null> {
  const result = await pool.query<{
    github_access_token: string | null;
    github_username: string | null;
  }>("SELECT github_access_token, github_username FROM users WHERE id = $1", [userId]);
  if (result.rows.length === 0) return null;
  return {
    accessToken: decryptSecret(result.rows[0].github_access_token),
    username: result.rows[0].github_username || null,
  };
}

export async function clearGitHubConnection(userId: string): Promise<void> {
  await pool.query(
    `UPDATE users
     SET github_access_token = NULL,
         github_username = NULL,
         github_avatar_url = NULL
     WHERE id = $1`,
    [userId]
  );
}

/**
 * Find existing user by GitHub username or email, or create a new user account via GitHub OAuth
 */
export async function findOrCreateGitHubUser({
  username,
  name,
  email,
  avatarUrl,
  accessToken,
}: {
  username: string;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  accessToken: string;
}): Promise<{ user: User; token: string }> {
  if (!username) {
    throw new Error("GitHub username is required");
  }

  const cleanEmail = (email || `${username}@users.noreply.github.com`)
    .trim()
    .toLowerCase();
  const displayName = (name && name.trim()) || username;

  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM users
     WHERE LOWER(github_username) = LOWER($1) OR LOWER(email) = LOWER($2)
     LIMIT 1`,
    [username, cleanEmail]
  );

  let userRow: UserRow;
  const encryptedToken = encryptSecret(accessToken);
  if (existing.rows.length > 0) {
    const updated = await pool.query<UserRow>(
      `UPDATE users
       SET github_access_token = $1,
           github_username = $2,
           github_avatar_url = COALESCE($3, github_avatar_url)
       WHERE id = $4
       RETURNING id, name, email, api_key, checklist_progress, checklist_completed,
                 github_access_token, github_username, github_avatar_url, created_at`,
      [encryptedToken, username, avatarUrl || null, existing.rows[0].id]
    );
    userRow = updated.rows[0];
  } else {
    const randomPasswordHash = await bcrypt.hash(
      crypto.randomBytes(24).toString("hex"),
      10
    );
    const apiKey = generateApiKey();
    const created = await pool.query<UserRow>(
      `INSERT INTO users (name, email, password_hash, api_key, github_access_token, github_username, github_avatar_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, email, api_key, checklist_progress, checklist_completed,
                 github_access_token, github_username, github_avatar_url, created_at`,
      [
        displayName,
        cleanEmail,
        randomPasswordHash,
        apiKey,
        encryptedToken,
        username,
        avatarUrl || null,
      ]
    );
    userRow = created.rows[0];
  }

  const user = formatUserRow(userRow);
  const token = generateToken(user);
  return { user, token };
}

/**
 * Regenerate API key for an existing user
 */
export async function regenerateApiKey(userId: string): Promise<string> {
  const newKey = generateApiKey();
  const result = await pool.query<{ api_key: string }>(
    `UPDATE users
     SET api_key = $1
     WHERE id = $2
     RETURNING id, name, email, api_key`,
    [newKey, userId]
  );
  if (result.rows.length === 0) {
    throw new Error("User not found");
  }
  return result.rows[0].api_key;
}

/**
 * Update checklist progress and completed flag for a user
 */
export async function updateChecklistProgress(
  userId: string,
  {
    items = {},
    completed = false,
  }: { items?: Record<string, boolean>; completed?: boolean }
): Promise<User> {
  const result = await pool.query<UserRow>(
    `UPDATE users
     SET checklist_progress = $1,
         checklist_completed = $2
     WHERE id = $3
     RETURNING id, name, email, api_key, checklist_progress, checklist_completed, created_at`,
    [JSON.stringify(items || {}), Boolean(completed), userId]
  );
  if (result.rows.length === 0) {
    throw new Error("User not found");
  }
  const u = result.rows[0];
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    apiKey: u.api_key,
    checklistProgress: formatChecklistProgress(u.checklist_progress),
    checklistCompleted: Boolean(u.checklist_completed),
    createdAt: u.created_at,
  };
}
