import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Creates a high-entropy opaque token suitable for an HttpOnly cookie. */
export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only SHA-256 digests are persisted; raw session/CSRF tokens are not stored. */
export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Compares already-hashed token values without a timing side channel. */
export function safeHashEqual(leftHex: string, rightHex: string): boolean {
  const left = Buffer.from(leftHex, "hex");
  const right = Buffer.from(rightHex, "hex");
  return left.length === 32 && right.length === 32 && timingSafeEqual(left, right);
}
