package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineModule;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineSchema;
import dev.kpssos.platform.knowledgeengine.backfill.FileLegacyAuthoringSnapshotSource;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/**
 * The OPERATOR entry point of the W5-I parity harness: an explicit, local-only, one-shot command — never wired into the
 * application, never scheduled, OFF unless {@code --enable} is given.
 *
 * <pre>
 * java -cp &lt;platform-knowledge-engine classpath&gt; dev.kpssos.platform.knowledgeengine.parity.KeParityCli --enable
 *     --snapshot-dir &lt;Core export dir&gt;          (scripts/ke/export-authoring-snapshot.ts output at watermark W)
 *     --ke-jdbc-url jdbc:postgresql://127.0.0.1:&lt;port&gt;/&lt;ke db&gt;
 *     --ke-user &lt;runtime role&gt;                   (password: env KPSS_KE_PARITY_DB_PASSWORD)
 *     --out &lt;artifact.json&gt;                      (the deterministic JSON artifact)
 *     [--record]                                  (append a knowledge_engine.parity_report row)
 * </pre>
 *
 * <p>It reconciles only; it never drains or otherwise drives the shadow consumer (nothing outside the {@code shadow}
 * package may reference the unwired consumer — {@code KeShadowArchTest}; tests assemble it). Run after a drain it is the
 * W5-I exit check; run before a re-backfill / rebase it is the OPTIONAL operator check of brief §7 W6-3, never a hard
 * precondition.
 *
 * <p>Every URL must name ONE local host ({@link KeLocalJdbcUrl}); passwords come only from the environment, never from
 * argv. Exit codes: {@code 0} CLEAN, {@code 1} DRIFT, {@code 2} refused (not enabled, a missing / unknown argument, a
 * non-local URL), {@code 3} failed. Standard output carries exactly one {@code KE-PARITY <json>} line (verdict, counts,
 * the artifact sha256, the report id) — never a row value.
 */
public final class KeParityCli {

  /** Environment variable holding the Knowledge Engine role's password. */
  public static final String KE_PASSWORD_ENV = "KPSS_KE_PARITY_DB_PASSWORD";
  /** The prefix of the one result line on standard output. */
  public static final String RESULT_PREFIX = "KE-PARITY ";

  public static final int EXIT_CLEAN = 0;
  public static final int EXIT_DRIFT = 1;
  public static final int EXIT_REFUSED = 2;
  public static final int EXIT_FAILED = 3;

  private static final Set<String> FLAGS = Set.of("--enable", "--record");
  private static final Set<String> VALUED = Set.of("--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out");
  private static final ObjectMapper JSON = new ObjectMapper();

  private KeParityCli() {}

  public static void main(String[] args) {
    System.exit(run(List.of(args), System::getenv, System.out, System.err));
  }

  /** A refusal before anything is opened. */
  static final class Refused extends RuntimeException {
    private static final long serialVersionUID = 1L;

    Refused(String message) {
      super(message);
    }
  }

  /** The parsed, validated invocation. */
  record Options(Path snapshotDir, String keJdbcUrl, String keUser, Path out, boolean record) {}

  /** Parses and validates {@code args}; refuses (without connecting) anything incomplete, unknown or non-local. */
  static Options parse(List<String> args) {
    Map<String, String> values = new HashMap<>();
    boolean enabled = false;
    boolean record = false;
    for (int i = 0; i < args.size(); i++) {
      String a = args.get(i);
      if (FLAGS.contains(a)) {
        enabled |= a.equals("--enable");
        record |= a.equals("--record");
      } else if (VALUED.contains(a)) {
        if (i + 1 >= args.size() || args.get(i + 1).startsWith("--")) {
          throw new Refused(a + " needs a value");
        }
        if (values.put(a, args.get(++i)) != null) {
          throw new Refused(a + " is given twice");
        }
      } else {
        throw new Refused("unknown argument " + (a.startsWith("--") ? a : "(positional)"));
      }
    }
    if (!enabled) {
      throw new Refused("the parity harness is off by default: pass --enable to run it");
    }
    for (String required : List.of("--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out")) {
      if (!values.containsKey(required)) {
        throw new Refused(required + " is required");
      }
    }
    String keUrl = local(values.get("--ke-jdbc-url"), "--ke-jdbc-url");
    Path snapshot = Path.of(values.get("--snapshot-dir"));
    if (!Files.isDirectory(snapshot)) {
      throw new Refused("--snapshot-dir is not a directory");
    }
    return new Options(snapshot, keUrl, values.get("--ke-user"), Path.of(values.get("--out")), record);
  }

  private static String local(String url, String flag) {
    try {
      return KeLocalJdbcUrl.requireLocal(url, flag);
    } catch (KeLocalJdbcUrl.NonLocalUrlException e) {
      throw new Refused(e.getMessage());
    }
  }

  /** The whole command; returns the exit code. */
  static int run(List<String> args, Function<String, String> env, PrintStream out, PrintStream err) {
    Options options;
    try {
      options = parse(args);
    } catch (Refused refused) {
      err.println("ke-parity: " + refused.getMessage());
      return EXIT_REFUSED;
    }
    String kePassword = env.apply(KE_PASSWORD_ENV);
    if (kePassword == null || kePassword.isEmpty()) {
      err.println("ke-parity: " + KE_PASSWORD_ENV + " is not set");
      return EXIT_REFUSED;
    }
    ObjectNode result = JSON.createObjectNode();
    try (ContextBoundDataSource runtime =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                KnowledgeEngineModule.CONTEXT_NAME, options.keJdbcUrl(), KnowledgeEngineSchema.CANONICAL, options.keUser(), kePassword, 2))) {
      // every Spring read in ONE read-only repeatable-read transaction: a drain or backfill meanwhile cannot mix positions
      KeParityReport report =
          KeParityReconciler.consistent(runtime.dataSource()).reconcile(new FileLegacyAuthoringSnapshotSource(options.snapshotDir()));
      String sha = KeParityReportWriter.writeArtifact(report, options.out());
      result.put("verdict", report.verdict());
      result.put("watermark", report.watermark());
      result.put("driftCount", report.driftCount());
      result.put("knownDifferenceCount", report.knownDifferenceCount());
      result.put("artifactSha256", sha);
      if (options.record()) {
        UUID id = KeParityReportWriter.record(runtime.jdbc(), report, sha);
        result.put("reportId", id.toString());
      } else {
        result.putNull("reportId");
      }
      out.println(RESULT_PREFIX + JSON.writeValueAsString(result));
      return report.clean() ? EXIT_CLEAN : EXIT_DRIFT;
    } catch (Exception failure) {
      // the failure's type and message only (driver / pool messages never carry the password)
      err.println("ke-parity: failed: " + failure.getClass().getSimpleName() + ": " + failure.getMessage());
      return EXIT_FAILED;
    }
  }
}
