package dev.kpssos.platform.account.init;

import java.util.UUID;

/**
 * A <b>validated</b> enumerated identity: the canonical user key (the Supabase Auth JWT
 * {@code sub} as a plain UUID — never a foreign key) plus its baseline-eligibility
 * classification. Produced only by {@link EnumerationValidator} after structural checks.
 */
public record EnumeratedIdentity(UUID subject, EnumeratedClassification classification) {

  public EnumeratedIdentity {
    if (subject == null || classification == null) {
      throw new IllegalArgumentException("EnumeratedIdentity requires subject and classification");
    }
  }
}
