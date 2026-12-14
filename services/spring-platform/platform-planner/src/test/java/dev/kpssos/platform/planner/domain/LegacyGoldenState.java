package dev.kpssos.platform.planner.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.planner.domain.legacy.LegacyTaskRow;
import dev.kpssos.platform.planner.domain.legacy.TargetDayState;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * W8-D test view of one learner's rows in one W8-L golden step (ids are the golden's stable aliases
 * {@code day:<date>} / {@code task:<day date>:<sort_order>:<carry depth>}).
 */
public final class LegacyGoldenState {

  public final String userId;
  /** day alias -> row. */
  public final Map<String, JsonNode> days = new TreeMap<>();
  /** task alias -> row. */
  public final Map<String, JsonNode> tasks = new TreeMap<>();

  private LegacyGoldenState(String userId) {
    this.userId = userId;
  }

  /** The learner's rows of a step. */
  public static LegacyGoldenState of(JsonNode step, String userId) {
    LegacyGoldenState s = new LegacyGoldenState(userId);
    for (JsonNode d : step.at("/rows/program_days")) {
      if (userId.equals(d.get("user_id").textValue())) {
        assertThat(s.days.put(d.get("id").textValue(), d)).as("unique day alias").isNull();
      }
    }
    for (JsonNode t : step.at("/rows/tasks")) {
      if (userId.equals(t.get("user_id").textValue())) {
        assertThat(s.tasks.put(t.get("id").textValue(), t)).as("unique task alias").isNull();
      }
    }
    return s;
  }

  /** A copy with one task's status replaced (used to rebuild the state between two calls of one step). */
  public LegacyGoldenState withTaskStatus(String taskId, String status) {
    LegacyGoldenState copy = new LegacyGoldenState(userId);
    copy.days.putAll(days);
    copy.tasks.putAll(tasks);
    ObjectNode t = ((ObjectNode) tasks.get(taskId)).deepCopy();
    t.put("status", status);
    copy.tasks.put(taskId, t);
    return copy;
  }

  public JsonNode dayByDate(String date) {
    for (JsonNode d : days.values()) {
      if (date.equals(d.get("date").textValue())) {
        return d;
      }
    }
    return null;
  }

  public JsonNode dayByNumber(int dayNumber) {
    JsonNode found = null;
    for (JsonNode d : days.values()) {
      if (d.get("day_number").intValue() == dayNumber) {
        assertThat(found).as("one day per day_number").isNull();
        found = d;
      }
    }
    return found;
  }

  public List<JsonNode> tasksOfDay(String dayId) {
    List<JsonNode> out = new ArrayList<>();
    for (JsonNode t : tasks.values()) {
      if (dayId.equals(t.get("program_day_id").textValue())) {
        out.add(t);
      }
    }
    return out;
  }

  public List<LegacyTaskRow> legacyRowsOfDay(String dayId) {
    List<LegacyTaskRow> out = new ArrayList<>();
    for (JsonNode t : tasksOfDay(dayId)) {
      out.add(legacyRow(t));
    }
    return out;
  }

  /** The state of a carry target day (null when absent). */
  public TargetDayState targetDay(JsonNode day) {
    if (day == null) {
      return null;
    }
    List<JsonNode> ts = tasksOfDay(day.get("id").textValue());
    List<String> carriedFrom = new ArrayList<>();
    for (JsonNode t : ts) {
      if (!t.get("carried_from_task_id").isNull()) {
        carriedFrom.add(t.get("carried_from_task_id").textValue());
      }
    }
    return TargetDayState.of(ts.size(), carriedFrom);
  }

  public static LegacyTaskRow legacyRow(JsonNode t) {
    return new LegacyTaskRow(
        t.get("id").textValue(),
        text(t.get("subject_key")),
        text(t.get("topic_key")),
        t.get("type").textValue(),
        t.get("title").textValue(),
        t.get("target_questions").isNull() ? null : t.get("target_questions").intValue(),
        t.get("status").textValue(),
        t.get("carry_count").intValue(),
        t.get("sort_order").intValue());
  }

  public static String text(JsonNode n) {
    return n == null || n.isNull() ? null : n.textValue();
  }

  /** Tasks present in {@code after} but not here. */
  public Map<String, JsonNode> newTasks(LegacyGoldenState after) {
    Map<String, JsonNode> out = new LinkedHashMap<>();
    for (Map.Entry<String, JsonNode> e : after.tasks.entrySet()) {
      if (!tasks.containsKey(e.getKey())) {
        out.put(e.getKey(), e.getValue());
      }
    }
    return out;
  }

  /** Tasks present on both sides whose row differs (alias -> [before, after]). */
  public Map<String, JsonNode[]> changedTasks(LegacyGoldenState after) {
    Map<String, JsonNode[]> out = new LinkedHashMap<>();
    for (Map.Entry<String, JsonNode> e : tasks.entrySet()) {
      JsonNode a = after.tasks.get(e.getKey());
      assertThat(a).as("task " + e.getKey() + " survives").isNotNull();
      if (!a.equals(e.getValue())) {
        out.put(e.getKey(), new JsonNode[] {e.getValue(), a});
      }
    }
    return out;
  }

  /** Days whose row differs (alias -> [before, after]); a new day fails. */
  public Map<String, JsonNode[]> changedDays(LegacyGoldenState after) {
    Map<String, JsonNode[]> out = new LinkedHashMap<>();
    assertThat(after.days.keySet()).isEqualTo(days.keySet());
    for (Map.Entry<String, JsonNode> e : days.entrySet()) {
      JsonNode a = after.days.get(e.getKey());
      if (!a.equals(e.getValue())) {
        out.put(e.getKey(), new JsonNode[] {e.getValue(), a});
      }
    }
    return out;
  }

  /** The step's recorded progress totals (task alias -> total). */
  public static Map<String, Long> progressTotals(JsonNode step) {
    Map<String, Long> out = new TreeMap<>();
    for (JsonNode p : step.get("progressTotals")) {
      out.put(p.get("taskId").textValue(), p.get("total").longValue());
    }
    return out;
  }
}
