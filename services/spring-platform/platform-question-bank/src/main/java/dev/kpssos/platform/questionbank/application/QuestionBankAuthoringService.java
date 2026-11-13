package dev.kpssos.platform.questionbank.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.contracts.generated.QuestionBankCreateQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankCreateQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankDraft;
import dev.kpssos.contracts.generated.QuestionBankDraftOption;
import dev.kpssos.contracts.generated.QuestionBankExamMapping;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankReviseQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankReviseQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankStatus;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewRequest;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewResponse;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.questionbank.domain.AuthoringCommand;
import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.EcmaText;
import dev.kpssos.platform.questionbank.domain.ExamMapping;
import dev.kpssos.platform.questionbank.domain.FourEyes;
import dev.kpssos.platform.questionbank.domain.LowerUuids;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import dev.kpssos.platform.questionbank.domain.QuestionDraft;
import dev.kpssos.platform.questionbank.domain.QuestionLifecycle;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionStatus;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import dev.kpssos.platform.questionbank.domain.ReviewOutcome;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The Question Bank authoring workflow (W5-L): the five commands of the {@code question-bank.*} v1
 * contracts — create, revise, submit for review, review, publish — over the context's OWN runtime
 * DataSource, each in ONE local transaction. A refused command throws {@link
 * QuestionBankCommandException} (a closed contract failure code) and writes NOTHING.
 *
 * <p>Invariants (each proven by the W5-L tests):
 *
 * <ul>
 *   <li><b>Lifecycle</b> ({@link QuestionLifecycle}): KE vocabulary draft → review → {approved | draft |
 *       rejected}, approved → published, plus published → draft (revise: a new draft cycle). Every
 *       status change is a compare-and-set on {@code question.status}, taken under the question row
 *       lock ({@code SELECT … FOR UPDATE}) that serializes all commands of one question.
 *   <li><b>Optimistic revision check</b>: every command names the revision it acts on; anything but the
 *       latest is STALE_STATE.
 *   <li><b>Roles</b> (decision D4): each command requires its Question Bank role (author / reviewer /
 *       release_manager) in the append-only role log — the runtime role only reads that log.
 *   <li><b>Four-eyes</b> ({@link FourEyes}): a reviewer never reviews a revision they authored
 *       (V017 also refuses it), and — window decision W2-9, an APPLICATION invariant — a version is
 *       published only from a revision approved by someone other than its author.
 *   <li><b>References</b> ({@link AuthoringReferenceValidator}): concept ids (non-empty, USABLE) and exam
 *       mappings are validated through the published queries at submit and again at publish, OUTSIDE
 *       the row lock (no remote call while holding it); the lock then re-checks status and revision.
 *   <li><b>Atomic publish</b>: CAS approved → published, publish sequence = latest + 1 (gapless; V017
 *       also enforces uniqueness and the previous-sequence FK), the learner-safe version row, the secret
 *       row (INSERT only — T6), the exam mapping rows and the published event in the context outbox —
 *       one transaction: all or nothing.
 * </ul>
 *
 * <p>Clock and id supply are injected (deterministic tests); clock values are truncated to
 * microseconds (the TIMESTAMPTZ grain). Not wired into {@code QuestionBankModule} by this slice — the
 * composition root needs an {@link ExamVersionLookup} adapter and the W5-J concept usability adapter.
 */
public final class QuestionBankAuthoringService {

  private final QuestionAuthoringStore store;
  private final OutboxStore outbox;
  private final AuthoringReferenceValidator references;
  private final TransactionTemplate tx;
  private final Clock clock;
  private final Supplier<UUID> ids;

