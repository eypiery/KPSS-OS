package dev.kpssos.platform.foundation.testsupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

/**
 * W6-X0 (WAVE6_EXECUTION_BRIEF §4 "W6-X0") — {@link KillableTcpProxy} against a local {@link ServerSocket} echo server
 * and a REAL PostgreSQL 17 Testcontainer ({@link PostgresSupport}): traffic flows; after {@code kill()} open sockets are
 * reset and new connects fail; connections are counted per client ({@code application_name}); the stall mode accepts
 * and never answers, so a client with a read timeout times out. Fails, never skips, without Docker.
 */
@Timeout(value = 120, unit = TimeUnit.SECONDS)
class KillableTcpProxyTest {

  private static ServerSocket echo;
  private static final List<Socket> ECHO_SOCKETS = new ArrayList<>();

  @BeforeAll
  static void startEcho() throws IOException {
    echo = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    Thread t =
        new Thread(
            () -> {
              while (!echo.isClosed()) {
                try {
                  Socket s = echo.accept();
                  ECHO_SOCKETS.add(s);
                  Thread c =
                      new Thread(
                          () -> {
                            try (InputStream in = s.getInputStream(); OutputStream out = s.getOutputStream()) {
                              byte[] b = new byte[1024];
                              int n;
                              while ((n = in.read(b)) >= 0) {
                                out.write(b, 0, n);
                                out.flush();
                              }
                            } catch (IOException ignored) {
                              // client gone
                            }
                          },
                          "echo-client");
                  c.setDaemon(true);
                  c.start();
                } catch (IOException ignored) {
                  // closed
                }
              }
            },
            "echo-acceptor");
    t.setDaemon(true);
    t.start();
  }

  @AfterAll
  static void stopEcho() throws IOException {
    echo.close();
    for (Socket s : ECHO_SOCKETS) {
      s.close();
    }
  }

  private static String roundTrip(Socket s, String text) throws IOException {
    byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
    s.getOutputStream().write(bytes);
    s.getOutputStream().flush();
    byte[] back = new byte[bytes.length];
    int off = 0;
    while (off < back.length) {
      int n = s.getInputStream().read(back, off, back.length - off);
      if (n < 0) {
        throw new IOException("EOF");
      }
      off += n;
    }
    return new String(back, StandardCharsets.UTF_8);
  }

  /** true when the socket is dead: a write+read fails with an IOException or reads EOF. */
  private static boolean isDead(Socket s) {
    try {
      s.setSoTimeout(5_000);
      s.getOutputStream().write("ping-after-kill".getBytes(StandardCharsets.UTF_8));
      s.getOutputStream().flush();
      return s.getInputStream().read() < 0;
    } catch (SocketTimeoutException e) {
      return false; // still open and silent — not reset
    } catch (IOException e) {
      return true;
    }
  }

  @Test
  void relaysTcpTrafficAndAfterKillResetsOpenSocketsAndRefusesNewConnects() throws Exception {
    try (KillableTcpProxy proxy = KillableTcpProxy.inFrontOf("127.0.0.1", echo.getLocalPort())) {
      Socket a = new Socket(proxy.host(), proxy.port());
      Socket b = new Socket(proxy.host(), proxy.port());
      a.setSoTimeout(5_000);
      b.setSoTimeout(5_000);
      assertThat(roundTrip(a, "hello through the proxy")).isEqualTo("hello through the proxy");
      assertThat(roundTrip(b, "second client, same relay")).isEqualTo("second client, same relay");
      assertThat(proxy.totalConnections()).isEqualTo(2);
      // a plain TCP client sends no PostgreSQL startup message: counted, but unidentified
      assertThat(proxy.connectionsFrom(KillableTcpProxy.UNIDENTIFIED)).isEqualTo(2);

      proxy.kill();
      assertThat(proxy.isKilled()).isTrue();
      assertThat(isDead(a)).as("open socket a reset by kill()").isTrue();
      assertThat(isDead(b)).as("open socket b reset by kill()").isTrue();
      assertThatThrownBy(() -> new Socket(proxy.host(), proxy.port()).close())
          .as("a new connect after kill() is refused")
          .isInstanceOf(ConnectException.class);
      a.close();
      b.close();
    }
  }

