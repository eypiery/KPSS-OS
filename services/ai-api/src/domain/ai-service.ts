/**
 * @fileoverview Standalone AI Domain Service orchestrator.
 * Implements multi-model routing, content safety, critic pipeline, bounded fallbacks, and streaming.
 */

import {
  createBadRequestError,
  createForbiddenError,
  createServiceUnavailableError,
  type AiChatRequest,
  type AiChatResponse,
  type AiModelInvocationDto,
} from "@kpss/contracts";
import type { ProviderBundle } from "../providers/provider-factory.js";
import { routeAiCoachRequest } from "./router.js";
import { validateAiImageDataUrl } from "./image-input.js";
import { runCriticPipeline } from "./critic-pipeline.js";
import type { AiProviderResponse, ModelInvocationRecord } from "./types.js";

const DEFAULT_SYSTEM_PROMPT =
  "Sen KPSS (Kamu Personel Seçme Sınavı) hazırlık sürecindeki adaylara rehberlik eden pedagojik ve motive edici bir KPSS Koçusun. Açık, net ve eyleme dönük tavsiyeler ver.";

export class StandaloneAiService {
  constructor(private readonly bundle: ProviderBundle) {}

  public async executeChat(
    userId: string,
    request: AiChatRequest,
    onToken?: (delta: string) => void,
    requestId?: string
  ): Promise<AiChatResponse> {
    if (!userId || typeof userId !== "string" || userId.trim().length === 0) {
      throw createForbiddenError("Authenticated user identity required.", requestId);
    }

    if (!request.message || typeof request.message !== "string" || request.message.trim().length === 0) {
      throw createBadRequestError("Message cannot be empty.", undefined, requestId);
    }

    // Multimodal image validation
    if (request.imageDataUrl) {
      const imgCheck = validateAiImageDataUrl(request.imageDataUrl);
      if (!imgCheck.valid) {
        throw createBadRequestError(imgCheck.error ?? "Invalid image data URL.", undefined, requestId);
      }
    }

    // Safety check
    const safetyResult = await this.bundle.safetyProvider.checkSafety(request.message);
    if (!safetyResult.safe) {
      throw createBadRequestError(
        "Mesajınız topluluk kurallarına ve KPSS çalışma ortamına uygun bulunmadı.",
        undefined,
        requestId
      );
    }

    // Deterministic intent routing
    const route = routeAiCoachRequest({
      message: request.message,
      hasImage: Boolean(request.imageDataUrl),
    });

    const systemPrompt = request.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
    const conversationMessages = request.messages ?? [{ role: "user", content: request.message }];

    const invocations: ModelInvocationRecord[] = [];
    let finalResponse: AiProviderResponse;

    try {
      // 1. Multimodal Vision Route
      if (route.route === "VISION_OCR" && request.imageDataUrl) {
        if (onToken && this.bundle.visionProvider.generateFromImageStream) {
          finalResponse = await this.bundle.visionProvider.generateFromImageStream(
            {
              systemPrompt,
              messages: conversationMessages,
              imageDataUrl: request.imageDataUrl,
            },
            onToken
          );
        } else {
          finalResponse = await this.bundle.visionProvider.generateFromImage({
            systemPrompt,
            messages: conversationMessages,
            imageDataUrl: request.imageDataUrl,
          });
          if (onToken) {
            onToken(finalResponse.content);
          }
        }

        invocations.push({
          role: "vision",
          provider: finalResponse.provider,
          model: finalResponse.model,
          status: "success",
          latencyMs: finalResponse.latencyMs,
          usage: finalResponse.usage,
        });
      }
      // 2. Deep Planning + Critic Pipeline
      else if (route.route === "DEEP_PLANNING" && route.requiresCritic) {
        const criticResult = await runCriticPipeline(
          {
            primaryProvider: this.bundle.providers.deepReasoning,
            criticProvider: this.bundle.providers.critic,
            synthesisProvider: this.bundle.providers.deepReasoning,
          },
          {
            systemPrompt,
            messages: conversationMessages,
          },
          onToken
        );

        finalResponse = criticResult.finalResponse;
        invocations.push(...criticResult.invocations);
      }
      // 3. Fast Routine Route (with single bounded fallback)
      else {
        const primaryProvider = this.bundle.providers[route.primaryRole];
        try {
          if (onToken && primaryProvider.generateTextStream) {
            finalResponse = await primaryProvider.generateTextStream(
              {
                systemPrompt,
                messages: conversationMessages,
              },
              onToken
            );
          } else {
            finalResponse = await primaryProvider.generateText({
              systemPrompt,
              messages: conversationMessages,
            });
            if (onToken) {
              onToken(finalResponse.content);
            }
          }

          invocations.push({
            role: route.primaryRole,
            provider: finalResponse.provider,
            model: finalResponse.model,
            status: "success",
            latencyMs: finalResponse.latencyMs,
            usage: finalResponse.usage,
          });
        } catch (primaryErr) {
          if (route.fallbackRole) {
            const fallbackProvider = this.bundle.providers[route.fallbackRole];
            finalResponse = await fallbackProvider.generateText({
              systemPrompt,
              messages: conversationMessages,
            });
            if (onToken) {
              onToken(finalResponse.content);
            }

            invocations.push({
              role: route.primaryRole,
              provider: primaryProvider.provider,
              model: primaryProvider.model,
              status: "fallback",
              latencyMs: 0,
              errorMessage: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
            });

            invocations.push({
              role: route.fallbackRole,
              provider: finalResponse.provider,
              model: finalResponse.model,
              status: "success",
              latencyMs: finalResponse.latencyMs,
              usage: finalResponse.usage,
            });
          } else {
            throw primaryErr;
          }
        }
      }
    } catch (err) {
      throw createServiceUnavailableError(
        err instanceof Error ? err.message : "AI generation failed.",
        requestId
      );
    }

    const invocationDtos: AiModelInvocationDto[] = invocations.map((inv) => ({
      role: inv.role,
      provider: inv.provider,
      model: inv.model,
      status: inv.status,
      latencyMs: inv.latencyMs,
      usage: inv.usage,
      errorMessage: inv.errorMessage,
    }));

    return {
      content: finalResponse.content,
      provider: finalResponse.provider,
      model: finalResponse.model,
      latencyMs: finalResponse.latencyMs,
      usage: finalResponse.usage,
      invocations: invocationDtos,
    };
  }
}
