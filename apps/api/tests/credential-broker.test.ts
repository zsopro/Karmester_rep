import { describe, expect, it } from "vitest";
import {
  createSingleKeyKeyring,
  decryptCredentialSecret,
  encryptCredentialSecret
} from "../src/security/credential-broker.js";

describe("credential encryption", () => {
  const tenantId = "tenant-123";
  const credentialId = "credential-456";
  const provider = "github";
  const key = Buffer.alloc(32, 17);

  it("encrypts with AES-256-GCM and decrypts only under the matching tenant identity", () => {
    const secret = Buffer.from("ghp-example-token-that-must-not-be-stored-plaintext");
    const encrypted = encryptCredentialSecret(secret, tenantId, credentialId, provider, 1, key);
    secret.fill(0);

    expect(encrypted.ciphertext).not.toContain("ghp-example-token");
    const decrypted = decryptCredentialSecret(encrypted, tenantId, credentialId, provider, key);
    expect(decrypted.toString("utf8")).toBe("ghp-example-token-that-must-not-be-stored-plaintext");
    decrypted.fill(0);

    expect(() => decryptCredentialSecret(encrypted, "other-tenant", credentialId, provider, key))
      .toThrow();
    expect(() => decryptCredentialSecret(encrypted, tenantId, credentialId, "other-provider", key))
      .toThrow();
  });

  it("detects ciphertext tampering and rejects invalid key material", () => {
    const encrypted = encryptCredentialSecret(
      Buffer.from("sensitive"),
      tenantId,
      credentialId,
      provider,
      1,
      key
    );
    expect(() => decryptCredentialSecret({
      ...encrypted,
      ciphertext: Buffer.from("tampered").toString("base64")
    }, tenantId, credentialId, provider, key)).toThrow();

    expect(() => createSingleKeyKeyring(Buffer.alloc(16, 1).toString("base64")))
      .toThrow("CREDENTIAL_ENCRYPTION_KEY_MUST_BE_32_BYTES");
  });

  it("loads an explicitly versioned keyring", () => {
    const keyring = createSingleKeyKeyring(key.toString("base64"), 7);
    expect(keyring.activeVersion).toBe(7);
    expect(keyring.keys.get(7)?.byteLength).toBe(32);
  });
});
