package dev.kpssos.platform.foundation.testsupport;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * W6-X0 (WAVE6_EXECUTION_BRIEF §4 "W6-X0") — a deterministic local TCP relay in front of a REAL PostgreSQL 17 (or any TCP
 * server), the authoring-outage tool of the Wave 6 harness ({@code WaveSixPipelineHarness}, {@code
 * WaveSixAuthoringOutageIT}). Real sockets, never a mock:
 *
 * <ul>
 *   <li><b>relay</b> — every accepted client gets its own upstream socket; bytes flow unchanged both ways;
 *   <li><b>{@link #kill()}</b> — resets every open socket (TCP RST: {@code SO_LINGER 0} then close) and closes the listener,
 *       so new connects are refused. Terminal: a killed proxy never relays again (the harness has no restart);
 *   <li><b>{@link #stall()}</b> — the stall mode: new clients are ACCEPTED and never answered (their bytes are read and
 *       dropped, no upstream is dialed) and open relays stop forwarding in both directions while their sockets stay open,
 *       so a client without a read timeout blocks forever and one with a timeout times out. This replaces a second stall
 *       proxy; the existing {@link HandshakeStallProxy} (handshake-only stall) is untouched;
 *   <li><b>per-client counts</b> — a client is identified by the {@code application_name} of its PostgreSQL startup
 *       message (pgjdbc {@code ApplicationName}, postgres.js {@code connection.application_name}); a client that sends no
 *       parsable startup message (a plain TCP client, an SSL-encrypted startup) is counted under {@link #UNIDENTIFIED}.
 *       {@link #connectionsFrom(String)} counts every connection that client ever opened through the proxy, {@link
 *       #openConnectionsFrom(String)} the ones still open.
 * </ul>
 *
 * <p>Identification only PEEKS at the client's first message(s) (an {@code SSLRequest} / {@code GSSENCRequest} is
 * forwarded and the next message examined; the server's reply is relayed untouched); every byte is forwarded unchanged.
 * The startup message is readable only while the server declines SSL (see {@link #jdbcUrl(String)}). A non-PostgreSQL first
 * write that is too short to classify is forwarded after {@link #IDENTIFY_WAIT_MILLIS}.
 *
 * <p>{@link #close()} stops the listener and drops every socket.
 */
public final class KillableTcpProxy implements AutoCloseable {

  /** The client label of a connection whose PostgreSQL {@code application_name} could not be read. */
  public static final String UNIDENTIFIED = "<unidentified>";

  /** How long the relay waits for the first 8 client bytes before giving up on identification (ms). */
  static final int IDENTIFY_WAIT_MILLIS = 500;

  private static final int SSL_REQUEST = 80877103;
  private static final int GSSENC_REQUEST = 80877104;
  private static final int PROTOCOL_3_0 = 196608;
  private static final int MAX_STARTUP_BYTES = 10_000;

  private final ServerSocket listener;
  private final String upstreamHost;
  private final int upstreamPort;
  private final Thread acceptor;
  private final CopyOnWriteArrayList<Socket> sockets = new CopyOnWriteArrayList<>();
  private final Map<String, AtomicInteger> total = new ConcurrentHashMap<>();
  private final Map<String, AtomicInteger> open = new ConcurrentHashMap<>();
  private final AtomicInteger accepted = new AtomicInteger();
  private volatile boolean stalled;
  private volatile boolean killed;
  private volatile boolean closed;

  private KillableTcpProxy(ServerSocket listener, String upstreamHost, int upstreamPort) {
    this.listener = listener;
    this.upstreamHost = upstreamHost;
    this.upstreamPort = upstreamPort;
    this.acceptor = new Thread(this::acceptLoop, "killable-tcp-proxy-" + listener.getLocalPort());
    this.acceptor.setDaemon(true);
    this.acceptor.start();
  }

  /** Starts a proxy on a free loopback port in front of {@code host:port}. */
  public static KillableTcpProxy inFrontOf(String upstreamHost, int upstreamPort) {
    try {
      ServerSocket ls = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
      return new KillableTcpProxy(ls, upstreamHost, upstreamPort);
    } catch (IOException e) {
      throw new IllegalStateException("could not open the killable TCP proxy", e);
    }
  }

  /** Starts a proxy in front of the server of {@code jdbc:postgresql://host:port/...}. */
  public static KillableTcpProxy inFrontOfJdbc(String upstreamJdbcUrl) {
    if (!upstreamJdbcUrl.startsWith("jdbc:")) {
      throw new IllegalArgumentException("not a JDBC URL");
    }
    URI uri = URI.create(upstreamJdbcUrl.substring("jdbc:".length()));
    return inFrontOf(uri.getHost(), uri.getPort());
  }

  public String host() {
    return "127.0.0.1";
  }

  public int port() {
    return listener.getLocalPort();
  }

  /**
   * A JDBC URL through the proxy (no URL properties: bounded-context URLs must not carry {@code sslmode} or timeouts,
   * {@code PostgresJdbcUrlSafety}). The startup message stays readable as long as the server declines SSL (the
   * Testcontainers {@code postgres:17-alpine} default): pgjdbc's {@code SSLRequest} is relayed, the server answers
   * {@code 'N'}, and the plain startup message follows.
   */
  public String jdbcUrl(String database) {
    return "jdbc:postgresql://" + host() + ":" + port() + "/" + database;
  }

  /**
   * A JDBC URL through the proxy that declares {@code applicationName} (pgjdbc {@code ApplicationName}). {@code
   * assumeMinServerVersion=9.0} makes pgjdbc send it IN the startup message (otherwise it sets it with a later {@code
   * SET}, which the relay cannot attribute).
   */
  public String jdbcUrl(String database, String applicationName) {
    return jdbcUrl(database) + "?ApplicationName=" + applicationName + "&assumeMinServerVersion=9.0";
  }

  /** A {@code postgres://} URL through the proxy for the Node clients (local synthetic credentials only). */
  public String postgresUrl(String database, String user, String password) {
    return "postgres://" + user + ":" + password + "@" + host() + ":" + port() + "/" + database;
  }

  /** Enters the stall mode (see the class doc). Idempotent; has no effect once killed. */
  public void stall() {
    stalled = true;
  }

  public boolean isStalled() {
    return stalled;
  }

  /**
   * Kills the proxy: every open socket is RESET (RST) and the listener closes, so new connects are refused. Terminal and
   * idempotent.
   */
  public void kill() {
    killed = true;
    closeListener();
    for (Socket s : sockets) {
      reset(s);
    }
    sockets.clear();
  }

  public boolean isKilled() {
    return killed;
  }

  /** Every connection the client with this PostgreSQL {@code application_name} opened through the proxy. */
  public int connectionsFrom(String applicationName) {
    AtomicInteger n = total.get(applicationName);
    return n == null ? 0 : n.get();
  }

  /** The connections of the client with this {@code application_name} that are still open. */
  public int openConnectionsFrom(String applicationName) {
    AtomicInteger n = open.get(applicationName);
    return n == null ? 0 : n.get();
  }

  /** Every connection the proxy ever accepted (identified or not). */
  public int totalConnections() {
    return accepted.get();
  }

  /** Total connections per client label (sorted; a snapshot), for failure messages. */
  public Map<String, Integer> connectionsByClient() {
    Map<String, Integer> out = new TreeMap<>();
    total.forEach((k, v) -> out.put(k, v.get()));
    return out;
  }

  private void acceptLoop() {
    while (!closed && !killed) {
      Socket client;
      try {
        client = listener.accept();
      } catch (IOException e) {
        continue; // listener closed (kill / close) or transient — the loop condition decides
      }
      if (closed || killed) {
        reset(client);
        return;
      }
      accepted.incrementAndGet();
      sockets.add(client);
      Thread t = new Thread(() -> serve(client), "killable-tcp-proxy-client");
      t.setDaemon(true);
      t.start();
    }
  }

  private void serve(Socket client) {
    if (stalled) {
      count(UNIDENTIFIED);
      drainForever(client, null);
      return;
    }
    Socket upstream;
    try {
      upstream = new Socket(upstreamHost, upstreamPort);
    } catch (IOException e) {
      reset(client);
      return;
    }
    sockets.add(upstream);
    if (closed || killed) {
      reset(client);
      reset(upstream);
      return;
    }
    Thread s2c = new Thread(() -> pump(upstream, client, null), "killable-tcp-proxy-s2c");
    s2c.setDaemon(true);
    s2c.start();
    String label = UNIDENTIFIED;
    try {
      label = identifyAndForward(client, upstream);
    } catch (IOException e) {
      count(label);
      release(label);
      reset(client);
      reset(upstream);
      return;
    }
    count(label);
    pump(client, upstream, label);
  }

  /**
   * Reads the client's startup message(s), forwarding every byte unchanged, and returns its {@code application_name} (or
   * {@link #UNIDENTIFIED}).
   */
  private String identifyAndForward(Socket client, Socket upstream) throws IOException {
    InputStream in = client.getInputStream();
    OutputStream out = upstream.getOutputStream();
    for (int message = 0; message < 3; message++) {
      byte[] head = readUpTo(client, in, 8);
      if (head.length < 8) {
        forward(out, head);
        return UNIDENTIFIED;
      }
      int length = readInt(head, 0);
      int code = readInt(head, 4);
      boolean plausible = length >= 8 && length <= MAX_STARTUP_BYTES;
      if (plausible && length == 8 && (code == SSL_REQUEST || code == GSSENC_REQUEST)) {
        forward(out, head);
        // the server answers one byte ('N' / 'S' / 'G'); with 'N' the plain startup message follows next
        continue;
      }
      if (!plausible || code != PROTOCOL_3_0) {
        // not a v3 startup message (a CancelRequest, a non-PostgreSQL client, an unknown protocol): relay, unidentified
        forward(out, head);
        return UNIDENTIFIED;
      }
      byte[] rest = readExactly(in, length - 8);
      forward(out, head);
      forward(out, rest);
      return applicationName(rest);
    }
    return UNIDENTIFIED;
  }

  /** Parses the {@code key\0value\0...\0} parameter list of a v3 startup message. */
  private static String applicationName(byte[] params) {
    int i = 0;
    String key = null;
    while (i < params.length) {
      int end = i;
      while (end < params.length && params[end] != 0) {
        end++;
      }
      if (end == i) {
        break; // the terminating empty key
      }
      String text = new String(params, i, end - i, StandardCharsets.UTF_8);
      if (key == null) {
        key = text;
      } else {
        if (key.equals("application_name") && !text.isEmpty()) {
          return text;
        }
        key = null;
      }
      i = end + 1;
    }
    return UNIDENTIFIED;
  }

  private static byte[] readUpTo(Socket socket, InputStream in, int n) throws IOException {
    ByteArrayOutputStream buf = new ByteArrayOutputStream(n);
    int previousTimeout = socket.getSoTimeout();
    socket.setSoTimeout(IDENTIFY_WAIT_MILLIS);
    try {
      byte[] one = new byte[n];
      while (buf.size() < n) {
        int r;
        try {
          r = in.read(one, 0, n - buf.size());
        } catch (SocketTimeoutException e) {
          break;
        }
        if (r < 0) {
          break;
        }
        buf.write(one, 0, r);
      }
    } finally {
      socket.setSoTimeout(previousTimeout);
    }
    return buf.toByteArray();
  }

  private static byte[] readExactly(InputStream in, int n) throws IOException {
    byte[] out = new byte[n];
    int off = 0;
    while (off < n) {
      int r = in.read(out, off, n - off);
      if (r < 0) {
        throw new IOException("client closed during the startup message");
      }
      off += r;
    }
    return out;
  }

  private static int readInt(byte[] b, int off) {
    return ((b[off] & 0xff) << 24) | ((b[off + 1] & 0xff) << 16) | ((b[off + 2] & 0xff) << 8) | (b[off + 3] & 0xff);
  }

  private void forward(OutputStream out, byte[] bytes) throws IOException {
    if (bytes.length == 0 || stalled || killed) {
      return;
    }
    out.write(bytes);
    out.flush();
  }

  private void pump(Socket from, Socket to, String label) {
    try {
      InputStream in = from.getInputStream();
      OutputStream out = to.getOutputStream();
      byte[] buffer = new byte[8192];
      int n;
      while (!closed && !killed && (n = in.read(buffer)) >= 0) {
        if (stalled) {
          continue; // stall: keep reading (so the peer never sees back-pressure end) and forward nothing
        }
        out.write(buffer, 0, n);
        out.flush();
      }
    } catch (IOException ignored) {
      // a side closed or was reset — expected
    } finally {
      if (label != null) {
        release(label);
      }
      if (!stalled) {
        // mirror the close to the peer (a stalled relay keeps its sockets open: the client must time out on its own)
        closeQuietly(from);
        closeQuietly(to);
      }
    }
  }

  private void drainForever(Socket client, String label) {
    try {
      InputStream in = client.getInputStream();
      byte[] buffer = new byte[8192];
      while (!closed && !killed && in.read(buffer) >= 0) {
        // never answered
      }
    } catch (IOException ignored) {
      // the client gave up or the proxy was killed
    } finally {
      release(label == null ? UNIDENTIFIED : label);
    }
  }

  private void count(String label) {
    total.computeIfAbsent(label, k -> new AtomicInteger()).incrementAndGet();
    open.computeIfAbsent(label, k -> new AtomicInteger()).incrementAndGet();
  }

  private void release(String label) {
    AtomicInteger n = open.get(label);
    if (n != null) {
      n.updateAndGet(v -> Math.max(0, v - 1));
    }
  }

  private static void reset(Socket s) {
    try {
      s.setSoLinger(true, 0); // close() now sends RST instead of FIN
    } catch (IOException ignored) {
      // already closed
    }
    closeQuietly(s);
  }

  private static void closeQuietly(Socket s) {
    try {
      s.close();
    } catch (IOException ignored) {
      // best effort
    }
  }

  private void closeListener() {
    try {
      listener.close();
    } catch (IOException ignored) {
      // best effort
    }
  }

  @Override
  public void close() {
    closed = true;
    closeListener();
    for (Socket s : sockets) {
      closeQuietly(s);
    }
    sockets.clear();
  }
}
