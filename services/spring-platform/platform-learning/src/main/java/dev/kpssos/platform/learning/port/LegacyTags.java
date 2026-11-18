package dev.kpssos.platform.learning.port;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * The lossless Java form of a raw {@code wrong_answers.tags} value (TEXT[] NOT NULL) exactly as PostgreSQL {@code
 * to_jsonb(tags)} renders it: the schema's {@code LegacyTagsElement[]} (W7-C D8 / D9, {@code
 * shared/learning-legacy-values.v1.json}). Each element is a {@link String}, {@code null} (a SQL NULL element, distinct
 * from the text {@code "NULL"}) or a nested {@link List} of elements, so a multi-dimensional TEXT[] such as {@code
 * {{a,b},{c,NULL}}} is carried as {@code [["a","b"],["c",null]]} with order, nesting and NULL elements kept (WAVE7 §7
 * D-SW4-TAGS).
 *
 * <p>The value domain is that of a PostgreSQL TEXT[] (the schema description: "rectangular, at most 6 dimensions, which
 * PostgreSQL enforces"): the top-level array may be empty; otherwise every leaf sits at the same depth (1..{@value
 * #MAX_DIMENSIONS}), sibling sub-arrays have the same shape, and no sub-array is empty. A value outside that domain can
 * never be a {@code to_jsonb(tags)} output and cannot be mirrored into a TEXT[] column without loss, so it is refused
 * ({@link IllegalArgumentException}) rather than flattened, stringified or truncated.
 */
public final class LegacyTags {

  /** PostgreSQL {@code MAXDIM}: the deepest array a TEXT[] value can have. */
  public static final int MAX_DIMENSIONS = 6;

  private LegacyTags() {}

  /**
   * A deep, unmodifiable copy of {@code tags} (null elements kept) after checking it is a TEXT[] value as above.
   *
   * @throws NullPointerException if {@code tags} is null
   * @throws IllegalArgumentException if an element is not a string, null or list, or the shape is not a TEXT[] shape
   */
  public static List<Object> copyOf(List<?> tags) {
    Objects.requireNonNull(tags, "tags");
    if (!tags.isEmpty()) {
      shape(tags, 1);
    }
    return copy(tags);
  }

  /** PostgreSQL {@code cardinality(tags)}: the number of leaf elements, NULL elements included. */
  public static int cardinality(List<?> tags) {
    int n = 0;
    for (Object e : tags) {
      n += e instanceof List<?> sub ? cardinality(sub) : 1;
    }
    return n;
  }

  /** The dimension lengths of a TEXT[] value ({@code []} for the empty array), e.g. {@code [2, 2]} for a 2x2 value. */
  public static List<Integer> dimensions(List<?> tags) {
    return tags.isEmpty() ? List.of() : shape(tags, 1);
  }

  private static List<Integer> shape(List<?> level, int depth) {
    if (depth > MAX_DIMENSIONS) {
      throw new IllegalArgumentException("tags has more than " + MAX_DIMENSIONS + " dimensions");
    }
    if (level.isEmpty()) {
      throw new IllegalArgumentException("tags holds an empty sub-array (not a TEXT[] value)");
    }
    List<Integer> inner = null;
    boolean arrays = false;
    for (int i = 0; i < level.size(); i++) {
      Object e = level.get(i);
      boolean isArray = e instanceof List<?>;
      if (e != null && !isArray && !(e instanceof String)) {
        throw new IllegalArgumentException("a tags element must be a string, null or an array");
      }
      if (i == 0) {
        arrays = isArray;
      } else if (arrays != isArray) {
        throw new IllegalArgumentException("tags mixes scalars and sub-arrays at one level (not a TEXT[] value)");
      }
      if (isArray) {
        List<Integer> s = shape((List<?>) e, depth + 1);
        if (inner == null) {
          inner = s;
        } else if (!inner.equals(s)) {
          throw new IllegalArgumentException("tags is not rectangular (not a TEXT[] value)");
        }
      }
    }
    List<Integer> dims = new ArrayList<>();
    dims.add(level.size());
    if (inner != null) {
      dims.addAll(inner);
    }
    return Collections.unmodifiableList(dims);
  }

  private static List<Object> copy(List<?> level) {
    List<Object> out = new ArrayList<>(level.size());
    for (Object e : level) {
      out.add(e instanceof List<?> sub ? copy(sub) : e);
    }
    // List.copyOf would reject the NULL elements a TEXT[] may legally hold
    return Collections.unmodifiableList(out);
  }
}
