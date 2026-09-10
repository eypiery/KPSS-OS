package dev.kpssos.platform.account.init;

import java.util.List;

/**
 * One page from an {@link AuthorizedIdentityEnumeration}. {@code nextCursor == null} marks the
 * terminal page (and only the terminal page). The list is copied defensively so a source
 * cannot mutate it after return.
 */
public record EnumerationPage(List<EnumerationRecord> records, String nextCursor) {

  public EnumerationPage {
    records = records == null ? List.of() : List.copyOf(records);
  }

  public boolean isTerminal() {
    return nextCursor == null;
  }
}
