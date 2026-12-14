package dev.kpssos.platform.app.planner.parity;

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
 * W8-K — the CLI's refusals, before any connection (WAVE8_EXECUTION_BRIEF §2 T12 "a local-only URL guard"): off unless
 * {@code --enable}; every required argument; one loopback host per URL (no credentials, no target-overriding JDBC
 * parameter, no second host); an explicit ISO {@code --as-of}; the secrets from the environment only.
 */
class PlannerParityCliTest {

  static final String LOCAL = "jdbc:postgresql://127.0.0.1:54371/planner";

  static List<String> args(String... overrides) {
    List<String> a = new ArrayList<>(List.of(
        "--enable", "--baseline-url", "http://127.0.0.1:4100", "--planner-jdbc-url", LOCAL, "--planner-user", "kpss_planner_app",
        "--backbone-jdbc-url", LOCAL, "--backbone-user", "reader", "--consumer", "planner-shadow", "--run-key", "run-1",
        "--as-of", "2026-07-20", "--program-corpus", "corpus.json", "--out", "report.json"));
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
    return PlannerParityCli.run(args, env::get, new PrintStream(new ByteArrayOutputStream()), new PrintStream(err, true, StandardCharsets.UTF_8));
  }

  @Test
  void a_complete_local_command_parses() {
    PlannerParityCli.Options o = PlannerParityCli.parse(args());
    assertThat(o.pageSize()).isEqualTo(10);
    assertThat(o.lagRetries()).isEqualTo(3);
    assertThat(o.record()).isFalse();
    assertThat(o.asOf()).hasToString("2026-07-20");
    assertThat(PlannerParityCli.parse(args("--baseline-url", "http://[::1]:4100/planner")).baselineUrl().getHost()).isEqualTo("[::1]");
  }

  @Test
  void it_is_off_by_default_and_refuses_an_incomplete_or_unknown_command() {
    List<String> disabled = args();
    disabled.remove("--enable");
    assertThatThrownBy(() -> PlannerParityCli.parse(disabled)).isInstanceOf(PlannerParityCli.Refused.class).hasMessageContaining("off by default");
    for (String required : List.of("--baseline-url", "--planner-jdbc-url", "--backbone-jdbc-url", "--consumer", "--run-key", "--as-of", "--program-corpus", "--out")) {
      assertThatThrownBy(() -> PlannerParityCli.parse(args(required, null))).as(required).hasMessageContaining(required + " is required");
    }
    List<String> unknown = args();
    unknown.add("--url");
    assertThatThrownBy(() -> PlannerParityCli.parse(unknown)).hasMessageContaining("unknown argument --url");
    List<String> twice = args();
    twice.addAll(List.of("--consumer", "x"));
    assertThatThrownBy(() -> PlannerParityCli.parse(twice)).hasMessageContaining("given twice");
    assertThatThrownBy(() -> PlannerParityCli.parse(args("--as-of", "20.07.2026"))).hasMessageContaining("--as-of");
    assertThatThrownBy(() -> PlannerParityCli.parse(args("--page-size", "11"))).hasMessageContaining("--page-size");
  }

  @Test
  void every_url_must_name_one_loopback_host() {
    for (String bad : List.of(
        "jdbc:postgresql://db.example.com:5432/planner",
        "jdbc:postgresql://127.0.0.1:5432/planner?host=db.example.com",
        "jdbc:postgresql://127.0.0.1,db.example.com/planner",
        "jdbc:postgresql://user:pw@127.0.0.1/planner",
        "jdbc:mysql://127.0.0.1/planner")) {
      assertThatThrownBy(() -> PlannerParityCli.localJdbc(bad, "--planner-jdbc-url")).as(bad).isInstanceOf(PlannerParityCli.Refused.class);
      assertThatThrownBy(() -> PlannerParityCli.parse(args("--backbone-jdbc-url", bad))).as(bad).isInstanceOf(PlannerParityCli.Refused.class);
    }
    assertThat(PlannerParityCli.localJdbc(LOCAL + "?sslmode=disable&ApplicationName=w8k", "--planner-jdbc-url")).endsWith("w8k");
    for (String bad : List.of("http://planner.example.com:4100", "https://127.0.0.1:4100", "http://u:p@127.0.0.1:4100", "http://127.0.0.1:4100/?x=1")) {
      assertThatThrownBy(() -> PlannerParityCli.localBaseUrl(bad)).as(bad).isInstanceOf(PlannerParityCli.Refused.class);
    }
  }

  @Test
  void a_refusal_or_a_missing_secret_exits_2_without_connecting() {
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    assertThat(run(args("--planner-jdbc-url", "jdbc:postgresql://db.example.com/planner"), Map.of(), err)).isEqualTo(PlannerParityCli.EXIT_REFUSED);
    assertThat(err.toString(StandardCharsets.UTF_8)).contains("--planner-jdbc-url");
    ByteArrayOutputStream err2 = new ByteArrayOutputStream();
    Map<String, String> partial = Map.of(PlannerParityCli.BASELINE_CREDENTIAL_ENV, "c", PlannerParityCli.PLANNER_PASSWORD_ENV, "p");
    assertThat(run(args(), partial, err2)).isEqualTo(PlannerParityCli.EXIT_REFUSED);
    assertThat(err2.toString(StandardCharsets.UTF_8)).contains(PlannerParityCli.BACKBONE_PASSWORD_ENV + " is not set").doesNotContain("=p");
  }
}
