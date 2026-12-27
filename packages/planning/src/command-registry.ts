export type CommandRisk = "READ" | "WRITE" | "DESTRUCTIVE";
export interface CommandDefinition {
  id: string;
  title: string;
  description: string;
  aliases?: readonly string[];
  category: string;
  risk: CommandRisk;
  requiredPermissions: readonly string[];
  requiresProject?: boolean;
  enabled?: boolean;
}
export interface CommandActor {
  permissions: readonly string[];
  projectId?: string;
}
export interface CommandResolution {
  command: CommandDefinition;
  allowed: boolean;
  requiresConfirmation: boolean;
  reasons: string[];
}
const validId = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
function normalize(value: string): string { return value.trim().toLocaleLowerCase(); }
export class CommandRegistry {
  private readonly commands = new Map<string, CommandDefinition>();
  private readonly aliases = new Map<string, string>();
  register(definition: CommandDefinition): void {
    const id = normalize(definition.id);
    if (!validId.test(id) || !definition.title.trim() || !definition.description.trim() ||
      !definition.category.trim() || definition.requiredPermissions.some((p) => !p.trim())) {
      throw new Error("INVALID_COMMAND_DEFINITION");
    }
    if (this.commands.has(id)) throw new Error("COMMAND_ALREADY_REGISTERED");
    const keys = [id, ...(definition.aliases ?? []).map(normalize)];
    if (new Set(keys).size !== keys.length || keys.some((key) => !key || this.aliases.has(key))) {
      throw new Error("COMMAND_ALIAS_CONFLICT");
    }
    const frozen = Object.freeze({ ...definition, id, aliases: Object.freeze([...(definition.aliases ?? [])]),
      requiredPermissions: Object.freeze([...definition.requiredPermissions]) });
    this.commands.set(id, frozen);
    for (const key of keys) this.aliases.set(key, id);
  }
  list(query = ""): CommandDefinition[] {
    const q = normalize(query);
    return [...this.commands.values()]
      .filter((item) => !item.enabled === false)
      .filter((item) => !q || [item.id, item.title, item.description, item.category, ...(item.aliases ?? [])]
        .some((value) => normalize(value).includes(q)))
      .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
  }
  resolve(query: string, actor: CommandActor, confirmed = false): CommandResolution | null {
    const id = this.aliases.get(normalize(query));
    const command = id ? this.commands.get(id) : undefined;
    if (!command) return null;
    const reasons: string[] = [];
    if (command.enabled === false) reasons.push("COMMAND_DISABLED");
    for (const permission of command.requiredPermissions) {
      if (!actor.permissions.includes(permission)) reasons.push("PERMISSION_REQUIRED:" + permission);
    }
    if (command.requiresProject && !actor.projectId) reasons.push("PROJECT_CONTEXT_REQUIRED");
    const requiresConfirmation = command.risk === "DESTRUCTIVE";
    if (requiresConfirmation && !confirmed) reasons.push("EXPLICIT_CONFIRMATION_REQUIRED");
    return { command, allowed: reasons.length === 0, requiresConfirmation, reasons };
  }
}
