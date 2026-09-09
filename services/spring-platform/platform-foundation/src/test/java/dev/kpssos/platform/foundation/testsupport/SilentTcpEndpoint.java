package dev.kpssos.platform.foundation.testsupport;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * A hermetic local TCP listener that ACCEPTS a connection and then NEVER speaks the
 * PostgreSQL protocol — it drains and discards whatever the client sends and writes
 * nothing back. Exactly Codex "Attack A": the TCP handshake succeeds so a pgjdbc
 * {@code connectTimeout} does not fire; the driver then blocks forever on the
 * authentication read unless a finite {@code socketTimeout} is configured.
 *
 * <p>No real PostgreSQL, no Docker. {@link #close()} stops the listener and drops every
 * accepted socket (§M9.6 R25 — clean resource shutdown).
 */
public final class SilentTcpEndpoint implements AutoCloseable {

  private final ServerSocket serverSocket;
  private final Thread acceptor;
  private final CopyOnWriteArrayList<Socket> accepted = new CopyOnWriteArrayList<>();
  private volatile boolean closed;

  private SilentTcpEndpoint(ServerSocket serverSocket) {
    this.serverSocket = serverSocket;
    this.acceptor = new Thread(this::acceptLoop, "silent-tcp-endpoint");
    this.acceptor.setDaemon(true);
    this.acceptor.start();
  }

  public static SilentTcpEndpoint start() {
    try {
      ServerSocket ss = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
      return new SilentTcpEndpoint(ss);
    } catch (IOException e) {
      throw new IllegalStateException("could not open a silent TCP endpoint", e);
    }
  }

  public int port() {
    return serverSocket.getLocalPort();
  }

  /** How many client sockets this endpoint has accepted so far (§M9.6 R7 — attack proof). */
  public int acceptedConnectionCount() {
    return accepted.size();
  }

  /** A JDBC URL that points at this dead endpoint. */
  public String jdbcUrl(String database) {
    return "jdbc:postgresql://127.0.0.1:" + port() + "/" + database;
  }

  private void acceptLoop() {
    while (!closed) {
      try {
        Socket client = serverSocket.accept();
        accepted.add(client);
        Thread drain = new Thread(() -> drainForever(client), "silent-tcp-drain");
        drain.setDaemon(true);
        drain.start();
      } catch (IOException e) {
        if (!closed) {
          // transient accept error — keep listening
        }
      }
    }
  }

  private void drainForever(Socket client) {
    try (InputStream in = client.getInputStream()) {
      byte[] buffer = new byte[4096];
      while (!closed && in.read(buffer) >= 0) {
        // discard — never write a single byte back
      }
    } catch (IOException ignored) {
      // client gave up (its socketTimeout fired) — expected
    }
  }

  @Override
  public void close() {
    closed = true;
    try {
      serverSocket.close();
    } catch (IOException ignored) {
      // best effort
    }
    for (Socket s : accepted) {
      try {
        s.close();
      } catch (IOException ignored) {
        // best effort
      }
    }
  }
}
