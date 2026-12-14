package dev.kpssos.platform.planner.application;

import dev.kpssos.contracts.generated.PlannerProgramDayStateChangedPayload;
import dev.kpssos.contracts.generated.PlannerTaskStateChangedPayload;
import dev.kpssos.contracts.generated.TextDigestOrNull;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.persistence.PlannerStoreException;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerMirrorStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.Unmapped;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.UnmappedOutcome;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.IncidentKind;
import dev.kpssos.platform.planner.store.SealedDayStore;
import dev.kpssos.platform.planner.store.SealedDayStore.ChangeCause;
import dev.kpssos.platform.planner.store.SealedDayStore.PostSealChange;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * W8-F — the per-fact operation of the Planner shadow (WAVE8_EXECUTION_BRIEF §4 W8-F; §2 T2 / T4 / T7 / T8 / T9, C7).
 * NON-AUTHORITATIVE: it mirrors the legacy row state a fact carries and writes nothing back to planner-api.
 *
 * <p><b>Full-state upsert.</b> Every fact carries the COMPLETE state of one legacy row (T4), so applying it is one
 * {@link PlannerMirrorStore} upsert of that row at {@code source_position} = the fact's {@code aggregateVersion}, origin
 * {@code LIVE_TAIL}, free text as its digest with a NULL raw value (WAVE7 T19: the raw text reaches Spring only through a
 * baseline), {@code row_sha256} = the fact's (already re-digested by the validator). The {@code preparation_id} is the
 * learner's in-process T8 attribution (read once per pass); a task's {@code curriculum_topic_id} is kept from the
 * mirrored row while its keys are unchanged, otherwise resolved through T9 at the attributed curriculum pin (an
 * unresolved key → NULL id plus one {@code planner_unmapped} row under the consumer's run key; the mirror row is still
 * written).
 *
 * <p><b>Sealed-day history (T7, C7).</b> A day fact that shows the day sealed ({@code closedAt} non-null) while no record
 * exists writes the day's ONE record at the seal point = the mirror state right after this day row is applied: {@code
 * LIVE_TAIL} for a {@code sealed} fact, {@code IMPORTED_SEALED} for an {@code imported} fact (inside one legacy
 * transaction every task fact precedes every day fact, so the imported tasks are already mirrored); {@code task_count}
 * and {@code task_set_sha256} (W8-D {@link PlannerRowDigest#taskSetSha256}) come from the day's mirrored tasks. Any
 * other cause first showing a sealed day is a {@code DOMAIN_RULE_DIVERGENCE} (no legacy writer does that). Once a record
 * exists, every later fact of that day or one of its tasks is mirrored exactly AND appends one {@code LIVE_TAIL}
 * post-seal row ({@code row_sha256_before} = the mirrored digest it replaced); the record is never touched.
 *
 * <p><b>Refusals</b> (typed, the consumer rolls the apply back to its savepoint and halts the learner): the learner lost
 * its attribution, or the row is mirrored for another learner or another Preparation ({@code APPLY_REJECTED}); a value
 * the mirror cannot hold ({@code INVALID_FACT}); a mirror row already past this position ({@code STALE_PRIOR_STATE}); a
 * different post-seal change already recorded at this position ({@code REPLAY_CONFLICT}). Decision replay of the
 * recorded {@code carryInput} / {@code reconcileInput} is the reconciliation's check 5 (W8-K), not the shadow's.
 *
 * <p>Time: {@code mirrored_at} / {@code recorded_at} come from the injected {@link Clock}; no decision depends on it.
 */
public final class PlannerFactApplier implements PlannerShadowApplier {

  /** The {@code planner_unmapped.run_key} of every quarantine row the shadow writes (the consumer identity). */
  public static final String DEFAULT_UNMAPPED_RUN_KEY = "planner-shadow";

  private final PlannerMirrorStore mirrors;
  private final SealedDayStore sealedDays;
  private final PlannerPreparationPort preparations;
  private final PlannerTopicResolutionPort topics;
  private final String unmappedRunKey;
  private final Clock clock;

  public PlannerFactApplier(
      PlannerMirrorStore mirrors,
      SealedDayStore sealedDays,
      PlannerPreparationPort preparations,
      PlannerTopicResolutionPort topics,
      String unmappedRunKey,
      Clock clock) {
    this.mirrors = Objects.requireNonNull(mirrors, "mirrors");
    this.sealedDays = Objects.requireNonNull(sealedDays, "sealedDays");
    this.preparations = Objects.requireNonNull(preparations, "preparations");
    this.topics = Objects.requireNonNull(topics, "topics");
    this.unmappedRunKey = PlannerLegacyValues.requireToken(unmappedRunKey, 200, "unmappedRunKey");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** The applier over the stores of the RUNTIME pool ({@code kpss_planner_app}), quarantine rows under {@value #DEFAULT_UNMAPPED_RUN_KEY}. */
  public static PlannerFactApplier over(
      PlannerStores runtimeStores, PlannerPreparationPort preparations, PlannerTopicResolutionPort topics, Clock clock) {
    Objects.requireNonNull(runtimeStores, "runtimeStores");
    return new PlannerFactApplier(
        runtimeStores.mirrors(), runtimeStores.sealedDays(), preparations, topics, DEFAULT_UNMAPPED_RUN_KEY, clock);
  }

  @Override
  public PlannerApplyOutcome apply(PlannerFact fact, PlannerApplyPass pass) {
    Objects.requireNonNull(fact, "fact");
    Objects.requireNonNull(pass, "pass");
    PlannerPreparationScope scope = pass.scope(fact.userId(), preparations::scopeOf);
    if (!(scope instanceof PlannerPreparationScope.Attributed attributed)) {
      return reject(
          IncidentKind.APPLY_REJECTED,
          "the learner is no longer attributed to a migrated baseline Preparation ("
              + (scope instanceof PlannerPreparationScope.NoBaseline ? "NO_BASELINE" : "INTEGRITY_VIOLATION") + "); re-baseline",
          fact.userId().toString());
    }
    if (!digestLengthsFitTheMirror(fact)) {
      // contract-valid (any safe integer), but V020 keeps a digest length as INTEGER and a PostgreSQL text is <= 1 GB
      return reject(IncidentKind.INVALID_FACT, "a text digest length exceeds the mirror's INTEGER range", rowRef(fact));
    }
    try {
      return switch (fact) {
        case PlannerFact.TaskStateChanged t -> applyTask(t, attributed, pass);
        case PlannerFact.ProgramDayStateChanged d -> applyDay(d, attributed);
      };
    } catch (PlannerStoreException refused) {
      if (PlannerStoreException.STALE_POSITION.equals(refused.sqlState())) {
        return reject(IncidentKind.STALE_PRIOR_STATE, "the mirrored row is already at a later stream position than this fact", rowRef(fact));
      }
      if (PlannerStoreException.CONFLICT.equals(refused.sqlState())) {
        return reject(IncidentKind.REPLAY_CONFLICT, "a different post-seal change is already recorded at this stream position", rowRef(fact));
      }
      throw refused;
    }
  }

  // ============================================================================================ task

  private PlannerApplyOutcome applyTask(PlannerFact.TaskStateChanged fact, PlannerPreparationScope.Attributed scope, PlannerApplyPass pass) {
    PlannerTaskStateChangedPayload p = fact.payload();
    UUID user = fact.userId();
    UUID taskId = UUID.fromString(p.getTaskId());
    UUID dayId = UUID.fromString(p.getProgramDayId());
    TextDigest oversize = digest(p.getTopicKeyOversize());
    if (oversize != null && oversize.length() <= PlannerLegacyValues.MAX_KEY_CODE_POINTS) {
      // the digest length is the UTF-8 byte count (>= the code-point count): <= 128 bytes cannot be an oversize key
      return reject(IncidentKind.INVALID_FACT, "payload.topicKeyOversize is not longer than 128 code points", taskId.toString());
    }
    Optional<TaskMirror> stored = mirrors.findTask(taskId);
    if (stored.isPresent()) {
      PlannerApplyOutcome conflict = ownership(stored.get().userId(), stored.get().preparationId(), user, scope, taskId);
      if (conflict != null) {
        return conflict;
      }
    }

    UUID topicId = null;
    Unmapped unmapped = null;
    if (stored.isPresent() && sameKeys(stored.get(), p.getSubjectKey(), p.getTopicKey(), oversize)) {
      topicId = stored.get().curriculumTopicId();
    } else if (p.getTopicKey() != null) {
      String subject = p.getSubjectKey();
      String topic = p.getTopicKey();
      PlannerTopicResolution r =
          pass.resolution(scope.curriculumVersionId(), subject, topic, () -> topics.resolve(scope.curriculumVersionId(), subject, topic));
      if (r.outcome().resolved()) {
        topicId = r.curriculumTopicId();
      } else {
        unmapped =
            new Unmapped(unmappedRunKey, user, taskId, PlannerRowDigest.sha256Hex(PlannerRowDigest.utf8(topic)), UnmappedOutcome.valueOf(r.outcome().name()));
      }
    } else if (oversize != null) {
      // only the digest of a key longer than 128 code points travels: nothing to resolve, counted as UNKNOWN_KEY (as E)
      unmapped = new Unmapped(unmappedRunKey, user, taskId, oversize.sha256(), UnmappedOutcome.UNKNOWN_KEY);
    }

    Instant now = now();
    TaskMirror mirror =
        new TaskMirror(
            taskId,
            user,
            scope.preparationId(),
            dayId,
            p.getSubjectKey(),
            p.getTopicKey(),
            oversize,
            topicId,
            p.getType(),
            null,
            digest(p.getTitle()),
            p.getTargetQuestions() == null ? null : Math.toIntExact(p.getTargetQuestions()),
            p.getStatus(),
            p.getCarriedFromTaskId() == null ? null : UUID.fromString(p.getCarriedFromTaskId()),
            Math.toIntExact(p.getCarryCount()),
            Math.toIntExact(p.getSortOrder()),
            p.getCompletedAt(),
            p.getCreatedAt(),
            p.getUpdatedAt(),
            null,
            digest(p.getCancelNote()),
            p.getRowSha256(),
            fact.sequence(),
            PlannerOrigin.LIVE_TAIL,
            null);
    mirrors.upsertTask(mirror, now);
    if (unmapped != null) {
      mirrors.recordUnmapped(unmapped, now);
    }

    boolean postSeal = false;
    if (sealedDays.find(dayId).isPresent()) {
      sealedDays.appendPostSealChange(
          new PostSealChange(
              UUID.randomUUID(),
              dayId,
              taskId,
              fact.sequence(),
              ChangeCause.fromWire(p.getCause().wireValue()),
              stored.map(TaskMirror::rowSha256).orElse(null),
              p.getRowSha256(),
              PlannerOrigin.LIVE_TAIL,
              null,
              now));
      postSeal = true;
    }
    return new PlannerApplyOutcome.Applied(null, postSeal, unmapped != null);
  }

  private static boolean sameKeys(TaskMirror stored, String subjectKey, String topicKey, TextDigest oversize) {
    return Objects.equals(stored.subjectKey(), subjectKey)
        && Objects.equals(stored.topicKey(), topicKey)
        && Objects.equals(stored.topicKeyOversize(), oversize);
  }

  // ============================================================================================ day

  private PlannerApplyOutcome applyDay(PlannerFact.ProgramDayStateChanged fact, PlannerPreparationScope.Attributed scope) {
    PlannerProgramDayStateChangedPayload p = fact.payload();
    UUID user = fact.userId();
    UUID dayId = UUID.fromString(p.getProgramDayId());
    LocalDate typed = null;
    if (!PlannerLegacyValues.UNREPRESENTABLE.equals(p.getDayDate())) {
      try {
        typed = LocalDate.parse(p.getDayDate());
      } catch (DateTimeParseException notACalendarDate) {
        return reject(IncidentKind.INVALID_FACT, "payload.dayDate is not a calendar date", dayId.toString());
      }
    }
    Optional<ProgramDayMirror> stored = mirrors.findDay(dayId);
    if (stored.isPresent()) {
      PlannerApplyOutcome conflict = ownership(stored.get().userId(), stored.get().preparationId(), user, scope, dayId);
      if (conflict != null) {
        return conflict;
      }
    }
    Optional<SealedDayRecord> record = sealedDays.find(dayId);
    SealOrigin sealOrigin = null;
    if (record.isEmpty() && p.getClosedAt() != null) {
      sealOrigin =
          switch (p.getCause()) {
            case Sealed_ -> SealOrigin.LIVE_TAIL;
            case Imported -> SealOrigin.IMPORTED_SEALED;
            default -> null;
          };
      if (sealOrigin == null) {
        return reject(
            IncidentKind.DOMAIN_RULE_DIVERGENCE,
            "a day is first seen sealed by a fact whose cause is neither sealed nor imported (" + p.getCause().wireValue() + ")",
            dayId.toString());
      }
    }

    Instant now = now();
    ProgramDayMirror mirror =
        new ProgramDayMirror(
            dayId,
            user,
            scope.preparationId(),
            p.getDayDate(),
            typed,
            Math.toIntExact(p.getDayNumber()),
            p.getPhase(),
            p.getIsBuffer(),
            p.getIsExamDay(),
            p.getIsRestDay(),
            null,
            digest(p.getNote()),
            null,
            digest(p.getEditNote()),
            p.getEditedAt(),
            p.getClosedAt(),
            p.getCreatedAt(),
            p.getUpdatedAt(),
            p.getRowSha256(),
            fact.sequence(),
            PlannerOrigin.LIVE_TAIL,
            null);
    mirrors.upsertDay(mirror, now);

    if (record.isPresent()) {
      sealedDays.appendPostSealChange(
          new PostSealChange(
              UUID.randomUUID(),
              dayId,
              null,
              fact.sequence(),
              ChangeCause.fromWire(p.getCause().wireValue()),
              stored.map(ProgramDayMirror::rowSha256).orElse(null),
              p.getRowSha256(),
              PlannerOrigin.LIVE_TAIL,
              null,
              now));
      return new PlannerApplyOutcome.Applied(null, true, false);
    }
    if (sealOrigin == null) {
      return new PlannerApplyOutcome.Applied(null, false, false);
    }
    // T7 seal point = the mirror state right after this day row: the day's mirrored tasks as they stand now
    List<String> taskShas = new ArrayList<>();
    for (TaskMirror t : mirrors.tasksOfDay(dayId)) {
      taskShas.add(t.rowSha256());
    }
    boolean written =
        sealedDays.recordIfAbsent(
            new SealedDayRecord(
                UUID.randomUUID(),
                dayId,
                user,
                scope.preparationId(),
                p.getDayDate(),
                p.getClosedAt(),
                sealOrigin,
                p.getRowSha256(),
                PlannerRowDigest.taskSetSha256(taskShas),
                taskShas.size(),
                fact.sequence(),
                null,
                now));
    return new PlannerApplyOutcome.Applied(written ? sealOrigin : null, false, false);
  }

  // ============================================================================================ helpers

  /** A mirrored row owned by another learner, or attributed to another Preparation, is never overwritten (fail closed). */
  private static PlannerApplyOutcome ownership(UUID storedUser, UUID storedPreparation, UUID user, PlannerPreparationScope.Attributed scope, UUID rowId) {
    if (!storedUser.equals(user)) {
      return reject(IncidentKind.APPLY_REJECTED, "the legacy row id is already mirrored for another learner", rowId.toString());
    }
    if (storedPreparation != null && !storedPreparation.equals(scope.preparationId())) {
      return reject(
          IncidentKind.APPLY_REJECTED,
          "the learner's attribution differs from the Preparation the row was mirrored under; re-baseline",
          rowId.toString());
    }
    return null;
  }

  private static boolean digestLengthsFitTheMirror(PlannerFact fact) {
    List<Long> lengths = new ArrayList<>();
    switch (fact) {
      case PlannerFact.TaskStateChanged t -> {
        lengths.add(t.payload().getTitle().getLength());
        if (t.payload().getTopicKeyOversize() != null) {
          lengths.add(t.payload().getTopicKeyOversize().getLength());
        }
        if (t.payload().getCancelNote() != null) {
          lengths.add(t.payload().getCancelNote().getLength());
        }
      }
      case PlannerFact.ProgramDayStateChanged d -> {
        if (d.payload().getNote() != null) {
          lengths.add(d.payload().getNote().getLength());
        }
        if (d.payload().getEditNote() != null) {
          lengths.add(d.payload().getEditNote().getLength());
        }
      }
    }
    return lengths.stream().allMatch(l -> l >= 0 && l <= Integer.MAX_VALUE);
  }

  private static PlannerApplyOutcome.Rejected reject(IncidentKind kind, String detail, String ref) {
    return new PlannerApplyOutcome.Rejected(kind, detail, List.of(ref));
  }

  private static String rowRef(PlannerFact fact) {
    return switch (fact) {
      case PlannerFact.TaskStateChanged t -> t.payload().getTaskId();
      case PlannerFact.ProgramDayStateChanged d -> d.payload().getProgramDayId();
    };
  }

  private static TextDigest digest(dev.kpssos.contracts.generated.TextDigest d) {
    return d == null ? null : new TextDigest(d.getSha256(), Math.toIntExact(d.getLength()));
  }

  private static TextDigest digest(TextDigestOrNull d) {
    return d == null ? null : new TextDigest(d.getSha256(), Math.toIntExact(d.getLength()));
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
