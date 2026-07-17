import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { AiAuthoringService } from "../ai-authoring.service";
import type { AiFailure, AiOutputContract, GroundingSetRequest, PreValidationCode } from "../ai/types";
import type { GroundingSetAssembler } from "../ai/grounding";
import type { ConstrainedTransformer } from "../ai/transformer";
import type { PreValidator } from "../ai/pre-validation";
import type { OutputContractAssembler } from "../ai/output-contract";
import type { SignalEmitter } from "../ai/signals";
import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * `DrizzleAiAuthoringService` — `AiAuthoringService`in (Sprint 0, frozen)
 * gerçeklemesi. "AI generation YOK" (bu sprintin kapsamı) — bu sınıf
 * ÜRETMEZ; yalnızca Architecture §9.2 boru hattının ÇAĞRI SIRASINI kurar.
 * Her bileşen (`grounding`, `transformer`, `preValidator`, `outputContract`)
 * constructor'dan enjekte edilir; gerçek üretim mantığı olmadan bu servis
 * yalnızca enjekte edilen bileşenlerin (test dublörleri/stub'lar hariç)
 * ürettiği sinyalleri şeffafça iletir.
 *
 * Not (kapsam dışı ayrıntı): Architecture §9.2 "DUPLICATE PREVENTION CHECK"
 * adımını grounding ile generation arasına yerleştirir, ancak hiçbir
 * frozen belge bu adımın başarısızlığını AI Contract §21'in 5 kapalı
 * sinyalinden HANGİSİNE eşleyeceğini söylemez (Duplicate, bu kümenin bir
 * üyesi değildir). Bu belirsizlik icat edilmediği için bu orkestrasyona
 * kasıtlı olarak eklenmemiştir (bkz. teslim raporu §7).
 */
export class DrizzleAiAuthoringService implements AiAuthoringService {
  constructor(
    private readonly grounding: GroundingSetAssembler,
    private readonly transformer: ConstrainedTransformer,
    private readonly preValidator: PreValidator,
    private readonly outputContract: OutputContractAssembler,
    private readonly signalEmitter: SignalEmitter,
    private readonly logger: Logger,
  ) {}

  async produce(request: GroundingSetRequest): Promise<Result<AiOutputContract, AiFailure>> {
    const groundingResult = await this.grounding.assemble(request);
    if (!groundingResult.ok) {
      return this.fail(groundingResult.error, "grounding set assembly");
    }

    const draftResult = await this.transformer.transform(groundingResult.value, request.targetBlockType);
    if (!draftResult.ok) {
      return this.fail(draftResult.error, "constrained generation");
    }

    const preValidation = this.preValidator.run(draftResult.value, groundingResult.value);
    if (!preValidation.passed) {
      const failedCode = preValidation.results.find((r) => !r.passed)?.code;
      return this.fail(mapPreValidationFailureToSignal(failedCode), "pre-validation");
    }

    const outputResult = this.outputContract.assemble(draftResult.value, preValidation);
    if (!outputResult.ok) {
      return this.fail(outputResult.error, "output contract assembly");
    }

    this.logger.info("ai üretim döngüsü tamamlandı — review-pending (OC-10)", {
      targetBlockType: request.targetBlockType,
    });
    return ok(outputResult.value);
  }

  private fail(signal: AiSignal, stage: string): Result<AiOutputContract, AiFailure> {
    const failure = this.signalEmitter.emit(signal, `AI üretim döngüsü "${stage}" aşamasında durdu`);
    this.logger.warn("ai üretim döngüsü sinyalle durdu", { signal, stage });
    return err(failure);
  }
}

/**
 * AI Contract §19 PRE-1..8 tablosunun sinyal eşlemesi — yalnızca tabloda
 * AÇIKÇA bir kapalı sinyal verilen kodlar için birebir aktarılır (PRE-1/3
 * → INSUFFICIENT_INPUT, PRE-7 → UNRESOLVED_REFERENCE, PRE-8 →
 * CONFLICTING_FACTS). PRE-2/4/5/6 tabloda "düzelt"/"işaretle" olarak
 * verilmiştir (AI'ın kendi kendini düzeltmesi beklenir, sabit bir sinyal
 * atanmamıştır); bu servis üretim YAPMADIĞINDAN düzeltemez, bu yüzden
 * §21.3'ün tanımıyla en yakın eşleşen TYPE_CONSTRAINT_VIOLATION'a düşer.
 */
function mapPreValidationFailureToSignal(code: PreValidationCode | undefined): AiSignal {
  switch (code) {
    case "PRE-1":
    case "PRE-3":
      return "INSUFFICIENT_INPUT";
    case "PRE-7":
      return "UNRESOLVED_REFERENCE";
    case "PRE-8":
      return "CONFLICTING_FACTS";
    default:
      return "TYPE_CONSTRAINT_VIOLATION";
  }
}
