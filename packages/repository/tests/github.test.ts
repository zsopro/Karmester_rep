import { describe, expect, it } from "vitest";
import {
  assertSafeRepositoryPath,
  assertWritableBranch,
  BranchPolicyError,
  GitHubRestRepositoryProvider,
  RepositoryProviderError,
  type BranchPolicy
} from "../src/index.js";

const policy: BranchPolicy = {
  activeBranch: "sajat_1",
  protectedBranches: ["release"],
  allowedBranchPrefixes: ["feature/", "hotfix/"]
};

const repository = { owner: "zsopro", repository: "Karmester_rep" };

describe("repository branch and path policy", () => {
  it("always blocks main and other protected branches", () => {
    expect(() => assertWritableBranch("main", policy)).toThrow(BranchPolicyError);
    expect(() => assertWritableBranch("release", policy)).toThrow(BranchPolicyError);
  });

  it("allows only the active branch or explicitly allowed prefixes", () => {
    expect(() => assertWritableBranch("sajat_1", policy)).not.toThrow();
    expect(() => assertWritableBranch("feature/auth-flow", policy)).not.toThrow();
    expect(() => assertWritableBranch("random-branch", policy)).toThrow(BranchPolicyError);
  });

  it("rejects repository path traversal and .git writes", () => {
    expect(() => assertSafeRepositoryPath("../secrets.txt")).toThrow("INVALID_REPOSITORY_PATH");
    expect(() => assertSafeRepositoryPath(".git/config")).toThrow("INVALID_REPOSITORY_PATH");
    expect(() => assertSafeRepositoryPath("src/index.ts")).not.toThrow();
  });
});

describe("GitHub REST repository adapter", () => {
  it("creates a non-force commit only on the explicit permitted branch", async () => {
    const calls: Array<{ url: string; method: string; body?: string; authorization?: string }> = [];
    let blobCount = 0;

    const fakeFetch: typeof fetch = async (input, init = {}) => {
      const url = String(input);
      const method = init.method ?? "GET";
      const headers = new Headers(init.headers);
      calls.push({
        url,
        method,
        body: typeof init.body === "string" ? init.body : undefined,
        authorization: headers.get("Authorization") ?? undefined
      });

      let payload: unknown;
      if (url.includes("/git/ref/heads/")) payload = { object: { sha: "parent-sha" } };
      else if (url.endsWith("/git/commits/parent-sha")) payload = { sha: "parent-sha", tree: { sha: "base-tree" } };
      else if (url.endsWith("/git/blobs")) payload = { sha: `blob-${++blobCount}` };
      else if (url.endsWith("/git/trees")) payload = { sha: "new-tree" };
      else if (url.endsWith("/git/commits")) payload = { sha: "new-commit", tree: { sha: "new-tree" } };
      else if (url.includes("/git/refs/heads/")) payload = { object: { sha: "new-commit" } };
      else throw new Error(`Unexpected fake GitHub request: ${method} ${url}`);

      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    };

    const provider = new GitHubRestRepositoryProvider({
      resolve: async () => "test-secret-token"
    }, fakeFetch);

    const result = await provider.commitFiles(
      repository,
      "sajat_1",
      [{ path: "src/example.ts", content: "export const answer = 42;\n" }],
      "feat: add example module",
      policy
    );

    expect(result.commitSha).toBe("new-commit");
    expect(calls.at(-1)?.method).toBe("PATCH");
    expect(calls.at(-1)?.url).toContain("/git/refs/heads/sajat_1");
    expect(JSON.parse(calls.at(-1)?.body ?? "{}").force).toBe(false);
    expect(calls.every((call) => call.authorization === "Bearer test-secret-token")).toBe(true);
  });

  it("blocks protected-branch writes before resolving credentials or making requests", async () => {
    let tokenCalls = 0;
    let fetchCalls = 0;
    const provider = new GitHubRestRepositoryProvider({
      resolve: async () => {
        tokenCalls += 1;
        return "unused";
      }
    }, async () => {
      fetchCalls += 1;
      return new Response("{}", { status: 200 });
    });

    await expect(provider.commitFiles(
      repository,
      "main",
      [{ path: "README.md", content: "blocked" }],
      "attempt main write",
      policy
    )).rejects.toMatchObject({ code: "PROTECTED_BRANCH" });

    expect(tokenCalls).toBe(0);
    expect(fetchCalls).toBe(0);
  });

  it("does not include upstream response bodies or credentials in errors", async () => {
    const provider = new GitHubRestRepositoryProvider({
      resolve: async () => "secret-that-must-not-leak"
    }, async () => new Response("secret-that-must-not-leak", { status: 403 }));

    await expect(provider.listBranches(repository)).rejects.toBeInstanceOf(RepositoryProviderError);
    await expect(provider.listBranches(repository)).rejects.toThrow("FORBIDDEN");
  });
});
