package dev.kpssos.platform.account.init;

/**
 * The provider-neutral port for an <b>authorized</b> administrative identity-enumeration
 * capability — the future existing-user population source for Account Lifecycle
 * (MIGRATION_ROADMAP §M12.2). The domain / application layer knows only this interface.
 *
 * <p>Canonical future forms (NOT implemented here): an approved Supabase Auth admin API, an
 * approved administrative export / interface, or an equivalent authorized mechanism. NOT a
 * direct query against the external Auth identity table, NOT the external Auth database, NOT
 * the {@code profiles} table, NOT a privileged Auth service credential. The Account Lifecycle
 * runtime never gains arbitrary direct access to the external Auth store.
 *
 * <p><b>W2-C ships the port only.</b> There is deliberately no hosted-provider adapter in
 * {@code src/main}; the only implementation is a deterministic synthetic source under
 * {@code src/test}. A future Stage-3 execution entrypoint (not authorized now) wires the real
 * adapter.
 *
 * <h2>Contract for an implementation</h2>
 *
 * <ul>
 *   <li>{@code cursor == null} starts from the beginning; a non-null cursor resumes strictly
 *       after the position it encodes.
 *   <li>The page ordering is deterministic and stable for a given source view.
 *   <li>{@link EnumerationPage#nextCursor()} is {@code null} at (and only at) the end.
 *   <li>An implementation must not be relied on to bound its own page size, cursor validity or
 *       traversal — {@link EnumerationValidator} enforces every bound and fails closed.
 * </ul>
 */
public interface AuthorizedIdentityEnumeration {

  /**
   * @param cursor an opaque cursor from a previous page, or {@code null} to start
   * @param pageSize the requested maximum number of identities in the returned page
   * @return the next page of raw identity records plus the cursor for the page after it
   *     ({@code null} when the traversal is complete)
   */
  EnumerationPage fetch(String cursor, int pageSize);
}
