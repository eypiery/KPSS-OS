package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.port.LegacyTags;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W7-E — shared plumbing of the Learning JDBC stores. Every store binds ONE {@link DataSource} (the runtime pool, or the
 * backfill pool for the backfill's stores) and runs its multi-statement writes in a {@link TransactionTemplate} with
 * {@code PROPAGATION_REQUIRED}: a store call made inside a caller's transaction on the same DataSource (the backfill's
 * per-learner transaction, W7-F's §C5 operation) joins it; a call made outside opens its own.
 */
final class JdbcSupport {

  private JdbcSupport() {}

  static JdbcClient jdbc(DataSource dataSource) {
    return JdbcClient.create(Objects.requireNonNull(dataSource, "dataSource"));
  }

  static TransactionTemplate tx(DataSource dataSource) {
    return new TransactionTemplate(new DataSourceTransactionManager(Objects.requireNonNull(dataSource, "dataSource")));
  }

  static OffsetDateTime ts(Instant instant) {
    return instant == null ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : value.toInstant();
  }

  static UUID uuid(ResultSet rs, String column) throws SQLException {
    return rs.getObject(column, UUID.class);
  }

  static Integer nullableInt(ResultSet rs, String column) throws SQLException {
    int value = rs.getInt(column);
    return rs.wasNull() ? null : value;
  }

  static Long nullableLong(ResultSet rs, String column) throws SQLException {
    long value = rs.getLong(column);
    return rs.wasNull() ? null : value;
  }

  /** A PostgreSQL array literal of UUIDs ({@code {a,b}}), or {@code null}; bound with {@code CAST(:x AS uuid[])}. */
  static String uuidArray(List<UUID> ids) {
    if (ids == null) {
      return null;
    }
    return ids.stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}"));
  }

  static List<UUID> uuidList(ResultSet rs, String column) throws SQLException {
    Array array = rs.getArray(column);
    if (array == null) {
      return null;
    }
    Object[] values = (Object[]) array.getArray();
    List<UUID> out = new ArrayList<>(values.length);
    for (Object v : values) {
      out.add(v instanceof UUID u ? u : UUID.fromString(v.toString()));
    }
    return out;
  }

  /**
   * A text array as a JSON array string (null elements kept), or {@code null}; bound with {@link #TEXT_ARRAY_FROM_JSON}
   * so arbitrary strings need no array-literal quoting.
   */
  static String textArrayJson(List<String> values) {
    return values == null ? null : CanonicalJson.write(new ArrayList<>(values));
  }

  /** SQL turning the JSON-array parameter {@code :%s} into a {@code text[]} (element order and NULL elements kept). */
  static String textArrayFromJson(String param) {
    return "CASE WHEN CAST(:" + param + " AS jsonb) IS NULL THEN NULL ELSE COALESCE((SELECT array_agg(e.v ORDER BY e.o)"
        + " FROM jsonb_array_elements_text(CAST(:" + param + " AS jsonb)) WITH ORDINALITY AS e(v, o)), ARRAY[]::text[]) END";
  }

  /**
   * The PostgreSQL array literal of a raw {@code wrong_answers.tags} value in its {@link LegacyTags} form, for {@code
   * CAST(:p AS text[])}: every text element double-quoted ({@code "} and {@code \} backslash-escaped, so the text
   * {@code NULL} stays a text), a SQL NULL element as the bare {@code NULL}, sub-arrays as nested braces, so a
   * multi-dimensional value is stored with its exact dimensions ({@code [["a","b"],["c",null]]} -> {@code
   * {{"a","b"},{"c",NULL}}}); {@code null} for an unknown raw value.
   */
  static String textArrayLiteral(List<?> tags) {
    if (tags == null) {
      return null;
    }
    StringBuilder out = new StringBuilder();
    appendArrayLiteral(out, LegacyTags.copyOf(tags));
    return out.toString();
  }

  private static void appendArrayLiteral(StringBuilder out, List<?> level) {
    out.append('{');
    for (int i = 0; i < level.size(); i++) {
      if (i > 0) {
        out.append(',');
      }
      Object e = level.get(i);
      if (e == null) {
        out.append("NULL");
      } else if (e instanceof List<?> sub) {
        appendArrayLiteral(out, sub);
      } else {
        out.append('"');
        String text = (String) e;
        for (int c = 0; c < text.length(); c++) {
          char ch = text.charAt(c);
          if (ch == '"' || ch == '\\') {
            out.append('\\');
          }
          out.append(ch);
        }
        out.append('"');
      }
    }
    out.append('}');
  }

  /**
   * A (possibly multi-dimensional) {@code text[]} column in its {@link LegacyTags} form: nested lists for the
   * sub-arrays, NULL elements kept; {@code null} for a SQL NULL column.
   */
  static List<Object> nestedTextList(ResultSet rs, String column) throws SQLException {
    Array array = rs.getArray(column);
    if (array == null) {
      return null;
    }
    return LegacyTags.copyOf(nested((Object[]) array.getArray()));
  }

  private static List<Object> nested(Object[] level) {
    List<Object> out = new ArrayList<>(level.length);
    for (Object e : level) {
      out.add(e instanceof Object[] sub ? nested(sub) : e);
    }
    return out;
  }

  /** The SQLSTATE of the first {@link SQLException} in the cause chain, or {@code null}. */
  static String sqlState(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }

  /** Re-throws a refused V019 function call as {@link LearningStoreException} carrying its SQLSTATE. */
  static LearningStoreException refused(String operation, DataAccessException e) {
    return new LearningStoreException(operation + " refused", sqlState(e), e);
  }
}
