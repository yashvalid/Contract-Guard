import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { pool } from "../db/index.js";

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === "production"
    ? (() => {
        throw new Error("JWT_SECRET environment variable must be set in production");
      })()
    : "contractguard_dev_jwt_secret");
const JWT_EXPIRES_IN = "7d";

/**
 * Generate a cryptographically secure API key
 */
export function generateApiKey() {
  return `cg_live_${crypto.randomBytes(16).toString("hex")}`;
}

/**
 * Generate a JWT token for a user
 */
export function generateToken(user) {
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
export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return null;
  }
}

function formatChecklistProgress(val) {
  if (!val) return {};
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return {};
    }
  }
  return val;
}

/**
 * Register a new user account
 */
export async function registerUser({ name, email, password }) {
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

  // Check if email already exists
  const existing = await pool.query(
    "SELECT id FROM users WHERE LOWER(email) = LOWER($1)",
    [cleanEmail]
  );
  if (existing.rows.length > 0) {
    throw new Error("An account with this email already exists");
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);
  const apiKey = generateApiKey();

  const result = await pool.query(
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
export async function loginUser({ email, password }) {
  if (!email || !password) {
    throw new Error("Email and password are required");
  }
  const cleanEmail = email.trim().toLowerCase();

  const result = await pool.query(
    "SELECT id, name, email, password_hash, api_key, checklist_progress, checklist_completed, created_at FROM users WHERE LOWER(email) = LOWER($1)",
    [cleanEmail]
  );

  if (result.rows.length === 0) {
    throw new Error("Invalid email or password");
  }

  const user = result.rows[0];
  const isMatch = await bcrypt.compare(password, user.password_hash);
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

/**
 * Fetch user by ID
 */
export async function getUserById(id) {
  const result = await pool.query(
    "SELECT id, name, email, api_key, checklist_progress, checklist_completed, created_at FROM users WHERE id = $1",
    [id]
  );
  if (result.rows.length === 0) return null;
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

/**
 * Fetch user by API Key
 */
export async function getUserByApiKey(apiKey) {
  const result = await pool.query(
    "SELECT id, name, email, api_key, checklist_progress, checklist_completed, created_at FROM users WHERE api_key = $1",
    [apiKey]
  );
  if (result.rows.length === 0) return null;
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

/**
 * Regenerate API key for an existing user
 */
export async function regenerateApiKey(userId) {
  const newKey = generateApiKey();
  const result = await pool.query(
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
export async function updateChecklistProgress(userId, { items = {}, completed = false }) {
  const result = await pool.query(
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
