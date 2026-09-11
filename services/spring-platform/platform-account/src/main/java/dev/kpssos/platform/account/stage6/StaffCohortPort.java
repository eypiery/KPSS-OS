package dev.kpssos.platform.account.stage6;

import java.util.UUID;

/**
 * The Stage-6 staff-cohort-membership port (MIGRATION_ROADMAP.md §M12.4 Stage 6; the Stage-6
 * planning report §6 "Staff Cohort Model"). Deliberately provider-neutral: nothing here names
 * Supabase, a JWT claim shape, an email domain, or any external directory. A real adapter
 * (Supabase-backed or otherwise) is explicitly FORBIDDEN this round — only local/in-memory
 * test doubles exist against this port today (see {@code src/test/.../stage6/} fixtures).
 *
 * <p>Contract:
 *
 * <ul>
 *   <li>the decision is made entirely server-side — {@code userId} must already be a
 *       server-verified identity (this port never accepts or trusts a client-supplied claim);
 *   <li>there is no self-enrollment and no caller-controlled override — the port only reports
 *       an existing grant, it never creates or widens one;
 *   <li>a caller that cannot obtain a trustworthy answer (the implementation throws, times
 *       out, or otherwise cannot resolve) MUST be treated as {@link
 *       StaffMembershipDecision#INDETERMINATE} — never silently as {@link
 *       StaffMembershipDecision#STAFF}. {@link Stage6AccountCommandService} enforces this at
 *       the call site: any exception thrown out of {@link #resolve(UUID)} is caught and
 *       treated as INDETERMINATE, so an implementation MAY throw on failure instead of
 *       returning INDETERMINATE itself.
 * </ul>
 */
@FunctionalInterface
public interface StaffCohortPort {

  /** Resolve whether {@code userId} — an already server-verified identity — is in the cohort. */
  StaffMembershipDecision resolve(UUID userId);
}
