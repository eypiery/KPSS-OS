package dev.kpssos.platform.app.assessment.backfill;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import java.net.URI;
import java.net.http.HttpClient;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W9-H reads W9-C's committed 3-page keyset golden UNCHANGED through the strict client: every page parses, the cursor
 * chain is a valid keyset sequence (no skip, no duplicate, ending in {@code nextAfterUserId: null}), and the golden
 * carries the cases the backfill must handle (≥ 4 users, an {@code exams: []} user, a user with topics). Fails while the
 * golden is absent (never skips).
 */
class HistoricalBaselinePagesGoldenTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void the_w9c_pages_golden_is_a_valid_keyset_sequence_for_the_strict_client() {
    List<JsonNode> bodies = W9hGoldenPages.pages(JSON);
    int limit = W9hGoldenPages.limit(bodies);
    HttpHistoricalBaselineClient client =
        new HttpHistoricalBaselineClient(URI.create("http://127.0.0.1:1"), "platform-assessment", "synthetic-w9h-credential", limit, HttpClient.newHttpClient(), JSON);

    assertThat(bodies).hasSizeGreaterThanOrEqualTo(3);
    UUID cursor = null;
    int users = 0;
    boolean emptyUser = false;
    boolean topicUser = false;
    for (int i = 0; i < bodies.size(); i++) {
      HistoricalBaselinePage page = client.parse(bodies.get(i).toString(), cursor, limit);
      users += page.users().size();
      for (HistoricalBaselinePage.User u : page.users()) {
        emptyUser |= u.exams().isEmpty();
        topicUser |= u.exams().stream().anyMatch(e -> !e.topics().isEmpty());
      }
      cursor = page.nextAfterUserId();
      if (i < bodies.size() - 1) assertThat(cursor).as("page %d carries a cursor", i).isNotNull();
    }
    assertThat(cursor).as("the sequence ends with nextAfterUserId: null").isNull();
    assertThat(users).isGreaterThanOrEqualTo(4);
    assertThat(emptyUser).as("an exams: [] user").isTrue();
    assertThat(topicUser).as("a user with topics").isTrue();
  }
}
