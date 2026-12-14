package dev.kpssos.platform.planner.domain.program;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

/**
 * W8-D — port of {@code @kpss/planner-program} {@code getProgramSlice} over the generated canonical resource
 * {@code planner/canonical-program-v1.json} (W8-Q, D-W8-4; WAVE8_EXECUTION_BRIEF §2 T10, §4 W8-D).
 *
 * <p>The resource is checked at load and the load FAILS CLOSED ({@link IllegalStateException}) on a sha256 different
 * from {@link #RESOURCE_SHA256} (the value W8-Q's README pins), on an unknown or missing key, or on a shape other than
 * 82 days / 399 tasks from {@link #PROGRAM_FIRST_DATE} to {@link #EXAM_DATE}. {@link #slice(LocalDate)} is the TS
 * function: {@code actualStart = max(startDate, PROGRAM_FIRST_DATE)}; after {@code EXAM_DATE} the slice is empty
 * (the calendar has expired, C4 / {@code W8-HUM-PROGRAM-CYCLE}); otherwise every day with
 * {@code actualStart <= date <= EXAM_DATE}, in resource order. Immutable after load.
 */
public final class ProgramSliceV1 {

  /** The classpath resource (W8-Q). */
  public static final String RESOURCE = "/planner/canonical-program-v1.json";

  /** sha256 of the resource bytes (W8-Q README; regenerating the resource changes it, and this port must follow). */
  public static final String RESOURCE_SHA256 = "6a1b6a05662388e8bb9bc05d330462534608fff81cea140e513ea6ef6705b8db";

  public static final LocalDate PROGRAM_FIRST_DATE = LocalDate.of(2026, 7, 15);
  public static final LocalDate EXAM_DATE = LocalDate.of(2026, 10, 4);
  public static final int TOTAL_PROGRAM_DAYS = 82;
  public static final int TOTAL_PROGRAM_TASKS = 399;

  private static final Set<String> DAY_KEYS =
      Set.of("date", "dayNumber", "isBuffer", "isExamDay", "note", "phase", "tasks");
  private static final Set<String> TASK_KEYS =
      Set.of("sortOrder", "subjectName", "targetQuestions", "title", "topicKey", "type");

  /** One canonical master-program task. */
  public record ProgramTask(
      int sortOrder, String type, String subjectName, String topicKey, String title, Integer targetQuestions) {}

  /** One canonical master-program day. */
  public record ProgramDay(
      int dayNumber,
      LocalDate date,
      String phase,
      boolean isBuffer,
      boolean isExamDay,
      String note,
      List<ProgramTask> tasks) {
    public ProgramDay {
      tasks = List.copyOf(tasks);
    }
  }

  private final List<ProgramDay> days;

  private ProgramSliceV1(List<ProgramDay> days) {
    this.days = List.copyOf(days);
  }

  /** Loads and verifies the classpath resource. */
  public static ProgramSliceV1 load() {
    byte[] bytes;
    try (InputStream in = ProgramSliceV1.class.getResourceAsStream(RESOURCE)) {
      if (in == null) {
        throw new IllegalStateException("planner program resource missing: " + RESOURCE);
      }
      bytes = in.readAllBytes();
    } catch (IOException e) {
      throw new IllegalStateException("planner program resource unreadable: " + RESOURCE, e);
    }
    return fromBytes(bytes, RESOURCE_SHA256);
  }

