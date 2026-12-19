import {
  assertSafeRepositoryPath,
  assertWritableBranch,
  type BranchPolicy
} from "./policy.js";

export interface GitHubRepositoryIdentity {
  owner: string;
  repository: string;
  /** Internal broker routing metadata; never included in GitHub URLs. */
  tenantId?: string;
  credentialRef?: string;
}

export interface GitHubTokenResolver {
  /** Resolves a short-lived installation/user token; callers must not log it. */
  resolve(repository: GitHubRepositoryIdentity): Promise<string>;
}

export interface RepositoryFileInput {
  path: string;
  content: string;
}

export interface RepositoryFile {
  path: string;
  content: string;
  sha: string;
}

export interface RepositoryBranch {
  name: string;
  commitSha: string;
}

export interface RepositoryCommitResult {
  branch: string;
  commitSha: string;
  treeSha: string;
  parentSha: string;
}

export class RepositoryProviderError extends Error {
  constructor(
    public readonly code: "TOKEN_UNAVAILABLE" | "NOT_FOUND" | "FORBIDDEN" | "RATE_LIMITED" | "CONFLICT" | "UPSTREAM_ERROR",
    public readonly statusCode: number
  ) {
    // Never include upstream response bodies or credentials in error text.
    super(`GitHub repository operation failed: ${code} (${statusCode}).`);
    this.name = "RepositoryProviderError";
  }
}

interface GitHubRefResponse {
  object: { sha: string };
}

interface GitHubCommitResponse {
  sha: string;
  tree: { sha: string };
}

interface GitHubBlobResponse {
  sha: string;
}

interface GitHubTreeResponse {
  sha: string;
}

interface GitHubContentResponse {
  type: string;
  encoding: string;
  content: string;
  sha: string;
  path: string;
}

interface GitHubBranchResponse {
  name: string;
  commit: { sha: string };
}

const API_ROOT = "https://api.github.com";
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function validateRepository(repository: GitHubRepositoryIdentity): void {
  const validPart = /^[A-Za-z0-9_.-]{1,100}$/;
  if (!validPart.test(repository.owner) || !validPart.test(repository.repository)) {
    throw new Error("INVALID_REPOSITORY_IDENTITY");
  }
}

/**
 * GitHub REST adapter. All writes require an explicit branch and a BranchPolicy.
 * Token resolution is injected so M06's Credential Broker can own secret access.
 */
export class GitHubRestRepositoryProvider {
  constructor(
    private readonly tokenResolver: GitHubTokenResolver,
    private readonly fetcher: typeof fetch = fetch
  ) {}

  private async request<T>(
    repository: GitHubRepositoryIdentity,
    token: string,
    path: string,
    init: RequestInit = {}
  ): Promise<T> {
    const url = `${API_ROOT}/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repository)}${path}`;
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/vnd.github+json");
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("X-GitHub-Api-Version", "2022-11-28");
    headers.set("User-Agent", "Karmester-Repository-Gateway");
    if (init.body) headers.set("Content-Type", "application/json");

    const response = await this.fetcher(url, { ...init, headers });
    if (!response.ok) {
      const code =
        response.status === 401 ? "TOKEN_UNAVAILABLE" :
        response.status === 403 ? "FORBIDDEN" :
        response.status === 404 ? "NOT_FOUND" :
        response.status === 409 || response.status === 422 ? "CONFLICT" :
        response.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR";
      throw new RepositoryProviderError(code, response.status);
    }

    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  }

  private async getToken(repository: GitHubRepositoryIdentity): Promise<string> {
    validateRepository(repository);
    const token = await this.tokenResolver.resolve(repository);
    if (!token || !token.trim()) {
      throw new RepositoryProviderError("TOKEN_UNAVAILABLE", 401);
    }
    return token;
  }

  async listBranches(repository: GitHubRepositoryIdentity): Promise<RepositoryBranch[]> {
    const token = await this.getToken(repository);
    const branches = await this.request<GitHubBranchResponse[]>(
      repository,
      token,
      "/branches?per_page=100"
    );
    return branches.map((branch) => ({
      name: branch.name,
      commitSha: branch.commit.sha
    }));
  }

