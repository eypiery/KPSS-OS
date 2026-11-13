package dev.kpssos.platform.knowledgeengine.parity;

import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Persists a {@link KeParityReport}: the deterministic JSON ARTIFACT (a file whose bytes are exactly
 * {@link KeParityReport#artifactText()}, so its sha256 is {@link KeParityReport#artifactSha256()}) and one append-only
 * {@code knowledge_engine.parity_report} row, written ONLY through the V018 SECURITY DEFINER function
 * {@code record_parity_report} (the runtime role has no raw INSERT on the table).
 */
public final class KeParityReportWriter {

  private KeParityReportWriter() {}

  /**
   * Writes the artifact to {@code file} (a sibling temp file moved into place, so a reader never sees half a report).
   *
   * @return the artifact's sha256
   */
  public static String writeArtifact(KeParityReport report, Path file) {
    Objects.requireNonNull(report, "report");
    Path target = Objects.requireNonNull(file, "file").toAbsolutePath().normalize();
    String text = report.artifactText();
    try {
      Path parent = target.getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      Path temp = Files.createTempFile(parent == null ? Path.of(".") : parent, target.getFileName().toString(), ".partial");
      try {
        Files.writeString(temp, text, StandardCharsets.UTF_8);
        Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
      } finally {
        Files.deleteIfExists(temp);
      }
    } catch (IOException e) {
      throw new UncheckedIOException("the parity artifact could not be written", e);
    }
    return report.artifactSha256();
  }

  /**
   * Appends the report's row through {@code knowledge_engine.record_parity_report}, joining the caller's transaction.
   *
   * @param artifactSha256 the sha256 of the written artifact, or {@code null} when none was written
   * @return the new {@code parity_report.id}
   */
  public static UUID record(JdbcClient jdbc, KeParityReport report, String artifactSha256) {
    Objects.requireNonNull(jdbc, "jdbc");
    Objects.requireNonNull(report, "report");
    String id =
        jdbc.sql("SELECT knowledge_engine.record_parity_report(?, ?, ?, ?, ?::jsonb, ?)::text")
            .params(
                report.watermark(),
                report.verdict(),
                report.driftCount(),
                report.knownDifferenceCount(),
                KeCanonicalJson.canonicalize(report.summary()),
                artifactSha256)
            .query(String.class)
            .single();
    return UUID.fromString(id);
  }
}
