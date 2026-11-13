package dev.kpssos.platform.knowledgeengine.parity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.knowledgeengine.shadow.KeShadowConsumer;
import dev.kpssos.platform.knowledgeengine.shadow.ShadowConsumerName;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SimpleDriverDataSource;

/** W5-I — the parity operator entry point refuses, without connecting, everything that is not explicit and local. */
class KeParityCliTest {

  @TempDir Path dir;

  private List<String> args(String... extra) {
    List<String> a =
        new ArrayList<>(
            List.of(
                "--enable",
                "--snapshot-dir",
                dir.toString(),
                "--ke-jdbc-url",
                "jdbc:postgresql://127.0.0.1:5432/ke",
                "--ke-user",
                "kpss_knowledge_engine_app",
                "--out",
                dir.resolve("out.json").toString()));
    a.addAll(List.of(extra));
    return a;
  }

  private static List<String> without(List<String> args, String flag) {
    List<String> out = new ArrayList<>(args);
    int i = out.indexOf(flag);
    out.remove(i);
    if (!flag.equals("--enable")) {
      out.remove(i);
    }
    return out;
  }

  private static List<String> replace(List<String> args, String flag, String value) {
    List<String> out = new ArrayList<>(args);
    out.set(out.indexOf(flag) + 1, value);
    return out;
  }

  private record Run(int code, String out, String err) {}

  private static Run run(List<String> args, Map<String, String> env) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    int code =
        KeParityCli.run(
            args, env::get, new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));
    return new Run(code, out.toString(StandardCharsets.UTF_8), err.toString(StandardCharsets.UTF_8));
  }

  @Test
  void a_complete_local_invocation_parses() {
    KeParityCli.Options o = KeParityCli.parse(args("--record"));
    assertThat(o.record()).isTrue();
    assertThat(KeParityCli.parse(args()).record()).isFalse();
  }

  @Test
  void the_cursor_key_the_reconciler_reads_is_the_canonical_shadow_consumer() {
    // parity main code names the V018 cursor as data (it may not reference the unwired consumer's package)
    assertThat(KeParityReconciler.CANONICAL_CONSUMER).isEqualTo(ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW.value());
    assertThat(KeParityReconciler.GLOBAL_STREAM).isEqualTo(KeShadowConsumer.GLOBAL_STREAM);
    JdbcClient unused = JdbcClient.create(new SimpleDriverDataSource()); // never connects
    assertThatThrownBy(() -> new KeParityReconciler(unused, "Bad Name")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_reconciler_has_no_drain_mode() {
    // draining belongs to the shadow package's assemblers (tests, a future wired operator), never to this entry point
    assertThatThrownBy(() -> KeParityCli.parse(args("--drain-backbone-jdbc-url", "jdbc:postgresql://localhost/bb")))
        .isInstanceOf(KeParityCli.Refused.class)
        .hasMessageContaining("unknown argument");
  }

  @Test
  void it_is_off_by_default() {
    Run r = run(without(args(), "--enable"), Map.of(KeParityCli.KE_PASSWORD_ENV, "x"));
    assertThat(r.code()).isEqualTo(KeParityCli.EXIT_REFUSED);
    assertThat(r.err()).contains("off by default");
    assertThat(r.out()).isEmpty();
  }

  @Test
  void every_required_argument_is_required() {
    for (String flag : List.of("--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out")) {
      assertThatThrownBy(() -> KeParityCli.parse(without(args(), flag))).isInstanceOf(KeParityCli.Refused.class).hasMessageContaining(flag);
    }
  }

  @Test
  void unknown_positional_duplicate_and_valueless_arguments_are_refused() {
    assertThatThrownBy(() -> KeParityCli.parse(args("--force"))).isInstanceOf(KeParityCli.Refused.class).hasMessageContaining("--force");
    assertThatThrownBy(() -> KeParityCli.parse(args("stray"))).isInstanceOf(KeParityCli.Refused.class).hasMessageContaining("positional");
    assertThatThrownBy(() -> KeParityCli.parse(args("--ke-user", "again"))).isInstanceOf(KeParityCli.Refused.class).hasMessageContaining("twice");
    assertThatThrownBy(() -> KeParityCli.parse(args("--out"))).isInstanceOf(KeParityCli.Refused.class).hasMessageContaining("needs a value");
  }

  @Test
  void a_non_local_url_is_refused_before_anything_is_opened_and_never_echoed() {
    for (String url :
        List.of(
            "jdbc:postgresql://db.example.com:5432/ke",
            "jdbc:postgresql://10.0.0.5/ke",
            "jdbc:postgresql://127.0.0.1,db.example.com/ke",
            "jdbc:postgresql://user:pw@127.0.0.1/ke",
            "jdbc:postgresql:///ke",
            "jdbc:mysql://127.0.0.1/ke",
            "postgres://127.0.0.1/ke",
            "jdbc:postgresql://127.0.0.300/ke",
            "jdbc:postgresql://localhost.example.com/ke",
            // pgjdbc lets query parameters override the target: a local authority must not be enough
            "jdbc:postgresql://127.0.0.1:5432/ke?host=db.example.com",
            "jdbc:postgresql://localhost/ke?PGHOST=10.0.0.5",
            "jdbc:postgresql://localhost/ke?PGHOST=10.0.0.5&PGPORT=6543",
            "jdbc:postgresql://127.0.0.1:5432/db?PGHOST=evil.example.com&PGPORT=6543",
            "jdbc:postgresql://localhost/ke?sslmode=disable&Host=db.example.com",
            "jdbc:postgresql://localhost/ke?pgport=6543",
            "jdbc:postgresql://localhost/ke?PGDBNAME=other",
            "jdbc:postgresql://localhost/ke?service=prod",
            "jdbc:postgresql://localhost/ke?socketFactory=x.Y&socketFactoryArg=/tmp/s",
            "jdbc:postgresql://localhost/ke?&host=db.example.com",
            "jdbc:postgresql://localhost/ke?%68ost=db.example.com",
            "jdbc:postgresql://localhost/ke#host=db.example.com")) {
      Run r = run(replace(args(), "--ke-jdbc-url", url), Map.of(KeParityCli.KE_PASSWORD_ENV, "x"));
      assertThat(r.code()).as(url).isEqualTo(KeParityCli.EXIT_REFUSED);
      assertThat(r.err()).as(url).contains("refused").doesNotContain(url);
    }
  }

  @Test
  void local_hosts_are_accepted() {
    for (String url :
        List.of(
            "jdbc:postgresql://localhost/ke",
            "jdbc:postgresql://127.0.0.1:54371/ke",
            "jdbc:postgresql://127.1.2.3/ke?sslmode=disable",
            "jdbc:postgresql://localhost/ke?",
            "jdbc:postgresql://localhost/ke?ApplicationName=ke-parity&SSLMODE=disable&loggerLevel=OFF&connectTimeout=5",
            "jdbc:postgresql://[::1]:5432/ke",
            "jdbc:postgresql://ke.localhost:5432/ke")) {
      assertThat(KeLocalJdbcUrl.requireLocal(url, "test")).isEqualTo(url);
    }
  }

  @Test
  void a_missing_password_or_snapshot_directory_is_refused() {
    Run noPassword = run(args(), Map.of());
    assertThat(noPassword.code()).isEqualTo(KeParityCli.EXIT_REFUSED);
    assertThat(noPassword.err()).contains(KeParityCli.KE_PASSWORD_ENV);
    assertThatThrownBy(() -> KeParityCli.parse(replace(args(), "--snapshot-dir", dir.resolve("missing").toString())))
        .isInstanceOf(KeParityCli.Refused.class);
  }
}
