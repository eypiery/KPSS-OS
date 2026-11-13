package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogQuery;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.app.knowledgeengine.KnowledgeEngineBackfillRunner;
import dev.kpssos.platform.app.questionbank.QuestionBankBaselineImportRunner;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineBackfillPrivilegeGuard;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityReadModel;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifactSource;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.derivation.PublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

/**
 * W5-W exit criterion "default boot has everything off": the foundation-only application (no context JDBC URL, no
 * backfill switch) carries NONE of the Wave 5 wiring beans and opens NO context connection pool. W5-W2 (§7 W5-8): the
 * operator baseline import, the backfill-role privilege guard and the Curriculum concept catalog bridge are absent too.
 */
class Wave5DefaultBootIT extends AbstractAppIT {

  @Autowired ApplicationContext context;

  @Test
  void theDefaultBootWiresNoWaveFiveBeanAndNoContextPool() {
    for (Class<?> type :
        new Class<?>[] {
          ContextBoundDataSource.class,
          ConceptUsabilityQueryService.class,
          ConceptUsabilityReadModel.class,
          AuthoringBackfillService.class,
          KnowledgeEngineBackfillRunner.class,
          QuestionBankAuthoringService.class,
          ConceptUsabilityPort.class,
          ExamVersionLookup.class,
          PublishedQuestionVersionReader.class,
          QuestionVersionSecretReader.class,
          QuestionArtifactDeriver.class,
          LearnerQuestionArtifactSource.class,
          LearnerQuestionDelivery.class,
          KnowledgeEngineBackfillPrivilegeGuard.class,
          BaselineQuestionImporter.class,
          QuestionBankBaselineImportRunner.class,
          KnowledgeEngineConceptCatalogQuery.class,
          KnowledgeEngineConceptCatalogs.class
        }) {
      assertThat(context.getBeanNamesForType(type)).as("default boot must carry no %s", type.getSimpleName()).isEmpty();
    }
    assertThat(context.containsBean("knowledgeEngineBackfillDataSource")).isFalse();
    assertThat(context.containsBean("questionBankCompositionConfiguration")).isFalse();
    assertThat(context.containsBean("knowledgeEngineBackfillConfiguration")).isFalse();
    assertThat(context.containsBean("questionBankBaselineImportConfiguration")).isFalse();
    assertThat(context.containsBean("curriculumConceptCatalogConfiguration")).isFalse();
  }
}
