export type TenantRole = "owner" | "admin" | "developer" | "viewer";

export interface AuthContext {
  sessionId: string;
  userId: string;
  tenantId: string;
  tenantName: string;
  email: string;
  role: TenantRole;
  csrfTokenHash: string;
}

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
