package dev.kpssos.platform.preparation;

import java.util.UUID;

/**
 * {@code CreatePreparation} "must fail if this ID already exists"
 * ({@code preparation.create-preparation.v1.json}). Client retry safety for user-created
 * Preparations belongs to the transport idempotency layer, not to silently accepting a duplicate id.
 */
public final class PreparationAlreadyExistsException extends RuntimeException {

  public PreparationAlreadyExistsException(UUID id) {
    super("Preparation " + id + " already exists");
  }
}
