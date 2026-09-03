/**
 * @fileoverview Actor model for privileged migration actions (W0-C5).
 *
 * Migration privileges are administrative / server-side capabilities. An
 * arbitrary browser `user_id` is NEVER sufficient migration authority. This
 * primitive records WHO (by class + an opaque reference), it does not grant
 * authority and it never persists a credential.
 *
 * Wave-1 workload identity / signed administrative principals are NOT
 * implemented here; `actorRef` is deliberately opaque so a later principal
 * model can slot in without changing the record shape.
 */

/** Bounded set of actor classes permitted to originate a privileged migration action. */
export const MIGRATION_ACTOR_CLASSES = [
  "HUMAN_ADMIN",
  "MIGRATION_WORKER",
  "RECOVERY_OPERATOR",
  "SYSTEM",
] as const;

export type MigrationActorClass = (typeof MIGRATION_ACTOR_CLASSES)[number];

export function isMigrationActorClass(value: unknown): value is MigrationActorClass {
  return typeof value === "string" && (MIGRATION_ACTOR_CLASSES as readonly string[]).includes(value);
}

export interface MigrationActor {
  actorClass: MigrationActorClass;
  /**
   * An OPAQUE, stable, non-secret reference to the actor — e.g.
   * `admin:okta:7c1f…`, `worker:learning-backfill-01`, `recovery:pager-oncall`,
   * `system:nightly-cron`. Never a raw email, never a token, never a credential.
   */
  actorRef: string;
}

/** `actorRef` charset: identifiers only, bounded length. */
const ACTOR_REF_RE = /^[A-Za-z0-9_@.:\-/]{1,128}$/;

// Values that must never appear inside an actorRef (a credential leaked as an id).
const ACTOR_REF_FORBIDDEN = [
  /^eyJ[A-Za-z0-9_-]{6,}\./, // JWT
  /^(sbp_|sb_secret_|sk_|xox[baprs]-)/i, // known secret prefixes
  /bearer\s/i,
  /:\/\//, // a URL / connection string
];

export interface ActorValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateMigrationActor(actor: unknown): ActorValidationResult {
  const errors: string[] = [];
  if (typeof actor !== "object" || actor === null) {
    return { valid: false, errors: ["actor must be an object"] };
  }
  const candidate = actor as Partial<MigrationActor>;

  if (!isMigrationActorClass(candidate.actorClass)) {
    errors.push(
      `actor.actorClass must be one of ${MIGRATION_ACTOR_CLASSES.join(", ")}`,
    );
  }

  const ref = candidate.actorRef;
  if (typeof ref !== "string" || ref.trim().length === 0) {
    errors.push("actor.actorRef is required (a non-empty opaque reference)");
  } else {
    const trimmed = ref.trim();
    if (!ACTOR_REF_RE.test(trimmed)) {
      errors.push("actor.actorRef must be a bounded identifier (<=128 chars, [A-Za-z0-9_@.:/-])");
    }
    if (ACTOR_REF_FORBIDDEN.some((pattern) => pattern.test(trimmed))) {
      errors.push("actor.actorRef looks like a credential / URL — rejected (fail-closed)");
    }
    if (trimmed.includes("@") && /@[^.]+\.[^.]{2,}$/.test(trimmed) && !trimmed.includes(":")) {
      // bare `local@domain.tld` with no namespace prefix looks like a raw email
      errors.push("actor.actorRef looks like a raw email — use a namespaced pseudonymous reference");
    }
  }

  return { valid: errors.length === 0, errors };
}

/** Normalizes a validated actor (trims the ref). Throws if invalid. */
export function normalizeMigrationActor(actor: MigrationActor): MigrationActor {
  const result = validateMigrationActor(actor);
  if (!result.valid) {
    throw new Error(`Invalid migration actor: ${result.errors.join("; ")}`);
  }
  return { actorClass: actor.actorClass, actorRef: actor.actorRef.trim() };
}
