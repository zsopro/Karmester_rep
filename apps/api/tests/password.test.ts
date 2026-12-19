import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

describe("password hashing", () => {
  it("verifies the original password but rejects a different password", async () => {
    const encoded = await hashPassword("correct horse battery staple");

    expect(encoded).not.toContain("correct horse battery staple");
    await expect(verifyPassword("correct horse battery staple", encoded)).resolves.toBe(true);
    await expect(verifyPassword("incorrect password", encoded)).resolves.toBe(false);
  });

  it("rejects malformed or unsupported hash encodings", async () => {
    await expect(verifyPassword("anything", "plain-text-password")).resolves.toBe(false);
    await expect(verifyPassword("anything", "scrypt$999999$8$1$a$b")).resolves.toBe(false);
  });
});
