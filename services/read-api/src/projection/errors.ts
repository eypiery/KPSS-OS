/**
 * @fileoverview Typed outcomes of the W4-B consumer substrate. None of these carries
 * an event payload, a user id or any business identifier in its message.
 */

const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{0,63}$/;

/**
 * The foundation supports ORDERED streams only (an event with a stable id, a source
 * stream and a PRODUCER-OWNED monotonic sequence). A source without that cannot be
 * bound: its idempotency strategy is not authorized in W4-B.
 */
export class UnsupportedOrderingModelError extends Error {
  readonly code = "UNSUPPORTED_ORDERING_MODEL" as const;
  constructor(message = "only producer-sequenced ordered streams are supported") {
    super(message);
    this.name = "UnsupportedOrderingModelError";
  }
}

/**
 * Thrown by a projector for a DETERMINISTICALLY bad event (retrying cannot help): it is
 * quarantined immediately instead of burning the retry policy. `code` is a bounded
 * upper-snake identifier (it is persisted in the quarantine record).
 */
export class PoisonEventError extends Error {
  readonly code: string;
  constructor(code: string, message = "poison event") {
    super(message);
    this.name = "PoisonEventError";
    if (!ERROR_CODE_RE.test(code)) throw new Error("PoisonEventError: code must match ^[A-Z][A-Z0-9_]{0,63}$");
    this.code = code;
  }
}

/** The checkpoint row was created under a different bootstrap mode than the caller now asserts. */
export class BootstrapModeMismatchError extends Error {
  readonly code = "BOOTSTRAP_MODE_MISMATCH" as const;
  constructor() {
    super("the stream's checkpoint was created under a different bootstrap mode");
    this.name = "BootstrapModeMismatchError";
  }
}

/** A snapshot older than the already-applied position would silently lose applied events. */
export class SnapshotRegressionError extends Error {
  readonly code = "SNAPSHOT_REGRESSION" as const;
  constructor(readonly attemptedWatermark: number, readonly lastAppliedSequence: number) {
    super(`snapshot watermark ${attemptedWatermark} is behind the already-applied sequence ${lastAppliedSequence}`);
    this.name = "SnapshotRegressionError";
  }
}

/**
 * W4-T: the projection version a write targets is no longer writable — it is neither the version the read pointer names nor
 * the version a still-building rebuild builds (it was switched away, retired or cancelled). Thrown inside the writer's own L4
 * transaction, so nothing of that write commits.
 */
export class ProjectionVersionNotWritableError extends Error {
  readonly code = "PROJECTION_VERSION_NOT_WRITABLE" as const;
  constructor() {
    super("the target projection version is neither active nor being built");
    this.name = "ProjectionVersionNotWritableError";
  }
}

/** A malformed input to the substrate (identity, source name, stream, retry policy, watermark …). */
export class InvalidProjectionInputError extends Error {
  readonly code = "INVALID_PROJECTION_INPUT" as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidProjectionInputError";
  }
}

/** The reader refuses to consume the whole backbone: an explicit, non-empty subscription filter is mandatory. */
export class NoSubscriptionError extends Error {
  readonly code = "NO_SUBSCRIPTION" as const;
  constructor() {
    super("a backbone reader requires an explicit, non-empty subscription filter");
    this.name = "NoSubscriptionError";
  }
}
