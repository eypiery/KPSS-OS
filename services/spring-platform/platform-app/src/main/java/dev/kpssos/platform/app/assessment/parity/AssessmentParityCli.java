package dev.kpssos.platform.app.assessment.parity;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.assessment.backfill.HttpHistoricalBaselineClient;
import dev.kpssos.platform.assessment.AssessmentModule;
import dev.kpssos.platform.assessment.AssessmentProperties;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import dev.kpssos.platform.assessment.parity.AssessmentParityReconciler;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport;
import dev.kpssos.platform.assessment.parity.GradingParitySource;
import dev.kpssos.platform.assessment.parity.GradingParitySource.GradingFixtureAttempt;
import dev.kpssos.platform.assessment.parity.GradingParitySource.PinnedLookup;
import dev.kpssos.platform.assessment.parity.GradingParitySource.PinnedQuestionEntry;
import dev.kpssos.platform.assessment.parity.JdbcAssessmentParityStore;
import dev.kpssos.platform.assessment.parity.LegacyTrendSource;
import dev.kpssos.platform.assessment.persistence.JdbcGradingKeySource;
import dev.kpssos.platform.assessment.persistence.JdbcPinnedQuestionCatalog;
import dev.kpssos.platform.assessment.trend.JdbcTrendCandidateSource;
import dev.kpssos.platform.assessment.trend.TrendInputProjection;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.io.PrintStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * W9-R — the OPERATOR entry point of the Assessment parity reconciliation (WAVE9_EXECUTION_BRIEF §4 W9-R): an explicit,
 * local-only, one-shot command, never wired into the Spring application, never scheduled, OFF unless {@code --enable} is
 * given.
 *
 * <pre>
 * java -cp &lt;platform-app classpath&gt; dev.kpssos.platform.app.assessment.parity.AssessmentParityCli --enable
 *     [--historical] [--grading] [--trend]
 *     [--baseline-url http://127.0.0.1:&lt;exams-api port&gt;]      (env KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL)
 *     [--backfill-jdbc-url jdbc:postgresql://127.0.0.1:&lt;port&gt;/&lt;db&gt; --backfill-user kpss_assessment_backfill]
 *                                                              (env KPSS_ASSESSMENT_PARITY_BACKFILL_PASSWORD)
 *     [--run-key &lt;backfill run key&gt;] [--page-size 1..20]
 *     [--trend-url http://127.0.0.1:&lt;exams-api port&gt;]         (env KPSS_CORE_TO_EXAMS_CREDENTIAL)
 *     [--assessment-jdbc-url ... --assessment-user ... --grader-jdbc-url ... --grader-user ...]
 *                                                              (envs KPSS_ASSESSMENT_PARITY_DB_PASSWORD, KPSS_ASSESSMENT_PARITY_GRADER_PASSWORD)
 *     [--grading-fixtures &lt;w9-grading-fixtures.v1.json&gt; --pinned-fixture &lt;pinned-baseline-questions.v1.json&gt;]
 *     --out &lt;report.json&gt;
 * </pre>
 *
 * Every URL must name ONE loopback host; passwords and credentials come only from the environment, never from an
 * argument. Exit codes: {@code 0} CLEAN, {@code 1} not clean ({@code DRIFT}, {@code AMBIGUOUS}, {@code
 * SKIPPED_INELIGIBLE}), {@code 2} refused (incomplete, unknown or non-local arguments, missing secret), {@code 3}
 * failed, {@code 4} {@code NO_COMPARABLE_LEARNERS}.
 */
public final class AssessmentParityCli {

  public static final int EXIT_CLEAN = 0;
  public static final int EXIT_NOT_CLEAN = 1;
  public static final int EXIT_REFUSED = 2;
  public static final int EXIT_FAILED = 3;
  public static final int EXIT_NO_COMPARABLE_LEARNERS = 4;

  public static final String RESULT_PREFIX = "ASSESSMENT-PARITY ";
  public static final String BASELINE_CREDENTIAL_ENV = "KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL";
  public static final String BACKFILL_PASSWORD_ENV = "KPSS_ASSESSMENT_PARITY_BACKFILL_PASSWORD";
  public static final String ASSESSMENT_PASSWORD_ENV = "KPSS_ASSESSMENT_PARITY_DB_PASSWORD";
  public static final String GRADER_PASSWORD_ENV = "KPSS_ASSESSMENT_PARITY_GRADER_PASSWORD";
  public static final String TREND_CREDENTIAL_ENV = "KPSS_CORE_TO_EXAMS_CREDENTIAL";
  public static final String BASELINE_CALLER_ID = AssessmentProperties.DEFAULT_BASELINE_CALLER_ID;
  public static final String TREND_CALLER_ID = "core";

  private static final Set<String> FLAGS = Set.of("--enable", "--historical", "--grading", "--trend");
  private static final Set<String> VALUED =
      Set.of(
          "--baseline-url",
          "--trend-url",
          "--backfill-jdbc-url",
          "--backfill-user",
          "--assessment-jdbc-url",
          "--assessment-user",
          "--grader-jdbc-url",
          "--grader-user",
          "--run-key",
          "--page-size",
          "--grading-fixtures",
          "--pinned-fixture",
          "--out");
  private static final Pattern LOCAL_JDBC =
      Pattern.compile("^jdbc:postgresql://(127\\.0\\.0\\.1|localhost|\\[::1\\])(:[0-9]{1,5})?/[A-Za-z0-9_\\-]{1,63}(\\?[^#]*)?$");
  static final Set<String> ALLOWED_QUERY_PARAMETERS =
      Set.of("sslmode", "applicationname", "connecttimeout", "sockettimeout", "logintimeout", "loggerlevel");
  private static final Set<String> LOOPBACK = Set.of("127.0.0.1", "localhost", "[::1]", "::1");
  private static final ObjectMapper JSON = new ObjectMapper();

  private AssessmentParityCli() {}

  /** A refusal before any connection is opened. */
  static final class Refused extends RuntimeException {
    Refused(String message) {
      super(message);
    }
  }

  record Options(
      boolean historical,
      boolean grading,
      boolean trend,
      URI baselineUrl,
      URI trendUrl,
      String backfillJdbcUrl,
      String backfillUser,
      String assessmentJdbcUrl,
      String assessmentUser,
      String graderJdbcUrl,
      String graderUser,
      String runKey,
      int pageSize,
      Path gradingFixtures,
      Path pinnedFixture,
      Path out) {}

  public static void main(String[] args) {
    System.exit(run(List.of(args), System::getenv, System.out, System.err));
  }

  /** Parses and validates {@code args}; refuses (without connecting) anything incomplete, unknown or non-local. */
  static Options parse(List<String> args) {
    boolean enabled = false;
    boolean historical = false;
    boolean grading = false;
    boolean trend = false;
    Map<String, String> values = new HashMap<>();
    for (int i = 0; i < args.size(); i++) {
      String a = args.get(i);
      if (FLAGS.contains(a)) {
        enabled |= a.equals("--enable");
        historical |= a.equals("--historical");
        grading |= a.equals("--grading");
        trend |= a.equals("--trend");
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
      throw new Refused("the Assessment parity CLI is off by default: pass --enable to run it");
    }
    if (!historical && !grading && !trend) {
      throw new Refused("at least one check (--historical, --grading, --trend) is required");
    }
    if (!values.containsKey("--out")) {
      throw new Refused("--out is required");
    }
    if (historical || trend) {
      for (String required : List.of("--baseline-url", "--backfill-jdbc-url", "--backfill-user")) {
        if (!values.containsKey(required)) {
          throw new Refused(required + " is required when --historical or --trend is enabled");
        }
      }
    }
    String runKey = values.get("--run-key");
    if (historical) {
      if (runKey == null || runKey.isBlank() || runKey.length() > HistoricalBackfillService.MAX_RUN_KEY_LENGTH) {
        throw new Refused("--run-key (1.." + HistoricalBackfillService.MAX_RUN_KEY_LENGTH + " chars) is required when --historical is enabled");
      }
    } else if (runKey != null && (runKey.isBlank() || runKey.length() > HistoricalBackfillService.MAX_RUN_KEY_LENGTH)) {
      throw new Refused("--run-key must be 1.." + HistoricalBackfillService.MAX_RUN_KEY_LENGTH + " characters");
    }
    if (grading) {
      for (String required : List.of("--grading-fixtures", "--pinned-fixture")) {
        if (!values.containsKey(required)) {
          throw new Refused(required + " is required when --grading is enabled");
        }
      }
    }
    boolean hasAssessment = values.containsKey("--assessment-jdbc-url") || values.containsKey("--assessment-user");
    boolean hasGrader = values.containsKey("--grader-jdbc-url") || values.containsKey("--grader-user");
    if (values.containsKey("--assessment-jdbc-url") != values.containsKey("--assessment-user")) {
      throw new Refused("--assessment-jdbc-url and --assessment-user go together");
    }
    if (values.containsKey("--grader-jdbc-url") != values.containsKey("--grader-user")) {
      throw new Refused("--grader-jdbc-url and --grader-user go together");
    }
    if (hasAssessment != hasGrader) {
      throw new Refused("--assessment-* and --grader-* database options go together");
    }

    return new Options(
        historical,
        grading,
        trend,
        values.containsKey("--baseline-url") ? localBaseUrl(values.get("--baseline-url"), "--baseline-url") : null,
        values.containsKey("--trend-url") ? localBaseUrl(values.get("--trend-url"), "--trend-url") : null,
        values.containsKey("--backfill-jdbc-url") ? localJdbc(values.get("--backfill-jdbc-url"), "--backfill-jdbc-url") : null,
        values.get("--backfill-user"),
        values.containsKey("--assessment-jdbc-url") ? localJdbc(values.get("--assessment-jdbc-url"), "--assessment-jdbc-url") : null,
        values.get("--assessment-user"),
        values.containsKey("--grader-jdbc-url") ? localJdbc(values.get("--grader-jdbc-url"), "--grader-jdbc-url") : null,
        values.get("--grader-user"),
        runKey,
        integer(values.getOrDefault("--page-size", String.valueOf(HistoricalBaselinePage.MAX_USERS)), "--page-size", 1, HistoricalBaselinePage.MAX_USERS),
        values.containsKey("--grading-fixtures") ? Path.of(values.get("--grading-fixtures")) : null,
        values.containsKey("--pinned-fixture") ? Path.of(values.get("--pinned-fixture")) : null,
        Path.of(values.get("--out")));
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

  static URI localBaseUrl(String url, String flag) {
    URI uri;
    try {
      uri = URI.create(url);
    } catch (IllegalArgumentException e) {
      throw new Refused(flag + " is not a URI");
    }
    String host = uri.getHost() == null ? null : uri.getHost().toLowerCase(Locale.ROOT);
    if (!"http".equals(uri.getScheme())
        || host == null
        || !LOOPBACK.contains(host)
        || uri.getUserInfo() != null
        || uri.getQuery() != null
        || uri.getFragment() != null) {
      throw new Refused(flag + " must be http://<loopback host>[:port][/path] (local-only)");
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

  /** The whole command; returns the exit code. */
  public static int run(List<String> args, Function<String, String> env, PrintStream out, PrintStream err) {
    Options o;
    String baselineCredential = null;
    String backfillPassword = null;
    String assessmentPassword = null;
    String graderPassword = null;
    String trendCredential = null;
    try {
      o = parse(args);
      if (o.baselineUrl() != null) {
        baselineCredential = secret(env, BASELINE_CREDENTIAL_ENV);
      }
      if (o.backfillJdbcUrl() != null) {
        backfillPassword = secret(env, BACKFILL_PASSWORD_ENV);
      }
      if (o.assessmentJdbcUrl() != null) {
        assessmentPassword = secret(env, ASSESSMENT_PASSWORD_ENV);
        graderPassword = secret(env, GRADER_PASSWORD_ENV);
      }
      if (o.trendUrl() != null) {
        trendCredential = secret(env, TREND_CREDENTIAL_ENV);
      }
    } catch (Refused refused) {
      err.println("assessment-parity: " + refused.getMessage());
      return EXIT_REFUSED;
    }

    ContextBoundDataSource backfillDs = null;
    ContextBoundDataSource assessmentDs = null;
    ContextBoundDataSource graderDs = null;
    try {
      if (o.backfillJdbcUrl() != null) {
        backfillDs =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(
                    AssessmentModule.BACKFILL_CONTEXT_NAME, o.backfillJdbcUrl(), AssessmentSchema.CANONICAL, o.backfillUser(), backfillPassword, 2));
      }
      if (o.assessmentJdbcUrl() != null) {
        assessmentDs =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(
                    AssessmentModule.CONTEXT_NAME, o.assessmentJdbcUrl(), AssessmentSchema.CANONICAL, o.assessmentUser(), assessmentPassword, 2));
        graderDs =
            ContextBoundDataSource.create(
                new ContextBoundDataSource.Spec(
                    AssessmentModule.GRADER_CONTEXT_NAME, o.graderJdbcUrl(), AssessmentSchema.CANONICAL, o.graderUser(), graderPassword, 2));
      }

      HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
      HttpHistoricalBaselineClient baselineClient =
          o.baselineUrl() == null
              ? null
              : new HttpHistoricalBaselineClient(o.baselineUrl(), BASELINE_CALLER_ID, baselineCredential, o.pageSize(), http, JSON);
      LegacyTrendSource legacyTrend =
          o.trendUrl() == null ? null : new HttpLegacyTrendClient(o.trendUrl(), TREND_CALLER_ID, trendCredential, http, JSON);
      JdbcAssessmentParityStore parityStore = backfillDs == null ? null : new JdbcAssessmentParityStore(backfillDs.dataSource());
      TrendInputProjection trendProjection =
          (o.trend() && backfillDs != null) ? new TrendInputProjection(new JdbcTrendCandidateSource(backfillDs.dataSource())) : null;

      List<GradingFixtureAttempt> gradingFixtures = List.of();
      PinnedLookup pinnedLookup = null;
      if (o.grading()) {
        gradingFixtures = GradingParitySource.parseFixtures(Files.readAllBytes(o.gradingFixtures()));
        Map<String, PinnedQuestionEntry> index = GradingParitySource.parsePinnedFixture(Files.readAllBytes(o.pinnedFixture()));
        if (assessmentDs != null && graderDs != null) {
          pinnedLookup =
              GradingParitySource.fromDatabase(
                  index,
                  new JdbcPinnedQuestionCatalog(assessmentDs.dataSource(), JSON),
                  new JdbcGradingKeySource(graderDs.dataSource()));
        } else {
          pinnedLookup = id -> java.util.Optional.ofNullable(index.get(id));
        }
      }

      BaselineTarget target = BaselineTarget.KPSS_V1;
      AssessmentParityReconciler reconciler =
          new AssessmentParityReconciler(
              baselineClient,
              parityStore,
              trendProjection,
              legacyTrend,
              gradingFixtures,
              pinnedLookup,
              new AssessmentParityReconciler.Options(
                  o.runKey(),
                  o.pageSize(),
                  o.historical(),
                  o.grading(),
                  o.trend(),
                  new BaselineAttribution(target.examVersionId(), target::baselinePreparationId),
                  ScoringRule.netWrongPenalty(4, ScoringRule.NET_SCALE)));

      AssessmentParityReport report = reconciler.run();
      report.writeTo(o.out());

      Map<String, Object> summary = new LinkedHashMap<>();
      summary.put("verdict", report.verdict().name());
      summary.put("runKey", report.runKey());
      summary.put("checks", Map.of("historical", report.historicalChecked(), "grading", report.gradingChecked(), "trend", report.trendChecked()));
      summary.put("sourceUsers", report.sourceUsers());
      summary.put("comparedUsers", report.comparedUsers());
      summary.put("skippedIneligibleUsers", report.skippedIneligibleUsers());
      summary.put("skippedExams", report.skippedExams());
      summary.put("unaccountedUsers", report.unaccountedUsers());
      summary.put("driftedUsers", report.driftedUsers());
      summary.put("ambiguousUsers", report.ambiguousUsers());
      summary.put("globalFindings", report.globalFindings().size());
      summary.put("grading", report.grading() == null ? null : Map.of("checked", report.grading().checked(), "passed", report.grading().passed(), "mismatches", report.grading().mismatches()));
      summary.put("artifactSha256", report.artifactSha256());
      summary.put("reportPath", o.out().toString());
      out.println(RESULT_PREFIX + JSON.writeValueAsString(summary));

      return switch (report.verdict()) {
        case CLEAN -> EXIT_CLEAN;
        case NO_COMPARABLE_LEARNERS -> EXIT_NO_COMPARABLE_LEARNERS;
        case DRIFT, AMBIGUOUS, SKIPPED_INELIGIBLE -> EXIT_NOT_CLEAN;
      };
    } catch (Exception failure) {
      err.println("assessment-parity: failed: " + failure.getClass().getSimpleName() + ": " + failure.getMessage());
      return EXIT_FAILED;
    } finally {
      if (graderDs != null) graderDs.close();
      if (assessmentDs != null) assessmentDs.close();
      if (backfillDs != null) backfillDs.close();
    }
  }
}
