import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users } from "@karmester/database";
import { assertWritableBranch, type BranchPolicy, type GitHubRestRepositoryProvider } from "@karmester/repository";
import { createServer } from "../src/server.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;

function getCookies(response: { headers: Record<string, string | string[] | undefined> }): string {
  const values = response.headers["set-cookie"];
  return (Array.isArray(values) ? values : [values])
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.split(";")[0])
    .join("; ");
}

describe.skipIf(!database)("repository binding and branch policy API", () => {
  const email = `repository-${randomUUID()}@example.test`;
  const tenantSlug = `repository-tenant-${randomUUID()}`;
  let tenantId: string | undefined;
  const calls: string[] = [];

  const provider = {
    listBranches: async () => [{ name: "main", commitSha: "main-sha" }, { name: "sajat_1", commitSha: "active-sha" }],
    readFile: async (_repo: unknown, path: string, ref: string) => ({ path, ref, content: "sample", sha: "file-sha" }),
    createBranch: async (_repo: unknown, branch: string, _from: string, policy: BranchPolicy) => {
      assertWritableBranch(branch, policy);
      calls.push(`branch:${branch}`);
      return { branch, commitSha: "branch-sha" };
    },
    commitFiles: async (_repo: unknown, branch: string, files: unknown[], _message: string, policy: BranchPolicy) => {
      assertWritableBranch(branch, policy);
      calls.push(`commit:${branch}`);
      return { branch, commitSha: "commit-sha", treeSha: "tree-sha", parentSha: "parent-sha", fileCount: files.length };
    }
  } as unknown as GitHubRestRepositoryProvider;

  const app = database ? createServer({ database, secureCookies: false, repositoryProvider: provider }) : undefined;

  beforeAll(async () => {
    await app!.ready();
  });

  afterAll(async () => {
    if (tenantId) {
      await database!.withTenantScope(tenantId, async (db) => {
        await db.delete(tenants).where(eq(tenants.id, tenantId!));
      });
    }
    await database!.db.delete(users).where(eq(users.email, email));
    await app!.close();
    await database!.close();
  });

  it("binds repositories and blocks protected-branch writes at the API boundary", async () => {
    const registration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email,
        password: "correct horse battery staple",
        tenantName: "Repository Integration Workspace",
        tenantSlug
      }
    });
    expect(registration.statusCode).toBe(201);
    const session = registration.json();
    tenantId = session.user.tenantId;
    const cookies = getCookies(registration);

    const projectResponse = await app!.inject({
      method: "POST",
      url: "/projects/",
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { name: "Repository Test Project", slug: "repository-test-project" }
    });
    expect(projectResponse.statusCode).toBe(201);
    const projectId = projectResponse.json().id as string;

    const bindingResponse = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/repositories`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        provider: "github",
        repositoryOwner: "example-owner",
        repositoryName: "example-repo",
        defaultBranch: "main",
        activeBranch: "sajat_1",
        accessMode: "write",
        protectedBranches: ["main", "master"],
        allowedBranchPrefixes: ["feature/"]
      }
    });
    expect(bindingResponse.statusCode).toBe(201);
    const bindingId = bindingResponse.json().id as string;

    const branches = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/repositories/${bindingId}/branches`,
      headers: { cookie: cookies }
    });
    expect(branches.statusCode).toBe(200);
    expect(branches.json()).toHaveLength(2);

    const file = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/repositories/${bindingId}/file?path=README.md&ref=sajat_1`,
      headers: { cookie: cookies }
    });
    expect(file.statusCode).toBe(200);
    expect(file.json().content).toBe("sample");

    const blockedCommit = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/repositories/${bindingId}/commits`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        branch: "main",
        message: "must not write main",
        files: [{ path: "README.md", content: "blocked" }]
      }
    });
    expect(blockedCommit.statusCode).toBe(403);
    expect(calls).toHaveLength(0);

    const allowedCommit = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/repositories/${bindingId}/commits`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        branch: "sajat_1",
        message: "feat: update project",
        files: [{ path: "README.md", content: "allowed" }]
      }
    });
    expect(allowedCommit.statusCode).toBe(201);
    expect(calls).toEqual(["commit:sajat_1"]);

    const readOnlyBinding = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/repositories`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        provider: "github",
        repositoryOwner: "example-owner",
        repositoryName: "read-only-repo",
        defaultBranch: "main",
        activeBranch: "sajat_1",
        accessMode: "read"
      }
    });
    expect(readOnlyBinding.statusCode).toBe(201);

    const readOnlyCommit = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/repositories/${readOnlyBinding.json().id}/commits`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        branch: "sajat_1",
        message: "read-only must not write",
        files: [{ path: "README.md", content: "blocked" }]
      }
    });
    expect(readOnlyCommit.statusCode).toBe(403);
    expect(calls).toHaveLength(1);
  });
});
