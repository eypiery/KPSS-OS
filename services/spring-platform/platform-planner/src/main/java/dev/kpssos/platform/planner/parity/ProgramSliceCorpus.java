package dev.kpssos.platform.planner.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * W8-K — the {@code getProgramSlice} cases of W8-Q's differential corpus ({@code planner-differential-corpus.json}), the
 * expected side of check 4 (program output, WAVE8_EXECUTION_BRIEF §4 W8-K): for every start date, the exact day numbers
 * and their count the TypeScript {@code getProgramSlice} returned. Parsing fails closed on any missing or malformed field
 * and on a corpus with no {@code getProgramSlice} case (an empty check is never CLEAN). Immutable.
 *
 * @param sha256 the sha256 of the corpus bytes (reported, so a run names the corpus it compared against)
 * @param programSha256 the {@code program.sha256} the corpus pins (must equal the resource {@code ProgramSliceV1} loads)
 */
public record ProgramSliceCorpus(String sha256, String programSha256, List<Case> cases) {

  /** One {@code getProgramSlice(startDate)} case. */
  public record Case(LocalDate startDate, List<Integer> dayNumbers, int count) {
    public Case {
      Objects.requireNonNull(startDate, "startDate");
      dayNumbers = List.copyOf(dayNumbers);
    }
  }

  public ProgramSliceCorpus {
    Objects.requireNonNull(sha256, "sha256");
    Objects.requireNonNull(programSha256, "programSha256");
    cases = List.copyOf(cases);
    if (cases.isEmpty()) {
      throw new IllegalStateException("the corpus holds no getProgramSlice case");
    }
  }

  /** Parses the W8-Q corpus bytes. */
  public static ProgramSliceCorpus parse(byte[] bytes) {
    Objects.requireNonNull(bytes, "bytes");
    JsonNode root;
    try {
      root = new ObjectMapper().readTree(bytes);
    } catch (IOException e) {
      throw new IllegalStateException("the program corpus is not JSON", e);
    }
    if (root == null || !root.isObject()) {
      throw new IllegalStateException("the program corpus is not an object");
    }
    JsonNode programSha = root.at("/program/sha256");
    if (!programSha.isTextual()) {
      throw new IllegalStateException("the program corpus has no program.sha256");
    }
    JsonNode casesNode = root.get("cases");
    if (casesNode == null || !casesNode.isArray()) {
      throw new IllegalStateException("the program corpus has no cases array");
    }
    List<Case> cases = new ArrayList<>();
    for (JsonNode c : casesNode) {
      JsonNode fn = c.get("fn");
      if (fn == null || !fn.isTextual()) {
        throw new IllegalStateException("a corpus case has no fn");
      }
      if (!"getProgramSlice".equals(fn.textValue())) {
        continue;
      }
      JsonNode start = c.at("/args/startDate");
      JsonNode numbers = c.at("/expected/dayNumbers");
      JsonNode count = c.at("/expected/count");
      if (!start.isTextual() || !numbers.isArray() || !count.isIntegralNumber()) {
        throw new IllegalStateException("a getProgramSlice case is malformed");
      }
      List<Integer> dayNumbers = new ArrayList<>();
      for (JsonNode n : numbers) {
        if (!n.isIntegralNumber() || !n.canConvertToInt()) {
          throw new IllegalStateException("a getProgramSlice day number is not an integer");
        }
        dayNumbers.add(n.intValue());
      }
      LocalDate date;
      try {
        date = LocalDate.parse(start.textValue());
      } catch (DateTimeParseException e) {
        throw new IllegalStateException("a getProgramSlice start date is not an ISO date", e);
      }
      cases.add(new Case(date, dayNumbers, count.intValue()));
    }
    return new ProgramSliceCorpus(PlannerRowDigest.sha256Hex(bytes), programSha.textValue(), cases);
  }
}
