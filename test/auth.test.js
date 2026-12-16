import { describe, it, expect } from "vitest";
import { generateApiKey, generateToken, verifyToken } from "../src/auth/service.js";

describe("Auth Service Unit Tests", () => {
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
    const { updateChecklistProgress, getUserById } = await import("../src/auth/service.js");
    const demoUserId = "00000000-0000-0000-0000-000000000001";

    // 1. Update checklist progress in DB
    const updated = await updateChecklistProgress(demoUserId, {
      items: { register_service: true, publish_contract: true },
      completed: false,
    });
    expect(updated.checklistProgress).toEqual({ register_service: true, publish_contract: true });
    expect(updated.checklistCompleted).toBe(false);

    // 2. Fetch directly by ID from DB
    const fetched = await getUserById(demoUserId);
    expect(fetched.checklistProgress).toEqual({ register_service: true, publish_contract: true });
    expect(fetched.checklistCompleted).toBe(false);

    // 3. Mark completed in DB
    const completedRes = await updateChecklistProgress(demoUserId, {
      items: { register_service: true, publish_contract: true },
      completed: true,
    });
    expect(completedRes.checklistCompleted).toBe(true);

    // 4. Reset checklist in DB
    const resetRes = await updateChecklistProgress(demoUserId, {
      items: {},
      completed: false,
    });
    expect(resetRes.checklistProgress).toEqual({});
    expect(resetRes.checklistCompleted).toBe(false);
  });
});
