import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, or, gt } from "drizzle-orm";
import {
  auditEvents,
  credentials,
  type DatabaseRuntime
} from "@karmester/database";

export interface CredentialKeyring {
  activeVersion: number;
  keys: ReadonlyMap<number, Buffer>;
}

export interface EncryptedCredentialSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

export interface CredentialMetadata {
  id: string;
  provider: string;
  displayName: string;
  keyVersion: number;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

function associatedData(
  tenantId: string,
  credentialId: string,
  provider: string,
  keyVersion: number
): Buffer {
  return Buffer.from(`karmester-credential:${tenantId}:${credentialId}:${provider}:v${keyVersion}`, "utf8");
}

function validateKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.byteLength !== 32) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY_MUST_BE_32_BYTES");
  }
}

/** AES-256-GCM encryption with tenant/provider/id/version authenticated metadata. */
export function encryptCredentialSecret(
  secret: Buffer,
  tenantId: string,
  credentialId: string,
  provider: string,
  keyVersion: number,
  key: Buffer
): EncryptedCredentialSecret {
  validateKey(key);
  if (secret.byteLength === 0) throw new Error("EMPTY_CREDENTIAL_SECRET");

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(associatedData(tenantId, credentialId, provider, keyVersion));
  const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion
  };
}

/** Decryption fails closed if tenant/provider/id metadata or the key is wrong. */
export function decryptCredentialSecret(
  encrypted: EncryptedCredentialSecret,
  tenantId: string,
  credentialId: string,
  provider: string,
  key: Buffer
): Buffer {
  validateKey(key);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(encrypted.iv, "base64")
  );
  decipher.setAAD(associatedData(tenantId, credentialId, provider, encrypted.keyVersion));
  decipher.setAuthTag(Buffer.from(encrypted.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, "base64")),
    decipher.final()
  ]);
}

/** Loads one base64-encoded 256-bit key; production key rotation uses a versioned keyring. */
export function createSingleKeyKeyring(encodedKey: string, version = 1): CredentialKeyring {
  const key = Buffer.from(encodedKey, "base64");
  validateKey(key);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error("INVALID_CREDENTIAL_KEY_VERSION");
  return { activeVersion: version, keys: new Map([[version, key]]) };
}

