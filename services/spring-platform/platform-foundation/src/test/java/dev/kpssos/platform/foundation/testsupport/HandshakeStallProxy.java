package dev.kpssos.platform.foundation.testsupport;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * A deterministic local TCP proxy in front of a REAL PostgreSQL 17. It relays the full
 * PostgreSQL startup — SSL negotiation is skipped ({@code sslmode=disable} in
 * {@link #jdbcUrl}), authentication and the first {@code ReadyForQuery} all flow through —
 * and then, the instant it has relayed that first {@code ReadyForQuery} ('Z') server
 * message, it STOPS forwarding server → client bytes. The client → server direction keeps
 * flowing so pgjdbc's follow-up {@code runInitialQueries} request is delivered; its
 * response is silently withheld.
 *
 * <p>Exactly Codex "Attack B": the driver has a live, authenticated session and then blocks
 * forever on a read inside {@code ConnectionFactoryImpl.runInitialQueries} — unless a finite
 * pgjdbc {@code socketTimeout} is configured. Real lock/protocol behaviour, never a mock.
 *
 * <p>{@link #close()} stops the listener and drops every socket (§M9.6 R25).
 */
public final class HandshakeStallProxy implements AutoCloseable {

  private final ServerSocket listener;
  private final String upstreamHost;
  private final int upstreamPort;
  private final Thread acceptor;
  private final CopyOnWriteArrayList<Socket> sockets = new CopyOnWriteArrayList<>();
  private volatile boolean closed;

  private HandshakeStallProxy(ServerSocket listener, String upstreamHost, int upstreamPort) {
    this.listener = listener;
    this.upstreamHost = upstreamHost;
    this.upstreamPort = upstreamPort;
    this.acceptor = new Thread(this::acceptLoop, "handshake-stall-proxy");
    this.acceptor.setDaemon(true);
    this.acceptor.start();
  }

  /** Start a proxy in front of {@code jdbc:postgresql://host:port/...}. */
  public static HandshakeStallProxy inFrontOf(String upstreamJdbcUrl) {
    String hostPort = upstreamJdbcUrl.substring("jdbc:postgresql://".length());
    hostPort = hostPort.substring(0, hostPort.indexOf('/'));
    String host = hostPort.substring(0, hostPort.indexOf(':'));
    int port = Integer.parseInt(hostPort.substring(hostPort.indexOf(':') + 1));
    try {
      ServerSocket ls = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
      return new HandshakeStallProxy(ls, host, port);
    } catch (IOException e) {
      throw new IllegalStateException("could not open the handshake-stall proxy", e);
    }
  }

  public int port() {
    return listener.getLocalPort();
  }

  /** A JDBC URL through the proxy. SSL is disabled so the startup framing is unambiguous. */
  public String jdbcUrl(String database) {
    return "jdbc:postgresql://127.0.0.1:" + port() + "/" + database + "?sslmode=disable";
  }

  private void acceptLoop() {
    while (!closed) {
      try {
        Socket client = listener.accept();
        sockets.add(client);
        Socket upstream = new Socket(upstreamHost, upstreamPort);
        sockets.add(upstream);

        StallState state = new StallState();
        startPump("proxy-c2s", client, upstream, state, false);
        startPump("proxy-s2c", upstream, client, state, true);
      } catch (IOException e) {
        if (!closed) {
          // transient — keep listening
        }
      }
    }
  }

  private void startPump(String name, Socket from, Socket to, StallState state, boolean serverToClient) {
    Thread t = new Thread(() -> pump(from, to, state, serverToClient), name);
    t.setDaemon(true);
    t.start();
  }

  private void pump(Socket from, Socket to, StallState state, boolean serverToClient) {
    try (InputStream in = from.getInputStream();
        OutputStream out = to.getOutputStream()) {
      byte[] buffer = new byte[4096];
      int n;
      while (!closed && (n = in.read(buffer)) >= 0) {
        if (serverToClient) {
          if (state.withhold) {
            continue; // authenticated session established — silently drop server responses
          }
          out.write(buffer, 0, n);
          out.flush();
          if (state.sawReadyForQuery(buffer, n)) {
            state.withhold = true; // first ReadyForQuery relayed — stall from here on
          }
        } else {
          out.write(buffer, 0, n);
          out.flush();
        }
      }
    } catch (IOException ignored) {
      // one side closed / client's socketTimeout fired — expected
    }
  }

  @Override
  public void close() {
    closed = true;
    try {
      listener.close();
    } catch (IOException ignored) {
      // best effort
    }
    for (Socket s : sockets) {
      try {
        s.close();
      } catch (IOException ignored) {
        // best effort
      }
    }
  }

  /** Tracks whether the first backend {@code ReadyForQuery} ('Z') has been seen. */
  private static final class StallState {
    volatile boolean withhold;

    /**
     * A cheap scan for a {@code 'Z'} (0x5A) byte immediately followed by the 4-byte length
     * {@code 00 00 00 05} — the {@code ReadyForQuery} message. Startup responses are small
     * and arrive in one or two reads, so a within-buffer scan is sufficient for the test.
     */
    boolean sawReadyForQuery(byte[] buffer, int len) {
      for (int i = 0; i + 4 < len; i++) {
        if (buffer[i] == 0x5A
            && buffer[i + 1] == 0x00
            && buffer[i + 2] == 0x00
            && buffer[i + 3] == 0x00
            && buffer[i + 4] == 0x05) {
          return true;
        }
      }
      return false;
    }
  }
}
