package dev.kpssos.platform.app.learning.parity;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogsAssembly;
import dev.kpssos.platform.app.learning.CurriculumConceptResolutionAdapter;
import dev.kpssos.platform.app.learning.HttpProgressBaselineClient;
import dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.learning.LearningSchema;
import dev.kpssos.platform.learning.parity.HumanReviewSample;
import dev.kpssos.platform.learning.parity.LearningParityReconciler;
import dev.kpssos.platform.learning.parity.LearningParityReport;
import dev.kpssos.platform.learning.parity.ShadowReceiptReads;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.io.PrintStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * W7-K — the OPERATOR entry point of the Learning reconciliation (WAVE7_EXECUTION_BRIEF §2 T12, §4 W7-K): an explicit,
 * local-only, one-shot command, never wired into the application, never scheduled, OFF unless {@code --enable} is given.
 * A plain {@code main} with no Spring context and no bean: it assembles W7-H's {@link HttpProgressBaselineClient} and
 * {@link CurriculumConceptResolutionAdapter} by their fixed constructors, every cross-context dependency through {@link
 * LearningMapAssembly} and {@link KnowledgeEngineConceptCatalogsAssembly} only (T12), and W7-E's JDBC stores over the
 * Learning runtime role.
 *
 * <pre>
 * java -cp &lt;platform-app classpath&gt; dev.kpssos.platform.app.learning.parity.LearningParityCli --enable
 *     --baseline-url http://127.0.0.1:&lt;progress-api port&gt;   (credential: env KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL)
 *     --learning-jdbc-url jdbc:postgresql://127.0.0.1:&lt;port&gt;/&lt;db&gt; --learning-user &lt;runtime role&gt;
 *                                                     (password: env KPSS_LEARNING_PARITY_DB_PASSWORD)
 *     --curriculum-jdbc-url … --curriculum-user …       (password: env KPSS_CURRICULUM_PARITY_DB_PASSWORD)
 *     [--ke-jdbc-url … --ke-user …]                     (password: env KPSS_KE_PARITY_DB_PASSWORD; absent = readiness NOT_READY)
 *     --consumer &lt;shadow consumer name&gt;
 *     --out &lt;report.json&gt;  [--sample-out &lt;needs-human.json&gt;]  [--record]  [--test-profile]
 *     [--page-size 1..20]  [--lag-retries n]
 * </pre>
 *
 * Every URL must name ONE loopback host; passwords and the credential come only from the environment, never from an
 * argument. {@code --test-profile} is the T9 test profile: only with it may readiness accept a catalog label containing
 * {@code synthetic} (the W7-D2 fixtures); the report artifact and the recorded {@code learning_parity_report.summary} carry
 * it as {@code "profile": "TEST_PROFILE"} (else {@code REAL_DATA}), so a synthetic-fixture CLEAN is never mistaken for a
 * real-data one. Exit codes as {@code KeParityCli}: {@code 0} CLEAN,
 * {@code 1} drift (MISMATCH, INCIDENT or LAGGING), {@code 2} refused (incomplete, unknown or non-local arguments, missing secret),
 * {@code 3} failed; plus {@code 4} NO_COMPARABLE_LEARNERS (zero compared learners — never CLEAN). Standard output carries
 * exactly one {@code LEARNING-PARITY <json>} line (verdict, counts, artifact digest, report id).
 */
public final class LearningParityCli {

  public static final int EXIT_CLEAN = 0;
  public static final int EXIT_DRIFT = 1;
  public static final int EXIT_REFUSED = 2;
  public static final int EXIT_FAILED = 3;
  public static final int EXIT_NO_COMPARABLE_LEARNERS = 4;

  public static final String RESULT_PREFIX = "LEARNING-PARITY ";
  public static final String BASELINE_CREDENTIAL_ENV = "KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL";
  public static final String LEARNING_PASSWORD_ENV = "KPSS_LEARNING_PARITY_DB_PASSWORD";
  public static final String CURRICULUM_PASSWORD_ENV = "KPSS_CURRICULUM_PARITY_DB_PASSWORD";
  public static final String KE_PASSWORD_ENV = "KPSS_KE_PARITY_DB_PASSWORD";
  /** The Stage-1 caller id of {@code progress.get-learning-baseline} v1 (central ceiling, T6). */
  public static final String CALLER_ID = "platform-learning";
  /** Fixed seed of the human-review sample. */
  public static final long SAMPLE_SEED = 20261113L;
  public static final int SAMPLE_CAP = 200;

