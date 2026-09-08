package dev.kpssos.platform.foundation.auth;

import java.util.Optional;
import java.util.UUID;

/**
 * An authenticated end user. {@code userId} is the canonical Supabase user id — the
 * verified JWT {@code sub} claim, always a UUID (§SEC12: never a caller-supplied value).
 * {@code email} / {@code role} are convenience claims and are nullable.
 */
public record UserPrincipal(UUID userId, String email, String role) implements Principal {

  public UserPrincipal {
    if (userId == null) {
      throw new IllegalArgumentException("UserPrincipal requires a verified sub UUID");
    }
  }

  @Override
  public Kind kind() {
    return Kind.USER;
  }

  @Override
  public String reference() {
    return "user:" + userId;
  }

  public Optional<String> emailOpt() {
    return Optional.ofNullable(email);
  }
}
