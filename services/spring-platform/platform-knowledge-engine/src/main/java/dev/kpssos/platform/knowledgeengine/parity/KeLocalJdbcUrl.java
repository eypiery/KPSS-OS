package dev.kpssos.platform.knowledgeengine.parity;

import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * The LOCAL-only guard of the parity operator entry point (the {@code assertLocalPostgresUrl} rule of the Core relay /
 * snapshot exporter, W5-E, applied to a pgjdbc URL): only {@code jdbc:postgresql://<one local host>[:port]/<db>} is
 * accepted — {@code localhost}, {@code 127.0.0.0/8}, {@code ::1} or {@code *.localhost}. A multi-host URL, a missing
 * host, credentials in the URL or any other scheme is refused BEFORE a connection is opened, and the URL is never echoed.
 *
 * <p>The QUERY STRING is allow-listed too: pgjdbc lets URL parameters override the connection target ({@code host},
 * {@code PGHOST}, {@code PGPORT}, {@code PGDBNAME}, {@code service}, {@code socketFactory}, ...), so a URL whose
 * authority is local could still connect elsewhere. Only the parameters in {@link #ALLOWED_QUERY_PARAMETERS}
 * (case-insensitive, {@link Locale#ROOT}) are accepted; every other parameter — and any empty or malformed one — is
 * refused.
 */
public final class KeLocalJdbcUrl {

  private static final String PREFIX = "jdbc:postgresql://";
  private static final Pattern LOOPBACK_V4 = Pattern.compile("^127\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$");

  /**
   * The only query parameters accepted (lower-cased): none of them can redirect the connection to another host, port,
   * database, socket or service definition.
   */
  static final Set<String> ALLOWED_QUERY_PARAMETERS =
      Set.of("sslmode", "applicationname", "connecttimeout", "sockettimeout", "logintimeout", "loggerlevel");

  private KeLocalJdbcUrl() {}

  /** A refused URL (the message names the reason, never the URL). */
  public static final class NonLocalUrlException extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    NonLocalUrlException(String what, String reason) {
      super(what + " refused: " + reason + ". Only a LOCAL, disposable database is allowed.");
    }
  }

  /**
   * @return {@code url} unchanged when it names one local host
   * @throws NonLocalUrlException otherwise
   */
  public static String requireLocal(String url, String what) {
    if (url == null || url.isBlank()) {
      throw new NonLocalUrlException(what, "the JDBC URL is not set");
    }
    String trimmed = url.strip();
    if (!trimmed.toLowerCase(Locale.ROOT).startsWith(PREFIX)) {
      throw new NonLocalUrlException(what, "the URL is not a jdbc:postgresql:// URL");
    }
    String rest = trimmed.substring(PREFIX.length());
    int end = rest.length();
    for (char stop : new char[] {'/', '?'}) {
      int at = rest.indexOf(stop);
      if (at >= 0 && at < end) {
        end = at;
      }
    }
    String authority = rest.substring(0, end);
    if (authority.isEmpty()) {
      throw new NonLocalUrlException(what, "the URL names no host");
    }
    if (authority.contains(",")) {
      throw new NonLocalUrlException(what, "the URL names more than one host");
    }
    if (authority.contains("@")) {
      throw new NonLocalUrlException(what, "the URL carries credentials");
    }
    String host;
    if (authority.startsWith("[")) {
      int close = authority.indexOf(']');
      if (close < 0) {
        throw new NonLocalUrlException(what, "the URL host is not parseable");
      }
      host = authority.substring(0, close + 1);
    } else {
      int colon = authority.indexOf(':');
      host = colon >= 0 ? authority.substring(0, colon) : authority;
    }
    if (!isLocalHost(host)) {
      throw new NonLocalUrlException(what, "the URL names a non-local host");
    }
    requireAllowedQuery(rest, what);
    return trimmed;
  }

  /** Refuses every query parameter outside {@link #ALLOWED_QUERY_PARAMETERS} (pgjdbc reads the target from them). */
  private static void requireAllowedQuery(String rest, String what) {
    if (rest.indexOf('#') >= 0) {
      throw new NonLocalUrlException(what, "the URL carries a fragment");
    }
    int q = rest.indexOf('?');
    if (q < 0) {
      return;
    }
    String query = rest.substring(q + 1);
    if (query.isEmpty()) {
      return;
    }
    for (String parameter : query.split("&", -1)) {
      int eq = parameter.indexOf('=');
      String name = (eq < 0 ? parameter : parameter.substring(0, eq)).strip().toLowerCase(Locale.ROOT);
      if (name.isEmpty()) {
        throw new NonLocalUrlException(what, "the URL carries an empty query parameter");
      }
      if (!ALLOWED_QUERY_PARAMETERS.contains(name)) {
        throw new NonLocalUrlException(
            what, "the URL carries a query parameter outside the allow-list " + new TreeSet<>(ALLOWED_QUERY_PARAMETERS));
      }
    }
  }

  static boolean isLocalHost(String hostname) {
    String host = hostname.toLowerCase(Locale.ROOT);
    if (host.equals("localhost") || host.equals("[::1]") || host.equals("::1") || host.endsWith(".localhost")) {
      return true;
    }
    var m = LOOPBACK_V4.matcher(host);
    if (!m.matches()) {
      return false;
    }
    for (int g = 1; g <= 3; g++) {
      if (Integer.parseInt(m.group(g)) > 255) {
        return false;
      }
    }
    return true;
  }
}
