package dev.kpssos.platform.assessment.persistence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptStores.PinnedQuestionCatalog;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-E — reads Assessment-owned pinned copies ({@code assessment.pinned_question}) through the runtime pool ({@code
 * kpss_assessment_app}: SELECT on {@code pinned_question}, V021). The only question source of the attempt engine: there
 * is no Question Bank fallback (T5). The snapshot is returned as its stored contract JSON text, and its option ids are
 * parsed from it (an option without an id fails closed).
 */
public final class JdbcPinnedQuestionCatalog implements PinnedQuestionCatalog {

  private final JdbcClient jdbc;
  private final ObjectMapper json;

  public JdbcPinnedQuestionCatalog(DataSource runtime, ObjectMapper json) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(runtime, "runtime"));
    this.json = Objects.requireNonNull(json, "json");
  }

  @Override
  public Map<UUID, PinnedQuestion> find(Collection<UUID> questionVersionIds) {
    Map<UUID, PinnedQuestion> out = new HashMap<>();
    if (questionVersionIds.isEmpty()) return out;
    jdbc.sql(
            "SELECT question_version_id, content_hash, subject, snapshot::text AS snapshot_json FROM pinned_question"
                + " WHERE question_version_id = ANY (CAST(? AS uuid[]))")
        .param(JdbcValues.uuidArray(questionVersionIds))
        .query(
            (rs, n) -> {
              UUID id = rs.getObject("question_version_id", UUID.class);
              String snapshot = rs.getString("snapshot_json");
              return new PinnedQuestion(id, rs.getString("content_hash"), rs.getString("subject"), snapshot, optionIds(id, snapshot));
            })
        .list()
        .forEach(q -> out.put(q.questionVersionId(), q));
    return out;
  }

  private List<UUID> optionIds(UUID id, String snapshot) {
    try {
      JsonNode options = json.readTree(snapshot).get("options");
      if (options == null || !options.isArray() || options.isEmpty()) {
        throw new IllegalStateException("pinned question " + id + " has no option list");
      }
      List<UUID> ids = new ArrayList<>(options.size());
      for (JsonNode o : options) {
        JsonNode optionId = o.get("id");
        if (optionId == null || !optionId.isTextual()) throw new IllegalStateException("pinned question " + id + " has an option without an id");
        ids.add(UUID.fromString(optionId.asText()));
      }
      return ids;
    } catch (IOException e) {
      throw new IllegalStateException("pinned question " + id + " carries an unreadable snapshot", e);
    }
  }
}
