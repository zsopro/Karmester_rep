export interface BranchPolicy {
  /** The only default write target for autonomous repository operations. */
  activeBranch: string;
  /** Additional protected branches; main and master are always protected. */
  protectedBranches?: readonly string[];
  /** Explicit prefixes permitted for feature branches. */
  allowedBranchPrefixes?: readonly string[];
}

export class BranchPolicyError extends Error {
  constructor(
    public readonly code: "INVALID_BRANCH" | "PROTECTED_BRANCH" | "BRANCH_NOT_ALLOWED"
  ) {
    super(code);
    this.name = "BranchPolicyError";
  }
}

function validateBranchName(branch: string): void {
  if (
    !branch ||
    branch.length > 255 ||
    branch.startsWith("/") ||
    branch.endsWith("/") ||
    branch.endsWith(".") ||
    branch.includes("..") ||
    branch.includes("@{") ||
    branch.includes("\\") ||
    (/[\u0000-\u0020~^:?*]/.test(branch) || branch.includes("[") || branch.includes("]"))
  ) {
    throw new BranchPolicyError("INVALID_BRANCH");
  }
}

/**
 * Denies writes to protected branches even if a caller accidentally sets one
 * as activeBranch. Writes must target the explicit active branch or an
 * explicitly permitted feature prefix; no implicit default branch exists.
 */
export function assertWritableBranch(branch: string, policy: BranchPolicy): void {
  validateBranchName(branch);
  const protectedBranches = new Set([
    "main",
    "master",
    ...(policy.protectedBranches ?? [])
  ]);

  if (protectedBranches.has(branch)) {
    throw new BranchPolicyError("PROTECTED_BRANCH");
  }

  if (branch === policy.activeBranch) return;

  const allowed = policy.allowedBranchPrefixes ?? [];
  if (!allowed.some((prefix) => prefix.length > 0 && branch.startsWith(prefix))) {
    throw new BranchPolicyError("BRANCH_NOT_ALLOWED");
  }
}

/** Rejects absolute paths, traversal, empty segments and .git metadata writes. */
export function assertSafeRepositoryPath(path: string): void {
  if (
    !path ||
    path.length > 512 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("\u0000") ||
    path.split("/").some((segment) => !segment || segment === "." || segment === "..") ||
    path.split("/").some((segment) => segment.toLowerCase() === ".git")
  ) {
    throw new Error("INVALID_REPOSITORY_PATH");
  }
}
