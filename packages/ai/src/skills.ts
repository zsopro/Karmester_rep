export interface SkillManifest {
  id: string;
  version: string;
  name: string;
  description: string;
  contentHash: string;
  requiredCapabilities: readonly string[];
  allowedTools: readonly string[];
  permissionScopes: readonly string[];
  sideEffects: boolean;
  deterministic: boolean;
}

export interface SkillExecutionPolicy {
  allowedTools: ReadonlySet<string>;
  allowedPermissionScopes: ReadonlySet<string>;
  allowSideEffects: boolean;
}

function validateManifest(manifest: SkillManifest): void {
  if (!/^[a-z][a-z0-9-]{1,79}$/.test(manifest.id)) throw new Error("INVALID_SKILL_ID");
  if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(manifest.version)) {
    throw new Error("INVALID_SKILL_VERSION");
  }
  if (!/^[a-f0-9]{64}$/i.test(manifest.contentHash)) throw new Error("INVALID_SKILL_CONTENT_HASH");
  if (!manifest.name.trim() || !manifest.description.trim()) throw new Error("INVALID_SKILL_METADATA");
  if (manifest.permissionScopes.some((scope) => scope.includes("*"))) {
    throw new Error("WILDCARD_SKILL_PERMISSION_FORBIDDEN");
  }
}

/** Stores immutable, versioned skill manifests; code artifacts are addressed by content hash. */
export class SkillRegistry {
  private readonly manifests = new Map<string, SkillManifest>();

  register(manifest: SkillManifest): void {
    validateManifest(manifest);
    const key = `${manifest.id}@${manifest.version}`;
    if (this.manifests.has(key)) throw new Error("SKILL_VERSION_ALREADY_REGISTERED");
    this.manifests.set(key, {
      ...manifest,
      requiredCapabilities: [...manifest.requiredCapabilities],
      allowedTools: [...manifest.allowedTools],
      permissionScopes: [...manifest.permissionScopes]
    });
  }

  resolve(id: string, version: string): SkillManifest {
    const manifest = this.manifests.get(`${id}@${version}`);
    if (!manifest) throw new Error("SKILL_VERSION_NOT_FOUND");
    return {
      ...manifest,
      requiredCapabilities: [...manifest.requiredCapabilities],
      allowedTools: [...manifest.allowedTools],
      permissionScopes: [...manifest.permissionScopes]
    };
  }

  list(): SkillManifest[] {
    return [...this.manifests.values()]
      .sort((a, b) => a.id.localeCompare(b.id) || a.version.localeCompare(b.version))
      .map((manifest) => ({
        ...manifest,
        requiredCapabilities: [...manifest.requiredCapabilities],
        allowedTools: [...manifest.allowedTools],
        permissionScopes: [...manifest.permissionScopes]
      }));
  }
}

export function assertSkillExecutionAllowed(
  manifest: SkillManifest,
  policy: SkillExecutionPolicy
): void {
  if (manifest.sideEffects && !policy.allowSideEffects) {
    throw new Error("SKILL_SIDE_EFFECTS_NOT_ALLOWED");
  }
  for (const tool of manifest.allowedTools) {
    if (!policy.allowedTools.has(tool)) throw new Error("SKILL_TOOL_NOT_ALLOWED");
  }
  for (const scope of manifest.permissionScopes) {
    if (!policy.allowedPermissionScopes.has(scope)) throw new Error("SKILL_PERMISSION_NOT_ALLOWED");
  }
}
