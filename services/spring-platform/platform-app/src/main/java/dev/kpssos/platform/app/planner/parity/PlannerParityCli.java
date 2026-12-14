package dev.kpssos.platform.app.planner.parity;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.planner.HttpPlannerBaselineClient;
import dev.kpssos.platform.app.planner.PlannerCompositionAssembly;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.planner.PlannerSchema;
import dev.kpssos.platform.planner.domain.program.ProgramSliceV1;
import dev.kpssos.platform.planner.parity.PlannerParityReconciler;
import dev.kpssos.platform.planner.parity.PlannerParityReport;
import dev.kpssos.platform.planner.parity.ProgramSliceCorpus;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import java.io.PrintStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * W8-K — the OPERATOR entry point of the §M33 Planner reconciliation (WAVE8_EXECUTION_BRIEF §2 T12, §4 W8-K): an explicit,
 * local-only, one-shot command, never wired into the application, never scheduled, OFF unless {@code --enable} is given.
 * A plain {@code main} with no Spring context and no bean. It is built through W8-H's {@link PlannerCompositionAssembly}
 * (the {@code planner.get-planner-baseline} v1 client and the W8-E stores over the Planner RUNTIME role), plus a read-only
 * backbone reader for the recorded facts; the reconciler itself sees ports and stores only.
 *
 * <pre>
 * java -cp &lt;platform-app classpath&gt; dev.kpssos.platform.app.planner.parity.PlannerParityCli --enable
 *     --baseline-url http://127.0.0.1:&lt;planner-api port&gt;     (credential: env KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL)
 *     --planner-jdbc-url jdbc:postgresql://127.0.0.1:&lt;port&gt;/&lt;db&gt; --planner-user &lt;runtime role&gt;
 *                                                        (password: env KPSS_PLANNER_PARITY_DB_PASSWORD)
 *     --backbone-jdbc-url jdbc:postgresql://127.0.0.1:&lt;port&gt;/&lt;db&gt; --backbone-user &lt;read-only role&gt;
 *                                                        (password: env KPSS_PLANNER_PARITY_BACKBONE_PASSWORD)
 *     --consumer &lt;shadow consumer name&gt; --run-key &lt;backfill run key&gt; --as-of &lt;YYYY-MM-DD&gt;
 *     --program-corpus &lt;W8-Q planner-differential-corpus.json&gt; --out &lt;report.json&gt;
 *     [--record] [--page-size 1..10] [--lag-retries n]
 * </pre>
 *
 * Every URL must name ONE loopback host; passwords and the credential come only from the environment, never from an
 * argument. {@code --as-of} is explicit (no wall clock: the ledger's {@code blocked} set depends on it). Exit codes:
 * {@code 0} CLEAN, {@code 1} not clean ({@code DRIFT}, or {@code NOT_COMPARED} when a learner still lags after the
 * retries — never recorded, because V020 lists only the three settled verdicts), {@code 2} refused (incomplete, unknown or
 * non-local arguments, a missing secret), {@code 3} failed, {@code 4} {@code NO_COMPARABLE_LEARNERS}. Standard output
 * carries exactly one {@code PLANNER-PARITY <json>} line.
 */
public final class PlannerParityCli {

  public static final int EXIT_CLEAN = 0;
  public static final int EXIT_NOT_CLEAN = 1;
  public static final int EXIT_REFUSED = 2;
  public static final int EXIT_FAILED = 3;
  public static final int EXIT_NO_COMPARABLE_LEARNERS = 4;

  public static final String RESULT_PREFIX = "PLANNER-PARITY ";
  public static final String BASELINE_CREDENTIAL_ENV = "KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL";
  public static final String PLANNER_PASSWORD_ENV = "KPSS_PLANNER_PARITY_DB_PASSWORD";
  public static final String BACKBONE_PASSWORD_ENV = "KPSS_PLANNER_PARITY_BACKBONE_PASSWORD";
  /** The only caller id {@code PLANNER_BASELINE_ONLY_CALLER_IDS} admits (T6). */
  public static final String CALLER_ID = "platform-planner";
  /** At most this many not-clean learners go into the recorded summary (the artifact holds them all). */
  public static final int SUMMARY_LEARNERS = 50;

  private static final Set<String> FLAGS = Set.of("--enable", "--record");
  private static final Set<String> VALUED =
      Set.of(
          "--baseline-url", "--planner-jdbc-url", "--planner-user", "--backbone-jdbc-url", "--backbone-user", "--consumer", "--run-key",
          "--as-of", "--program-corpus", "--out", "--page-size", "--lag-retries");
  private static final List<String> REQUIRED =
      List.of(
          "--baseline-url", "--planner-jdbc-url", "--planner-user", "--backbone-jdbc-url", "--backbone-user", "--consumer", "--run-key",
          "--as-of", "--program-corpus", "--out");
  private static final Pattern LOCAL_JDBC =
      Pattern.compile("^jdbc:postgresql://(127\\.0\\.0\\.1|localhost|\\[::1\\])(:[0-9]{1,5})?/[A-Za-z0-9_\\-]{1,63}(\\?[^#]*)?$");
  /** The only JDBC query parameters accepted (lower-cased): every other one could override the connection target. */
  static final Set<String> ALLOWED_QUERY_PARAMETERS =
      Set.of("sslmode", "applicationname", "connecttimeout", "sockettimeout", "logintimeout", "loggerlevel");
  private static final Set<String> LOOPBACK = Set.of("127.0.0.1", "localhost", "[::1]", "::1");
  private static final ObjectMapper JSON = new ObjectMapper();

  private PlannerParityCli() {}

  /** A refusal before any connection is opened. */
  static final class Refused extends RuntimeException {
    Refused(String message) {
      super(message);
    }
  }

  record Options(
      URI baselineUrl,
      String plannerJdbcUrl,
      String plannerUser,
      String backboneJdbcUrl,
      String backboneUser,
      String consumer,
      String runKey,
      LocalDate asOf,
      Path programCorpus,
      Path out,
      boolean record,
      int pageSize,
      int lagRetries) {}

  public static void main(String[] args) {
    System.exit(run(List.of(args), System::getenv, System.out, System.err));
  }

  /** Parses and validates {@code args}; refuses (without connecting) anything incomplete, unknown or non-local. */
  static Options parse(List<String> args) {
    boolean enabled = false;
    boolean record = false;
    Map<String, String> values = new HashMap<>();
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
      throw new Refused("the Planner parity CLI is off by default: pass --enable to run it");
    }
    for (String required : REQUIRED) {
      if (!values.containsKey(required)) {
        throw new Refused(required + " is required");
      }
    }
    LocalDate asOf;
    try {
      asOf = LocalDate.parse(values.get("--as-of"));
    } catch (DateTimeParseException e) {
      throw new Refused("--as-of must be an ISO date (YYYY-MM-DD)");
    }
    String consumer = values.get("--consumer");
    String runKey = values.get("--run-key");
    if (consumer.isBlank() || consumer.length() > 200 || runKey.isBlank() || runKey.length() > 200) {
      throw new Refused("--consumer and --run-key must be 1-200 characters");
    }
    return new Options(
        localBaseUrl(values.get("--baseline-url")),
        localJdbc(values.get("--planner-jdbc-url"), "--planner-jdbc-url"),
        values.get("--planner-user"),
        localJdbc(values.get("--backbone-jdbc-url"), "--backbone-jdbc-url"),
        values.get("--backbone-user"),
        consumer,
        runKey,
        asOf,
        Path.of(values.get("--program-corpus")),
        Path.of(values.get("--out")),
        record,
        integer(values.getOrDefault("--page-size", "10"), "--page-size", 1, 10),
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
          throw new Refused(flag + " carries a query parameter outside the allow-list " + new TreeSet<>(ALLOWED_QUERY_PARAMETERS));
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
      if (n < min || n > max) {
        throw new Refused(flag + " must be " + min + ".." + max);
      }
      return n;
    } catch (NumberFormatException e) {
      throw new Refused(flag + " must be an integer");
    }
  }

  private static String secret(Function<String, String> env, String name) {
    String v = env.apply(name);
    if (v == null || v.isEmpty()) {
      throw new Refused(name + " is not set");
    }
    return v;
  }

  /** The backbone read pool: read-only, two connections, the caller's narrow role. */
  static HikariDataSource backbonePool(String url, String user, String password) {
    HikariConfig c = new HikariConfig();
    c.setJdbcUrl(url);
    c.setUsername(user);
    c.setPassword(password);
    c.setReadOnly(true);
    c.setMaximumPoolSize(2);
    c.setMinimumIdle(0);
    c.setPoolName("planner-parity-backbone-reader");
    return new HikariDataSource(c);
  }

  /** The whole command; returns the exit code. */
  static int run(List<String> args, Function<String, String> env, PrintStream out, PrintStream err) {
    Options o;
    String credential;
    String plannerPassword;
    String backbonePassword;
    try {
      o = parse(args);
      credential = secret(env, BASELINE_CREDENTIAL_ENV);
      plannerPassword = secret(env, PLANNER_PASSWORD_ENV);
      backbonePassword = secret(env, BACKBONE_PASSWORD_ENV);
    } catch (Refused refused) {
      err.println("planner-parity: " + refused.getMessage());
      return EXIT_REFUSED;
    }
    try (ContextBoundDataSource planner =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(PlannerModule.CONTEXT_NAME, o.plannerJdbcUrl(), PlannerSchema.CANONICAL, o.plannerUser(), plannerPassword, 2));
        HikariDataSource backbone = backbonePool(o.backboneJdbcUrl(), o.backboneUser(), backbonePassword)) {
      ProgramSliceCorpus corpus = ProgramSliceCorpus.parse(Files.readAllBytes(o.programCorpus()));
      HttpPlannerBaselineClient baseline = PlannerCompositionAssembly.baselineClient(o.baselineUrl(), CALLER_ID, credential, o.pageSize(), JSON);
      PlannerStores stores = PlannerCompositionAssembly.stores(planner.dataSource());
      PlannerParityReconciler reconciler =
          new PlannerParityReconciler(
              baseline,
              stores.mirrors(),
              stores.sealedDays(),
              stores.shadowCursors(),
              stores.backfill(),
              stores.parity(),
              new BackbonePlannerTaskFacts(backbone, JSON),
              ProgramSliceV1.load(),
              corpus,
              new PlannerParityReconciler.Options(o.consumer(), o.runKey(), o.pageSize(), o.asOf(), o.lagRetries(), Duration.ofSeconds(1)),
              d -> Thread.sleep(d.toMillis()));
      PlannerParityReport report = reconciler.run();
      Files.writeString(o.out(), report.toJson(), StandardCharsets.UTF_8);

      Map<String, Object> result = new LinkedHashMap<>();
      result.put("verdict", report.verdict().name());
      result.put("legacyLearners", report.legacyLearners());
      result.put("compared", report.compared());
      result.put("notCompared", report.notCompared());
      Map<String, Object> reasons = new LinkedHashMap<>();
      report.notComparedByReason().forEach((k, v) -> reasons.put(k.name(), v));
      result.put("notComparedByReason", reasons);
      result.put("driftedLearners", report.driftedLearners());
      result.put("globalFindings", report.globalFindings().size());
      Map<String, Object> byCheck = new LinkedHashMap<>();
      report.driftByCheck().forEach((k, v) -> byCheck.put(k.name(), v));
      result.put("driftByCheck", byCheck);
      result.put("informational", report.informational());
      result.put("corpusSha256", corpus.sha256());
      result.put("artifactSha256", report.artifactSha256());
      if (o.record() && report.recordable()) {
        UUID id = stores.parity().recordParityReport(report.toParityReport(SUMMARY_LEARNERS));
        result.put("reportId", id.toString());
      } else {
        if (o.record()) {
          err.println("planner-parity: a NOT_COMPARED (lagging) run is not recorded");
        }
        result.put("reportId", null);
      }
      out.println(RESULT_PREFIX + JSON.writeValueAsString(result));
      return switch (report.verdict()) {
        case CLEAN -> EXIT_CLEAN;
        case NO_COMPARABLE_LEARNERS -> EXIT_NO_COMPARABLE_LEARNERS;
        case DRIFT, NOT_COMPARED -> EXIT_NOT_CLEAN;
      };
    } catch (Exception failure) {
      // the failure's type and message only (driver / pool / HTTP messages never carry a secret)
      err.println("planner-parity: failed: " + failure.getClass().getSimpleName() + ": " + failure.getMessage());
      return EXIT_FAILED;
    }
  }
}
