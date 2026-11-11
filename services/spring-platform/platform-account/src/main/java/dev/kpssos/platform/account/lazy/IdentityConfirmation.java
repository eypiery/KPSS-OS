package dev.kpssos.platform.account.lazy;

/**
 * The three answers an {@link IdentityConfirmationPort} may give about a {@code sub}. Only
 * {@link #CONFIRMED} ever permits a write; the other two deny with no write.
 */
public enum IdentityConfirmation {
  /** The identity authority affirmatively confirms this {@code sub} is a live, registered identity. */
  CONFIRMED,
  /** The identity authority affirmatively says it is NOT (unknown, deleted, disabled). */
  UNCONFIRMED,
  /** No trustworthy answer (timeout, outage, malformed response, adapter failure). */
  INDETERMINATE
}
