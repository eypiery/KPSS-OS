package dev.kpssos.platform.account.init;

/**
 * One <b>raw</b>, unvalidated identity record as returned by an {@link AuthorizedIdentityEnumeration}
 * page. Strings on purpose: {@link EnumerationValidator} is the single place that parses the
 * subject into a canonical UUID (the Supabase JWT {@code sub}) and the classification into an
 * {@link EnumeratedClassification}, so a malformed record fails closed there rather than
 * deeper in the batch.
 */
public record EnumerationRecord(String subject, String classification) {}