/** Parses a versioned keyring without ever logging or returning encoded key material. */
export function createCredentialKeyringFromJson(encodedKeyring: string): CredentialKeyring {
  let parsed: unknown;
  try {
    parsed = JSON.parse(encodedKeyring);
  } catch {
    throw new Error("INVALID_CREDENTIAL_KEYRING_JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("INVALID_CREDENTIAL_KEYRING_FORMAT");
  }

  const value = parsed as { activeVersion?: unknown; keys?: unknown };
  if (!Number.isSafeInteger(value.activeVersion) || Number(value.activeVersion) < 1 ||
    typeof value.keys !== "object" || value.keys === null || Array.isArray(value.keys)) {
    throw new Error("INVALID_CREDENTIAL_KEYRING_FORMAT");
  }

  const keys = new Map<number, Buffer>();
  for (const [versionText, encoded] of Object.entries(value.keys)) {
    const version = Number(versionText);
    if (!/^[1-9][0-9]{0,8}$/.test(versionText) || !Number.isSafeInteger(version) ||
      typeof encoded !== "string" || !encoded) {
      throw new Error("INVALID_CREDENTIAL_KEYRING_ENTRY");
    }
    const key = Buffer.from(encoded, "base64");
    validateKey(key);
    keys.set(version, key);
  }

  const activeVersion = Number(value.activeVersion);
  if (!keys.has(activeVersion)) throw new Error("ACTIVE_CREDENTIAL_KEY_MISSING");
  return { activeVersion, keys };
}

export class CredentialBroker {
  constructor(
    private readonly database: DatabaseRuntime,
    private readonly keyring: CredentialKeyring
  ) {
    if (!keyring.keys.has(keyring.activeVersion)) throw new Error("ACTIVE_CREDENTIAL_KEY_MISSING");
    for (const key of keyring.keys.values()) validateKey(key);
  }

  async store(input: {
    tenantId: string;
    provider: string;
    displayName: string;
    secret: string;
    createdBy: string;
    expiresAt?: Date;
  }): Promise<CredentialMetadata> {
    if (!input.provider.trim() || !input.displayName.trim() || !input.secret) {
      throw new Error("INVALID_CREDENTIAL_INPUT");
    }

    const id = randomUUID();
    const secretBuffer = Buffer.from(input.secret, "utf8");
    let encrypted: EncryptedCredentialSecret;
    try {
      encrypted = encryptCredentialSecret(
        secretBuffer,
        input.tenantId,
        id,
        input.provider,
        this.keyring.activeVersion,
        this.keyring.keys.get(this.keyring.activeVersion)!
      );
    } finally {
      secretBuffer.fill(0);
    }

    const result = await this.database.withTenantScope(input.tenantId, async (db) => {
      const [row] = await db.insert(credentials).values({
        id,
        tenantId: input.tenantId,
        provider: input.provider,
        displayName: input.displayName,
        encryptedSecret: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        expiresAt: input.expiresAt,
        createdBy: input.createdBy
      }).returning();

      await db.insert(auditEvents).values({
        tenantId: input.tenantId,
        actorUserId: input.createdBy,
        action: "credential.created",
        targetType: "credential",
        targetId: id,
        metadata: { provider: input.provider, keyVersion: encrypted.keyVersion }
      });
      return row;
    });

    if (!result) throw new Error("CREDENTIAL_STORE_FAILED");
    return this.toMetadata(result);
  }

  async list(tenantId: string): Promise<CredentialMetadata[]> {
    const rows = await this.database.withTenantScope(tenantId, (db) =>
      db.select().from(credentials).where(eq(credentials.tenantId, tenantId))
    );
    return rows.map((row) => this.toMetadata(row));
  }

  /**
   * The decrypted Buffer is available only inside a trusted provider callback
   * and is zeroed immediately after the callback settles. It is never returned
   * as a credential object to an agent or persisted in logs.
   */
  async withCredential<T>(
    input: {
      tenantId: string;
      credentialId: string;
      provider: string;
      actorUserId?: string;
    },
    useSecret: (secret: Buffer) => Promise<T>
  ): Promise<T> {
    const row = await this.database.withTenantScope(input.tenantId, async (db) => {
      const [credential] = await db.select().from(credentials).where(and(
        eq(credentials.id, input.credentialId),
        eq(credentials.tenantId, input.tenantId),
        eq(credentials.provider, input.provider),
        isNull(credentials.revokedAt),
        or(isNull(credentials.expiresAt), gt(credentials.expiresAt, new Date()))
      )).limit(1);

      if (!credential) return null;
      await db.insert(auditEvents).values({
        tenantId: input.tenantId,
        actorUserId: input.actorUserId,
        action: "credential.accessed",
        targetType: "credential",
        targetId: credential.id,
        metadata: { provider: credential.provider, keyVersion: credential.keyVersion }
      });
      return credential;
    });

    if (!row) throw new Error("CREDENTIAL_NOT_AVAILABLE");
    const key = this.keyring.keys.get(row.keyVersion);
    if (!key) throw new Error("CREDENTIAL_KEY_VERSION_UNAVAILABLE");

    const secret = decryptCredentialSecret({
      ciphertext: row.encryptedSecret,
      iv: row.iv,
      authTag: row.authTag,
      keyVersion: row.keyVersion
    }, input.tenantId, row.id, row.provider, key);

    try {
      return await useSecret(secret);
    } finally {
      secret.fill(0);
    }
  }

  async rotate(
    tenantId: string,
    credentialId: string,
    replacementSecret: string,
    actorUserId: string
  ): Promise<void> {
    if (!replacementSecret) throw new Error("EMPTY_CREDENTIAL_SECRET");

    await this.database.withTenantScope(tenantId, async (db) => {
      const [row] = await db.select().from(credentials).where(and(
        eq(credentials.id, credentialId),
        eq(credentials.tenantId, tenantId),
        isNull(credentials.revokedAt)
      )).for("update").limit(1);
      if (!row) throw new Error("CREDENTIAL_NOT_AVAILABLE");

      const newKey = this.keyring.keys.get(this.keyring.activeVersion);
      if (!newKey) throw new Error("CREDENTIAL_KEY_VERSION_UNAVAILABLE");

      const replacement = Buffer.from(replacementSecret, "utf8");
      let encrypted: EncryptedCredentialSecret;
      try {
        encrypted = encryptCredentialSecret(
          replacement,
          tenantId,
          row.id,
          row.provider,
          this.keyring.activeVersion,
          newKey
        );
      } finally {
        replacement.fill(0);
      }

      await db.update(credentials).set({
        encryptedSecret: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        updatedAt: new Date()
      }).where(eq(credentials.id, row.id));

      await db.insert(auditEvents).values({
        tenantId,
        actorUserId,
        action: "credential.rotated",
        targetType: "credential",
        targetId: row.id,
        metadata: { provider: row.provider, keyVersion: encrypted.keyVersion }
      });
    });
  }

  async revoke(tenantId: string, credentialId: string, actorUserId: string): Promise<boolean> {
    return this.database.withTenantScope(tenantId, async (db) => {
      const [row] = await db.update(credentials).set({
        revokedAt: new Date(),
        updatedAt: new Date()
      }).where(and(
        eq(credentials.id, credentialId),
        eq(credentials.tenantId, tenantId),
        isNull(credentials.revokedAt)
      )).returning();

      if (!row) return false;
      await db.insert(auditEvents).values({
        tenantId,
        actorUserId,
        action: "credential.revoked",
        targetType: "credential",
        targetId: row.id,
        metadata: { provider: row.provider }
      });
      return true;
    });
  }

  private toMetadata(row: typeof credentials.$inferSelect): CredentialMetadata {
    return {
      id: row.id,
      provider: row.provider,
      displayName: row.displayName,
      keyVersion: row.keyVersion,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
      createdAt: row.createdAt
    };
  }
}
