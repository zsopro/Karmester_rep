import type { ModelDescriptor } from "./models.js";

export interface ModelGenerationRequest {
  modelId: string;
  systemInstruction: string;
  input: string;
  maxOutputTokens: number;
  temperature?: number;
  responseFormat?: "text" | "json";
  signal?: AbortSignal;
}

export interface ModelGenerationResult {
  output: string;
  inputTokens: number;
  outputTokens: number;
  finishReason: "completed" | "length" | "tool_call" | "provider_error";
  providerRequestId?: string;
  toolCalls?: Array<{ id: string; name: string; input: unknown }>;
}

export interface ModelProviderAdapter {
  readonly providerId: string;
  listModels(): Promise<readonly ModelDescriptor[]>;
  generate(request: ModelGenerationRequest): Promise<ModelGenerationResult>;
}

/**
 * Provider registry contains adapters, never credentials. Adapters resolve
 * short-lived credentials through the Credential Broker at execution time.
 */
export class ProviderRegistry {
  private readonly providers = new Map<string, ModelProviderAdapter>();

  register(adapter: ModelProviderAdapter): void {
    if (!/^[a-z][a-z0-9_-]{1,63}$/.test(adapter.providerId)) {
      throw new Error("INVALID_PROVIDER_ID");
    }
    if (this.providers.has(adapter.providerId)) {
      throw new Error("PROVIDER_ALREADY_REGISTERED");
    }
    this.providers.set(adapter.providerId, adapter);
  }

  get(providerId: string): ModelProviderAdapter {
    const provider = this.providers.get(providerId);
    if (!provider) throw new Error("PROVIDER_NOT_REGISTERED");
    return provider;
  }

  has(providerId: string): boolean {
    return this.providers.has(providerId);
  }

  listProviderIds(): string[] {
    return [...this.providers.keys()].sort();
  }

  async listModels(): Promise<ModelDescriptor[]> {
    const modelLists = await Promise.all(
      this.listProviderIds().map((id) => this.providers.get(id)!.listModels())
    );
    return modelLists.flat().map((model) => {
      if (model.provider.trim() === "" || !this.providers.has(model.provider)) {
        throw new Error("MODEL_PROVIDER_NOT_REGISTERED");
      }
      return { ...model, capabilities: [...model.capabilities] };
    });
  }
}
