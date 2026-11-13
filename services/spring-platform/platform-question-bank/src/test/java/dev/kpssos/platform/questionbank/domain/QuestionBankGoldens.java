package dev.kpssos.platform.questionbank.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Test-only access to the language-neutral W5-L golden vectors in {@code contracts/conformance/}
 * (the same files the TypeScript contract test reads), located by walking up from the module
 * directory to the repository root.
 */
public final class QuestionBankGoldens {

  public static final ObjectMapper JSON = new ObjectMapper();
  public static final JsonNode EVENT = golden("question-bank.question-version-published.v1.golden.json");
  public static final JsonNode COMMANDS = golden("question-bank.commands.v1.golden.json");

  private QuestionBankGoldens() {}

  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/question-bank.question-version-published.v1.golden.json"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root (contracts/conformance) from " + Path.of("").toAbsolutePath());
  }

  public static JsonNode golden(String name) {
    try {
      return JSON.readTree(Files.readString(repoRoot().resolve("contracts/conformance").resolve(name)));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The golden scenario named {@code name}. */
  public static JsonNode scenario(String name) {
    for (JsonNode s : EVENT.get("scenarios")) {
      if (s.get("name").asText().equals(name)) return s;
    }
    throw new IllegalArgumentException("no golden scenario " + name);
  }

  /** Mints the version a golden scenario describes from its {@code input}. */
  public static PublishedQuestionVersion mint(JsonNode scenario) {
    JsonNode in = scenario.get("input");
    return PublishedQuestionVersion.mint(
        java.util.UUID.fromString(in.get("questionId").asText()),
        QuestionSubject.fromWire(in.get("subject").asText()),
        QuestionOrigin.valueOf(in.get("origin").asText()),
        in.get("publishSequence").asInt(),
        QuestionDraft.fromJson(in.get("draft")),
        java.time.Instant.parse(in.get("publishedAt").asText()));
  }
}