  /**
   * @param runtimeDataSource the context runtime pool ({@code kpss_question_bank_app}); {@code outbox}
   *     must write through the SAME DataSource so the event joins the command transaction
   */
  public QuestionBankAuthoringService(
      DataSource runtimeDataSource,
      OutboxStore outbox,
      ExamVersionLookup examVersions,
      ConceptUsabilityPort concepts,
      ObjectMapper objectMapper,
      Clock clock,
      Supplier<UUID> ids) {
    Objects.requireNonNull(runtimeDataSource, "runtimeDataSource");
    this.store = new QuestionAuthoringStore(runtimeDataSource, objectMapper);
    this.outbox = Objects.requireNonNull(outbox, "outbox");
    this.references = new AuthoringReferenceValidator(concepts, examVersions);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(runtimeDataSource));
    this.clock = Objects.requireNonNull(clock, "clock");
    this.ids = Objects.requireNonNull(ids, "ids");
  }

  // -------------------------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------------------------

  public QuestionBankCreateQuestionResponse create(AuthoringContext ctx, QuestionBankCreateQuestionRequest request) {
    Objects.requireNonNull(ctx, "ctx");
    if (request == null) throw QuestionBankCommandException.validation("request is required");
    UUID questionId = LowerUuids.parse(request.getQuestionId(), "questionId");
    if (request.getSubject() == null) throw QuestionBankCommandException.validation("subject is required");
    QuestionSubject subject = QuestionSubject.fromWire(request.getSubject().wireValue());
    UUID unitOwner = LowerUuids.parse(request.getUnitOwnerId(), "unitOwnerId");
    UUID domainOwner = LowerUuids.parse(request.getDomainOwnerId(), "domainOwnerId");
    QuestionDraft draft = toDraft(request.getDraft());
    Instant now = now();
    try {
      tx.executeWithoutResult(
          status -> {
            requireRole(ctx, AuthoringCommand.CREATE);
            if (store.questionExists(questionId)) {
              throw new QuestionBankCommandException(QuestionBankCommandFailureCode.QUESTIONALREADYEXISTS, "question " + questionId + " exists");
            }
            store.insertQuestion(questionId, subject, ctx.actorId(), unitOwner, domainOwner, now);
            store.insertRevision(questionId, 1, draft.toJson(), ctx.actorId(), now);
          });
    } catch (DuplicateKeyException race) {
      throw new QuestionBankCommandException(QuestionBankCommandFailureCode.QUESTIONALREADYEXISTS, "question " + questionId + " exists", race);
    } catch (DataIntegrityViolationException e) {
      throw mapIntegrity(e);
    }
    QuestionBankCreateQuestionResponse response = new QuestionBankCreateQuestionResponse();
    response.setQuestionId(questionId.toString());
    response.setStatus(status(QuestionLifecycle.CREATE_STATUS));
    response.setLatestRevision(1);
    return response;
  }

  // -------------------------------------------------------------------------------------------
  // revise
  // -------------------------------------------------------------------------------------------

  public QuestionBankReviseQuestionResponse revise(AuthoringContext ctx, QuestionBankReviseQuestionRequest request) {
    Objects.requireNonNull(ctx, "ctx");
    if (request == null) throw QuestionBankCommandException.validation("request is required");
    UUID questionId = LowerUuids.parse(request.getQuestionId(), "questionId");
    int basedOn = revision(request.getBasedOnRevision(), "basedOnRevision");
    QuestionDraft draft = toDraft(request.getDraft());
    Instant now = now();
    int next;
    try {
      next =
          tx.execute(
              status -> {
                requireRole(ctx, AuthoringCommand.REVISE);
                QuestionAuthoringStore.QuestionRow q = lockAuthored(questionId);
                QuestionStatus target = QuestionLifecycle.next(AuthoringCommand.REVISE, q.status(), null);
                int latest = store.latestRevision(questionId);
                requireLatest(basedOn, latest);
                store.insertRevision(questionId, latest + 1, draft.toJson(), ctx.actorId(), now);
                cas(questionId, q.status(), target, now);
                return latest + 1;
              });
    } catch (DataIntegrityViolationException e) {
      throw mapIntegrity(e);
    }
    QuestionBankReviseQuestionResponse response = new QuestionBankReviseQuestionResponse();
    response.setQuestionId(questionId.toString());
    response.setStatus(status(QuestionStatus.DRAFT));
    response.setLatestRevision(next);
    return response;
  }

  // -------------------------------------------------------------------------------------------
  // submit for review
  // -------------------------------------------------------------------------------------------

  public QuestionBankSubmitQuestionForReviewResponse submitForReview(AuthoringContext ctx, QuestionBankSubmitQuestionForReviewRequest request) {
    Objects.requireNonNull(ctx, "ctx");
    if (request == null) throw QuestionBankCommandException.validation("request is required");
    UUID questionId = LowerUuids.parse(request.getQuestionId(), "questionId");
    int revision = revision(request.getRevision(), "revision");
    requireRole(ctx, AuthoringCommand.SUBMIT); // before any query call; re-checked inside the transaction
    references.validate(loadDraft(questionId, revision));
    Instant now = now();
    tx.executeWithoutResult(
        status -> {
          requireRole(ctx, AuthoringCommand.SUBMIT);
          QuestionAuthoringStore.QuestionRow q = lockAuthored(questionId);
          QuestionStatus target = QuestionLifecycle.next(AuthoringCommand.SUBMIT, q.status(), null);
          requireLatest(revision, store.latestRevision(questionId));
          cas(questionId, q.status(), target, now);
        });
    QuestionBankSubmitQuestionForReviewResponse response = new QuestionBankSubmitQuestionForReviewResponse();
    response.setQuestionId(questionId.toString());
    response.setStatus(status(QuestionStatus.REVIEW));
    response.setLatestRevision(revision);
    return response;
  }

  // -------------------------------------------------------------------------------------------
  // review
  // -------------------------------------------------------------------------------------------

  public QuestionBankReviewQuestionResponse review(AuthoringContext ctx, QuestionBankReviewQuestionRequest request) {
    Objects.requireNonNull(ctx, "ctx");
    if (request == null) throw QuestionBankCommandException.validation("request is required");
    UUID questionId = LowerUuids.parse(request.getQuestionId(), "questionId");
    int revision = revision(request.getRevision(), "revision");
    if (request.getOutcome() == null) throw QuestionBankCommandException.validation("outcome is required");
    ReviewOutcome outcome = ReviewOutcome.fromWire(request.getOutcome().wireValue());
    String note = request.getNote();
    if (note != null && !EcmaText.isText(note, 0, 4000, false)) {
      throw QuestionBankCommandException.validation("note must be storable text of at most 4000 code points");
    }
    UUID reviewId = Objects.requireNonNull(ids.get(), "review id");
    Instant now = now();
    QuestionStatus target;
    try {
      target =
          tx.execute(
              status -> {
                requireRole(ctx, AuthoringCommand.REVIEW);
                QuestionAuthoringStore.QuestionRow q = lockAuthored(questionId);
                QuestionStatus next = QuestionLifecycle.next(AuthoringCommand.REVIEW, q.status(), outcome);
                requireLatest(revision, store.latestRevision(questionId));
                QuestionAuthoringStore.RevisionRow rev = store.findRevision(questionId, revision).orElseThrow(() -> stale());
                FourEyes.requireReviewerIsNotAuthor(ctx.actorId(), rev.createdBy());
                store.insertReview(reviewId, questionId, revision, rev.createdBy(), ctx.actorId(), outcome, note, now);
                cas(questionId, q.status(), next, now);
                return next;
              });
    } catch (DataIntegrityViolationException e) {
      throw mapIntegrity(e);
    }
    QuestionBankReviewQuestionResponse response = new QuestionBankReviewQuestionResponse();
    response.setReviewId(reviewId.toString());
    response.setQuestionId(questionId.toString());
    response.setRevision(revision);
    response.setOutcome(request.getOutcome());
    response.setStatus(status(target));
    return response;
  }

  // -------------------------------------------------------------------------------------------
  // publish
  // -------------------------------------------------------------------------------------------

  public QuestionBankPublishQuestionResponse publish(AuthoringContext ctx, QuestionBankPublishQuestionRequest request) {
    Objects.requireNonNull(ctx, "ctx");
    if (request == null) throw QuestionBankCommandException.validation("request is required");
    UUID questionId = LowerUuids.parse(request.getQuestionId(), "questionId");
    int revision = revision(request.getRevision(), "revision");
    requireRole(ctx, AuthoringCommand.PUBLISH); // before any query call; re-checked inside the transaction
    QuestionDraft draft = loadDraft(questionId, revision);
    references.validate(draft);
    UUID eventId = Objects.requireNonNull(ids.get(), "event id");
    Instant now = now();
    PublishedQuestionVersion version;
    try {
      version =
          tx.execute(
              status -> {
                requireRole(ctx, AuthoringCommand.PUBLISH);
                QuestionAuthoringStore.QuestionRow q = lockAuthored(questionId);
                QuestionStatus target = QuestionLifecycle.next(AuthoringCommand.PUBLISH, q.status(), null);
                requireLatest(revision, store.latestRevision(questionId));
                QuestionAuthoringStore.RevisionRow rev = store.findRevision(questionId, revision).orElseThrow(() -> stale());
                FourEyes.requireApprovedBySomeoneElse(store.reviews(questionId, revision), rev.createdBy());
                int sequence = store.latestPublishSequence(questionId) + 1;
                PublishedQuestionVersion v = PublishedQuestionVersion.mint(questionId, q.subject(), QuestionOrigin.AUTHORED, sequence, draft, now);
                cas(questionId, q.status(), target, now);
                store.insertVersion(v, revision, ctx.actorId());
                store.insertSecret(v, now);
                store.insertExamMappings(v, now);
                outbox.append(QuestionVersionPublishedEvents.envelope(v, eventId, ctx.correlationId()));
                return v;
              });
    } catch (DuplicateKeyException race) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.STALESTATE, "a concurrent publish took the publish sequence of question " + questionId, race);
    } catch (DataIntegrityViolationException e) {
      throw mapIntegrity(e);
    }
    QuestionBankPublishQuestionResponse response = new QuestionBankPublishQuestionResponse();
    response.setQuestionVersionId(version.questionVersionId().toString());
    response.setQuestionId(questionId.toString());
    response.setPublishSequence(version.publishSequence());
    response.setContentHash(version.contentHash());
    response.setStatus(status(QuestionStatus.PUBLISHED));
    return response;
  }

  // -------------------------------------------------------------------------------------------
  // helpers
  // -------------------------------------------------------------------------------------------

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private void requireRole(AuthoringContext ctx, AuthoringCommand command) {
    if (!store.effectiveRoles(ctx.actorId()).contains(command.requiredRole())) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.ROLENOTGRANTED, command.contractName() + " requires the Question Bank role " + command.requiredRole().wire());
    }
  }

  /** Locks an AUTHORED question (a MIGRATION_BASELINE question is never authored: W5-N, V017 provenance). */
  private QuestionAuthoringStore.QuestionRow lockAuthored(UUID questionId) {
    QuestionAuthoringStore.QuestionRow q =
        store.lockQuestion(questionId)
            .orElseThrow(() -> new QuestionBankCommandException(QuestionBankCommandFailureCode.QUESTIONNOTFOUND, "no question " + questionId));
    if (q.origin() != QuestionOrigin.AUTHORED) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.ILLEGALTRANSITION, "question " + questionId + " is a MIGRATION_BASELINE question and is not authored");
    }
    return q;
  }

  private void cas(UUID questionId, QuestionStatus from, QuestionStatus to, Instant at) {
    if (!store.compareAndSetStatus(questionId, from, to, at)) {
      throw stale();
    }
  }

  private static void requireLatest(int named, int latest) {
    if (named != latest) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.STALESTATE, "revision " + named + " is not the latest revision (" + latest + ")");
    }
  }

  private static QuestionBankCommandException stale() {
    return new QuestionBankCommandException(QuestionBankCommandFailureCode.STALESTATE, "the question changed concurrently");
  }

  /** Reads and parses a stored revision (outside the command transaction: revisions are immutable). */
  private QuestionDraft loadDraft(UUID questionId, int revision) {
    QuestionAuthoringStore.RevisionRow row =
        store.findRevision(questionId, revision)
            .orElseThrow(
                () ->
                    store.questionExists(questionId)
                        ? new QuestionBankCommandException(QuestionBankCommandFailureCode.STALESTATE, "question has no revision " + revision)
                        : new QuestionBankCommandException(QuestionBankCommandFailureCode.QUESTIONNOTFOUND, "no question " + questionId));
    return QuestionDraft.fromJson(row.body());
  }

  private static int revision(long value, String field) {
    if (value < 1 || value > Integer.MAX_VALUE) throw QuestionBankCommandException.validation(field + " must be a positive revision number");
    return (int) value;
  }

  private static QuestionBankStatus status(QuestionStatus status) {
    return QuestionBankStatus.fromWire(status.wire());
  }

  private static QuestionBankCommandException mapIntegrity(DataIntegrityViolationException e) {
    String message = String.valueOf(e.getMostSpecificCause().getMessage());
    if (message.contains("chk_question_draft_revision_body_size")) {
      return new QuestionBankCommandException(QuestionBankCommandFailureCode.VALIDATIONFAILED, "the draft exceeds the stored size limit", e);
    }
    if (message.contains("chk_question_review_four_eyes")) {
      return new QuestionBankCommandException(QuestionBankCommandFailureCode.FOUREYESVIOLATION, "the reviewer authored the reviewed revision (four-eyes)", e);
    }
    throw e;
  }

  /** Maps the generated contract draft onto the validated domain draft (wire values, never enum names). */
  static QuestionDraft toDraft(QuestionBankDraft d) {
    if (d == null) throw QuestionBankCommandException.validation("draft is required");
    if (d.getOptions() == null) throw QuestionBankCommandException.validation("draft.options is required");
    List<String> texts = new ArrayList<>();
    for (QuestionBankDraftOption option : d.getOptions()) {
      if (option == null) throw QuestionBankCommandException.validation("draft.options[] must be objects");
      texts.add(option.getText());
    }
    if (d.getCorrectOptionPosition() < Integer.MIN_VALUE || d.getCorrectOptionPosition() > Integer.MAX_VALUE) {
      throw QuestionBankCommandException.validation("draft.correctOptionPosition is out of range");
    }
    ObjectNode rubric = null;
    if (d.getRubric() != null) {
      com.fasterxml.jackson.databind.JsonNode node = RUBRIC_MAPPER.valueToTree(d.getRubric());
      if (!node.isObject()) throw QuestionBankCommandException.validation("draft.rubric must be an object or null");
      rubric = (ObjectNode) node;
    }
    if (d.getRationaleReleasePolicy() == null) throw QuestionBankCommandException.validation("draft.rationaleReleasePolicy is required");
    Difficulty difficulty;
    try {
      difficulty = d.getDifficulty() == null ? null : Difficulty.fromWire(d.getDifficulty());
    } catch (IllegalArgumentException e) {
      throw QuestionBankCommandException.validation("draft.difficulty is not a difficulty");
    }
    if (d.getConceptIds() == null) throw QuestionBankCommandException.validation("draft.conceptIds is required");
    List<UUID> concepts = new ArrayList<>();
    for (String id : d.getConceptIds()) concepts.add(LowerUuids.parse(id, "draft.conceptIds[]"));
    if (d.getExamMappings() == null) throw QuestionBankCommandException.validation("draft.examMappings is required");
    List<ExamMapping> mappings = new ArrayList<>();
    for (QuestionBankExamMapping m : d.getExamMappings()) {
      if (m == null) throw QuestionBankCommandException.validation("draft.examMappings[] must be objects");
      mappings.add(
          new ExamMapping(
              LowerUuids.parse(m.getExamVersionId(), "examMappings[].examVersionId"),
              LowerUuids.parse(m.getCurriculumSubjectId(), "examMappings[].curriculumSubjectId")));
    }
    return new QuestionDraft(
        d.getStem(),
        texts,
        (int) d.getCorrectOptionPosition(),
        rubric,
        d.getRationale(),
        RationaleReleasePolicy.fromWire(d.getRationaleReleasePolicy().wireValue()),
        difficulty,
        concepts,
        mappings);
  }

  /** Only converts an already-deserialized rubric value into a JSON tree (no I/O, no polymorphism). */
  private static final ObjectMapper RUBRIC_MAPPER = new ObjectMapper();
}
