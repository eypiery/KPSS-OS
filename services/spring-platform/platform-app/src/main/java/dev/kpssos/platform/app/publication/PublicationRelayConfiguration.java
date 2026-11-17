package dev.kpssos.platform.app.publication;

import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import io.opentelemetry.api.OpenTelemetry;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring that RUNS the Knowledge Engine and Question Bank publication relays (Wave 6 W6-R;
 * WAVE6_EXECUTION_BRIEF §1 C4, §4 W6-R). Until Wave 6 the two relay beans existed but nothing drove them, so every
 * published ContentVersion / QuestionVersion event stayed in its context's outbox.
 *
 * <p>Present only behind {@link PublicationRelayEnabledCondition} (explicit switch {@code
 * kpss.platform.publication.relay.enabled=true} plus the backbone, Knowledge Engine and Question Bank JDBC URLs), so a
 * default boot carries no relay bean, starts no thread and opens no connection.
 *
 * <p>The relays are the modules' EXISTING beans {@code knowledgeEngineOutboxRelay} and {@code questionBankOutboxRelay},
 * resolved by qualifier and by the foundation type {@link OutboxRelay} only — this class imports no Knowledge Engine or
 * Question Bank class. Enabled but a relay bean absent (e.g. its module declared it under a condition that did not
 * match) fails startup with a clear message; it is never a silent no-op.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(PublicationRelayEnabledCondition.class)
public class PublicationRelayConfiguration {

  /** The Knowledge Engine module's relay bean ({@code KnowledgeEngineModule}). */
  static final String KNOWLEDGE_ENGINE_RELAY = "knowledgeEngineOutboxRelay";

  /** The Question Bank module's relay bean ({@code QuestionBankModule}). */
  static final String QUESTION_BANK_RELAY = "questionBankOutboxRelay";

  /** The most a context close waits for both relay threads (each runner's own join bound is 30 s). */
  static final Duration STOP_BOUND = Duration.ofSeconds(35);

  @Bean
  public PublicationRelayLifecycle publicationRelayLifecycle(
      @Qualifier(KNOWLEDGE_ENGINE_RELAY) ObjectProvider<OutboxRelay> knowledgeEngineOutboxRelay,
      @Qualifier(QUESTION_BANK_RELAY) ObjectProvider<OutboxRelay> questionBankOutboxRelay,
      StructuredLogger structuredLogger,
      OpenTelemetry openTelemetry,
      FoundationProperties properties) {
    Map<String, OutboxRelay> relays = new LinkedHashMap<>();
    relays.put(PublicationRelayLifecycle.KNOWLEDGE_ENGINE, require(knowledgeEngineOutboxRelay, KNOWLEDGE_ENGINE_RELAY));
    relays.put(PublicationRelayLifecycle.QUESTION_BANK, require(questionBankOutboxRelay, QUESTION_BANK_RELAY));
    return new PublicationRelayLifecycle(
        relays, structuredLogger, openTelemetry, properties.outbox().relayBatchSize(), STOP_BOUND);
  }

  private static OutboxRelay require(ObjectProvider<OutboxRelay> provider, String beanName) {
    OutboxRelay relay = provider.getIfAvailable();
    if (relay == null) {
      throw new PlatformConfigurationException(
          PublicationRelayEnabledCondition.ENABLED
              + "=true but the relay bean '"
              + beanName
              + "' is absent; the publication relays need the event backbone and both context modules wired");
    }
    return relay;
  }
}
