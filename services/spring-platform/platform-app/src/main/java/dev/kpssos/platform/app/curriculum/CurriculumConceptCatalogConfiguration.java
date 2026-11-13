package dev.kpssos.platform.app.curriculum;

import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * Composition-root wiring of Curriculum Registry's Knowledge-Engine-backed concept catalog (W5-W2;
 * WAVE5_EXECUTION_BRIEF §7 W5-8 (d)). Present only when BOTH the Curriculum Registry and the Knowledge Engine contexts
 * are wired (both {@code datasource.jdbc-url} keys set) — each is off by default, so a normal boot carries none of it.
 *
 * <p>{@code platform-curriculum} never depends on {@code platform-knowledge-engine}: the bridge is here, over the KE
 * in-process query service bound by its explicit bean name, and it carries no state, no route, and nothing that runs at
 * startup. No Curriculum workflow is changed: {@code TopicConceptMappingService.seal} still takes its view as an
 * argument, and a caller obtains one from {@link KnowledgeEngineConceptCatalogs#newCatalog()}.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(CurriculumConceptCatalogConfiguration.BothContextsWired.class)
public class CurriculumConceptCatalogConfiguration {

  @Bean
  public KnowledgeEngineConceptCatalogQuery curriculumKnowledgeEngineConceptCatalogQuery(
      @Qualifier("knowledgeEngineConceptUsabilityQueryService") ConceptUsabilityQueryService knowledgeEngineConceptUsabilityQueryService) {
    return new KnowledgeEngineConceptCatalogQuery(knowledgeEngineConceptUsabilityQueryService);
  }

  @Bean
  public KnowledgeEngineConceptCatalogs curriculumKnowledgeEngineConceptCatalogs(
      @Qualifier("curriculumKnowledgeEngineConceptCatalogQuery") KnowledgeEngineConceptCatalogQuery curriculumKnowledgeEngineConceptCatalogQuery) {
    return new KnowledgeEngineConceptCatalogs(curriculumKnowledgeEngineConceptCatalogQuery);
  }

  /** True iff both {@code kpss.platform.curriculum.datasource.jdbc-url} and the Knowledge Engine one are set. */
  static final class BothContextsWired implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
      var env = context.getEnvironment();
      return present(env.getProperty("kpss.platform.curriculum.datasource.jdbc-url"))
          && present(env.getProperty("kpss.platform.knowledgeengine.datasource.jdbc-url"));
    }

    private static boolean present(String value) {
      return value != null && !value.isBlank();
    }
  }
}
