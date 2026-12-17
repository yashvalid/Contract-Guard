import { describe, it, expect, vi, afterEach } from "vitest";
import {
  generateApiKey,
  generateToken,
  verifyToken,
  updateChecklistProgress,
  getUserById,
  findOrCreateGitHubUser,
  encryptSecret,
  decryptSecret,
} from "../src/auth/service.js";
import { pruneStaleFields } from "../src/registry/service.js";
import { pool } from "../src/db/index.js";

describe("Auth Service Unit Tests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates valid unique API keys with cg_live_ prefix", () => {
    const key1 = generateApiKey();
    const key2 = generateApiKey();
    expect(key1).toMatch(/^cg_live_[a-f0-9]{32}$/);
    expect(key2).toMatch(/^cg_live_[a-f0-9]{32}$/);
    expect(key1).not.toBe(key2);
  });

  it("signs and verifies JWT tokens correctly", () => {
    const mockUser = {
      id: "123e4567-e89b-12d3-a456-426614174000",
      email: "engineer@contractguard.io",
      name: "Lead Engineer",
    };

    const token = generateToken(mockUser);
    expect(typeof token).toBe("string");
    expect(token.split(".").length).toBe(3);

    const decoded = verifyToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded.userId).toBe(mockUser.id);
    expect(decoded.email).toBe(mockUser.email);
    expect(decoded.name).toBe(mockUser.name);
  });

  it("returns null when verifying an invalid token", () => {
    const decoded = verifyToken("invalid.token.signature");
    expect(decoded).toBeNull();
  });

  it("updates and retrieves checklist progress per user", async () => {
    const demoUserId = "00000000-0000-0000-0000-000000000001";
    let storedProgress = {};
    let storedCompleted = false;

    vi.spyOn(pool, "query").mockImplementation(async (sql, params) => {
      if (sql.includes("UPDATE users")) {
        storedProgress = JSON.parse(params[0]);
        storedCompleted = Boolean(params[1]);
      }
      return {
        rows: [
          {
            id: demoUserId,
            name: "Demo User",
            email: "demo@contractguard.io",
            api_key: "cg_live_test",
            checklist_progress: storedProgress,
            checklist_completed: storedCompleted,
            created_at: new Date().toISOString(),
          },
        ],
      };
    });

    const updated = await updateChecklistProgress(demoUserId, {
      items: { register_service: true, publish_contract: true },
      completed: false,
    });
    expect(updated.checklistProgress).toEqual({ register_service: true, publish_contract: true });
    expect(updated.checklistCompleted).toBe(false);

    const fetched = await getUserById(demoUserId);
    expect(fetched.checklistProgress).toEqual({ register_service: true, publish_contract: true });
    expect(fetched.checklistCompleted).toBe(false);

    const completedRes = await updateChecklistProgress(demoUserId, {
      items: { register_service: true, publish_contract: true },
      completed: true,
    });
    expect(completedRes.checklistCompleted).toBe(true);

    const resetRes = await updateChecklistProgress(demoUserId, {
      items: {},
      completed: false,
    });
    expect(resetRes.checklistProgress).toEqual({});
    expect(resetRes.checklistCompleted).toBe(false);
  });

  it("creates a new user account on first GitHub OAuth sign-up", async () => {
    vi.spyOn(pool, "query")
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "00000000-0000-0000-0000-000000000099",
            name: "Octocat",
            email: "octocat@github.com",
            api_key: "cg_live_github_new",
            checklist_progress: {},
            checklist_completed: false,
            github_access_token: "gho_token",
            github_username: "octocat",
            github_avatar_url: "https://avatars.githubusercontent.com/u/1",
            created_at: new Date().toISOString(),
          },
        ],
      });

    const { user, token } = await findOrCreateGitHubUser({
      username: "octocat",
      name: "Octocat",
      email: "octocat@github.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/1",
      accessToken: "gho_token",
    });

    expect(user.githubConnected).toBe(true);
    expect(user.githubUsername).toBe("octocat");
    expect(verifyToken(token)?.userId).toBe(user.id);
  });

  it("encrypts and decrypts GitHub OAuth tokens with AES-256-GCM", () => {
    const token = "gho_super_secret_token_12345";
    const encrypted = encryptSecret(token);
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
    expect(decryptSecret("legacy_plaintext")).toBe("legacy_plaintext");
  });

  it("prunes stale consumer fields past TTL while keeping fresh ones", () => {
    const now = Date.parse("2026-12-17T00:00:00Z");
    const recent = "2026-12-10T00:00:00Z";
    const expired = "2026-10-01T00:00:00Z";

    const { activeFields } = pruneStaleFields(
      ["id", "email", "legacy_code"],
      { id: recent, email: recent, legacy_code: expired },
      30,
      now
    );

    expect(activeFields).toEqual(["id", "email"]);
  });
});