  /** Verifies {@code bytes} against {@code expectedSha256} and parses them; fails closed on any mismatch. */
  public static ProgramSliceV1 fromBytes(byte[] bytes, String expectedSha256) {
    Objects.requireNonNull(bytes, "bytes");
    Objects.requireNonNull(expectedSha256, "expectedSha256");
    String actual = PlannerRowDigest.sha256Hex(bytes);
    if (!actual.equals(expectedSha256)) {
      throw new IllegalStateException(
          "planner program resource sha256 mismatch: expected " + expectedSha256 + ", got " + actual);
    }
    JsonNode root;
    try {
      root = new ObjectMapper().readTree(bytes);
    } catch (IOException e) {
      throw new IllegalStateException("planner program resource is not JSON", e);
    }
    requireKeys(root, Set.of("days"), "program");
    JsonNode daysNode = root.get("days");
    if (!daysNode.isArray()) {
      throw new IllegalStateException("program.days is not an array");
    }
    List<ProgramDay> days = new ArrayList<>();
    int taskCount = 0;
    for (JsonNode d : daysNode) {
      requireKeys(d, DAY_KEYS, "program day");
      List<ProgramTask> tasks = new ArrayList<>();
      JsonNode tasksNode = d.get("tasks");
      if (!tasksNode.isArray()) {
        throw new IllegalStateException("program day tasks is not an array");
      }
      for (JsonNode t : tasksNode) {
        requireKeys(t, TASK_KEYS, "program task");
        tasks.add(new ProgramTask(
            requireInt(t.get("sortOrder"), "sortOrder"),
            requireText(t.get("type"), "type"),
            nullableText(t.get("subjectName"), "subjectName"),
            nullableText(t.get("topicKey"), "topicKey"),
            requireText(t.get("title"), "title"),
            nullableInt(t.get("targetQuestions"), "targetQuestions")));
      }
      taskCount += tasks.size();
      days.add(new ProgramDay(
          requireInt(d.get("dayNumber"), "dayNumber"),
          requireDate(d.get("date")),
          requireText(d.get("phase"), "phase"),
          requireBoolean(d.get("isBuffer"), "isBuffer"),
          requireBoolean(d.get("isExamDay"), "isExamDay"),
          nullableText(d.get("note"), "note"),
          tasks));
    }
    if (days.size() != TOTAL_PROGRAM_DAYS || taskCount != TOTAL_PROGRAM_TASKS) {
      throw new IllegalStateException("planner program shape mismatch: " + days.size() + " days / " + taskCount
          + " tasks, expected " + TOTAL_PROGRAM_DAYS + " / " + TOTAL_PROGRAM_TASKS);
    }
    if (!days.get(0).date().equals(PROGRAM_FIRST_DATE) || !days.get(days.size() - 1).date().equals(EXAM_DATE)) {
      throw new IllegalStateException("planner program does not span " + PROGRAM_FIRST_DATE + ".." + EXAM_DATE);
    }
    return new ProgramSliceV1(days);
  }

  /** Every day of the canonical program, in resource order. */
  public List<ProgramDay> days() {
    return days;
  }

  /** {@code getProgramSlice(startDate)}. */
  public List<ProgramDay> slice(LocalDate startDate) {
    Objects.requireNonNull(startDate, "startDate");
    LocalDate actualStart = startDate.isBefore(PROGRAM_FIRST_DATE) ? PROGRAM_FIRST_DATE : startDate;
    if (actualStart.isAfter(EXAM_DATE)) {
      return List.of();
    }
    List<ProgramDay> out = new ArrayList<>();
    for (ProgramDay d : days) {
      if (!d.date().isBefore(actualStart) && !d.date().isAfter(EXAM_DATE)) {
        out.add(d);
      }
    }
    return List.copyOf(out);
  }

  // ---------------------------------------------------------------------------------------------------------------

  private static void requireKeys(JsonNode node, Set<String> expected, String what) {
    if (node == null || !node.isObject()) {
      throw new IllegalStateException(what + " is not an object");
    }
    Set<String> actual = new TreeSet<>();
    for (Iterator<String> it = node.fieldNames(); it.hasNext(); ) {
      actual.add(it.next());
    }
    if (!actual.equals(new TreeSet<>(expected))) {
      throw new IllegalStateException(what + " keys " + actual + " differ from " + new TreeSet<>(expected));
    }
  }

  private static int requireInt(JsonNode n, String field) {
    if (n == null || !n.isIntegralNumber() || !n.canConvertToInt()) {
      throw new IllegalStateException(field + " is not an integer");
    }
    return n.intValue();
  }

  private static Integer nullableInt(JsonNode n, String field) {
    return n == null || n.isNull() ? null : requireInt(n, field);
  }

  private static String requireText(JsonNode n, String field) {
    if (n == null || !n.isTextual()) {
      throw new IllegalStateException(field + " is not a string");
    }
    return n.textValue();
  }

  private static String nullableText(JsonNode n, String field) {
    return n == null || n.isNull() ? null : requireText(n, field);
  }

  private static boolean requireBoolean(JsonNode n, String field) {
    if (n == null || !n.isBoolean()) {
      throw new IllegalStateException(field + " is not a boolean");
    }
    return n.booleanValue();
  }

  private static LocalDate requireDate(JsonNode n) {
    String text = requireText(n, "date");
    try {
      return LocalDate.parse(text);
    } catch (DateTimeParseException e) {
      throw new IllegalStateException("date is not an ISO date: " + text, e);
    }
  }
}
