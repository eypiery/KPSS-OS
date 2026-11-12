package dev.kpssos.platform.account;

/**
 * Whether a verified end-user principal is an authorized Account Lifecycle staff / admin principal. Three values, never a
 * boolean: an unresolvable lookup is a different fact from a confirmed "not staff", and BOTH deny (§SEC26 fail safe on
 * uncertainty; an Account Lifecycle outage never grants authority).
 */
public enum StaffAuthorityDecision {
  AUTHORIZED,
  NOT_AUTHORIZED,
  INDETERMINATE
}
