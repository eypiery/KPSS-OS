package dev.kpssos.platform.app.assessment.parity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * W9-R — CLI refusals before any connection (WAVE9_EXECUTION_BRIEF §4 W9-R): off unless {@code --enable}; at least
 * one check ({@code --historical}, {@code --grading}, {@code --trend}); local-only loopback URLs; secrets from env only.
 */
class AssessmentParityCliTest {

  static final String LOCAL_JDBC = "jdbc:postgresql://127.0.0.1:54371/assessment";

  static List<String> historicalArgs(String... overrides) {
    List<String> a =
        new ArrayList<>(
            List.of(
                "--enable",
                "--historical",
                "--trend",
                "--baseline-url",
                "http://127.0.0.1:4100",
                "--backfill-jdbc-url",
                LOCAL_JDBC,
                "--backfill-user",
                "kpss_assessment_backfill",
                "--run-key",
                "w9r-run-1",
                "--out",
                "report.json"));
    for (int i = 0; i < overrides.length; i += 2) {
      int at = a.indexOf(overrides[i]);
      if (at < 0) {
        a.add(overrides[i]);
        a.add(overrides[i + 1]);
      } else if (overrides[i + 1] == null) {
        a.remove(at + 1);
        a.remove(at);
      } else {
        a.set(at + 1, overrides[i + 1]);
      }
    }
    return a;
  }

  static int run(List<String> args, Map<String, String> env, ByteArrayOutputStream err) {
    return AssessmentParityCli.run(
        args, env::get, new PrintStream(new ByteArrayOutputStream()), new PrintStream(err, true, StandardCharsets.UTF_8));
  }

  @Test
  void a_complete_local_command_parses() {
    AssessmentParityCli.Options o = AssessmentParityCli.parse(historicalArgs());
    assertThat(o.historical()).isTrue();
    assertThat(o.trend()).isTrue();
    assertThat(o.grading()).isFalse();
    assertThat(o.pageSize()).isEqualTo(20);
    assertThat(AssessmentParityCli.parse(historicalArgs("--baseline-url", "http://[::1]:4100/exams")).baselineUrl().getHost())
        .isEqualTo("[::1]");
  }

  @Test
  void it_is_off_by_default_and_refuses_missing_or_unknown_arguments() {
    List<String> disabled = historicalArgs();
    disabled.remove("--enable");
    assertThatThrownBy(() -> AssessmentParityCli.parse(disabled))
        .isInstanceOf(AssessmentParityCli.Refused.class)
        .hasMessageContaining("off by default");

    List<String> noChecks = List.of("--enable", "--out", "report.json");
    assertThatThrownBy(() -> AssessmentParityCli.parse(noChecks))
        .isInstanceOf(AssessmentParityCli.Refused.class)
        .hasMessageContaining("at least one check");

    for (String required : List.of("--baseline-url", "--backfill-jdbc-url", "--run-key", "--out")) {
      assertThatThrownBy(() -> AssessmentParityCli.parse(historicalArgs(required, null)))
          .as(required)
          .hasMessageContaining(required)
          .hasMessageContaining("is required");
    }

    List<String> unknown = historicalArgs();
    unknown.add("--unknown-flag");
    assertThatThrownBy(() -> AssessmentParityCli.parse(unknown)).hasMessageContaining("unknown argument --unknown-flag");

    assertThatThrownBy(() -> AssessmentParityCli.parse(historicalArgs("--page-size", "21"))).hasMessageContaining("--page-size");

    assertThatThrownBy(
            () ->
                AssessmentParityCli.parse(
                    List.of("--enable", "--grading", "--grading-fixtures", "g.json", "--pinned-fixture", "p.json", "--assessment-jdbc-url", LOCAL_JDBC, "--out", "r.json")))
        .hasMessageContaining("--assessment-jdbc-url and --assessment-user go together");
  }

  @Test
  void every_url_must_name_one_loopback_host() {
    for (String bad :
        List.of(
            "jdbc:postgresql://db.example.com:5432/assessment",
            "jdbc:postgresql://127.0.0.1:5432/assessment?host=db.example.com",
            "jdbc:postgresql://127.0.0.1,db.example.com/assessment",
            "jdbc:postgresql://user:pw@127.0.0.1/assessment",
            "jdbc:mysql://127.0.0.1/assessment")) {
      assertThatThrownBy(() -> AssessmentParityCli.localJdbc(bad, "--backfill-jdbc-url"))
          .as(bad)
          .isInstanceOf(AssessmentParityCli.Refused.class);
      assertThatThrownBy(() -> AssessmentParityCli.parse(historicalArgs("--backfill-jdbc-url", bad)))
          .as(bad)
          .isInstanceOf(AssessmentParityCli.Refused.class);
    }
    assertThat(AssessmentParityCli.localJdbc(LOCAL_JDBC + "?sslmode=disable&ApplicationName=w9r", "--backfill-jdbc-url"))
        .endsWith("w9r");

    for (String bad :
        List.of(
            "http://exams.example.com:4100",
            "https://127.0.0.1:4100",
            "http://u:p@127.0.0.1:4100",
            "http://127.0.0.1:4100/?x=1")) {
      assertThatThrownBy(() -> AssessmentParityCli.localBaseUrl(bad, "--baseline-url"))
          .as(bad)
          .isInstanceOf(AssessmentParityCli.Refused.class);
    }
  }

  @Test
  void a_refusal_or_missing_secret_exits_2_without_connecting() {
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    assertThat(run(historicalArgs("--baseline-url", "http://exams.example.com"), Map.of(), err))
        .isEqualTo(AssessmentParityCli.EXIT_REFUSED);
    assertThat(err.toString(StandardCharsets.UTF_8)).contains("--baseline-url");

    ByteArrayOutputStream err2 = new ByteArrayOutputStream();
    Map<String, String> partial = Map.of(AssessmentParityCli.BASELINE_CREDENTIAL_ENV, "cred-secret");
    assertThat(run(historicalArgs(), partial, err2)).isEqualTo(AssessmentParityCli.EXIT_REFUSED);
    assertThat(err2.toString(StandardCharsets.UTF_8))
        .contains(AssessmentParityCli.BACKFILL_PASSWORD_ENV + " is not set")
        .doesNotContain("cred-secret");
  }
}
