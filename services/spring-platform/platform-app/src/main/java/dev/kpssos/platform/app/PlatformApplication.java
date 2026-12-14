package dev.kpssos.platform.app;

import dev.kpssos.platform.account.AccountLifecycleModule;
import dev.kpssos.platform.assessment.AssessmentModule;
import dev.kpssos.platform.curriculum.CurriculumRegistryModule;
import dev.kpssos.platform.examcatalog.ExamCatalogModule;
import dev.kpssos.platform.foundation.FoundationModule;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineModule;
import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.preparation.PreparationModule;
import dev.kpssos.platform.questionbank.QuestionBankModule;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Import;

/**
 * The KPSS-OS Spring modular-monolith entry point (MIGRATION_ROADMAP §M9.6 / §M12 / §M13 / §M28).
 *
 * <p>It imports the technical {@link FoundationModule} and the business bounded contexts:
 * {@link AccountLifecycleModule} (Wave 2 W2-B), {@link CurriculumRegistryModule} (Wave 3 W3-B),
 * {@link ExamCatalogModule} (Wave 3 W3-C), {@link PreparationModule} (Wave 3 W3-D),
 * {@link KnowledgeEngineModule} (Wave 5 W5-A, non-authoritative, off by default),
 * {@link QuestionBankModule} (Wave 5 W5-K, off by default), {@link LearningModule} (Wave 7 W7-A,
 * non-authoritative, off by default), {@link PlannerModule} (Wave 8 W8-A, non-authoritative, off by default) and
 * {@link AssessmentModule} (Wave 9 W9-A, non-authoritative, off by default) — sibling
 * JAR modules in the SAME monolith, each with its own {@code @Configuration}, its own logical
 * schema, its own non-privileged DB role and its own datastore boundary. Each context's beans are gated on its own {@code
 * kpss.platform.<context>.datasource.jdbc-url}; absent = that context is not wired. No
 * cross-context table reference.
 *
 * <p>Wave 5 W5-W: cross-context ports are bridged ONLY here, in the composition root, over the sibling
 * modules' in-process services and the generated contracts ({@code dev.kpssos.platform.app.questionbank}:
 * the Question Bank's exam-version and concept-usability ports; {@code
 * dev.kpssos.platform.app.knowledgeengine}: the operator authoring backfill, behind its own explicit
 * switch). Every one of them stays behind its context's off-by-default flag.
 *
 * <p>This application remains NON-AUTHORITATIVE. It owns no production writer, migrates no
 * business data, routes no traffic away from the current Node owners and performs no
 * cutover.
 */
@SpringBootApplication
@Import({
  FoundationModule.class,
  AccountLifecycleModule.class,
  CurriculumRegistryModule.class,
  ExamCatalogModule.class,
  PreparationModule.class,
  KnowledgeEngineModule.class,
  QuestionBankModule.class,
  LearningModule.class,
  PlannerModule.class,
  AssessmentModule.class
})
public class PlatformApplication {

  public static void main(String[] args) {
    SpringApplication.run(PlatformApplication.class, args);
  }
}
