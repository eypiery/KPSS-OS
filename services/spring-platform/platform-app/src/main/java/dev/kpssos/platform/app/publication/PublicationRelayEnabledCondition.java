package dev.kpssos.platform.app.publication;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.WeakHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.env.Environment;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * The publication-relay fence (Wave 6 W6-R; WAVE6_EXECUTION_BRIEF §4 W6-R). The relay wiring exists ONLY when ALL hold:
 *
 * <ol>
 *   <li>{@value #ENABLED} {@code = true} — the explicit switch, default {@code false} (a missing value never matches);
 *   <li>the event backbone is configured ({@value #BACKBONE_URL} is set);
 *   <li>the Knowledge Engine context is wired ({@value #KNOWLEDGE_ENGINE_URL} is set);
 *   <li>the Question Bank context is wired ({@value #QUESTION_BANK_URL} is set).
 * </ol>
 *
 * <p>Properties only, deliberately no {@code @ConditionalOnBean}: a component-scanned {@code platform.app.*}
 * configuration is evaluated before {@code FoundationModule}'s import registers the {@code EventBackbone}, so a bean
 * condition could read false with the relays enabled. Whether the two relay beans really exist is checked when the
 * lifecycle is built ({@link PublicationRelayConfiguration}), and their absence fails startup.
 *
 * <p>A default boot therefore carries no relay bean, starts no relay thread and opens no connection.
 *
 * <p>The switch on but a required URL missing does not match (the relays stay off), and is NOT silent: one WARN line
 * per application environment ({@value #MISSING_URLS_EVENT}) names the missing property keys (never their values).
 * Whether that case should instead fail startup is an open tech-lead decision (W6-R open item); the warning keeps the
 * fence property-only and changes nothing for a default boot, which logs nothing here.
 */
public class PublicationRelayEnabledCondition implements Condition {

  static final String MISSING_URLS_EVENT = "publication.relay.enabled_but_unwired";

  private static final Logger LOG = LoggerFactory.getLogger(PublicationRelayEnabledCondition.class);

  /** Environments already warned about (a condition is evaluated more than once per context refresh). */
  private static final Map<Environment, Boolean> WARNED = Collections.synchronizedMap(new WeakHashMap<>());

  static final String ENABLED = "kpss.platform.publication.relay.enabled";
  static final String BACKBONE_URL = "kpss.platform.backbone.jdbc-url";
  static final String KNOWLEDGE_ENGINE_URL = "kpss.platform.knowledgeengine.datasource.jdbc-url";
  static final String QUESTION_BANK_URL = "kpss.platform.questionbank.datasource.jdbc-url";

  @Override
  public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
    Environment env = context.getEnvironment();
    if (!env.getProperty(ENABLED, Boolean.class, Boolean.FALSE)) {
      return false;
    }
    List<String> missing = new ArrayList<>();
    for (String key : List.of(BACKBONE_URL, KNOWLEDGE_ENGINE_URL, QUESTION_BANK_URL)) {
      if (!present(env, key)) {
        missing.add(key);
      }
    }
    if (missing.isEmpty()) {
      return true;
    }
    if (WARNED.putIfAbsent(env, Boolean.TRUE) == null) {
      LOG.warn(
          "{}: {}=true but {} not set; the publication relays stay OFF", MISSING_URLS_EVENT, ENABLED, missing);
    }
    return false;
  }

  private static boolean present(Environment env, String key) {
    String value = env.getProperty(key);
    return value != null && !value.isBlank();
  }
}