  // the sibling contexts' canonical schemas, as literals: app.learning may not name their root classes (W7-A seam rule)
  static final String CURRICULUM_CONTEXT = "curriculum-registry";
  static final String CURRICULUM_SCHEMA = "curriculum_registry";
  static final String KE_CONTEXT = "knowledge-engine";
  static final String KE_SCHEMA = "knowledge_engine";

  private static final Set<String> FLAGS = Set.of("--enable", "--record", "--test-profile");
  private static final Set<String> VALUED =
      Set.of(
          "--baseline-url", "--learning-jdbc-url", "--learning-user", "--curriculum-jdbc-url", "--curriculum-user", "--ke-jdbc-url",
          "--ke-user", "--consumer", "--out", "--sample-out", "--page-size", "--lag-retries");
  private static final Pattern LOCAL_JDBC =
      Pattern.compile("^jdbc:postgresql://(127\\.0\\.0\\.1|localhost|\\[::1\\])(:[0-9]{1,5})?/[A-Za-z0-9_\\-]{1,63}(\\?[^#]*)?$");
  /**
   * The only JDBC query parameters accepted (lower-cased): pgjdbc lets parameters override the connection target ({@code
   * host}, {@code PGHOST}, {@code service}, {@code socketFactory}, ...), so every other one is refused (the {@code
   * KeLocalJdbcUrl} allow-list).
   */
  static final Set<String> ALLOWED_QUERY_PARAMETERS =
      Set.of("sslmode", "applicationname", "connecttimeout", "sockettimeout", "logintimeout", "loggerlevel");
  private static final Set<String> LOOPBACK = Set.of("127.0.0.1", "localhost", "[::1]", "::1");
  private static final ObjectMapper JSON = new ObjectMapper();

  private LearningParityCli() {}

  /** A refusal before any connection is opened. */
  static final class Refused extends RuntimeException {
    Refused(String message) {
      super(message);
    }
  }

  record Options(
      URI baselineUrl,
      String learningJdbcUrl,
      String learningUser,
      String curriculumJdbcUrl,
      String curriculumUser,
      String keJdbcUrl,
      String keUser,
      String consumer,
      Path out,
      Path sampleOut,
      boolean record,
      boolean testProfile,
      int pageSize,
      int lagRetries) {}

  public static void main(String[] args) {
    System.exit(run(List.of(args), System::getenv, System.out, System.err));
  }

  /** Parses and validates {@code args}; refuses (without connecting) anything incomplete, unknown or non-local. */
  static Options parse(List<String> args) {
    boolean enabled = false;
    boolean record = false;
    boolean testProfile = false;
    Map<String, String> values = new HashMap<>();
    for (int i = 0; i < args.size(); i++) {
      String a = args.get(i);
      if (FLAGS.contains(a)) {
        enabled |= a.equals("--enable");
        record |= a.equals("--record");
        testProfile |= a.equals("--test-profile");
      } else if (VALUED.contains(a)) {
        if (i + 1 >= args.size() || args.get(i + 1).startsWith("--")) throw new Refused(a + " needs a value");
        if (values.put(a, args.get(++i)) != null) throw new Refused(a + " is given twice");
      } else {
        throw new Refused("unknown argument " + (a.startsWith("--") ? a : "(positional)"));
      }
    }
    if (!enabled) throw new Refused("the Learning parity CLI is off by default: pass --enable to run it");
    for (String required : List.of("--baseline-url", "--learning-jdbc-url", "--learning-user", "--curriculum-jdbc-url", "--curriculum-user", "--consumer", "--out")) {
      if (!values.containsKey(required)) throw new Refused(required + " is required");
    }
    if (values.containsKey("--ke-jdbc-url") != values.containsKey("--ke-user")) {
      throw new Refused("--ke-jdbc-url and --ke-user go together");
    }
    Path out = Path.of(values.get("--out"));
    Path sample = values.containsKey("--sample-out") ? Path.of(values.get("--sample-out")) : Path.of(out + ".needs-human-sample.json");
    return new Options(
        localBaseUrl(values.get("--baseline-url")),
        localJdbc(values.get("--learning-jdbc-url"), "--learning-jdbc-url"),
        values.get("--learning-user"),
        localJdbc(values.get("--curriculum-jdbc-url"), "--curriculum-jdbc-url"),
        values.get("--curriculum-user"),
        values.containsKey("--ke-jdbc-url") ? localJdbc(values.get("--ke-jdbc-url"), "--ke-jdbc-url") : null,
        values.get("--ke-user"),
        values.get("--consumer"),
        out,
        sample,
        record,
        testProfile,
        integer(values.getOrDefault("--page-size", "20"), "--page-size", 1, 20),
        integer(values.getOrDefault("--lag-retries", "3"), "--lag-retries", 0, 100));
  }

