import { describe, expect, it } from "vitest";
import { canAssignRole, hasPermission } from "../src/auth/policy.js";

describe("tenant RBAC policy", () => {
  it("keeps viewer access read-only", () => {
    expect(hasPermission("viewer", "project:read")).toBe(true);
    expect(hasPermission("viewer", "project:write")).toBe(false);
    expect(hasPermission("viewer", "repository:write")).toBe(false);
  });

  it("limits billing management to the tenant owner", () => {
    expect(hasPermission("owner", "billing:manage")).toBe(true);
    expect(hasPermission("admin", "billing:manage")).toBe(false);
    expect(hasPermission("developer", "billing:manage")).toBe(false);
  });

  it("prevents admins from assigning owner or admin privileges", () => {
    expect(canAssignRole("admin", "developer")).toBe(true);
    expect(canAssignRole("admin", "viewer")).toBe(true);
    expect(canAssignRole("admin", "owner")).toBe(false);
    expect(canAssignRole("admin", "admin")).toBe(false);
    expect(canAssignRole("developer", "viewer")).toBe(false);
  });
});
