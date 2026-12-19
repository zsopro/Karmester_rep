import { z } from "zod";

/**
 * Shared health response contract.
 * API and future monitoring clients can import the same schema instead of
 * duplicating a stringly-typed response shape in separate workspaces.
 */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string().min(1)
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
