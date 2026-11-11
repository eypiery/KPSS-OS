package dev.kpssos.platform.account.lazy;

import java.util.UUID;

/**
 * The provider-neutral port "is this {@code sub} a confirmed identity?" (MIGRATION_ROADMAP §M12.2
 * — a missing user is lazily initialized to {@code active} only when the identity is confirmed;
 * Wave 2 gap S3). Account Lifecycle knows only this interface — never a Supabase Auth admin API,
 * never {@code auth.users}, never a service-role credential.
 *
 * <p><b>Ships the port only.</b> There is deliberately no hosted-provider adapter in
 * {@code src/main}: the real adapter (and its certification) is an EXTERNAL gate. The only
 * implementation is a deterministic synthetic one under {@code src/test}.
 *
 * <p>Contract: an implementation must answer {@link IdentityConfirmation#CONFIRMED} only on an
 * affirmative, authenticated provider answer for exactly this {@code sub}. Any doubt is
 * {@link IdentityConfirmation#INDETERMINATE}. A {@code null} answer or a thrown exception is
 * treated as INDETERMINATE by the caller.
 */
public interface IdentityConfirmationPort {

  IdentityConfirmation confirm(UUID subject);
}
