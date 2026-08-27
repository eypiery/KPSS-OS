import type {
  EmbeddingProvider,
  EmbeddingRequest,
  EmbeddingResponse,
  MultimodalGenerateInput,
  MultimodalGenerateResponse,
  MultimodalProvider,
  SafetyCheckRequest,
  SafetyCheckResponse,
  SafetyProvider,
  SafetyVerdict,
} from "@/application/ai/capabilities";

/**
 * AI-COACH-MULTI-MODEL-A — Deterministik, çevrimdışı test sahteleri.
 * `FakeAiProvider` ile aynı ilke: gerçek NVIDIA çağrısı YAPMADAN, testlerde
 * güvenle ve deterministik biçimde kullanılır.
 */

export type FakeEmbeddingProviderOptions = {
  dimensions?: number;
  simulatedError?: Error;
  modelName?: string;
};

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

  setError(error?: Error) {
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

export type FakeSafetyProviderOptions = {
  userSafety?: SafetyVerdict;
  responseSafety?: SafetyVerdict | null;
  categories?: string[];
  simulatedError?: Error;
  modelName?: string;
};

export class FakeSafetyProvider implements SafetyProvider {
  readonly provider = "fake";
  readonly model: string;
  private userSafety: SafetyVerdict;
  private responseSafety: SafetyVerdict | null;
  private categories: string[];
  private simulatedError?: Error;
  public calls: SafetyCheckRequest[] = [];

  constructor(options: FakeSafetyProviderOptions = {}) {
    this.model = options.modelName ?? "fake-content-safety";
    this.userSafety = options.userSafety ?? "safe";
    this.responseSafety = options.responseSafety ?? "safe";
    this.categories = options.categories ?? [];
    this.simulatedError = options.simulatedError;
  }

  setVerdict(userSafety: SafetyVerdict, responseSafety: SafetyVerdict | null = "safe") {
    this.userSafety = userSafety;
    this.responseSafety = responseSafety;
  }

  setError(error?: Error) {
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

export type FakeVisionProviderOptions = {
  defaultResponse?: string;
  simulatedError?: Error;
  modelName?: string;
};

export class FakeVisionProvider implements MultimodalProvider {
  readonly provider = "fake";
  readonly model: string;
  private defaultResponse: string;
  private simulatedError?: Error;
  public calls: MultimodalGenerateInput[] = [];

  constructor(options: FakeVisionProviderOptions = {}) {
    this.model = options.modelName ?? "fake-muse-glimmer-30b";
    this.defaultResponse =
      options.defaultResponse ?? "Fotoğraftaki soru bir Türkçe paragraf sorusu gibi görünüyor.";
    this.simulatedError = options.simulatedError;
  }

  setError(error?: Error) {
    this.simulatedError = error;
  }

  async generateFromImage(input: MultimodalGenerateInput): Promise<MultimodalGenerateResponse> {
    this.calls.push(input);
    if (this.simulatedError) throw this.simulatedError;

    return {
      content: this.defaultResponse,
      provider: this.provider,
      model: this.model,
      usage: { inputTokens: 200, outputTokens: 60, totalTokens: 260 },
      latencyMs: 8,
    };
  }
}
