package dev.kpssos.platform.app.assessment.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * W9-H strict reader of {@code assessment.get-historical-results-baseline} v1 (T7 encodings, T8 keyset rules, T9 caller)
 * over synthetic bodies; the committed W9-C pages golden is read by {@link HistoricalBaselinePagesGoldenTest}.
 */
class HttpHistoricalBaselineClientTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String U1 = "9a000000-0000-4000-8000-000000000001";
  private static final String U2 = "9a000000-0000-4000-8000-000000000002";
  private static final String CREDENTIAL = "synthetic-w9h-credential";

  private static HttpHistoricalBaselineClient client(String baseUrl, int pageSize) {
    return new HttpHistoricalBaselineClient(URI.create(baseUrl), "platform-assessment", CREDENTIAL, pageSize, HttpClient.newHttpClient(), JSON);
  }

  private static HttpHistoricalBaselineClient client() {
    return client("http://127.0.0.1:1", 2);
  }

  private static ObjectNode exam(String userId) {
    ObjectNode e = JSON.createObjectNode();
    e.put("id", "9e000000-0001-4000-8000-000000000001");
    e.put("userId", userId);
    e.put("date", "2026-07-05");
    e.put("name", "Genel Deneme 3");
    e.putNull("publisher");
    e.put("type", "genel_deneme");
    e.put("durationMin", 130);
    e.put("totalQuestions", 120);
    e.put("note", "");
    e.put("createdAt", "2026-07-05T09:30:00.250125Z");
    e.put("updatedAt", "2026-07-06T07:45:00.125000Z");
    ArrayNode subjects = e.putArray("subjects");
    ObjectNode s = subjects.addObject();
    s.put("subjectId", "9b000000-0000-4000-8000-000000000001");
    s.put("correct", 20);
    s.put("wrong", 6);
    s.put("blank", 4);
    s.put("net", 18.5);
    ArrayNode topics = e.putArray("topics");
    ObjectNode t = topics.addObject();
    t.put("topicId", "9c000000-0000-4000-8000-000000000001");
    t.put("correctCount", 8);
    t.put("wrongCount", 1);
    t.put("blankCount", 1);
    return e;
  }

  private static ObjectNode page(String next, ObjectNode... users) {
    ObjectNode p = JSON.createObjectNode();
    ArrayNode arr = p.putArray("users");
    for (ObjectNode u : users) arr.add(u);
    if (next == null) p.putNull("nextAfterUserId");
    else p.put("nextAfterUserId", next);
    return p;
  }

  private static ObjectNode user(String userId, long watermark, ObjectNode... exams) {
    ObjectNode u = JSON.createObjectNode();
    u.put("userId", userId);
    u.put("watermark", watermark);
    ArrayNode arr = u.putArray("exams");
    for (ObjectNode e : exams) arr.add(e);
    return u;
  }

  private static ObjectNode validPage() {
    return page(U2, user(U1, 7, exam(U1)), user(U2, 4));
  }

  private static void violates(ObjectNode body, int limit, UUID after, String messagePart) {
    assertThatThrownBy(() -> client().parse(body.toString(), after, limit))
        .isInstanceOf(HistoricalBaselineContractException.class)
        .hasMessageContaining(messagePart);
  }

  private static ObjectNode mutateExam(Consumer<ObjectNode> change) {
    ObjectNode body = validPage();
    change.accept((ObjectNode) body.get("users").get(0).get("exams").get(0));
    return body;
  }

  @Test
  void parses_a_valid_page_with_t7_values_kept_verbatim() {
    HistoricalBaselinePage page = client().parse(validPage().toString(), null, 2);
    assertThat(page.nextAfterUserId()).isEqualTo(UUID.fromString(U2));
    assertThat(page.users()).hasSize(2);
    HistoricalBaselinePage.User first = page.users().get(0);
    assertThat(first.watermark()).isEqualTo(7);
    HistoricalExamRecord e = first.exams().get(0);
    assertThat(e.userId()).isEqualTo(UUID.fromString(U1));
    assertThat(e.publisher()).isNull();
    assertThat(e.note()).isEmpty();
    assertThat(e.createdAt()).isEqualTo(Instant.parse("2026-07-05T09:30:00.250125Z"));
    assertThat(e.subjects().get(0).net().toPlainString()).isEqualTo("18.50");
    assertThat(e.topics().get(0).correctCount()).isEqualTo(8);
    assertThat(page.users().get(1).exams()).isEmpty();
  }

  @Test
  void an_exam_without_the_optional_user_echo_is_accepted_and_owned_by_its_user() {
    ObjectNode body = mutateExam(e -> e.remove("userId"));
    HistoricalBaselinePage page = client().parse(body.toString(), null, 2);
    assertThat(page.users().get(0).exams().get(0).userId()).isEqualTo(UUID.fromString(U1));
  }

  @Test
  void closed_objects_refuse_extra_and_missing_keys() {
    violates(mutateExam(e -> e.put("preparationId", U1)), 2, null, "outside the contract");
    violates(mutateExam(e -> e.remove("note")), 2, null, "misses a required property");
    ObjectNode extraUserKey = validPage();
    ((ObjectNode) extraUserKey.get("users").get(0)).put("email", "x");
    violates(extraUserKey, 2, null, "outside the contract");
    ObjectNode extraPageKey = validPage();
    extraPageKey.put("total", 2);
    violates(extraPageKey, 2, null, "outside the contract");
    violates(mutateExam(e -> ((ObjectNode) e.get("subjects").get(0)).put("score", 1)), 2, null, "outside the contract");
    violates(mutateExam(e -> ((ObjectNode) e.get("topics").get(0)).remove("blankCount")), 2, null, "misses a required property");
  }

  @Test
  void t7_encodings_are_enforced() {
    violates(mutateExam(e -> e.put("createdAt", "2026-07-05T09:30:00.250Z")), 2, null, "six fraction digits");
    violates(mutateExam(e -> e.put("updatedAt", "2026-07-05T09:30:00.250125+00:00")), 2, null, "six fraction digits");
    violates(mutateExam(e -> e.put("date", "2026-7-5")), 2, null, "YYYY-MM-DD");
    violates(mutateExam(e -> e.put("date", "2026-02-30")), 2, null, "calendar date");
    violates(mutateExam(e -> e.put("id", "9E000000-0001-4000-8000-000000000001")), 2, null, "lowercase canonical UUID");
    violates(mutateExam(e -> ((ObjectNode) e.get("subjects").get(0)).put("net", 7.125)), 2, null, "two decimals");
    violates(mutateExam(e -> ((ObjectNode) e.get("subjects").get(0)).put("net", "7.50")), 2, null, "net must be a number");
    violates(mutateExam(e -> ((ObjectNode) e.get("subjects").get(0)).put("net", 1000)), 2, null, "T7 / nullability");
    violates(mutateExam(e -> e.put("totalQuestions", 0)), 2, null, "T7 / nullability");
    violates(mutateExam(e -> e.put("durationMin", 40000)), 2, null, "SMALLINT");
    violates(mutateExam(e -> e.put("correct", 1.5)), 2, null, "outside the contract");
    violates(mutateExam(e -> ((ObjectNode) e.get("subjects").get(0)).put("correct", 1.5)), 2, null, "must be an integer");
    violates(mutateExam(e -> e.put("name", 7)), 2, null, "must be a string");
    violates(mutateExam(e -> e.putNull("name")), 2, null, "must be a string");
    violates(mutateExam(e -> e.put("userId", U2)), 2, null, "another user");
    violates(mutateExam(e -> ((ArrayNode) e.get("subjects")).add(e.get("subjects").get(0).deepCopy())), 2, null, "T7 / nullability");
  }

  @Test
  void watermarks_and_keyset_rules_are_enforced() {
    ObjectNode negative = validPage();
    ((ObjectNode) negative.get("users").get(0)).put("watermark", -1);
    violates(negative, 2, null, "non-negative integer");
    ObjectNode textual = validPage();
    ((ObjectNode) textual.get("users").get(0)).put("watermark", "7");
    violates(textual, 2, null, "non-negative integer");
    violates(validPage(), 1, null, "more users than the limit");
    violates(page(null, user(U2, 1), user(U1, 1)), 2, null, "strictly ascending");
    violates(page(null, user(U1, 1)), 2, UUID.fromString(U1), "after the cursor");
    violates(page(U1, user(U1, 1)), 2, null, "last user of a full page");
    violates(page(U1, user(U1, 1), user(U2, 1)), 2, null, "last user of a full page");
    assertThat(client().parse(page(null).toString(), UUID.fromString(U2), 2).users()).isEmpty();
    assertThatThrownBy(() -> client().parse("not json", null, 2)).isInstanceOf(HistoricalBaselineContractException.class);
  }

  @Test
  void sends_the_caller_pair_and_keyset_query_and_maps_non_200_to_unavailable() throws Exception {
    AtomicReference<String> seenQuery = new AtomicReference<>();
    AtomicReference<String> seenCaller = new AtomicReference<>();
    AtomicReference<String> seenCredential = new AtomicReference<>();
    HttpServer stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    stub.createContext(
        "/prefix" + HttpHistoricalBaselineClient.PATH,
        exchange -> {
          seenQuery.set(exchange.getRequestURI().getRawQuery());
          seenCaller.set(exchange.getRequestHeaders().getFirst("x-service-caller"));
          seenCredential.set(exchange.getRequestHeaders().getFirst("x-service-auth"));
          boolean fail = exchange.getRequestURI().getRawQuery().contains("limit=1");
          byte[] body = (fail ? "{\"error\":\"x\"}" : page(null, user(U2, 3)).toString()).getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(fail ? 403 : 200, body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    stub.start();
    try {
      String base = "http://127.0.0.1:" + stub.getAddress().getPort() + "/prefix/";
      HistoricalBaselinePage page = client(base, 2).fetchPage(UUID.fromString(U1), 2);
      assertThat(page.users()).hasSize(1);
      assertThat(seenQuery.get()).isEqualTo("limit=2&afterUserId=" + U1);
      assertThat(seenCaller.get()).isEqualTo("platform-assessment");
      assertThat(seenCredential.get()).isEqualTo(CREDENTIAL);
      assertThatThrownBy(() -> client(base, 2).fetchPage(null, 1))
          .isInstanceOf(HistoricalBaselineUnavailableException.class)
          .hasMessageContaining("HTTP 403")
          .hasMessageNotContaining(CREDENTIAL);
    } finally {
      stub.stop(0);
    }
    assertThatThrownBy(() -> client("http://127.0.0.1:1", 2).fetchPage(null, 2)).isInstanceOf(HistoricalBaselineUnavailableException.class);
  }

  @Test
  void construction_fails_closed_and_never_prints_the_credential() {
    HttpClient http = HttpClient.newHttpClient();
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("http://h"), "platform-assessment", " ", 20, http, JSON))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("credential is required");
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("ftp://h"), "platform-assessment", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("http://u:p@h"), "platform-assessment", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("http://h?x=1"), "platform-assessment", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("http://h"), "Platform Assessment", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpHistoricalBaselineClient(URI.create("http://h"), "platform-assessment", "c", 21, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> client().fetchPage(null, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThat(client().toString()).doesNotContain(CREDENTIAL).contains("<redacted>");
  }
}