  static String localJdbc(String url, String flag) {
    if (url == null || !LOCAL_JDBC.matcher(url).matches()) {
      throw new Refused(flag + " must be jdbc:postgresql://<one loopback host>[:port]/<database>[?allow-listed parameters] (local-only)");
    }
    int q = url.indexOf('?');
    if (q >= 0) {
      for (String parameter : url.substring(q + 1).split("&", -1)) {
        int eq = parameter.indexOf('=');
        String name = (eq < 0 ? parameter : parameter.substring(0, eq)).trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_QUERY_PARAMETERS.contains(name)) {
          throw new Refused(flag + " carries a query parameter outside the allow-list " + new java.util.TreeSet<>(ALLOWED_QUERY_PARAMETERS));
        }
      }
    }
    return url;
  }

  static URI localBaseUrl(String url) {
    URI uri;
    try {
      uri = URI.create(url);
    } catch (IllegalArgumentException e) {
      throw new Refused("--baseline-url is not a URI");
    }
    String host = uri.getHost() == null ? null : uri.getHost().toLowerCase(Locale.ROOT);
    if (!"http".equals(uri.getScheme()) || host == null || !LOOPBACK.contains(host) || uri.getUserInfo() != null
        || uri.getQuery() != null || uri.getFragment() != null) {
      throw new Refused("--baseline-url must be http://<loopback host>[:port][/path] (local-only)");
    }
    return uri;
  }

  private static int integer(String value, String flag, int min, int max) {
    try {
      int n = Integer.parseInt(value);
      if (n < min || n > max) throw new Refused(flag + " must be " + min + ".." + max);
      return n;
    } catch (NumberFormatException e) {
      throw new Refused(flag + " must be an integer");
    }
  }

  private static String secret(Function<String, String> env, String name) {
    String v = env.apply(name);
    if (v == null || v.isEmpty()) throw new Refused(name + " is not set");
    return v;
  }

  /** The whole command; returns the exit code. */
  static int run(List<String> args, Function<String, String> env, PrintStream out, PrintStream err) {
    Options o;
    String credential;
    String learningPassword;
    String curriculumPassword;
    String kePassword;
    try {
      o = parse(args);
      credential = secret(env, BASELINE_CREDENTIAL_ENV);
      learningPassword = secret(env, LEARNING_PASSWORD_ENV);
      curriculumPassword = secret(env, CURRICULUM_PASSWORD_ENV);
      kePassword = o.keJdbcUrl() == null ? null : secret(env, KE_PASSWORD_ENV);
    } catch (Refused refused) {
      err.println("learning-parity: " + refused.getMessage());
      return EXIT_REFUSED;
    }
    ContextBoundDataSource ke = null;
    try (ContextBoundDataSource learning =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(LearningModule.CONTEXT_NAME, o.learningJdbcUrl(), LearningSchema.CANONICAL, o.learningUser(), learningPassword, 2));
        ContextBoundDataSource curriculum =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(CURRICULUM_CONTEXT, o.curriculumJdbcUrl(), CURRICULUM_SCHEMA, o.curriculumUser(), curriculumPassword, 2))) {
      KnowledgeEngineConceptCatalogs catalogs = null;
      if (o.keJdbcUrl() != null) {
        ke = ContextBoundDataSource.create(new ContextBoundDataSource.Spec(KE_CONTEXT, o.keJdbcUrl(), KE_SCHEMA, o.keUser(), kePassword, 2));
        catalogs = KnowledgeEngineConceptCatalogsAssembly.forDataSource(ke.dataSource());
      }
      KnowledgeEngineConceptCatalogs freshCatalogs = catalogs;
      ObjectMapper mapper = new ObjectMapper();
      CurriculumConceptResolutionAdapter concepts =
          new CurriculumConceptResolutionAdapter(
              LearningMapAssembly.legacyTopicReferenceResolver(curriculum.dataSource(), mapper),
              LearningMapAssembly.topicConceptMappingLookup(curriculum.dataSource()),
              LearningMapAssembly.mappingReadiness(
                  curriculum.dataSource(), () -> freshCatalogs == null ? null : freshCatalogs.newCatalog(), o.testProfile()),
              LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource()));
      HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
      HttpProgressBaselineClient baseline = new HttpProgressBaselineClient(o.baselineUrl(), CALLER_ID, credential, o.pageSize(), http, mapper);
      LearningStores stores = LearningStores.over(learning.dataSource());

      LearningParityReconciler reconciler =
          new LearningParityReconciler(
              baseline,
              concepts,
              stores.parityReads(),
              stores.mirrors(),
              ShadowReceiptReads.overLearningRuntime(learning),
              new LearningParityReconciler.Options(
                  o.consumer(),
                  BaselineTarget.KPSS_V1.curriculumVersionId(),
                  o.pageSize(),
                  o.lagRetries(),
                  Duration.ofSeconds(1),
                  Clock.systemUTC(),
                  SAMPLE_SEED,
                  SAMPLE_CAP,
                  o.testProfile() ? LearningParityReport.Profile.TEST_PROFILE : LearningParityReport.Profile.REAL_DATA),
              d -> Thread.sleep(d.toMillis()));
      LearningParityReconciler.RunResult run = reconciler.run();
      LearningParityReport report = run.report();
      String full = report.toJson();
      Files.writeString(o.out(), full, StandardCharsets.UTF_8);
      Files.writeString(o.sampleOut(), run.humanReviewSampleJson(), StandardCharsets.UTF_8);

      Map<String, Object> result = new LinkedHashMap<>();
      result.put("verdict", report.verdict().name());
      result.put("legacyLearners", report.legacyLearners());
      result.put("compared", report.compared());
      Map<String, Object> nc = new LinkedHashMap<>();
      report.notCompared().forEach((k, v) -> nc.put(k.name(), v));
      result.put("notCompared", nc);
      result.put("lagging", report.lagging());
      result.put("mismatched", report.mismatched());
      result.put("incident", report.incidents());
      result.put("globalFindingCount", report.globalFindingCount());
      result.put("conceptSection", report.conceptSection().name());
      result.put("testProfile", o.testProfile());
      result.put("profile", report.profile().name());
      result.put("artifactSha256", report.toParityReportRow(1).artifactSha256());
      result.put("humanReviewSample", HumanReviewSample.LABEL);
      if (o.record()) {
        UUID id = LearningParityReconciler.record(stores.shadowCursors(), report);
        result.put("reportId", id.toString());
      } else {
        result.put("reportId", null);
      }
      out.println(RESULT_PREFIX + JSON.writeValueAsString(result));
      return switch (report.verdict()) {
        case CLEAN -> EXIT_CLEAN;
        case NO_COMPARABLE_LEARNERS -> EXIT_NO_COMPARABLE_LEARNERS;
        case MISMATCH, INCIDENT, LAGGING -> EXIT_DRIFT;
      };
    } catch (Exception failure) {
      // the failure's type and message only (driver / pool / HTTP messages never carry a secret)
      err.println("learning-parity: failed: " + failure.getClass().getSimpleName() + ": " + failure.getMessage());
      return EXIT_FAILED;
    } finally {
      if (ke != null) ke.close();
    }
  }
}
