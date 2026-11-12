package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.nio.file.Files;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Wave 2 gap 3 (WAVE2_CLOSURE.md, §M12.2 "new registrations trigger {@code account.registered} → Account Lifecycle
 * creates {@code active}") — the CROSS-RUNTIME proof, on one real PostgreSQL 17 container:
 *
 * <pre>
 *   NODE (child process, src/test/__tests__/cross-runtime/w2-registration-producer-driver.ts):
 *     auth.users INSERT → the REAL Core trigger handle_new_user() (every committed Core migration, 0053 included)
 *       → ONE Core domain_outbox row → the REAL relay src/lib/account-lifecycle/registration-relay.ts
 *       → platform_event_backbone (the backbone database the Spring foundation provisions)
 *   JAVA (this test):
 *     the REAL {@link RegistrationBackboneReader} (narrow read-only role) → the REAL {@link RegistrationShadowConsumer}
 *       + {@link RegistrationEventValidator} → account_lifecycle (the REAL committed migrations) → one {@code active}
 * </pre>
 *
 * Neither half is simulated: no envelope is built in Java for the Node path, no Java fixture stands in for the Node
 * producer. The language-neutral golden vector is read from Java as well, and the PRODUCTION Node envelope builder must
 * reproduce it byte for byte (canonical form). The Supabase Auth hook that inserts {@code auth.users} in production stays
 * EXTERNAL; here a plain {@code INSERT INTO auth.users} fires the same Core trigger. Synthetic identifiers only.
 */
class CrossRuntimeRegistrationRelayIT {

  private static final String DRIVER = "src/test/__tests__/cross-runtime/w2-registration-producer-driver.ts";
  private static final Duration STEP_TIMEOUT = Duration.ofMinutes(3);
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private RegistrationShadowConsumer consumer;
  private PostgresAccountRegistrationShadowStore store;
  private JdbcClient admin;
  private String coreDb;
  private ObjectNode driverInput;

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    store = new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource());
    consumer =
        new RegistrationShadowConsumer(harness.reader(), new RegistrationEventValidator(new ObjectMapper()), store, TELEMETRY);
    admin = JdbcClient.create(account.ownerConnection());

    coreDb = "xrt_core_" + Long.toHexString(System.nanoTime());
    String coreJdbc = PostgresSupport.createDatabase(coreDb);
    driverInput = JSON.createObjectNode();
    driverInput.put("coreUrl", CrossRuntimeNode.postgresUrl(coreJdbc, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
    driverInput.put(
        "backboneUrl",
        CrossRuntimeNode.postgresUrl(harness.backboneJdbcUrl(), PostgresSupport.adminUser(), PostgresSupport.adminPassword()));

    JsonNode provisioned = node("provision", driverInput);
    assertThat(provisioned.get("migrations").asInt()).as("every committed Core migration applied").isGreaterThanOrEqualTo(54);
    assertThat(provisioned.get("authTrigger").asInt()).as("the Core auth.users trigger exists").isEqualTo(1);
  }

  @AfterEach
  void tearDown() {
    if (harness != null) {
      harness.close();
    }
    if (account != null) {
      account.close();
    }
    if (coreDb != null) {
      PostgresSupport.dropDatabaseIfExists(coreDb);
    }
  }

  // ---- helpers ------------------------------------------------------------

  private static JsonNode node(String step, ObjectNode input) {
    return CrossRuntimeNode.runOnce(DRIVER, step, input.toString(), STEP_TIMEOUT);
  }

  private JsonNode register(List<UUID> users) {
    ObjectNode input = driverInput.deepCopy();
    users.forEach(u -> input.withArray("users").add(u.toString()));
    return node("register", input);
  }

  private JsonNode relay(String... resetProcessed) {
    ObjectNode input = driverInput.deepCopy();
    for (String id : resetProcessed) {
      input.withArray("resetProcessed").add(id);
    }
    return node("relay", input);
  }

  private static UUID user(int n) {
    return UUID.fromString(String.format("00000000-0000-4000-8000-0000000d%04x", n));
  }

  private String standingOf(UUID user) {
    return admin
        .sql("SELECT standing FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(String.class)
        .optional()
        .orElse(null);
  }

  private long count(String sql, Object... params) {
    return admin.sql(sql).params(params).query(Long.class).single();
  }

  private long bootstrapTransitionsFor(UUID user) {
    return count(
        "SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition"
            + " WHERE user_id = ?::uuid AND previous_standing IS NULL AND new_standing = 'active' AND status_version = 0",
        user.toString());
  }

  private List<JsonNode> backboneEnvelopes() {
    List<String> raw =
        JdbcClient.create(harness.backboneAdminDataSource())
            .sql("SELECT envelope::text FROM platform_event_backbone WHERE event_type = 'account.registered' ORDER BY append_xid, event_id")
            .query(String.class)
            .list();
    List<JsonNode> out = new ArrayList<>();
    for (String r : raw) {
      try {
        out.add(JSON.readTree(r));
      } catch (Exception e) {
        throw new IllegalStateException(e);
      }
    }
    return out;
  }

  /** Canonical JSON (object keys sorted recursively, no whitespace) — the relay's idempotency form. */
  private static String canonical(JsonNode node) {
    if (node.isObject()) {
      Map<String, String> sorted = new TreeMap<>();
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        sorted.put(e.getKey(), canonical(e.getValue()));
      }
      StringBuilder sb = new StringBuilder("{");
      sorted.forEach((k, v) -> sb.append(sb.length() > 1 ? "," : "").append(JSON.valueToTree(k).toString()).append(':').append(v));
      return sb.append('}').toString();
    }
    if (node.isArray()) {
      List<String> parts = new ArrayList<>();
      node.forEach(n -> parts.add(canonical(n)));
      return "[" + String.join(",", parts) + "]";
    }
    return node.toString();
  }

  // ---- the proof ------------------------------------------------------------

  @Test
  void nodeProducedRegistrationsAreRelayedToTheBackboneAndConsumedByTheRealSpringConsumer() {
    List<UUID> users = List.of(user(1), user(2), user(3));

    JsonNode registered = register(users);
    assertThat(registered.get("outbox")).as("one Core outbox fact per sign-up, written by the Core trigger").hasSize(3);
    List<String> outboxIds = new ArrayList<>();
    registered.get("outbox").forEach(r -> outboxIds.add(r.get("id").asText()));

    JsonNode relayed = relay();
    assertThat(relayed.get("claimed").asInt()).isEqualTo(3);
    assertThat(relayed.get("published").asInt()).isEqualTo(3);
    assertThat(relayed.get("failed").asInt()).isZero();
    assertThat(relayed.get("unprocessedAfter").asInt()).as("every outbox row marked processed").isZero();
    assertThat(harness.backboneCount()).isEqualTo(3);

    // the wire envelopes are the Node producer's: event id = Core outbox row id, producer kpss-core, optional keys omitted
    List<JsonNode> envelopes = backboneEnvelopes();
    assertThat(envelopes).extracting(e -> e.get("eventId").asText()).containsExactlyInAnyOrderElementsOf(outboxIds);
    for (JsonNode e : envelopes) {
      assertThat(e.get("producer").asText()).isEqualTo("kpss-core");
      assertThat(e.get("type").asText()).isEqualTo("account.registered");
      assertThat(e.has("aggregateVersion")).isFalse();
      assertThat(e.has("traceparent")).isFalse();
      assertThat(e.get("causationId").isNull()).isTrue();
    }

    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 10);

    assertThat(drained.rejected()).as("the Spring validator accepts every Node-written envelope").isZero();
    assertThat(drained.failed()).isZero();
    assertThat(drained.bootstrapCreated()).isEqualTo(3);
    assertThat(drained.backlogRemaining()).isZero();
    for (UUID u : users) {
      assertThat(standingOf(u)).as(u.toString()).isEqualTo("active");
      assertThat(bootstrapTransitionsFor(u)).as("exactly one audited null -> active @ 0 for " + u).isEqualTo(1);
    }
    assertThat(count("SELECT count(*)::bigint FROM account_lifecycle.account_standing")).isEqualTo(3);
    assertThat(store.receiptCount(ShadowConsumerName.REGISTRATION_SHADOW)).isEqualTo(3);
    for (String eventId : outboxIds) {
      assertThat(store.hasReceipt(ShadowConsumerName.REGISTRATION_SHADOW, UUID.fromString(eventId)))
          .as("the consumer receipt is keyed by the Node outbox row id " + eventId)
          .isTrue();
    }
  }

  @Test
  void anAtLeastOnceRedeliveryFromTheNodeRelayIsDedupedOnTheBackboneAndChangesNothingInSpring() {
    List<UUID> users = List.of(user(11), user(12));
    JsonNode registered = register(users);
    relay();
    consumer.drainToQuiescence(10, 10);
    assertThat(count("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition")).isEqualTo(2);

    // the relay "crashed" after publishing row 1 but before marking it: the next pass re-publishes the SAME envelope
    String first = registered.get("outbox").get(0).get("id").asText();
    JsonNode again = relay(first);
    assertThat(again.get("claimed").asInt()).isEqualTo(1);
    assertThat(again.get("published").asInt()).isZero();
    assertThat(again.get("alreadyPresent").asInt()).as("byte-identical envelope: deduped, never a conflict").isEqualTo(1);
    assertThat(again.get("failed").asInt()).isZero();
    assertThat(harness.backboneCount()).isEqualTo(2);

    // a second relay pass with nothing pending claims nothing
    assertThat(relay().get("claimed").asInt()).isZero();

    // the consumer sees nothing new; a full redelivery from the start of the stream is a pure duplicate
    assertThat(consumer.drainOnce(10).examined()).isZero();
    consumer.resetCursor();
    RegistrationShadowConsumer.DrainSummary replay = consumer.drainToQuiescence(10, 10);
    assertThat(replay.duplicates()).isEqualTo(2);
    assertThat(replay.bootstrapCreated()).isZero();
    assertThat(count("SELECT count(*)::bigint FROM account_lifecycle.account_standing")).isEqualTo(2);
    assertThat(count("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition")).isEqualTo(2);
    assertThat(store.receiptCount(ShadowConsumerName.REGISTRATION_SHADOW)).isEqualTo(2);
  }

  @Test
  void aNodeRegistrationForAnAlreadyInitializedAccountIsANoOpInSpring() {
    UUID existing = user(21);
    // the account was already initialized (backfill / lazy path) before its registration fact arrives
    admin
        .sql("INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 0)")
        .param(existing.toString())
        .update();

    register(List.of(existing));
    relay();
    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 10);

    assertThat(drained.bootstrapExisting()).isEqualTo(1);
    assertThat(drained.bootstrapCreated()).isZero();
    assertThat(standingOf(existing)).isEqualTo("active");
    assertThat(count("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid", existing.toString()))
        .as("no second audit fact")
        .isZero();
  }

  @Test
  void theGoldenVectorIsTheProductionNodeEnvelopeAndTheSpringConsumerAcceptsIt() throws Exception {
    JsonNode golden =
        JSON.readTree(Files.readString(CrossRuntimeNode.repoRoot().resolve("contracts/conformance/account.registered.v1.golden.json")));
    JsonNode vector = golden.get("vectors").get(0);
    JsonNode goldenEnvelope = vector.get("envelope");

    // the PRODUCTION Node builder, fed the golden's persisted outbox row, yields the golden envelope byte for byte
    String produced = CrossRuntimeNode.runOnce(DRIVER, "golden", "{}", STEP_TIMEOUT).get("canonicalEnvelope").asText();
    assertThat(produced).isEqualTo(canonical(goldenEnvelope));

    // and that exact wire envelope, put on the real backbone, is consumed by the real Spring consumer
    harness.injectRawBackboneMessage(goldenEnvelope.get("eventId").asText(), "account.registered", goldenEnvelope.toString());
    RegistrationShadowConsumer.DrainSummary drained = consumer.drainToQuiescence(10, 10);
    UUID goldenUser = UUID.fromString(vector.get("outboxRow").get("aggregateId").asText());
    assertThat(drained.rejected()).isZero();
    assertThat(drained.bootstrapCreated()).isEqualTo(1);
    assertThat(standingOf(goldenUser)).isEqualTo("active");
    assertThat(bootstrapTransitionsFor(goldenUser)).isEqualTo(1);
  }
}
