package dev.kpssos.platform.app.bootstrap;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A hermetic, in-process stub of the three legacy learner-state owners' {@code migration.getLegacyLearnerStateEvidence}
 * routes (JDK {@link HttpServer} on an ephemeral loopback port — no network, no Node process). It implements the
 * contract's keyset paging over an in-memory model, enforces the Stage-1 caller / credential headers (403 otherwise),
 * records every request, and can be told to answer one owner with a raw body (a contract violation) or a status.
 * Every id is synthetic.
 */
final class LearnerStateOwnersStub implements AutoCloseable {

  record Seen(HttpLegacyLearnerSource.Owner owner, Map<String, String> query, String caller, String credential) {}

  private static final ObjectMapper JSON = new ObjectMapper();

  private final HttpServer server;
  private final String callerId;
  private final String credential;
  private final Map<HttpLegacyLearnerSource.Owner, TreeMap<String, List<String>>> model = new EnumMap<>(HttpLegacyLearnerSource.Owner.class);
  private final Map<HttpLegacyLearnerSource.Owner, String> rawOverride = new ConcurrentHashMap<>();
  private final Map<HttpLegacyLearnerSource.Owner, Integer> statusOverride = new ConcurrentHashMap<>();
  private final List<Seen> seen = Collections.synchronizedList(new ArrayList<>());

  LearnerStateOwnersStub(String callerId, String credential) throws IOException {
    this.callerId = callerId;
    this.credential = credential;
    for (HttpLegacyLearnerSource.Owner owner : HttpLegacyLearnerSource.Owner.values()) {
      model.put(owner, new TreeMap<>());
    }
    this.server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    for (HttpLegacyLearnerSource.Owner owner : HttpLegacyLearnerSource.Owner.values()) {
      server.createContext(owner.path(), exchange -> handle(owner, exchange));
    }
    server.start();
  }

  URI baseUrl() {
    return URI.create("http://127.0.0.1:" + server.getAddress().getPort());
  }

  Map<HttpLegacyLearnerSource.Owner, URI> baseUrls() {
    Map<HttpLegacyLearnerSource.Owner, URI> out = new EnumMap<>(HttpLegacyLearnerSource.Owner.class);
    for (HttpLegacyLearnerSource.Owner owner : HttpLegacyLearnerSource.Owner.values()) out.put(owner, baseUrl());
    return out;
  }

  /** Labels must be given in canonical enum order (the owner's contract). */
  LearnerStateOwnersStub put(HttpLegacyLearnerSource.Owner owner, String userId, String... datasets) {
    model.get(owner).put(userId.toLowerCase(java.util.Locale.ROOT), List.of(datasets));
    return this;
  }

  void answerRaw(HttpLegacyLearnerSource.Owner owner, String body) {
    rawOverride.put(owner, body);
  }

  void answerStatus(HttpLegacyLearnerSource.Owner owner, int status) {
    statusOverride.put(owner, status);
  }

  void clearOverrides() {
    rawOverride.clear();
    statusOverride.clear();
  }

  List<Seen> seen() {
    synchronized (seen) {
      return List.copyOf(seen);
    }
  }

  void clearSeen() {
    seen.clear();
  }

  private void handle(HttpLegacyLearnerSource.Owner owner, HttpExchange exchange) throws IOException {
    Map<String, String> query = parseQuery(exchange.getRequestURI().getRawQuery());
    String caller = exchange.getRequestHeaders().getFirst("x-service-caller");
    String cred = exchange.getRequestHeaders().getFirst("x-service-auth");
    seen.add(new Seen(owner, query, caller, cred));
    if (!"GET".equals(exchange.getRequestMethod()) || !callerId.equals(caller) || !credential.equals(cred)) {
      respond(exchange, 403, "{\"code\":\"FORBIDDEN\"}");
      return;
    }
    Integer status = statusOverride.get(owner);
    if (status != null) {
      respond(exchange, status, "{}");
      return;
    }
    String raw = rawOverride.get(owner);
    if (raw != null) {
      respond(exchange, 200, raw);
      return;
    }
    int limit = query.containsKey("limit") ? Integer.parseInt(query.get("limit")) : 500;
    String after = query.get("afterUserId");
    TreeMap<String, List<String>> rows = model.get(owner);
    Map<String, List<String>> tail = after == null ? rows : rows.tailMap(after.toLowerCase(java.util.Locale.ROOT), false);
    List<Map<String, Object>> learners = new ArrayList<>();
    for (Map.Entry<String, List<String>> e : tail.entrySet()) {
      if (learners.size() == limit) break;
      Map<String, Object> learner = new LinkedHashMap<>();
      learner.put("userId", e.getKey());
      learner.put("datasets", e.getValue());
      learners.add(learner);
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("owner", owner.wire());
    body.put("learners", learners);
    body.put("nextAfterUserId", learners.size() == limit ? learners.get(learners.size() - 1).get("userId") : null);
    respond(exchange, 200, JSON.writeValueAsString(body));
  }

  private static Map<String, String> parseQuery(String raw) {
    Map<String, String> out = new LinkedHashMap<>();
    if (raw == null || raw.isEmpty()) return out;
    for (String pair : raw.split("&")) {
      int eq = pair.indexOf('=');
      String key = URLDecoder.decode(eq < 0 ? pair : pair.substring(0, eq), StandardCharsets.UTF_8);
      String value = eq < 0 ? "" : URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
      out.put(key, value);
    }
    return out;
  }

  private static void respond(HttpExchange exchange, int status, String body) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().add("content-type", "application/json");
    exchange.sendResponseHeaders(status, bytes.length);
    try (OutputStream out = exchange.getResponseBody()) {
      out.write(bytes);
    }
  }

  @Override
  public void close() {
    server.stop(0);
  }
}
