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
import { NoopDuplicateChecker } from "../duplicate-checker";
import { DrizzleFactNodeService } from "../fact-node.service";
import { DrizzleConceptService, DrizzleConceptLifecycleService } from "../concept.service";
import { DrizzleBlockService } from "../block.service";
import { DrizzlePageService } from "../page.service";
import { DrizzleGraphService } from "../graph.service";
import { DrizzleLifecycleService } from "../lifecycle.service";
import { DrizzleReviewService } from "../review.service";
import { DrizzleGovernanceService } from "../governance.service";
import { DrizzleValidationService } from "../validation.service";
import { ValidationPipeline } from "@/domain/knowledge-engine/validation/engine";
import { StaticRuleLoader } from "@/domain/knowledge-engine/validation/loader";
import type { FactNodeService } from "../../fact-node.service";
import type { ConceptLifecycleService, ConceptService } from "../../concept.service";
import type { BlockService } from "../../block.service";
import type { PageService } from "../../page.service";
import type { GraphService } from "../../graph.service";
import type { LifecycleService } from "../../lifecycle.service";
import type { ReviewService } from "../../review.service";
import type { GovernanceService } from "../../governance.service";
import type { ValidationService } from "../../validation.service";

/**
 * Test kompozisyon kökü — gerçek repository'ler (mock yok), gerçek DB'ye
 * karşı. Servisler arası bağımlılıklar (ör. `FactNodeService` →
 * `GraphService`) burada, üretimdeki gibi enjekte edilir.
 */
export function createTestWiring() {
  const logger = new ConsoleLogger({ module: "ke-service-test" });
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

  // Servisler frozen ARAYÜZ tipleriyle tutulur — gerçek bir çağıranın
  // (gelecekteki server action/API katmanı) göreceği tam sözleşmeyi
  // sergilemek için (bkz. Sprint 2'deki aynı desen, validation-result
  // repository testinde).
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
  // P2-O — `validationService`/`reviewService` `blockService`den ÖNCE
  // kurulur: `DrizzleBlockService.promoteUpdateVersion` artık `ReviewService.
  // assertExitForVersion`e bağımlıdır.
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

  // P2-P — `factNodeService` de `reviewService`den SONRA kurulur (bkz. üretim
  // wiring'inin AYNI notu).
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

  return {
    logger,
    duplicateChecker,
    repos: {
      factNodeRepo,
      conceptRepo,
      blockRepo,
      glossaryRepo,
      learningObjectiveRepo,
      pageRepo,
      edgeRepo,
      staleQueueRepo,
      reviewRepo,
      governanceRepo,
      validationResultRepo,
    },
    services: {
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
    },
  };
}
