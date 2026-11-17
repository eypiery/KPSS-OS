package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.fail;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.BeanDescription;
import com.fasterxml.jackson.databind.DeserializationConfig;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JavaType;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.deser.BeanDeserializerModifier;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeContentVersionPublishedEvent;
import dev.kpssos.contracts.generated.QuestionBankQuestionVersionPublishedEvent;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.publication.PublicationRelayConfiguration;
import dev.kpssos.platform.app.publication.PublicationRelayLifecycle;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.RelayRunner;
import io.opentelemetry.sdk.metrics.data.LongPointData;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.beans.factory.support.BeanDefinitionRegistry;
import org.springframework.beans.factory.support.BeanDefinitionRegistryPostProcessor;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W6-R exit evidence (WAVE6_EXECUTION_BRIEF §1 C4, §4 W6-R): the full application against real PostgreSQL 17, with the
 * Knowledge Engine, Question Bank and event-backbone databases configured.
 *
 * <ol>
 *   <li><b>First step</b> — with the backbone, KE and QB JDBC URLs configured (relay switch absent), the context holds
 *       both module relay beans {@code knowledgeEngineOutboxRelay} and {@code questionBankOutboxRelay}; the operator
 *       backfill / baseline import fill both outboxes while NOTHING relays them (no lifecycle bean, no relay thread);
 *   <li>off by default — a foundation-only boot, and a boot with the switch on but ANY ONE of the backbone / KE / QB
 *       URLs missing, carry no relay wiring and start no relay thread (the latter logs one WARN naming the missing key);
 *       switch on but a relay bean absent fails startup with a clear message;
 *   <li>enabled (the bite test of the property-only condition) — both outboxes drain into {@code
 *       platform_event_backbone} with the exact event types; every wire envelope ({@code envelope} column) validates
 *       against its event schema (Jackson into the generated type + a schema-driven structural check, brief §4 W6-S
 *       method) and the golden key sets; the backbone is stopped mid-drain, failed rows are recorded and recover after it
 *       comes back with no duplicate backbone row; context close joins both named threads within the bound;
 *   <li>the {@code envelope} column (the wire form every Wave 6 consumer reads, brief §7 R1-6(b)) of EVERY published row
 *       validates STRICTLY, exactly as stored (no normalization), against the event schemas; {@code canonical_envelope}
 *       is pinned as the identity form that spells unset optionals as explicit JSON null;
 *   <li>a re-drain on a fresh context publishes nothing;
 *   <li>the real application keeps its auto-configured runtime pool when the backbone is configured (brief §7 R1-6(a),
 *       fixed in {@code OutboxConfig}: the backbone pool is a non-default-candidate bean).
 * </ol>
 *
 * <p>Every boot is the REAL application ({@link PlatformApplication} plus the IT's JWKS / metric-reader beans), with no
 * data-source workaround.
 *
 * <p>Fixtures: the KE baseline is the committed W5-F synthetic snapshot read by repo-relative path ({@link
 * KnowledgeEngineSnapshotPages}, the W5-W precedent; no KE test-jar); the QB baseline is the main-resource pool imported
 * through the operator path ({@code kpss.platform.questionbank.baseline-import.enabled}). No outbox, backbone or
 * version row is inserted by SQL.
 *
 * <p>The backbone outage is a real one on the SAME address while the context keeps running: the backbone database stops
 * accepting connections and its sessions are terminated, then accepts them again (the W6-X0 {@code KillableTcpProxy}
 * does not exist yet in R1). Fails, never skips, without Docker.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class PublicationRelayAppIT {

  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  private static final String QB_ROLE = "kpss_question_bank_app";
  // synthetic — never real secrets
  private static final String KE_PW = "syn_w6r_ke_pw";
  private static final String KE_BACKFILL_PW = "syn_w6r_ke_bf_pw";
  private static final String QB_PW = "syn_w6r_qb_pw";
  private static final String BACKBONE_DB = "w6r_backbone";
  private static final String RUN_KEY = "w6r-relay-it";
  private static final int POOL_QUESTIONS = 487;
  private static final String THREAD_PREFIX = RelayRunner.DEFAULT_THREAD_NAME;
  private static final String KE_THREAD = "kpss-outbox-relay-knowledge-engine";
  private static final String QB_THREAD = "kpss-outbox-relay-question-bank";

  private static final String KE_SCHEMA = "contracts/schema/events/knowledge-engine-content-version-published.v1.json";
  private static final String QB_SCHEMA = "contracts/schema/events/question-bank-question-version-published.v1.json";
  private static final String KE_GOLDEN = "contracts/conformance/knowledge-engine.content-version-published.v1.golden.json";
  private static final String QB_GOLDEN = "contracts/conformance/question-bank.question-version-published.v1.golden.json";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w6r")
          .withUsername("w6r_admin")
          .withPassword("w6r_admin_pw");

  private static final Path SNAPSHOT;
  private static final String KE_EVENT_TYPE;
  private static final String QB_EVENT_TYPE;

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      String[][] roles = {{KE_ROLE, KE_PW}, {KE_BACKFILL_ROLE, KE_BACKFILL_PW}, {QB_ROLE, QB_PW}};
      for (String[] r : roles) {
        s.execute("DROP ROLE IF EXISTS " + r[0]);
        s.execute("CREATE ROLE " + r[0] + " LOGIN PASSWORD '" + r[1] + "'");
      }
      s.execute("CREATE DATABASE " + BACKBONE_DB);
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the context roles / backbone database", e);
    }
    SNAPSHOT = KnowledgeEngineSnapshotPages.writeFixture();
    KE_EVENT_TYPE = EnvelopeContract.schema(KE_SCHEMA).get("x-contract").get("eventType").asText();
    QB_EVENT_TYPE = EnvelopeContract.schema(QB_SCHEMA).get("x-contract").get("eventType").asText();
  }

  /** Facts of the seeding boot (relay switch absent), shared by the later steps. */
  private record Seed(long keVersions, long keOutbox, long qbVersions, long qbOutbox) {
    long total() {
      return keOutbox + qbOutbox;
    }
  }

  private static Seed seed;

  @AfterAll
  static void stop() {
    DB.stop();
  }

  // ---- step 1: the relay beans exist; seeding fills both outboxes while nothing relays ------------------------------

  @Test
  @Order(1)
  void withTheBackboneConfiguredBothModuleRelayBeansRegisterAndNothingRelaysWithoutTheSwitch() throws Exception {
    Map<String, String> props = contextProps();
    props.putAll(backboneProps());
    props.put("kpss.platform.knowledgeengine.backfill.enabled", "true");
    props.put("kpss.platform.knowledgeengine.backfill.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.knowledgeengine.backfill.datasource.username", KE_BACKFILL_ROLE);
    props.put("kpss.platform.knowledgeengine.backfill.datasource.password", KE_BACKFILL_PW);
    props.put("kpss.platform.knowledgeengine.backfill.snapshot-directory", SNAPSHOT.toString());
    props.put("kpss.platform.knowledgeengine.backfill.run-key", RUN_KEY);
    props.put("kpss.platform.questionbank.baseline-import.enabled", "true");

    try (ConfigurableApplicationContext ctx = boot(props)) {
      // the brief's FIRST STEP: both relay beans are declared under @ConditionalOnBean(EventBackbone) inside the module
      // configurations; with the backbone configured they must exist (else W6-R stops and escalates)
      assertThat(ctx.getBeanNamesForType(EventBackbone.class)).containsExactly("eventBackbone");
      assertThat(ctx.containsBean("knowledgeEngineOutboxRelay")).as("knowledgeEngineOutboxRelay registered").isTrue();
      assertThat(ctx.containsBean("questionBankOutboxRelay")).as("questionBankOutboxRelay registered").isTrue();
      assertThat(ctx.getBean("knowledgeEngineOutboxRelay")).isInstanceOf(OutboxRelay.class);
      assertThat(ctx.getBean("questionBankOutboxRelay")).isInstanceOf(OutboxRelay.class);
      assertThat(ctx.getBean("knowledgeEngineOutboxRelay")).isNotSameAs(ctx.getBean("questionBankOutboxRelay"));

      // ...and without the switch nothing drives them
      assertNoRelayWiring(ctx);
      assertThat(relayThreads()).as("no relay thread without the switch").isEmpty();
    }
    assertThat(relayThreads()).isEmpty();

    long keVersions = count("SELECT count(*) FROM knowledge_engine.content_version");
    long qbVersions = count("SELECT count(*) FROM question_bank.question_version");
    assertThat(keVersions).as("the W5-F baseline minted KE ContentVersions").isGreaterThanOrEqualTo(1);
    assertThat(qbVersions).isEqualTo(POOL_QUESTIONS);
    assertThat(eventTypes("knowledge_engine.platform_outbox")).containsExactly(KE_EVENT_TYPE);
    assertThat(eventTypes("question_bank.platform_outbox")).containsExactly(QB_EVENT_TYPE);
    long keOutbox = count("SELECT count(*) FROM knowledge_engine.platform_outbox");
    long qbOutbox = count("SELECT count(*) FROM question_bank.platform_outbox");
    assertThat(keOutbox).as("one KE event per ContentVersion").isEqualTo(keVersions);
    assertThat(qbOutbox).as("one QB event per QuestionVersion").isEqualTo(qbVersions);
    assertThat(pending("knowledge_engine.platform_outbox")).as("nothing relayed the KE outbox").isEqualTo(keOutbox);
    assertThat(pending("question_bank.platform_outbox")).as("nothing relayed the QB outbox").isEqualTo(qbOutbox);
    assertThat(backboneCount(null)).as("the backbone holds no event yet").isZero();
    seed = new Seed(keVersions, keOutbox, qbVersions, qbOutbox);
  }

  // ---- step 2: off by default ---------------------------------------------------------------------------------------

  @Test
  @Order(2)
  void theDefaultBootCarriesNoRelayWiringAndStartsNoRelayThread() {
    Map<String, String> props = new LinkedHashMap<>();
    props.put("spring.datasource.url", DB.getJdbcUrl());
    props.put("spring.datasource.username", DB.getUsername());
    props.put("spring.datasource.password", DB.getPassword());
    props.putAll(authProps());
    try (ConfigurableApplicationContext ctx = boot(props)) {
      assertNoRelayWiring(ctx);
      assertThat(ctx.getBeanNamesForType(RelayRunner.class)).as("no runner bean at all on a default boot").isEmpty();
      assertThat(ctx.getBeanNamesForType(OutboxRelay.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(EventBackbone.class)).isEmpty();
      assertThat(relayThreads()).isEmpty();
    }
  }

  @ParameterizedTest(name = "switch on, {0} missing")
  @ValueSource(
      strings = {
        "kpss.platform.backbone.jdbc-url",
        "kpss.platform.knowledgeengine.datasource.jdbc-url",
        "kpss.platform.questionbank.datasource.jdbc-url"
      })
  @Order(3)
  @ExtendWith(OutputCaptureExtension.class)
  void theSwitchAloneIsNotEnoughWithoutBothContextsAndTheBackbone(String missingUrl, CapturedOutput output) {
    // switch on + the other two URLs -> the property-only condition does not match, and says so once (never silent)
    Map<String, String> props = contextProps();
    props.putAll(backboneProps());
    props.put("kpss.platform.publication.relay.enabled", "true");
    String prefix = missingUrl.substring(0, missingUrl.length() - "jdbc-url".length());
    props.keySet().removeIf(k -> k.startsWith(prefix));
    assertThat(props).doesNotContainKey(missingUrl).containsKey("spring.datasource.url");
    try (ConfigurableApplicationContext ctx = boot(props)) {
      assertNoRelayWiring(ctx);
      assertThat(relayThreads()).isEmpty();
      if (missingUrl.startsWith("kpss.platform.backbone.")) {
        assertThat(ctx.getBeanNamesForType(EventBackbone.class)).as("no backbone, no relay bean").isEmpty();
        assertThat(ctx.getBeanNamesForType(OutboxRelay.class)).isEmpty();
      } else {
        assertThat(ctx.getBeanNamesForType(EventBackbone.class)).containsExactly("eventBackbone");
      }
    }
    assertThat(relayThreads()).isEmpty();
    List<String> warnings =
        output.getAll().lines().filter(l -> l.contains("publication.relay.enabled_but_unwired")).toList();
    assertThat(warnings).as("exactly one WARN for the unwired switch").hasSize(1);
    assertThat(warnings.get(0)).contains("WARN").contains(missingUrl).doesNotContain("jdbc:postgresql");
  }

  @Test
  @Order(4)
  void switchOnButARelayBeanAbsentFailsStartupWithAClearMessage() {
    Map<String, String> props = contextProps();
    props.putAll(backboneProps());
    props.put("kpss.platform.publication.relay.enabled", "true");
    assertThatThrownBy(() -> boot(props, DropQuestionBankRelay.class).close())
        .hasStackTraceContaining("kpss.platform.publication.relay.enabled=true but the relay bean 'questionBankOutboxRelay' is absent");
    assertThat(relayThreads()).as("a refused startup leaves no relay thread behind").isEmpty();
  }

  // ---- step 3: enabled — drain, schema validation, backbone outage mid-drain, bounded close ------------------------

  @Test
  @Order(5)
  void enabledRelaysDrainBothOutboxesSurviveABackboneOutageMidDrainAndJoinOnClose() throws Exception {
    Seed s = requireSeed();
    assertThat(backboneCount(null)).isZero();
    Map<String, String> props = enabledProps();
    // small passes so the outage below lands while the backlog is still draining
    props.put("kpss.platform.outbox.relay-batch-size", "3");

    ConfigurableApplicationContext ctx = boot(props);
    long closeMillis;
    PublicationRelayLifecycle lifecycle;
    try {
      lifecycle = ctx.getBean(PublicationRelayLifecycle.class);
      assertThat(lifecycle.isRunning()).isTrue();
      assertThat(lifecycle.threadNames()).containsExactly(KE_THREAD, QB_THREAD);
      assertThat(relayThreads()).extracting(Thread::getName).containsExactlyInAnyOrder(KE_THREAD, QB_THREAD);
      assertThat(relayThreads()).allMatch(Thread::isDaemon);

      // stop the backbone MID-DRAIN: as soon as some events have landed, the backbone database refuses every new
      // connection and every open backbone session is terminated
      awaitLong(() -> backboneCount(null), n -> n >= 10, Duration.ofSeconds(60), "first backbone events");
      stopBackbone();
      awaitTrue(
          () -> failedPendingRows() > 0, Duration.ofSeconds(120), "a relay records a failed publish while the backbone is down");
      assertThat(pending("knowledge_engine.platform_outbox") + pending("question_bank.platform_outbox"))
          .as("the outage hit mid-drain: part of the backlog is still unrelayed while the backbone is down")
          .isPositive();

      // backbone back on the same address: the failed rows are retried and everything lands exactly once
      startBackbone();
      awaitTrue(
          () -> pending("knowledge_engine.platform_outbox") == 0 && pending("question_bank.platform_outbox") == 0,
          Duration.ofSeconds(240),
          "both outboxes fully processed after the backbone came back");

      assertThat(count("SELECT count(*) FROM knowledge_engine.platform_outbox WHERE attempt_count > 0 AND processed_at IS NOT NULL")
              + count("SELECT count(*) FROM question_bank.platform_outbox WHERE attempt_count > 0 AND processed_at IS NOT NULL"))
          .as("rows that failed during the outage recovered")
          .isPositive();

      // exact event types, one backbone row per outbox row, no extra and no duplicate
      assertThat(backboneCount(KE_EVENT_TYPE)).isEqualTo(s.keOutbox());
      assertThat(backboneCount(QB_EVENT_TYPE)).isEqualTo(s.qbOutbox());
      assertThat(backboneCount(null)).isEqualTo(s.total());
      assertThat(backboneQuery("SELECT count(DISTINCT event_id) FROM platform_event_backbone")).isEqualTo(s.total());
      Set<String> outboxIds = new TreeSet<>();
      outboxIds.addAll(strings("SELECT event_id::text FROM knowledge_engine.platform_outbox"));
      outboxIds.addAll(strings("SELECT event_id::text FROM question_bank.platform_outbox"));
      assertThat(new TreeSet<>(backboneStrings("SELECT event_id::text FROM platform_event_backbone"))).isEqualTo(outboxIds);

      // the drain is accounted per relay: every processed row was published once or found already present
      PublicationRelayLifecycle.Totals ke = lifecycle.totals(PublicationRelayLifecycle.KNOWLEDGE_ENGINE);
      PublicationRelayLifecycle.Totals qb = lifecycle.totals(PublicationRelayLifecycle.QUESTION_BANK);
      assertThat(ke.published() + ke.alreadyPresent()).isEqualTo(s.keOutbox());
      assertThat(qb.published() + qb.alreadyPresent()).isEqualTo(s.qbOutbox());
      assertThat(ke.failed() + qb.failed()).as("the outage was counted as failures").isPositive();
      assertThat(ke.published() + qb.published()).isLessThanOrEqualTo(s.total());

      // the bounded metric carries the same counts and only relay / outcome labels
      InMemoryMetricReader reader = ctx.getBean(InMemoryMetricReader.class);
      Map<String, Long> events = metricSums(reader.collectAllMetrics(), "publication.relay.events");
      assertThat(events.getOrDefault("knowledge_engine/published", 0L) + events.getOrDefault("knowledge_engine/already_present", 0L))
          .isEqualTo(s.keOutbox());
      assertThat(events.getOrDefault("question_bank/published", 0L) + events.getOrDefault("question_bank/already_present", 0L))
          .isEqualTo(s.qbOutbox());
      assertThat(events.getOrDefault("knowledge_engine/failed", 0L) + events.getOrDefault("question_bank/failed", 0L)).isPositive();

      assertEveryBackboneEnvelopeIsContractValid(s);
      assertThat(relayThreads()).extracting(Thread::getName).containsExactlyInAnyOrder(KE_THREAD, QB_THREAD);
    } finally {
      startBackbone();
      long started = System.nanoTime();
      ctx.close();
      closeMillis = (System.nanoTime() - started) / 1_000_000;
    }
    assertThat(lifecycle.isRunning()).isFalse();
    assertThat(relayThreads()).as("context close joined both relay threads").isEmpty();
    assertThat(closeMillis).as("bounded drain on close").isLessThan(lifecycle.stopBound().toMillis());
  }

  // ---- step 4: the wire envelope, strictly as stored; canonical_envelope pinned as the identity form ------------------

  /**
   * The brief's exit check as decided by the lead (WAVE6_EXECUTION_BRIEF §7 R1-6(b), option 2): the schema-valid form of
   * a published event is the {@code envelope} column (the wire form, written through the null-omitting serializer), and
   * every Wave 6 consumer reads that column. So the {@code envelope} text of EVERY backbone row is parsed exactly as
   * stored (no normalization) and validated strictly against its event schema (structural Draft 2020-12 walk + strict
   * Jackson into the generated type), and must spell no OPTIONAL non-nullable key as JSON null.
   *
   * <p>{@code canonical_envelope} is the identity / {@code ALREADY_PRESENT} comparison form, which {@code
   * PostgresEventBackbone.publish()} stores with explicit JSON nulls for unset optionals (existing rows keep it; no
   * producer change). That decision is pinned here: every optional the wire form omits is present as an explicit null in
   * {@code canonical_envelope}, so a producer change to either form fails this test and reopens the decision.
   */
  @Test
  @Order(6)
  void theStoredWireEnvelopeOfEveryRowValidatesStrictlyAgainstTheEventSchemas() throws Exception {
    Seed s = requireSeed();
    assertThat(backboneCount(null)).as("step 3 drained the whole backlog").isEqualTo(s.total());
    Map<String, Integer> wireNullOptionals = new TreeMap<>();
    Map<String, Integer> violations = new TreeMap<>();
    Map<String, Integer> canonicalExplicitNulls = new TreeMap<>();
    List<String> canonicalIdentityBreaks = new ArrayList<>();
    int rows = 0;
    int keRows = 0;
    try (Connection c = backboneAdmin();
        Statement st = c.createStatement();
        ResultSet rs =
            st.executeQuery("SELECT event_id::text, event_type, envelope::text, canonical_envelope FROM platform_event_backbone")) {
      while (rs.next()) {
        rows++;
        String eventId = rs.getString(1);
        String type = rs.getString(2);
        JsonNode wire = EnvelopeContract.parse(rs.getString(3));
        JsonNode canonical = EnvelopeContract.parse(rs.getString(4));
        boolean ke = KE_EVENT_TYPE.equals(type);
        assertThat(ke || QB_EVENT_TYPE.equals(type)).as("exact event type, got %s", type).isTrue();
        keRows += ke ? 1 : 0;

        // the wire form, exactly as stored
        for (String key : EnvelopeContract.OPTIONAL_NON_NULLABLE) {
          if (wire.has(key) && wire.get(key).isNull()) {
            wireNullOptionals.merge(type + " " + key + "=null", 1, Integer::sum);
          }
        }
        for (String v : EnvelopeContract.violations(wire, ke ? KE_SCHEMA : QB_SCHEMA)) {
          violations.merge(type + " " + v, 1, Integer::sum);
        }
        Class<?> generatedType = ke ? KeContentVersionPublishedEvent.class : QuestionBankQuestionVersionPublishedEvent.class;
        EnvelopeContract.deserializeStrict(wire, generatedType);

        // canonical_envelope = the identity form: every optional the wire omits is an explicit JSON null there, and
        // nothing else differs
        for (String key : EnvelopeContract.OPTIONAL_NON_NULLABLE) {
          if (!wire.has(key)) {
            if (canonical.has(key) && canonical.get(key).isNull()) {
              canonicalExplicitNulls.merge(key, 1, Integer::sum);
            } else {
              canonicalIdentityBreaks.add(eventId + " " + key + " omitted on the wire but not an explicit null in canonical_envelope");
            }
          }
        }
        if (!EnvelopeContract.withoutNullOptionals(canonical).equals(wire)) {
          canonicalIdentityBreaks.add(eventId + " canonical_envelope minus its null optionals != envelope");
        }
      }
    }
    assertThat(rows).isEqualTo((int) s.total());
    assertThat(keRows).isEqualTo((int) s.keOutbox());
    assertThat(wireNullOptionals).as("envelope rows (of %d) that spell an OPTIONAL key as JSON null", rows).isEmpty();
    assertThat(violations).as("schema violations of the envelope column as stored (of %d rows)", rows).isEmpty();

    // pinned decision (R1-6(b)): canonical_envelope keeps explicit nulls for unset optionals
    assertThat(canonicalIdentityBreaks).as("canonical_envelope is the explicit-null identity form of envelope").isEmpty();
    assertThat(canonicalExplicitNulls)
        .as("canonical_envelope carries explicit JSON nulls for the unset optionals (identity form)")
        .isNotEmpty();
  }

  // ---- step 5: re-drain publishes nothing ---------------------------------------------------------------------------

  @Test
  @Order(7)
  void aReDrainOnAFreshContextPublishesNothing() throws Exception {
    Seed s = requireSeed();
    long before = backboneCount(null);
    assertThat(before).as("step 3 drained the whole backlog").isEqualTo(s.total());
    PublicationRelayLifecycle lifecycle;
    try (ConfigurableApplicationContext ctx = boot(enabledProps())) {
      lifecycle = ctx.getBean(PublicationRelayLifecycle.class);
      awaitTrue(
          () ->
              lifecycle.totals(PublicationRelayLifecycle.KNOWLEDGE_ENGINE).batches() >= 3
                  && lifecycle.totals(PublicationRelayLifecycle.QUESTION_BANK).batches() >= 3,
          Duration.ofSeconds(30),
          "both relays completed several passes");
      for (String relay : List.of(PublicationRelayLifecycle.KNOWLEDGE_ENGINE, PublicationRelayLifecycle.QUESTION_BANK)) {
        PublicationRelayLifecycle.Totals t = lifecycle.totals(relay);
        assertThat(t.claimed()).as("%s claimed nothing", relay).isZero();
        assertThat(t.published()).as("%s published nothing", relay).isZero();
        assertThat(t.alreadyPresent()).isZero();
        assertThat(t.failed()).isZero();
      }
      assertThat(backboneCount(null)).isEqualTo(before);
    }
    assertThat(lifecycle.isRunning()).isFalse();
    assertThat(relayThreads()).isEmpty();
  }

  // ---- the schema check (brief §4 W6-S method) bites on the goldens --------------------------------------------------

  @Test
  @Order(8)
  void theEnvelopeContractCheckAcceptsTheGoldenVectorsAndRefusesTheSchemaInvalidOnes() {
    for (String[] pair : new String[][] {{KE_SCHEMA, KE_GOLDEN}, {QB_SCHEMA, QB_GOLDEN}}) {
      JsonNode golden = EnvelopeContract.schema(pair[1]);
      Class<?> type = pair[0].equals(KE_SCHEMA) ? KeContentVersionPublishedEvent.class : QuestionBankQuestionVersionPublishedEvent.class;
      int valid = 0;
      for (JsonNode vector : golden.get("vectors")) {
        assertThat(EnvelopeContract.violations(vector.get("event"), pair[0])).as("%s %s", pair[1], vector.get("name")).isEmpty();
        EnvelopeContract.deserializeStrict(vector.get("event"), type);
        valid++;
      }
      int refused = 0;
      for (JsonNode rejected : golden.get("rejected")) {
        if (!rejected.get("schemaValid").asBoolean()) {
          assertThat(EnvelopeContract.violations(rejected.get("event"), pair[0]))
              .as("%s rejected vector %s must be refused", pair[1], rejected.get("name"))
              .isNotEmpty();
          refused++;
        }
      }
      assertThat(valid).isPositive();
      assertThat(refused).isPositive();
    }
  }

  // ---- R1-6(a): the backbone pool never replaces the runtime pool ----------------------------------------------------

  @Test
  @Order(9)
  void theBackbonePoolLeavesTheRuntimePoolInPlace() throws Exception {
    // the REAL application: backbone + both contexts, relays off
    Map<String, String> props = contextProps();
    props.putAll(backboneProps());
    try (ConfigurableApplicationContext ctx = boot(props)) {
      javax.sql.DataSource runtime = ctx.getBean(javax.sql.DataSource.class);
      assertThat(runtime).as("the runtime DataSource is the auto-configured 'dataSource'").isSameAs(ctx.getBean("dataSource"));
      assertThat(currentDatabase(runtime))
          .as("the runtime pool targets the runtime database, not the backbone")
          .isEqualTo("kpss_platform_w6r");
      javax.sql.DataSource backbone = ctx.getBean("backboneDataSource", javax.sql.DataSource.class);
      assertThat(backbone).isNotSameAs(runtime);
      assertThat(currentDatabase(backbone)).as("the backbone pool targets the backbone database").isEqualTo(BACKBONE_DB);
    }
  }

  private static String currentDatabase(javax.sql.DataSource ds) throws Exception {
    try (Connection c = ds.getConnection(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT current_database()")) {
      rs.next();
      return rs.getString(1);
    }
  }

  // ---- helpers ------------------------------------------------------------------------------------------------------

  private static Seed requireSeed() {
    assertThat(seed).as("step 1 (seeding) ran first in this class").isNotNull();
    return seed;
  }

  private static void assertNoRelayWiring(ConfigurableApplicationContext ctx) {
    assertThat(ctx.getBeanNamesForType(PublicationRelayLifecycle.class)).isEmpty();
    assertThat(ctx.getBeanNamesForType(PublicationRelayConfiguration.class)).isEmpty();
    assertThat(ctx.containsBean("publicationRelayLifecycle")).isFalse();
    assertThat(ctx.containsBean("publicationRelayConfiguration")).isFalse();
  }

  private void assertEveryBackboneEnvelopeIsContractValid(Seed s) throws Exception {
    JsonNode keGoldenEvent = EnvelopeContract.schema(KE_GOLDEN).get("vectors").get(0).get("event");
    JsonNode qbGoldenEvent = EnvelopeContract.schema(QB_GOLDEN).get("vectors").get(0).get("event");
    Map<String, String> keHashes = pairs("SELECT id::text, content_hash FROM knowledge_engine.content_version");
    Map<String, String> qbHashes = pairs("SELECT id::text, content_hash FROM question_bank.question_version");
    assertThat(keHashes).hasSize((int) s.keVersions());
    assertThat(qbHashes).hasSize((int) s.qbVersions());
    Set<String> keSeen = new HashSet<>();
    Set<String> qbSeen = new HashSet<>();
    try (Connection c = backboneAdmin();
        Statement st = c.createStatement();
        ResultSet rs = st.executeQuery("SELECT event_id::text, event_type, canonical_envelope, envelope::text FROM platform_event_backbone")) {
      while (rs.next()) {
        String eventId = rs.getString(1);
        String type = rs.getString(2);
        JsonNode canonical = EnvelopeContract.parse(rs.getString(3));
        JsonNode wire = EnvelopeContract.parse(rs.getString(4));
        assertThat(wire.get("eventId").asText()).isEqualTo(eventId);
        assertThat(wire.get("type").asText()).isEqualTo(type);
        // canonical_envelope (the identity form, brief §7 R1-6(b)) carries the same content as the wire envelope; the
        // wire form's strict, un-normalized check is theStoredWireEnvelopeOfEveryRowValidatesStrictlyAgainstTheEventSchemas
        assertThat(EnvelopeContract.withoutNullOptionals(canonical)).as("canonical_envelope of %s", eventId).isEqualTo(wire);

        boolean ke = KE_EVENT_TYPE.equals(type);
        assertThat(ke || QB_EVENT_TYPE.equals(type)).as("exact event type, got %s", type).isTrue();
        String schema = ke ? KE_SCHEMA : QB_SCHEMA;
        assertThat(EnvelopeContract.violations(wire, schema)).as("%s envelope %s", type, eventId).isEmpty();
        Class<?> generatedType = ke ? KeContentVersionPublishedEvent.class : QuestionBankQuestionVersionPublishedEvent.class;
        EnvelopeContract.deserializeStrict(wire, generatedType);

        JsonNode golden = ke ? keGoldenEvent : qbGoldenEvent;
        assertThat(EnvelopeContract.keys(wire)).as("top-level keys = the golden's").isEqualTo(EnvelopeContract.keys(golden));
        assertThat(EnvelopeContract.keys(wire.get("payload"))).as("payload keys = the golden's").isEqualTo(EnvelopeContract.keys(golden.get("payload")));
        assertThat(wire.get("producer").asText()).isEqualTo(EnvelopeContract.schema(schema).get("x-contract").get("producer").asText());
        assertThat(wire.get("aggregateVersion").asLong()).isEqualTo(wire.get("payload").get("publishSequence").asLong());

        JsonNode payload = wire.get("payload");
        if (ke) {
          String id = payload.get("contentVersionId").asText();
          assertThat(keHashes).containsKey(id);
          assertThat(payload.get("contentHash").asText()).isEqualTo(keHashes.get(id));
          assertThat(wire.get("aggregateId").asText()).isEqualTo(payload.get("artifactId").asText());
          assertThat(keSeen.add(id)).as("one event per ContentVersion").isTrue();
        } else {
          String id = payload.get("questionVersionId").asText();
          assertThat(qbHashes).containsKey(id);
          assertThat(payload.get("contentHash").asText()).isEqualTo(qbHashes.get(id));
          assertThat(wire.get("aggregateId").asText()).isEqualTo(payload.get("questionId").asText());
          assertThat(qbSeen.add(id)).as("one event per QuestionVersion").isTrue();
        }
      }
    }
    assertThat(keSeen).isEqualTo(keHashes.keySet());
    assertThat(qbSeen).isEqualTo(qbHashes.keySet());
  }

  private static Map<String, Long> metricSums(java.util.Collection<MetricData> metrics, String name) {
    Map<String, Long> sums = new HashMap<>();
    for (MetricData metric : metrics) {
      if (!metric.getName().equals(name)) {
        continue;
      }
      for (LongPointData point : metric.getLongSumData().getPoints()) {
        Set<String> keys = new TreeSet<>();
        point.getAttributes().forEach((k, v) -> keys.add(k.getKey()));
        assertThat(keys).as("bounded labels only").containsExactly("outcome", "relay");
        String key =
            point.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("relay"))
                + "/"
                + point.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"));
        sums.merge(key, point.getValue(), Long::sum);
      }
    }
    return sums;
  }

  private static Map<String, String> contextProps() {
    Map<String, String> props = new LinkedHashMap<>();
    props.put("spring.datasource.url", DB.getJdbcUrl());
    props.put("spring.datasource.username", DB.getUsername());
    props.put("spring.datasource.password", DB.getPassword());
    props.put("kpss.platform.knowledgeengine.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.knowledgeengine.datasource.username", KE_ROLE);
    props.put("kpss.platform.knowledgeengine.datasource.password", KE_PW);
    props.put("kpss.platform.questionbank.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.questionbank.datasource.username", QB_ROLE);
    props.put("kpss.platform.questionbank.datasource.password", QB_PW);
    props.putAll(authProps());
    return props;
  }

  private static Map<String, String> enabledProps() {
    Map<String, String> props = contextProps();
    props.putAll(backboneProps());
    props.put("kpss.platform.publication.relay.enabled", "true");
    return props;
  }

  private static Map<String, String> backboneProps() {
    Map<String, String> props = new LinkedHashMap<>();
    props.put("kpss.platform.backbone.jdbc-url", backboneUrl());
    props.put("kpss.platform.backbone.username", DB.getUsername());
    props.put("kpss.platform.backbone.password", DB.getPassword());
    return props;
  }

  private static Map<String, String> authProps() {
    Map<String, String> props = new LinkedHashMap<>();
    props.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    props.put("kpss.platform.auth.issuer", "https://kpss-os.test/auth/v1");
    return props;
  }

  /** Boots the real application ({@link PlatformApplication} + {@link ItBeans} + any test-only extra sources). */
  private static ConfigurableApplicationContext boot(Map<String, String> props, Class<?>... extra) {
    List<String> args = new ArrayList<>();
    args.add("--server.port=0");
    props.forEach((k, v) -> args.add("--" + k + "=" + v));
    List<Class<?>> sources = new ArrayList<>(List.of(PlatformApplication.class, ItBeans.class));
    sources.addAll(List.of(extra));
    return new SpringApplicationBuilder(sources.toArray(Class<?>[]::new)).run(args.toArray(String[]::new));
  }

  private static List<Thread> relayThreads() {
    List<Thread> out = new ArrayList<>();
    for (Thread t : Thread.getAllStackTraces().keySet()) {
      if (t.isAlive() && t.getName().startsWith(THREAD_PREFIX)) {
        out.add(t);
      }
    }
    return out;
  }

  private static Connection admin() throws Exception {
    return DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
  }

  private static String backboneUrl() {
    return "jdbc:postgresql://" + DB.getHost() + ":" + DB.getMappedPort(PostgreSQLContainer.POSTGRESQL_PORT) + "/" + BACKBONE_DB;
  }

  /** Admin connection to the backbone database (refused while {@link #stopBackbone()} is in effect). */
  private static Connection backboneAdmin() throws Exception {
    return DriverManager.getConnection(backboneUrl(), DB.getUsername(), DB.getPassword());
  }

  /**
   * Backbone outage: the backbone database refuses every new connection (superusers included) and every open session on
   * it is terminated — the relays see exactly what a stopped backbone server gives them (failed connects, reset
   * in-flight publishes), while the address in the configuration stays the same for the restart.
   */
  private static void stopBackbone() throws Exception {
    try (Connection c = admin(); Statement s = c.createStatement()) {
      s.execute("ALTER DATABASE " + BACKBONE_DB + " ALLOW_CONNECTIONS false");
      s.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '" + BACKBONE_DB + "' AND pid <> pg_backend_pid()");
    }
  }

  /** Backbone restart: connections are accepted again. Idempotent. */
  private static void startBackbone() throws Exception {
    try (Connection c = admin(); Statement s = c.createStatement()) {
      s.execute("ALTER DATABASE " + BACKBONE_DB + " ALLOW_CONNECTIONS true");
    }
  }

  private static long count(String sql) throws Exception {
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      rs.next();
      return rs.getLong(1);
    }
  }

  private static long pending(String outbox) throws Exception {
    return count("SELECT count(*) FROM " + outbox + " WHERE processed_at IS NULL");
  }

  private static long failedPendingRows() throws Exception {
    return count("SELECT count(*) FROM knowledge_engine.platform_outbox WHERE attempt_count > 0 AND processed_at IS NULL")
        + count("SELECT count(*) FROM question_bank.platform_outbox WHERE attempt_count > 0 AND processed_at IS NULL");
  }

  private static List<String> eventTypes(String outbox) throws Exception {
    return strings("SELECT DISTINCT event_type FROM " + outbox + " ORDER BY 1");
  }

  private static List<String> strings(String sql) throws Exception {
    List<String> out = new ArrayList<>();
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      while (rs.next()) {
        out.add(rs.getString(1));
      }
    }
    return out;
  }

  private static Map<String, String> pairs(String sql) throws Exception {
    Map<String, String> out = new HashMap<>();
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      while (rs.next()) {
        out.put(rs.getString(1), rs.getString(2));
      }
    }
    return out;
  }

  private static long backboneCount(String eventType) throws Exception {
    try (Connection c = backboneAdmin(); Statement s = c.createStatement()) {
      try (ResultSet t = s.executeQuery("SELECT to_regclass('public.platform_event_backbone') IS NOT NULL")) {
        t.next();
        if (!t.getBoolean(1)) {
          return 0;
        }
      }
      String sql =
          eventType == null
              ? "SELECT count(*) FROM platform_event_backbone"
              : "SELECT count(*) FROM platform_event_backbone WHERE event_type = '" + eventType.replace("'", "''") + "'";
      try (ResultSet rs = s.executeQuery(sql)) {
        rs.next();
        return rs.getLong(1);
      }
    }
  }

  private static long backboneQuery(String sql) throws Exception {
    try (Connection c = backboneAdmin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      rs.next();
      return rs.getLong(1);
    }
  }

  private static List<String> backboneStrings(String sql) throws Exception {
    List<String> out = new ArrayList<>();
    try (Connection c = backboneAdmin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      while (rs.next()) {
        out.add(rs.getString(1));
      }
    }
    return out;
  }

  @FunctionalInterface
  private interface SqlLong {
    long get() throws Exception;
  }

  @FunctionalInterface
  private interface SqlCheck {
    boolean test() throws Exception;
  }

  private static long awaitLong(SqlLong value, java.util.function.LongPredicate done, Duration bound, String what) throws Exception {
    long deadline = System.nanoTime() + bound.toNanos();
    while (true) {
      long v = value.get();
      if (done.test(v)) {
        return v;
      }
      if (System.nanoTime() > deadline) {
        fail("timed out after " + bound + " waiting for " + what + " (last value " + v + ")");
      }
      Thread.sleep(2);
    }
  }

  private static void awaitTrue(SqlCheck check, Duration bound, String what) throws Exception {
    long deadline = System.nanoTime() + bound.toNanos();
    while (!check.test()) {
      if (System.nanoTime() > deadline) {
        fail("timed out after " + bound + " waiting for: " + what);
      }
      Thread.sleep(50);
    }
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }

  /**
   * Test-only source (deliberately NOT a {@code @Configuration}, so no component scan ever picks it up): removes the
   * Question Bank relay bean definition, so the enabled wiring must refuse to start.
   */
  static class DropQuestionBankRelay {
    @Bean
    static BeanDefinitionRegistryPostProcessor dropQuestionBankOutboxRelay() {
      return new BeanDefinitionRegistryPostProcessor() {
        @Override
        public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry registry) throws BeansException {
          assertThat(registry.containsBeanDefinition("questionBankOutboxRelay"))
              .as("the relay bean definition exists before it is dropped")
              .isTrue();
          registry.removeBeanDefinition("questionBankOutboxRelay");
        }

        @Override
        public void postProcessBeanFactory(ConfigurableListableBeanFactory beanFactory) throws BeansException {}
      };
    }
  }

  /**
   * The canonical event schemas as a check (WAVE6_EXECUTION_BRIEF §4 W6-S "schema validation in Java"): (1) Jackson
   * deserialization into the generated contract type with {@code FAIL_ON_UNKNOWN_PROPERTIES}; (2) a structural walk of
   * the Draft 2020-12 source read from {@code contracts/schema/**} by repo-relative path ({@code $ref} across files,
   * {@code allOf}, {@code required}, {@code properties}, {@code additionalProperties: false}, {@code type}, {@code const},
   * {@code enum}, {@code pattern}, length / item / minimum bounds, {@code uniqueItems}, {@code format: date-time /
   * uuid}). An unknown assertion keyword fails the check instead of being ignored. No new library, no Node call.
   */
  static final class EnvelopeContract {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ObjectMapper STRICT =
        new ObjectMapper()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .registerModule(wireEnums());
    private static final String ID_PREFIX = "https://contracts.kpss-os.dev/schema/";
    private static final Set<String> ANNOTATIONS =
        Set.of("$schema", "$id", "$defs", "$comment", "title", "description", "tsType", "examples", "default", "deprecated");
    static final Set<String> OPTIONAL_NON_NULLABLE = Set.of("aggregateVersion", "traceparent", "tracestate");
    private static final Map<String, JsonNode> CACHE = new HashMap<>();
    private static Path root;

    private EnvelopeContract() {}

    static synchronized JsonNode schema(String relative) {
      return CACHE.computeIfAbsent(
          relative,
          r -> {
            try {
              return MAPPER.readTree(Files.readString(repoRoot().resolve(r)));
            } catch (IOException e) {
              throw new UncheckedIOException(e);
            }
          });
    }

    static JsonNode parse(String json) {
      try {
        return MAPPER.readTree(json);
      } catch (IOException e) {
        throw new UncheckedIOException(e);
      }
    }

    static Set<String> keys(JsonNode node) {
      Set<String> out = new TreeSet<>();
      node.fieldNames().forEachRemaining(out::add);
      return out;
    }

    /** The envelope with unset OPTIONAL non-nullable keys removed (the canonical form spells them as JSON null). */
    static JsonNode withoutNullOptionals(JsonNode envelope) {
      ObjectNode copy = envelope.deepCopy();
      for (String key : OPTIONAL_NON_NULLABLE) {
        if (copy.has(key) && copy.get(key).isNull()) {
          copy.remove(key);
        }
      }
      return copy;
    }

    static <T> T deserializeStrict(JsonNode envelope, Class<T> type) {
      try {
        return STRICT.treeToValue(envelope, type);
      } catch (IOException e) {
        throw new AssertionError("envelope does not deserialize into " + type.getSimpleName() + ": " + e.getMessage(), e);
      }
    }

    /** Every schema violation of {@code instance} against the root of {@code schemaFile} (empty = valid). */
    static List<String> violations(JsonNode instance, String schemaFile) {
      List<String> out = new ArrayList<>();
      validate(instance, schema(schemaFile), schemaFile, "$", out);
      return out;
    }

    private static Path repoRoot() {
      if (root == null) {
        Path dir = Path.of("").toAbsolutePath();
        while (dir != null && !Files.isRegularFile(dir.resolve("contracts/schema/shared/event-envelope.v1.json"))) {
          dir = dir.getParent();
        }
        assertThat(dir).as("located the repo root").isNotNull();
        root = dir;
      }
      return root;
    }

    private static void validate(JsonNode value, JsonNode schema, String file, String path, List<String> out) {
      if (schema.isBoolean()) {
        if (!schema.asBoolean()) {
          out.add(path + ": schema false");
        }
        return;
      }
      for (Iterator<String> it = schema.fieldNames(); it.hasNext(); ) {
        String keyword = it.next();
        JsonNode arg = schema.get(keyword);
        if (ANNOTATIONS.contains(keyword) || keyword.startsWith("x-")) {
          continue;
        }
        switch (keyword) {
          case "$ref" -> {
            String[] target = resolve(file, arg.asText());
            validate(value, pointer(schema(target[0]), target[1]), target[0], path, out);
          }
          case "allOf" -> arg.forEach(sub -> validate(value, sub, file, path, out));
          case "anyOf", "oneOf" -> {
            int matched = 0;
            for (JsonNode sub : arg) {
              List<String> local = new ArrayList<>();
              validate(value, sub, file, path, local);
              if (local.isEmpty()) {
                matched++;
              }
            }
            if (keyword.equals("anyOf") ? matched == 0 : matched != 1) {
              out.add(path + ": " + keyword + " matched " + matched);
            }
          }
          case "not" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            if (local.isEmpty()) {
              out.add(path + ": not");
            }
          }
          case "if" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            JsonNode branch = local.isEmpty() ? schema.get("then") : schema.get("else");
            if (branch != null) {
              validate(value, branch, file, path, out);
            }
          }
          case "then", "else" -> {}
          case "type" -> {
            boolean ok = false;
            for (JsonNode t : arg.isArray() ? arg : MAPPER.createArrayNode().add(arg)) {
              ok |= hasType(value, t.asText());
            }
            if (!ok) {
              out.add(path + ": type " + arg + " but was " + value.getNodeType());
            }
          }
          case "const" -> {
            if (!equalJson(value, arg)) {
              out.add(path + ": const " + arg);
            }
          }
          case "enum" -> {
            boolean ok = false;
            for (JsonNode option : arg) {
              ok |= equalJson(value, option);
            }
            if (!ok) {
              out.add(path + ": not in enum " + arg);
            }
          }
          case "pattern" -> {
            if (value.isTextual() && !Pattern.compile(arg.asText()).matcher(value.asText()).find()) {
              out.add(path + ": pattern " + arg.asText());
            }
          }
          case "format" -> {
            if (value.isTextual()) {
              checkFormat(arg.asText(), value.asText(), path, out);
            }
          }
          case "minLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) < arg.asInt()) {
              out.add(path + ": minLength " + arg);
            }
          }
          case "maxLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) > arg.asInt()) {
              out.add(path + ": maxLength " + arg);
            }
          }
          case "minimum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) < 0) {
              out.add(path + ": minimum " + arg);
            }
          }
          case "maximum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) > 0) {
              out.add(path + ": maximum " + arg);
            }
          }
          case "required" -> {
            if (value.isObject()) {
              arg.forEach(r -> {
                if (!value.has(r.asText())) {
                  out.add(path + ": missing required " + r.asText());
                }
              });
            }
          }
          case "properties" -> {
            if (value.isObject()) {
              arg.fieldNames().forEachRemaining(name -> {
                if (value.has(name)) {
                  validate(value.get(name), arg.get(name), file, path + "." + name, out);
                }
              });
            }
          }
          case "additionalProperties" -> {
            if (value.isObject()) {
              JsonNode declared = schema.get("properties");
              value.fieldNames().forEachRemaining(name -> {
                if (declared == null || !declared.has(name)) {
                  validate(value.get(name), arg, file, path + "." + name, out);
                }
              });
            }
          }
          case "items" -> {
            if (value.isArray()) {
              for (int i = 0; i < value.size(); i++) {
                validate(value.get(i), arg, file, path + "[" + i + "]", out);
              }
            }
          }
          case "minItems" -> {
            if (value.isArray() && value.size() < arg.asInt()) {
              out.add(path + ": minItems " + arg);
            }
          }
          case "maxItems" -> {
            if (value.isArray() && value.size() > arg.asInt()) {
              out.add(path + ": maxItems " + arg);
            }
          }
          case "uniqueItems" -> {
            if (value.isArray() && arg.asBoolean()) {
              Set<JsonNode> seen = new HashSet<>();
              value.forEach(item -> {
                if (!seen.add(item)) {
                  out.add(path + ": duplicate item " + item);
                }
              });
            }
          }
          default -> throw new AssertionError("unsupported JSON Schema keyword '" + keyword + "' in " + file + " at " + path);
        }
      }
    }

    private static void checkFormat(String format, String text, String path, List<String> out) {
      switch (format) {
        case "date-time" -> {
          try {
            OffsetDateTime.parse(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a date-time");
          }
        }
        case "uuid" -> {
          try {
            UUID.fromString(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a uuid");
          }
        }
        default -> {} // other formats are annotations in Draft 2020-12
      }
    }

    private static boolean hasType(JsonNode value, String type) {
      return switch (type) {
        case "string" -> value.isTextual();
        case "integer" -> value.isIntegralNumber() || (value.isNumber() && value.decimalValue().stripTrailingZeros().scale() <= 0);
        case "number" -> value.isNumber();
        case "boolean" -> value.isBoolean();
        case "null" -> value.isNull();
        case "object" -> value.isObject();
        case "array" -> value.isArray();
        default -> throw new AssertionError("unknown JSON Schema type " + type);
      };
    }

    private static boolean equalJson(JsonNode a, JsonNode b) {
      if (a.isNumber() && b.isNumber()) {
        return a.decimalValue().compareTo(b.decimalValue()) == 0;
      }
      return a.equals(b);
    }

    /** {@code [file, jsonPointer]} of a {@code $ref}. */
    private static String[] resolve(String currentFile, String ref) {
      int hash = ref.indexOf('#');
      String base = hash < 0 ? ref : ref.substring(0, hash);
      String fragment = hash < 0 ? "" : ref.substring(hash + 1);
      String file;
      if (base.isEmpty()) {
        file = currentFile;
      } else if (base.startsWith(ID_PREFIX)) {
        file = "contracts/schema/" + base.substring(ID_PREFIX.length());
      } else {
        throw new AssertionError("unsupported $ref base " + base + " in " + currentFile);
      }
      return new String[] {file, fragment};
    }

    private static JsonNode pointer(JsonNode doc, String fragment) {
      JsonNode node = fragment.isEmpty() ? doc : doc.at(fragment);
      if (node == null || node.isMissingNode()) {
        throw new AssertionError("unresolvable $ref fragment " + fragment);
      }
      return node;
    }

    /** Generated contract enums carry their wire value and a static {@code fromWire(String)}; Jackson uses it. */
    private static SimpleModule wireEnums() {
      SimpleModule module = new SimpleModule("w6r-wire-enums");
      module.setDeserializerModifier(
          new BeanDeserializerModifier() {
            @Override
            public JsonDeserializer<?> modifyEnumDeserializer(
                DeserializationConfig config, JavaType type, BeanDescription beanDesc, JsonDeserializer<?> deserializer) {
              Class<?> raw = type.getRawClass();
              try {
                Method fromWire = raw.getMethod("fromWire", String.class);
                if (!Modifier.isStatic(fromWire.getModifiers())) {
                  return deserializer;
                }
                return new JsonDeserializer<Object>() {
                  @Override
                  public Object deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
                    String wire = p.getValueAsString();
                    try {
                      return fromWire.invoke(null, wire);
                    } catch (ReflectiveOperationException e) {
                      throw new IOException("unknown " + raw.getSimpleName() + " wire value " + wire, e);
                    }
                  }
                };
              } catch (NoSuchMethodException notWireEnum) {
                return deserializer;
              }
            }
          });
      return module;
    }
  }
}
