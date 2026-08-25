import "server-only";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleBlockRepository } from "@/repositories/knowledge-engine/drizzle/block.repository";
import { DrizzleGlossaryRepository } from "@/repositories/knowledge-engine/drizzle/glossary.repository";
import { DrizzleLearningObjectiveRepository } from "@/repositories/knowledge-engine/drizzle/learning-objective.repository";
import { DrizzlePageRepository } from "@/repositories/knowledge-engine/drizzle/page.repository";
import { DrizzleEdgeRepository } from "@/repositories/knowledge-engine/drizzle/edge.repository";
import { DrizzleStaleQueueRepository } from "@/repositories/knowledge-engine/drizzle/stale-queue.repository";
import { DrizzleReviewRepository } from "@/repositories/knowledge-engine/drizzle/review.repository";
import { DrizzleGovernanceRepository } from "@/repositories/knowledge-engine/drizzle/governance.repository";
import { DrizzleValidationResultRepository } from "@/repositories/knowledge-engine/drizzle/validation-result.repository";
import { NoopDuplicateChecker } from "@/services/knowledge-engine/drizzle/duplicate-checker";
import { DrizzleFactNodeService } from "@/services/knowledge-engine/drizzle/fact-node.service";
import { DrizzleConceptService, DrizzleConceptLifecycleService } from "@/services/knowledge-engine/drizzle/concept.service";
import { DrizzleBlockService } from "@/services/knowledge-engine/drizzle/block.service";
import { DrizzlePageService } from "@/services/knowledge-engine/drizzle/page.service";
import { DrizzleGraphService } from "@/services/knowledge-engine/drizzle/graph.service";
import { DrizzleLifecycleService } from "@/services/knowledge-engine/drizzle/lifecycle.service";
import { DrizzleReviewService } from "@/services/knowledge-engine/drizzle/review.service";
import { DrizzleGovernanceService } from "@/services/knowledge-engine/drizzle/governance.service";
import { DrizzleValidationService } from "@/services/knowledge-engine/drizzle/validation.service";
import { ValidationPipeline } from "@/domain/knowledge-engine/validation/engine";
import { StaticRuleLoader } from "@/domain/knowledge-engine/validation/loader";
import type { FactNodeService } from "@/services/knowledge-engine/fact-node.service";
import type { ConceptLifecycleService, ConceptService } from "@/services/knowledge-engine/concept.service";
import type { BlockService } from "@/services/knowledge-engine/block.service";
import type { PageService } from "@/services/knowledge-engine/page.service";
import type { GraphService } from "@/services/knowledge-engine/graph.service";
import type { LifecycleService } from "@/services/knowledge-engine/lifecycle.service";
import type { ReviewService } from "@/services/knowledge-engine/review.service";
import type { GovernanceService } from "@/services/knowledge-engine/governance.service";
import type { ValidationService } from "@/services/knowledge-engine/validation.service";

/**
 * Knowledge Engine Server Actions — PRODUCTION kompozisyon kökü.
 *
 * `services/knowledge-engine/drizzle/__tests__/wiring.ts`teki test
 * kompozisyon köküyle AYNI deseni kullanır (Sprint 3), yalnızca üretim
 * modülü olarak (`__tests__` dışında). Next.js sunucu modülü olarak BİR
 * KEZ yüklenir; repository/servis örnekleri modül-seviyesinde paylaşılır
 * (hiçbiri istek-başına durum tutmaz — güvenli singleton).
 *
 * `AiAuthoringService` KASITLI OLARAK burada YOKTUR: `ConstrainedTransformer`in
 * hiçbir somut implementasyonu yok (Sprint 6 IMPLEMENTATION BLOCKED — hiçbir
 * frozen belge bir LLM sağlayıcısı/kimlik bilgisi belirtmez). Sahte bir
 * transformer'la bu servisi ayağa kaldırmak workaround olurdu; bunun yerine
 * `blocks.*`nin AI-üretim yolu bu sprintte tamamen ATLANIR (bkz. Sprint 7
 * teslim raporu §IMPLEMENTATION BLOCKED).
 */
const logger = new ConsoleLogger({ module: "ke-actions" });
const duplicateChecker = new NoopDuplicateChecker();

const factNodeRepo = new DrizzleFactNodeRepository();
const conceptRepo = new DrizzleConceptRepository();
const blockRepo = new DrizzleBlockRepository();
const glossaryRepo = new DrizzleGlossaryRepository();
const learningObjectiveRepo = new DrizzleLearningObjectiveRepository();
const pageRepo = new DrizzlePageRepository();
const edgeRepo = new DrizzleEdgeRepository();
const staleQueueRepo = new DrizzleStaleQueueRepository();
const reviewRepo = new DrizzleReviewRepository();
const governanceRepo = new DrizzleGovernanceRepository();
const validationResultRepo = new DrizzleValidationResultRepository();

const graphService: GraphService = new DrizzleGraphService(edgeRepo, factNodeRepo, logger);
const conceptService: ConceptService = new DrizzleConceptService(conceptRepo, logger);
const conceptLifecycleService: ConceptLifecycleService = new DrizzleConceptLifecycleService(
  conceptRepo,
  factNodeRepo,
  blockRepo,
  glossaryRepo,
  learningObjectiveRepo,
  edgeRepo,
  logger,
);

// P2-O — `validationService`/`reviewService` `blockService`den ÖNCE kurulur:
// `DrizzleBlockService.promoteUpdateVersion` artık `ReviewService.
// assertExitForVersion`e bağımlıdır. Döngüsel bağımlılık YOKTUR —
// `reviewService`/`validationService` yalnızca repository'lere bağımlıdır,
// `blockService`e DEĞİL.
const validationRegistry = new StaticRuleLoader().load();
const validationEngine = new ValidationPipeline();
const validationService: ValidationService = new DrizzleValidationService(
  validationEngine,
  validationRegistry,
  conceptRepo,
  factNodeRepo,
  blockRepo,
  pageRepo,
  edgeRepo,
  learningObjectiveRepo,
  reviewRepo,
  validationResultRepo,
  logger,
);

const reviewService: ReviewService = new DrizzleReviewService(
  reviewRepo,
  blockRepo,
  validationService,
  validationRegistry,
  logger,
);

// P2-P — `factNodeService` de `reviewService`den SONRA kurulur:
// `DrizzleFactNodeService.promoteVersion` artık `ReviewService.
// hasApprovedVersion`e bağımlıdır. Döngüsel bağımlılık YOKTUR (P2-O'daki
// AYNI gerekçe — `reviewService` yalnızca repository'lere bağımlıdır).
const factNodeService: FactNodeService = new DrizzleFactNodeService(
  factNodeRepo,
  blockRepo,
  staleQueueRepo,
  graphService,
  duplicateChecker,
  reviewService,
  logger,
);

const blockService: BlockService = new DrizzleBlockService(blockRepo, duplicateChecker, reviewService, logger);
const pageService: PageService = new DrizzlePageService(pageRepo, blockRepo, edgeRepo, logger);
const lifecycleService: LifecycleService = new DrizzleLifecycleService(conceptRepo, blockRepo, pageRepo, logger);
const governanceService: GovernanceService = new DrizzleGovernanceService(
  governanceRepo,
  conceptRepo,
  factNodeRepo,
  blockRepo,
  pageRepo,
  learningObjectiveRepo,
  logger,
);

export const keServices = {
  factNodeService,
  conceptService,
  conceptLifecycleService,
  blockService,
  pageService,
  graphService,
  lifecycleService,
  reviewService,
  governanceService,
  validationService,
};
