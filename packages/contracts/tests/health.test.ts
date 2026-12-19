import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "../src/index.js";

describe("healthResponseSchema", () => {
  it("accepts a valid service health response", () => {
    expect(healthResponseSchema.safeParse({
      status: "ok",
      service: "karmester-api"
    }).success).toBe(true);
  });

  it("rejects an unknown status and an empty service name", () => {
    expect(healthResponseSchema.safeParse({
      status: "ready",
      service: "karmester-api"
    }).success).toBe(false);

    expect(healthResponseSchema.safeParse({
      status: "ok",
      service: ""
    }).success).toBe(false);
  });
});