  @Test
  void relaysRealPostgresCountsConnectionsPerClientAndKillBreaksOpenAndNewSessions() throws Exception {
    try (KillableTcpProxy proxy = KillableTcpProxy.inFrontOfJdbc(PostgresSupport.adminJdbcUrl())) {
      String db = PostgresSupport.CONTAINER.getDatabaseName();
      String user = PostgresSupport.adminUser();
      String pw = PostgresSupport.adminPassword();
      Connection a1 = DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-client-a"), user, pw);
      Connection a2 = DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-client-a"), user, pw);
      Connection b = DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-client-b"), user, pw);
      for (Connection c : List.of(a1, a2, b)) {
        assertThat(selectOne(c)).isEqualTo(1);
      }
      // the server itself sees the same application names (the relay forwarded the startup message unchanged)
      try (Connection direct = PostgresSupport.adminDataSource().getConnection();
          Statement s = direct.createStatement();
          ResultSet rs =
              s.executeQuery("SELECT count(*) FROM pg_stat_activity WHERE application_name = 'w6x0-client-a'")) {
        rs.next();
        assertThat(rs.getInt(1)).isEqualTo(2);
      }
      assertThat(proxy.connectionsFrom("w6x0-client-a")).isEqualTo(2);
      assertThat(proxy.connectionsFrom("w6x0-client-b")).isEqualTo(1);
      assertThat(proxy.connectionsFrom("w6x0-nobody")).isZero();
      assertThat(proxy.openConnectionsFrom("w6x0-client-a")).isEqualTo(2);

      a2.close();
      awaitOpen(proxy, "w6x0-client-a", 1);
      assertThat(proxy.connectionsFrom("w6x0-client-a")).as("the total never decreases").isEqualTo(2);

      proxy.kill();
      for (Connection c : List.of(a1, b)) {
        assertThatThrownBy(() -> selectOne(c)).as("an open session breaks after kill()").isInstanceOf(SQLException.class);
      }
      assertThatThrownBy(() -> DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-client-c") + "&connectTimeout=5", user, pw).close())
          .as("a new session after kill() is refused")
          .isInstanceOf(SQLException.class);
      assertThat(proxy.connectionsFrom("w6x0-client-c")).isZero();
      a1.close();
      b.close();
    }
  }

  @Test
  void theStallModeAcceptsAndNeverAnswersSoAClientWithATimeoutTimesOut() throws Exception {
    try (KillableTcpProxy proxy = KillableTcpProxy.inFrontOfJdbc(PostgresSupport.adminJdbcUrl())) {
      String db = PostgresSupport.CONTAINER.getDatabaseName();
      String user = PostgresSupport.adminUser();
      String pw = PostgresSupport.adminPassword();
      Connection before = DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-stall") + "&socketTimeout=2", user, pw);
      assertThat(selectOne(before)).isEqualTo(1);

      proxy.stall();
      assertThat(proxy.isStalled()).isTrue();

      // a plain TCP client: the connect is ACCEPTED, but nothing ever answers
      try (Socket raw = new Socket(proxy.host(), proxy.port())) {
        raw.setSoTimeout(800);
        raw.getOutputStream().write("are you there?".getBytes(StandardCharsets.UTF_8));
        raw.getOutputStream().flush();
        assertThatThrownBy(() -> raw.getInputStream().read()).isInstanceOf(SocketTimeoutException.class);
      }

      // an open session: its next query gets no answer and its socket timeout fires
      long t0 = System.nanoTime();
      assertThatThrownBy(() -> selectOne(before)).isInstanceOf(SQLException.class);
      assertThat(Duration.ofNanos(System.nanoTime() - t0)).isLessThan(Duration.ofSeconds(30));

      // a new session: accepted, never answered — the driver's timeouts end it
      long t1 = System.nanoTime();
      assertThatThrownBy(
              () ->
                  DriverManager.getConnection(proxy.jdbcUrl(db, "w6x0-stall-new") + "&connectTimeout=2&socketTimeout=2&loginTimeout=3", user, pw)
                      .close())
          .isInstanceOf(SQLException.class);
      assertThat(Duration.ofNanos(System.nanoTime() - t1)).isLessThan(Duration.ofSeconds(30));
      assertThat(proxy.isKilled()).isFalse();
      before.close();
    }
  }

  private static int selectOne(Connection c) throws SQLException {
    try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT 1")) {
      rs.next();
      return rs.getInt(1);
    }
  }

  private static void awaitOpen(KillableTcpProxy proxy, String client, int expected) throws InterruptedException {
    long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
    while (proxy.openConnectionsFrom(client) != expected) {
      if (System.nanoTime() > deadline) {
        throw new AssertionError("open connections of " + client + " stayed " + proxy.openConnectionsFrom(client) + ", expected " + expected);
      }
      Thread.sleep(20);
    }
  }
}
