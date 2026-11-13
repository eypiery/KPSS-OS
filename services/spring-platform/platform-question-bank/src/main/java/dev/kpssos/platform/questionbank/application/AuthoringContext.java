package dev.kpssos.platform.questionbank.application;

import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Who issues an authoring command and under which lineage. The actor is the AUTHENTICATED principal
 * resolved by the caller's transport (Supabase Auth {@code sub}; a plain user id) — never a command
 * payload field (the contracts carry no actor). The correlation id is a strict LineageId and becomes
 * the published event's {@code correlationId}.
 */
public record AuthoringContext(UUID actorId, String correlationId) {

  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  public AuthoringContext {
    Objects.requireNonNull(actorId, "actorId");
    if (correlationId == null || !LINEAGE_ID.matcher(correlationId).matches()) {
      throw new IllegalArgumentException("correlationId must be a strict LineageId (1-64 of [A-Za-z0-9_-])");
    }
  }
}
