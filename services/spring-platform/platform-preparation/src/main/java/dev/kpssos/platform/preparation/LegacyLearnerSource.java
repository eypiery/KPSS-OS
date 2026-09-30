package dev.kpssos.platform.preparation;

import java.util.List;
import java.util.UUID;

/**
 * The provider-neutral LOCAL migration source port: "confirmed learners with any KPSS
 * learner-state" (MIGRATION_ROADMAP §M13.4). The application knows only this interface — never a
 * Supabase / legacy-database connection, never {@code auth.users}.
 *
 * <p>Contract (enforced by {@link BaselineMigrationService}, which fails closed on violation):
 *
 * <ul>
 *   <li>{@code page(after, limit)} returns at most {@code limit} learners with {@code userId}
 *       strictly greater than {@code after} (all learners when {@code after} is null), in
 *       ascending {@link LearnerOrdering} order — this is what makes the checkpoint cursor
 *       meaningful and the run independent of enumeration order;
 *   <li>an empty page means the source is exhausted;
 *   <li>an entry repeated back-to-back is tolerated and skipped (idempotent), but a descending
 *       entry, or a page that makes no forward progress, is a contract violation.
 * </ul>
 *
 * <p>W3-D ships NO {@code src/main} implementation on purpose: the only real one would read a
 * provider database, which is out of scope and needs governance approval first. Local runs use
 * deterministic in-memory fixtures with synthetic UUIDs; no real learner id is ever committed.
 */
public interface LegacyLearnerSource {

  List<ConfirmedLearner> page(UUID afterUserId, int limit);
}
