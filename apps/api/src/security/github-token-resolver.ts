import {
  RepositoryProviderError,
  type GitHubRepositoryIdentity,
  type GitHubTokenResolver
} from "@karmester/repository";
import { CredentialBroker } from "./credential-broker.js";

/**
 * Resolves a GitHub installation/user token from the tenant vault. The token
 * is returned only to the trusted repository adapter, never to an agent/tool.
 */
export class BrokerBackedGitHubTokenResolver implements GitHubTokenResolver {
  constructor(private readonly broker: CredentialBroker) {}

  async resolve(repository: GitHubRepositoryIdentity): Promise<string> {
    if (
      !repository.tenantId ||
      !repository.credentialRef ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(repository.credentialRef)
    ) {
      throw new RepositoryProviderError("TOKEN_UNAVAILABLE", 401);
    }

    try {
      return await this.broker.withCredential({
        tenantId: repository.tenantId,
        credentialId: repository.credentialRef,
        provider: "github"
      }, async (secret) => secret.toString("utf8"));
    } catch {
      // Do not leak vault lookup details or secret-related internals upstream.
      throw new RepositoryProviderError("TOKEN_UNAVAILABLE", 401);
    }
  }
}