  async readFile(
    repository: GitHubRepositoryIdentity,
    path: string,
    ref: string
  ): Promise<RepositoryFile> {
    assertSafeRepositoryPath(path);
    if (!ref.trim()) throw new Error("EXPLICIT_REPOSITORY_REF_REQUIRED");

    const token = await this.getToken(repository);
    const content = await this.request<GitHubContentResponse>(
      repository,
      token,
      `/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`
    );

    if (content.type !== "file" || content.encoding !== "base64") {
      throw new RepositoryProviderError("UPSTREAM_ERROR", 415);
    }

    return {
      path: content.path,
      sha: content.sha,
      content: Buffer.from(content.content.replace(/\s/g, ""), "base64").toString("utf8")
    };
  }

  async createBranch(
    repository: GitHubRepositoryIdentity,
    branch: string,
    fromBranch: string,
    policy: BranchPolicy
  ): Promise<{ branch: string; commitSha: string }> {
    assertWritableBranch(branch, policy);
    if (!fromBranch.trim()) throw new Error("EXPLICIT_SOURCE_BRANCH_REQUIRED");

    const token = await this.getToken(repository);
    const source = await this.request<GitHubRefResponse>(
      repository,
      token,
      `/git/ref/heads/${encodeURIComponent(fromBranch)}`
    );
    await this.request(
      repository,
      token,
      "/git/refs",
      {
        method: "POST",
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: source.object.sha })
      }
    );

    return { branch, commitSha: source.object.sha };
  }

  /**
   * Commits a set of files as one Git tree/commit/ref update. GitHub rejects the
   * final non-force ref update if another writer moved the branch meanwhile.
   */
  async commitFiles(
    repository: GitHubRepositoryIdentity,
    branch: string,
    files: readonly RepositoryFileInput[],
    message: string,
    policy: BranchPolicy
  ): Promise<RepositoryCommitResult> {
    assertWritableBranch(branch, policy);
    if (!message.trim() || message.length > 500) throw new Error("INVALID_COMMIT_MESSAGE");
    if (files.length === 0 || files.length > 100) throw new Error("INVALID_COMMIT_FILE_COUNT");

    const seenPaths = new Set<string>();
    for (const file of files) {
      assertSafeRepositoryPath(file.path);
      if (seenPaths.has(file.path)) throw new Error("DUPLICATE_REPOSITORY_PATH");
      seenPaths.add(file.path);
      if (Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES) {
        throw new Error("REPOSITORY_FILE_TOO_LARGE");
      }
    }

    const token = await this.getToken(repository);
    const ref = await this.request<GitHubRefResponse>(
      repository,
      token,
      `/git/ref/heads/${encodeURIComponent(branch)}`
    );
    const parent = await this.request<GitHubCommitResponse>(
      repository,
      token,
      `/git/commits/${ref.object.sha}`
    );

    const treeEntries = [];
    for (const file of files) {
      const blob = await this.request<GitHubBlobResponse>(
        repository,
        token,
        "/git/blobs",
        {
          method: "POST",
          body: JSON.stringify({
            content: Buffer.from(file.content, "utf8").toString("base64"),
            encoding: "base64"
          })
        }
      );
      treeEntries.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: blob.sha
      });
    }

    const tree = await this.request<GitHubTreeResponse>(
      repository,
      token,
      "/git/trees",
      {
        method: "POST",
        body: JSON.stringify({ base_tree: parent.tree.sha, tree: treeEntries })
      }
    );

    const commit = await this.request<GitHubCommitResponse>(
      repository,
      token,
      "/git/commits",
      {
        method: "POST",
        body: JSON.stringify({
          message,
          tree: tree.sha,
          parents: [parent.sha]
        })
      }
    );

    await this.request(
      repository,
      token,
      `/git/refs/heads/${encodeURIComponent(branch)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ sha: commit.sha, force: false })
      }
    );

    return {
      branch,
      commitSha: commit.sha,
      treeSha: tree.sha,
      parentSha: parent.sha
    };
  }
}
