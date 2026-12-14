package dev.kpssos.platform.planner.domain.program;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W8-D — {@link ProgramSliceV1} equals {@code getProgramSlice} for every start date of the W8-Q corpus
 * (2026-07-01..2026-10-10: day numbers and count), is empty after 2026-10-04, and fails closed on a resource whose
 * sha256 differs from the pinned value.
 */
class ProgramSliceV1Test {

  private static final JsonNode CORPUS = W8dRepoFiles.readClasspathJson(W8dRepoFiles.CORPUS_RESOURCE);

  @Test
  void every_start_date_exact() {
    ProgramSliceV1 program = ProgramSliceV1.load();
    int n = 0;
    for (JsonNode c : CORPUS.get("cases")) {
      if (!"getProgramSlice".equals(c.get("fn").asText())) {
        continue;
      }
      LocalDate start = LocalDate.parse(c.at("/args/startDate").textValue());
      List<Integer> expected = new ArrayList<>();
      c.at("/expected/dayNumbers").forEach(x -> expected.add(x.intValue()));
      List<Integer> actual = program.slice(start).stream().map(ProgramSliceV1.ProgramDay::dayNumber).toList();
      assertThat(actual).as(start.toString()).isEqualTo(expected);
      assertThat(actual).hasSize(c.at("/expected/count").intValue());
      n++;
    }
    assertThat(n).isEqualTo(102);
  }

  @Test
  void empty_after_the_exam_date_and_full_before_the_first_date() {
    ProgramSliceV1 program = ProgramSliceV1.load();
    assertThat(program.slice(LocalDate.of(2026, 10, 5))).isEmpty();
    assertThat(program.slice(LocalDate.of(2027, 1, 1))).isEmpty();
    assertThat(program.slice(LocalDate.of(2026, 10, 4))).extracting(ProgramSliceV1.ProgramDay::dayNumber).containsExactly(82);
    assertThat(program.slice(LocalDate.of(2020, 1, 1))).hasSize(82);
    assertThat(program.days().stream().mapToInt(d -> d.tasks().size()).sum()).isEqualTo(399);
  }

  @Test
  void the_pinned_sha256_is_the_w8q_readme_value_and_the_corpus_value() throws IOException {
    String readme = W8dRepoFiles.readText(W8dRepoFiles.CORPUS_README);
    assertThat(readme).contains("canonical-program-v1.json sha256: " + ProgramSliceV1.RESOURCE_SHA256);
    assertThat(CORPUS.at("/program/sha256").textValue()).isEqualTo(ProgramSliceV1.RESOURCE_SHA256);
    assertThat(PlannerRowDigest.sha256Hex(resourceBytes())).isEqualTo(ProgramSliceV1.RESOURCE_SHA256);
    assertThat(CORPUS.at("/program/firstDate").textValue()).isEqualTo(ProgramSliceV1.PROGRAM_FIRST_DATE.toString());
    assertThat(CORPUS.at("/program/examDate").textValue()).isEqualTo(ProgramSliceV1.EXAM_DATE.toString());
    assertThat(CORPUS.at("/program/totalDays").intValue()).isEqualTo(ProgramSliceV1.TOTAL_PROGRAM_DAYS);
    assertThat(CORPUS.at("/program/totalTasks").intValue()).isEqualTo(ProgramSliceV1.TOTAL_PROGRAM_TASKS);
  }

  @Test
  void a_tampered_resource_fails_closed() throws IOException {
    byte[] bytes = resourceBytes();
    byte[] tampered = bytes.clone();
    int i = new String(bytes, StandardCharsets.UTF_8).indexOf("\"dayNumber\":1,");
    tampered[i + "\"dayNumber\":".length()] = '2';
    assertThatThrownBy(() -> ProgramSliceV1.fromBytes(tampered, ProgramSliceV1.RESOURCE_SHA256))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("sha256 mismatch");
    // Even with a matching digest, a shape other than the canonical program fails closed.
    byte[] notProgram = "{\"days\":[]}".getBytes(StandardCharsets.UTF_8);
    assertThatThrownBy(() -> ProgramSliceV1.fromBytes(notProgram, PlannerRowDigest.sha256Hex(notProgram)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("shape mismatch");
    byte[] extraKey = "{\"days\":[],\"x\":1}".getBytes(StandardCharsets.UTF_8);
    assertThatThrownBy(() -> ProgramSliceV1.fromBytes(extraKey, PlannerRowDigest.sha256Hex(extraKey)))
        .isInstanceOf(IllegalStateException.class);
  }

  private static byte[] resourceBytes() throws IOException {
    try (InputStream in = ProgramSliceV1.class.getResourceAsStream(ProgramSliceV1.RESOURCE)) {
      assertThat(in).isNotNull();
      return in.readAllBytes();
    }
  }
}
