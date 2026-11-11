package dev.kpssos.platform.account.shadow;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The Account Lifecycle registration SHADOW consumer (MIGRATION_ROADMAP §M12.3 SHADOW /
 * §M12.4 Stage 4 / §M9.3). NON-AUTHORITATIVE — it observes {@code account.registered} events
 * off the local backbone and lazily/idempotently populates the {@code AccountStanding} table
 * via the accepted W2-B primitive. It transfers NO production authority, owns NO lifecycle
 * transition policy, and is NOT wired to any request path.
 *
 * <p>Scope fence: it reads ONLY the {@code account.registered} event type ({@link #EVENT_TYPE},
 * a bound SQL filter). It never reads the account status-change or deletion-request event
 * types, and it produces no event — no feedback loop.
 *
 * <p>Ordering (W2-D remediation): the cursor keys off the ROW pair {@code (append_xid,
 * event_id)} — {@code append_xid} identifies the inserting TRANSACTION (several rows in one
 * commit share it; {@code event_id} is the intra-transaction tie-breaker) — and only advances
 * past positions below the transaction visibility horizon. A committed {@code account.registered}
 * event can therefore never stay permanently invisible because commit order differed from
 * {@code published_at} order, and a transaction that writes several rows can never have its
 * later siblings permanently stranded by a page boundary landing mid-transaction.
 *
 * <p>Per message: strict contract parsing ({@link RegistrationEventValidator}) BEFORE the
 * handler; a rejected message triggers no mutation and no receipt. A valid message is consumed
 * in ONE Account Lifecycle transaction (business effect + durable receipt commit together).
 * A handler/DB failure rolls back with no receipt and HALTS the batch before that message —
 * a later pass retries it (at-least-once). The cursor is in-memory only; a restart resets it
 * and the durable {@code account_registration_receipt} makes re-scanning safe.
 */
public final class RegistrationShadowConsumer {

  /** The one event type this consumer reads — the type fence. */
  public static final String EVENT_TYPE = "account.registered";

  static final String BOOTSTRAP_REASON = "w2d-registered";

  private final RegistrationBackboneReader reader;
  private final RegistrationEventValidator validator;
  private final AccountRegistrationShadowStore store;
  private final AccountRegistrationShadowTelemetry telemetry;
  private final ShadowConsumerName consumerName;

  private volatile BackboneCursor cursor = BackboneCursor.START;

  public RegistrationShadowConsumer(
      RegistrationBackboneReader reader,
      RegistrationEventValidator validator,
      AccountRegistrationShadowStore store,
      AccountRegistrationShadowTelemetry telemetry) {
    this(reader, validator, store, telemetry, ShadowConsumerName.REGISTRATION_SHADOW);
  }

  public RegistrationShadowConsumer(
      RegistrationBackboneReader reader,
      RegistrationEventValidator validator,
      AccountRegistrationShadowStore store,
      AccountRegistrationShadowTelemetry telemetry,
      ShadowConsumerName consumerName) {
    this.reader = reader;
    this.validator = validator;
    this.store = store;
    this.telemetry = telemetry;
    this.consumerName = consumerName;
  }

  public BackboneCursor cursor() {
    return cursor;
  }

  /** Restart semantics — re-scan from the beginning; receipts make re-processing a no-op. */
  public void resetCursor() {
    this.cursor = BackboneCursor.START;
  }

  /**
   * How many {@code account.registered} messages are committed / visible and not yet consumed
   * (settled or blocked behind an in-flight transaction) — cannot report zero while a
   * committed event remains unseen.
   */
  public long backlog() {
    return reader.backlog(EVENT_TYPE, cursor);
  }

  /** Drain one bounded batch of settled messages. */
  public RegistrationShadowResult drainOnce(int batchSize) {
    List<BackboneMessage> batch = reader.poll(EVENT_TYPE, cursor, batchSize);

    int consumed = 0;
    int duplicates = 0;
    int created = 0;
    int existing = 0;
    int rejected = 0;
    int failed = 0;
    boolean halted = false;
    Map<RegistrationEventRejection.Reason, Integer> byReason = new EnumMap<>(RegistrationEventRejection.Reason.class);
    BackboneCursor working = cursor;

    for (BackboneMessage message : batch) {
      ValidatedRegistrationEvent validated;
      try {
        validated = validator.validate(message.envelopeJson());
      } catch (RegistrationEventRejection rejection) {
        telemetry.rejected(rejection.reason());
        byReason.merge(rejection.reason(), 1, Integer::sum);
        rejected++;
        // settled + structurally invalid — never succeeds; skip past THIS row only (not the
        // whole transaction — a sibling row from the same append_xid is still owed).
        working = BackboneCursor.at(message.appendXid(), UUID.fromString(message.eventId()));
        continue;
      }

      ShadowConsumeOutcome outcome;
      try {
        outcome =
            store.consume(
                consumerName,
                validated.eventId(),
                validated.userId(),
                BOOTSTRAP_REASON,
                RegistrationPayloadDigest.of(message.envelopeJson()));
      } catch (RegistrationReceiptConflictException conflictingReplay) {
        // The database refused a replay of a receipted event id with a different payload and
        // wrote nothing. Retrying can never succeed: count it as a rejection (so a clean-window
        // read can never miss it) and move past THIS row only.
        RegistrationEventRejection.Reason reason = RegistrationEventRejection.Reason.CONFLICTING_REPLAY;
        telemetry.rejected(reason);
        byReason.merge(reason, 1, Integer::sum);
        rejected++;
        working = BackboneCursor.at(message.appendXid(), UUID.fromString(message.eventId()));
        continue;
      } catch (RuntimeException handlerFailure) {
        // The transaction rolled back: NO receipt, NO partial effect. Do NOT advance past this
        // message — halt the batch so a later pass retries it (at-least-once).
        failed++;
        halted = true;
        break;
      }

      telemetry.consumed(outcome);
      consumed++;
      switch (outcome) {
        case BOOTSTRAP_CREATED -> created++;
        case BOOTSTRAP_EXISTING -> existing++;
        case DUPLICATE -> duplicates++;
      }
      // advance ONLY after commit, past THIS row only — a sibling row from the same
      // append_xid (same source transaction) is still owed and must not be skipped.
      working = BackboneCursor.at(message.appendXid(), UUID.fromString(message.eventId()));
    }

    this.cursor = working;
    RegistrationShadowResult result =
        new RegistrationShadowResult(
            batch.size(), consumed, duplicates, created, existing, rejected, failed, halted, byReason, working);
    long backlogAfter = reader.backlog(EVENT_TYPE, working);
    telemetry.batch(halted ? "halted" : (batch.isEmpty() ? "empty" : "drained"), result, backlogAfter);
    return result;
  }

  /**
   * Drain repeatedly until every committed {@code account.registered} event is consumed
   * (backlog zero), a handler failure halts progress, or {@code maxPasses} is reached. A pass
   * that finds no <i>settled</i> message but still reports backlog (an in-flight transaction
   * is blocking a committed event) waits a bounded moment and retries — so the LOCAL
   * clean-window evidence is truthful. Returns the aggregate of the passes.
   */
  public DrainSummary drainToQuiescence(int batchSize, int maxPasses) {
    int passes = 0;
    int examined = 0;
    Map<RegistrationEventRejection.Reason, Integer> rejectionsByReason =
        new EnumMap<>(RegistrationEventRejection.Reason.class);
    int consumed = 0;
    int duplicates = 0;
    int created = 0;
    int existing = 0;
    int rejected = 0;
    int failed = 0;
    boolean halted = false;
    while (passes < Math.max(1, maxPasses)) {
      RegistrationShadowResult pass = drainOnce(batchSize);
      passes++;
      examined += pass.examined();
      pass.rejectionsByReason().forEach((reason, count) -> rejectionsByReason.merge(reason, count, Integer::sum));
      consumed += pass.consumed();
      duplicates += pass.duplicates();
      created += pass.bootstrapCreated();
      existing += pass.bootstrapExisting();
      rejected += pass.rejected();
      failed += pass.failed();
      if (pass.haltedOnFailure()) {
        halted = true;
        break;
      }
      if (backlog() == 0) {
        break;
      }
      if (pass.examined() == 0) {
        // committed events remain but none are settled yet — an in-flight transaction is
        // blocking them; wait a bounded moment for the horizon to advance.
        sleepQuietly(25);
      }
    }
    return new DrainSummary(
        passes, consumed, duplicates, created, existing, rejected, failed, halted, backlog(), examined, rejectionsByReason);
  }

  private static void sleepQuietly(long millis) {
    try {
      Thread.sleep(millis);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  /**
   * Aggregate of a {@link #drainToQuiescence} run — the LOCAL clean-window evidence.
   *
   * <p>{@code examined} is the observed message volume and {@code rejectionsByReason} the bounded
   * rejection taxonomy (Wave 2 gap S5 — {@code W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS}): a window
   * whose backlog drained to zero only because every message was rejected is NOT clean, and a
   * window that saw too little traffic is NOT clean either. The minimum meaningful volume is an
   * owner policy decision (Stage-6 Policy Decision Register item 4) — the caller supplies it.
   */
  public record DrainSummary(
      int passes,
      int consumed,
      int duplicates,
      int bootstrapCreated,
      int bootstrapExisting,
      int rejected,
      int failed,
      boolean haltedOnFailure,
      long backlogRemaining,
      int examined,
      Map<RegistrationEventRejection.Reason, Integer> rejectionsByReason) {

    public DrainSummary {
      rejectionsByReason = Map.copyOf(rejectionsByReason);
    }

    /**
     * True iff the window drained completely with zero rejections, zero failures, no halt, AND
     * observed at least {@code minimumObservedVolume} messages.
     */
    public boolean isCleanWindow(long minimumObservedVolume) {
      if (minimumObservedVolume < 1) {
        throw new IllegalArgumentException("a clean window needs a positive minimum observed volume");
      }
      return backlogRemaining == 0
          && !haltedOnFailure
          && rejected == 0
          && failed == 0
          && examined >= minimumObservedVolume;
    }
  }
}
