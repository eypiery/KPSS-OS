/**
 * @fileoverview W10-A1 — deterministic offline fakes for the coach path's capability contracts, ported from Core
 * `src/lib/ai/fake-capability-providers.ts` (classify safety, embedding). The text and vision fakes are ai-api's existing
 * `fake-ai-provider.ts` classes. No network call is ever made.
 */

import type {
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResponse,
  SafetyCheckRequest,
  SafetyCheckResponse,
  SafetyProvider,
  SafetyVerdict,
} from "../orchestration/capabilities.js";

export interface FakeClassifySafetyProviderOptions {
  userSafety?: SafetyVerdict;
  responseSafety?: SafetyVerdict | null;
  categories?: string[];
  simulatedError?: Error;
  modelName?: string;
}

export class FakeClassifySafetyProvider implements SafetyProvider {
  readonly provider = "fake";
  readonly model: string;
  private userSafety: SafetyVerdict;
  private responseSafety: SafetyVerdict | null;
  private readonly categories: string[];
  private simulatedError?: Error;
  public calls: SafetyCheckRequest[] = [];

  constructor(options: FakeClassifySafetyProviderOptions = {}) {
    this.model = options.modelName ?? "fake-content-safety";
    this.userSafety = options.userSafety ?? "safe";
    this.responseSafety = options.responseSafety ?? "safe";
    this.categories = options.categories ?? [];
    this.simulatedError = options.simulatedError;
  }

  setVerdict(userSafety: SafetyVerdict, responseSafety: SafetyVerdict | null = "safe"): void {
    this.userSafety = userSafety;
    this.responseSafety = responseSafety;
  }

  setError(error?: Error): void {
    this.simulatedError = error;
  }

  async classify(input: SafetyCheckRequest): Promise<SafetyCheckResponse> {
    this.calls.push(input);
    if (this.simulatedError) throw this.simulatedError;
    return {
      userSafety: this.userSafety,
      responseSafety: input.responseText ? this.responseSafety : null,
      categories: this.categories,
      provider: this.provider,
      model: this.model,
      latencyMs: 5,
    };
  }
}

export interface FakeEmbeddingProviderOptions {
  dimensions?: number;
  simulatedError?: Error;
  modelName?: string;
}

export class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly provider = "fake";
  readonly model: string;
  private readonly dimensions: number;
  private simulatedError?: Error;
  public calls: EmbeddingRequest[] = [];

  constructor(options: FakeEmbeddingProviderOptions = {}) {
    this.model = options.modelName ?? "fake-nemotron-embed-1b";
    this.dimensions = options.dimensions ?? 8;
    this.simulatedError = options.simulatedError;
  }

  setError(error?: Error): void {
    this.simulatedError = error;
  }

  async embed(input: EmbeddingRequest): Promise<EmbeddingResponse> {
    this.calls.push(input);
    if (this.simulatedError) throw this.simulatedError;
    const texts = Array.isArray(input.input) ? input.input : [input.input];
    const embeddings = texts.map((text) => deterministicVector(text, this.dimensions));
    return {
      embeddings,
      provider: this.provider,
      model: this.model,
      dimensions: this.dimensions,
      usage: { inputTokens: texts.join(" ").length, totalTokens: texts.join(" ").length },
      latencyMs: 5,
    };
  }
}

function deterministicVector(text: string, dimensions: number): number[] {
  const vector: number[] = [];
  for (let i = 0; i < dimensions; i++) {
    const charCode = text.charCodeAt(i % Math.max(text.length, 1)) || 0;
    vector.push(((charCode + i) % 100) / 100);
  }
  return vector;
}
