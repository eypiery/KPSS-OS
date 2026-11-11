/**
 * @fileoverview PostgreSQL implementation of Progress Domain Repositories.
 * Physical Isolation: Executes against dedicated Progress PostgreSQL instance only.
 */

import type postgres from "postgres";
import type {
  CreateStudySessionRequest,
  CreateStudySessionResponse,
  CreateWrongAnswerRequest,
  MasteryComponentsDto,
  ProgressAiContextDto,
  ProgressBackupDto,
  ProgressCronInsightInputsResponse,
  ProgressCronMasteryResponse,
  ProgressCronMasteryTopicResultDto,
  ProgressCronSrDebtResponse,
  ProgressImportRequest,
  ProgressImportResponse,
  SrItemDto,
  SrRefType,
  SrReviewResult,
  SrStep,
  StudySessionDto,
  StudySessionMutationImpact,
  StudySessionSummaryDto,
  SubmitSrReviewResponse,
  TopicProgressDto,
  UpdateStudySessionRequest,
  UpdateWrongAnswerRequest,
  UserProgressOverviewDto,
  WrongAnswerDto,
  CausalWriteRecorder,
} from "@kpss/contracts";
// W0-C3 hardening — an owner-scoped miss is a 404 (ServiceError), not a bare
// Error; HttpServer.sendError maps a non-ServiceError to a generic 500.
import {
  createBadRequestError,
  createNotFoundError,
  isReviewItemSnapshotLimit,
  isStudySessionSnapshotItem,
  isStudySessionSnapshotLimit,
  REVIEW_ITEM_SNAPSHOT_MAX_LIMIT,
  STUDY_SESSION_SNAPSHOT_MAX_LIMIT,
  type GetStudySessionSnapshotRequest,
  type GetStudySessionSnapshotResponse,
  type ReviewItemLiveState,
  type ReviewItemSnapshotRequest,
  type ReviewItemSnapshotResponse,
} from "@kpss/contracts";
import type {
  IProgressBackupRepository,
  IProgressRepository,
  IReviewItemSourceRepository,
  ISpacedRepetitionRepository,
  IStudySessionRepository,
  IStudySessionSourceRepository,
  IWrongAnswerRepository,
  ProgressRepositories,
  ReviewItemMutationOptions,
  StudySessionMutationOptions,
} from "../domain/types.js";
import { addDaysToDate, srStepToLevelScore, transitionSrItem } from "../domain/sr-ladder.js";
import { calculateMasteryScore } from "../domain/mastery-calculator.js";
import { getIstanbulDate } from "../domain/istanbul-clock.js";
import { randomUUID } from "node:crypto";
import {
  materializeStudySessionCompletedV2,
  STUDY_SESSION_AGGREGATE_TYPE,
} from "../events/materialize-study-session-completed.js";
import { createRootStudySessionEventContext } from "../events/event-write-context.js";
import type { CreateStudySessionOptions } from "../domain/types.js";
import { REVIEW_ITEMS_CAUSAL_STREAM, STUDY_SESSIONS_CAUSAL_STREAM } from "../domain/types.js";
// W4-A — the Progress study-session projection source contract.
import {
  allocateStudySessionStreamSequences,
  lockStudySessionStream,
  readStudySessionStreamSequence,
} from "../events/study-session-stream.js";
import { insertProgressOutboxEvent } from "../events/progress-outbox-writer.js";
import { createProgressLearnerStateEvidenceSource } from "./learner-state-evidence.js";
import { materializeStudySessionChangedV1 } from "../events/materialize-study-session-changed.js";
import { computeStudySessionNetDifference, studySessionStateFromRow } from "../events/study-session-state.js";
import {
  StudySessionSnapshotStaleError,
  decodeStudySessionSnapshotCursor,
  encodeStudySessionSnapshotCursor,
} from "../domain/study-session-snapshot.js";
import {
  createStudySessionOwnershipConflictError,
  validateImportedStudySessions,
} from "../domain/study-session-import.js";
import type { StudySessionEventContext } from "../events/event-write-context.js";
// W4-N — the Progress review-item projection source contract (`review.item.changed` v1).
import {
  assertReviewItemOwnersLocked,
  lockReviewItemStream,
  lockReviewItemStreams,
  readReviewItemStreamSequence,
  withReviewItemOwnerRetry,
} from "../events/review-item-stream.js";
import { emitForeignReviewItemTombstones, emitReviewItemChanges } from "../events/review-item-change-emitter.js";
import { computeReviewItemNetDifference, reviewItemStateFromRow } from "../events/review-item-state.js";
import {
  ReviewItemSnapshotStaleError,
  decodeReviewItemSnapshotCursor,
  encodeReviewItemSnapshotCursor,
} from "../domain/review-item-snapshot.js";
import {
  createReviewItemOwnershipConflictError,
  createWrongAnswerOwnershipConflictError,
} from "../domain/review-item-import.js";


function parseMasteryComponents(val: unknown): MasteryComponentsDto | null {
  if (!val) return null;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as MasteryComponentsDto;
    } catch {
      return null;
    }
  }
  if (typeof val === "object") {
    return val as MasteryComponentsDto;
  }
  return null;
}

// Helper for mapping topic progress row
function mapTopicProgressRow(row: Record<string, unknown>): TopicProgressDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    topicId: String(row.topic_id),
    isCompleted: Boolean(row.is_completed),
    masteryScore: Number(row.mastery_score ?? 0),
    masteryComponents: parseMasteryComponents(row.mastery_components),
    masteryCalculatedAt:
      row.mastery_calculated_at instanceof Date
        ? row.mastery_calculated_at.toISOString()
        : row.mastery_calculated_at
          ? String(row.mastery_calculated_at)
          : null,
    masteryInputVersion: Number(row.mastery_input_version ?? 0),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at ? String(row.updated_at) : undefined,
  };
}

// Helper for mapping wrong answer row
function mapWrongAnswerRow(row: Record<string, unknown>): WrongAnswerDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    subjectId: String(row.subject_id),
    topicId: String(row.topic_id),
    photoPath: row.photo_path ? String(row.photo_path) : null,
    source: row.source ? String(row.source) : null,
    difficulty: (row.difficulty as WrongAnswerDto["difficulty"]) ?? "orta",
    mistakeReason: String(row.mistake_reason),
    correctReasoning: String(row.correct_reasoning),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    status: (row.status as WrongAnswerDto["status"]) ?? "acik",
    consecutiveCorrect: Number(row.consecutive_correct ?? 0),
    examId: row.exam_id ? String(row.exam_id) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

// Helper for mapping SR item row
function mapSrItemRow(row: Record<string, unknown>): SrItemDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    refType: (row.ref_type as SrRefType) ?? "konu",
    topicId: row.topic_id ? String(row.topic_id) : null,
    wrongAnswerId: row.wrong_answer_id ? String(row.wrong_answer_id) : null,
    currentStep: Number(row.current_step) as SrStep,
    nextReviewDate:
      row.next_review_date instanceof Date
        ? row.next_review_date.toISOString().slice(0, 10)
        : String(row.next_review_date).slice(0, 10),
    status: (row.status as SrItemDto["status"]) ?? "aktif",
    lapseCount: Number(row.lapse_count ?? 0),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

// Helper for mapping study session row
function mapStudySessionRow(row: Record<string, unknown>): StudySessionDto {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10),
    subjectId: String(row.subject_id),
    topicId: String(row.topic_id),
    taskId: row.task_id ? String(row.task_id) : null,
    questionCount: Number(row.question_count ?? 0),
    correct: Number(row.correct ?? 0),
    wrong: Number(row.wrong ?? 0),
    blank: Number(row.blank ?? 0),
    durationMin: row.duration_min !== null && row.duration_min !== undefined ? Number(row.duration_min) : null,
    source: row.source ? String(row.source) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export class PostgresProgressRepository
  implements
    IProgressRepository,
    IWrongAnswerRepository,
    ISpacedRepetitionRepository,
    IStudySessionRepository,
    IStudySessionSourceRepository,
    IReviewItemSourceRepository,
    IProgressBackupRepository
{

  constructor(private readonly sql: postgres.Sql) {}

  // ==========================================
  // TOPIC PROGRESS
  // ==========================================

  async getTopicProgress(userId: string, topicId: string): Promise<TopicProgressDto | null> {
    const rows = await this.sql`
      SELECT * FROM user_topic_progress
      WHERE user_id = ${userId}::uuid AND topic_id = ${topicId}
    `;
    if (rows.length === 0) return null;
    return mapTopicProgressRow(rows[0]);
  }

  async listUserTopicProgress(userId: string): Promise<TopicProgressDto[]> {
    const rows = await this.sql`
      SELECT * FROM user_topic_progress
      WHERE user_id = ${userId}::uuid
      ORDER BY updated_at DESC
    `;
    return rows.map(mapTopicProgressRow);
  }

  async setTopicCompleted(
    userId: string,
    topicId: string,
    options?: ReviewItemMutationOptions,
  ): Promise<{ isCompleted: boolean; srItemCreated?: boolean }> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-N — the topic flag, the (conditional) SR item and its `review.item.changed` event commit in ONE transaction.
    return this.sql.begin(async (tx) => {
      // W4-N LOCK ORDER: the learner's review-item stream row FIRST (it also serializes the existence check below).
      await lockReviewItemStream(tx, userId);

      const rows = await tx`
        INSERT INTO user_topic_progress (
          user_id, topic_id, is_completed, mastery_input_version, updated_at
        ) VALUES (
          ${userId}::uuid, ${topicId}, TRUE, 1, NOW()
        )
        ON CONFLICT (user_id, topic_id)
        DO UPDATE SET
          is_completed = TRUE,
          mastery_input_version = user_topic_progress.mastery_input_version + 1,
          updated_at = NOW()
        RETURNING *
      `;

      // Check if active SR item exists for this topic
      const existingSr = await tx`
        SELECT id FROM sr_items
        WHERE user_id = ${userId}::uuid
          AND ref_type = 'konu'
          AND topic_id = ${topicId}
          AND status = 'aktif'
      `;

      let srItemCreated = false;
      if (existingSr.length === 0) {
        const today = new Date().toISOString().slice(0, 10);
        await this.createSrItemInTransaction(
          tx,
          userId,
          { refType: "konu", topicId, nextReviewDate: addDaysToDate(today, 1) },
          eventContext,
          occurredAt,
          // W4-R — the created item's `review.item.changed` is the caller's causal position (an already active item:
          // nothing emitted, nothing reported).
          options?.causal,
        );
        srItemCreated = true;
      }

      return { isCompleted: rows.length > 0, srItemCreated };
    });
  }

  async updateMastery(userId: string, topicId: string, score: number, components?: MasteryComponentsDto): Promise<void> {
    const boundedScore = Math.min(100, Math.max(0, score));
    const compJson = components ? JSON.stringify(components) : null;

    await this.sql`
      INSERT INTO user_topic_progress (
        user_id, topic_id, is_completed, mastery_score, mastery_components, mastery_calculated_at, mastery_input_version, updated_at
      ) VALUES (
        ${userId}::uuid, ${topicId}, FALSE, ${boundedScore}, ${compJson}::jsonb, NOW(), 1, NOW()
      )
      ON CONFLICT (user_id, topic_id)
      DO UPDATE SET
        mastery_score = ${boundedScore},
        mastery_components = ${compJson}::jsonb,
        mastery_calculated_at = NOW(),
        mastery_input_version = user_topic_progress.mastery_input_version + 1,
        updated_at = NOW()
    `;
  }

  async getUserOverview(userId: string): Promise<UserProgressOverviewDto> {
    const [progressRows, srCountRow, waCountRow] = await Promise.all([
      this.sql`SELECT * FROM user_topic_progress WHERE user_id = ${userId}::uuid`,
      this.sql`SELECT count(*)::int as count FROM sr_items WHERE user_id = ${userId}::uuid AND status = 'aktif'`,
      this.sql`SELECT count(*)::int as count FROM wrong_answers WHERE user_id = ${userId}::uuid AND status = 'acik'`,
    ]);

    const topicsProgress = progressRows.map(mapTopicProgressRow);
    const completedTopicsCount = topicsProgress.filter((t) => t.isCompleted).length;
    const avgMastery =
      topicsProgress.length > 0
        ? Math.round(topicsProgress.reduce((sum, t) => sum + t.masteryScore, 0) / topicsProgress.length)
        : 0;

    return {
      userId,
      subjects: [],
      totalCompletedTopics: completedTopicsCount,
      overallMasteryScore: avgMastery,
      totalActiveSrItems: Number(srCountRow[0]?.count ?? 0),
      totalOpenWrongAnswers: Number(waCountRow[0]?.count ?? 0),
    };
  }

  // ==========================================
  // WRONG ANSWERS
  // ==========================================

  async listWrongAnswers(
    userId: string,
    options?: { status?: string; subjectId?: string; limit?: number; ids?: string[] },
  ): Promise<WrongAnswerDto[]> {
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;

    let rows: postgres.RowList<postgres.Row[]>;
    if (options?.ids) {
      if (options.ids.length === 0) return [];
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND id = ANY(${options.ids}::uuid[])
        ORDER BY created_at DESC
      `;
    } else if (options?.status && options?.subjectId) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = ${options.status} AND subject_id = ${options.subjectId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.status) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = ${options.status}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.subjectId) {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND subject_id = ${options.subjectId}
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    } else {
      rows = await this.sql`
        SELECT * FROM wrong_answers
        WHERE user_id = ${userId}::uuid
        ORDER BY created_at DESC
        LIMIT ${limit}
      `;
    }

    return rows.map(mapWrongAnswerRow);
  }

  async getWrongAnswer(userId: string, id: string): Promise<WrongAnswerDto | null> {
    const rows = await this.sql`
      SELECT * FROM wrong_answers
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapWrongAnswerRow(rows[0]);
  }

  async createWrongAnswer(
    userId: string,
    input: CreateWrongAnswerRequest,
    options?: ReviewItemMutationOptions,
  ): Promise<{ id: string }> {
    const tagsArray = input.tags ?? [];
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-N — the wrong answer, its SR item and the item's `review.item.changed` event commit in ONE transaction.
    return this.sql.begin(async (tx) => {
      // W4-N LOCK ORDER: the learner's review-item stream row FIRST.
      await lockReviewItemStream(tx, userId);

      const rows = await tx`
        INSERT INTO wrong_answers (
          user_id, subject_id, topic_id, photo_path, source, difficulty,
          mistake_reason, correct_reasoning, tags, status, consecutive_correct
        ) VALUES (
          ${userId}::uuid, ${input.subjectId}, ${input.topicId},
          ${input.photoPath ?? null}, ${input.source ?? null},
          ${input.difficulty ?? "orta"}, ${input.mistakeReason},
          ${input.correctReasoning}, ${tagsArray}, 'acik', 0
        )
        RETURNING id, created_at
      `;

      const id = String(rows[0].id);

      // Auto-create active SR item for wrong answer
      const today = new Date().toISOString().slice(0, 10);
      await this.createSrItemInTransaction(
        tx,
        userId,
        { refType: "yanlis", wrongAnswerId: id, nextReviewDate: addDaysToDate(today, 1) },
        eventContext,
        occurredAt,
        // W4-R — the created item's `review.item.changed` is the caller's causal position.
        options?.causal,
      );

      return { id };
    });
  }

  async setPhotoPath(userId: string, id: string, photoPath: string | null): Promise<boolean> {
    const rows = await this.sql`
      UPDATE wrong_answers SET photo_path = ${photoPath}, updated_at = NOW()
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;
    return rows.length > 0;
  }

  async updateWrongAnswer(userId: string, input: UpdateWrongAnswerRequest): Promise<void> {
    const tagsArray = input.tags ?? [];

    const rows = await this.sql`
      UPDATE wrong_answers SET
        subject_id = ${input.subjectId},
        topic_id = ${input.topicId},
        source = ${input.source ?? null},
        difficulty = ${input.difficulty ?? "orta"},
        mistake_reason = ${input.mistakeReason},
        correct_reasoning = ${input.correctReasoning},
        tags = ${tagsArray},
        updated_at = NOW()
      WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
      RETURNING id
    `;

    if (rows.length === 0) {
      throw createNotFoundError("Kayıt bulunamadı.");
    }
  }

  async deleteWrongAnswer(userId: string, id: string, options?: ReviewItemMutationOptions): Promise<void> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-N — the wrong answer, every SR item linked to it (exactly the rows its ON DELETE CASCADE would remove) and
    // one tombstone per removed item commit in ONE transaction. A missing / foreign wrong answer throws NOT_FOUND
    // inside the transaction: nothing is removed and no sequence is consumed.
    await withReviewItemOwnerRetry((knownOwners) => this.sql.begin(async (tx) => {
      // W4-N LOCK ORDER (§6 D2): learn the owners of the items linked to the wrong answer (a plain read, no lock), then
      // lock EVERY involved learner's review-item stream row — the caller's and any foreign owner's — in ascending
      // order, BEFORE any wrong_answers / sr_items row lock (the order recordReview, every other writer and any
      // concurrent multi-stream writer share, so no lock cycle can form).
      const linkedOwners = await tx<{ user_id: string }[]>`
        SELECT DISTINCT s.user_id FROM sr_items s
        JOIN wrong_answers w ON w.id = s.wrong_answer_id
        WHERE w.id = ${id}::uuid AND w.user_id = ${userId}::uuid
      `;
      const lockedStreams = await lockReviewItemStreams(tx, [
        userId,
        ...knownOwners,
        ...linkedOwners.map((r) => String(r.user_id)),
      ]);

      // Locking the wrong answer blocks any concurrent new link to it (an FK check takes KEY SHARE on it), so the
      // removal below is the complete set the cascade would remove.
      const owned = await tx`
        SELECT id FROM wrong_answers
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      if (owned.length === 0) {
        throw createNotFoundError("Kayıt bulunamadı.");
      }

      // Under the wrong-answer lock the owner set is final: an owner whose stream was not locked up front (a link that
      // appeared after the read above) aborts this attempt before any row is touched, and it is retried (§6 D2).
      const ownersNow = await tx<{ user_id: string }[]>`
        SELECT DISTINCT user_id FROM sr_items WHERE wrong_answer_id = ${id}::uuid
      `;
      assertReviewItemOwnersLocked(lockedStreams, ownersNow.map((r) => String(r.user_id)));

      // The tombstone set comes from the statement that removed the rows (lessons h / i). It includes items of
      // ANOTHER learner linked to this wrong answer (legacy / out-of-band cross-learner links — no runtime path
      // creates one, §6 D1) — the cascade would remove those too.
      const removed = await tx<{ id: string; user_id: string }[]>`
        DELETE FROM sr_items
        WHERE wrong_answer_id = ${id}::uuid
        RETURNING id, user_id
      `;
      assertReviewItemOwnersLocked(lockedStreams, removed.map((r) => String(r.user_id)));

      await tx`
        DELETE FROM wrong_answers
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      `;

      const caller = userId.toLowerCase();
      const events = await emitReviewItemChanges(tx, {
        userId,
        deletedIds: removed.filter((r) => String(r.user_id).toLowerCase() === caller).map((r) => String(r.id)),
        context: eventContext,
        occurredAt,
      });
      await emitForeignReviewItemTombstones(tx, userId, removed, eventContext, occurredAt);
      // W4-R — only the CALLER's own tombstones are its causal position (a foreign owner's stream is not this
      // session's); a wrong answer without linked items emits nothing and reports nothing. Recorded after every
      // emission step of the attempt, so a retried attempt records the committed attempt's position.
      options?.causal?.recordEvents(REVIEW_ITEMS_CAUSAL_STREAM, events);
    }));
  }

  // ==========================================
  // SPACED REPETITION
  // ==========================================

  async listDueReviews(userId: string, today = new Date().toISOString().slice(0, 10)): Promise<SrItemDto[]> {
    const rows = await this.sql`
      SELECT * FROM sr_items
      WHERE user_id = ${userId}::uuid
        AND status = 'aktif'
        AND next_review_date <= ${today}::date
      ORDER BY next_review_date ASC
    `;
    return rows.map(mapSrItemRow);
  }

  async listActiveTopicIds(userId: string): Promise<string[]> {
    const rows = await this.sql<{ topic_id: string }[]>`
      SELECT DISTINCT topic_id FROM sr_items
      WHERE user_id = ${userId}::uuid AND ref_type = 'konu' AND status = 'aktif' AND topic_id IS NOT NULL
    `;
    return rows.map((r) => String(r.topic_id));
  }

  async getSrItem(userId: string, id: string): Promise<SrItemDto | null> {
    const rows = await this.sql`
      SELECT * FROM sr_items
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    `;
    if (rows.length === 0) return null;
    return mapSrItemRow(rows[0]);
  }

  async createSrItem(
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
    options?: ReviewItemMutationOptions,
  ): Promise<SrItemDto> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();
    return this.sql.begin(async (tx) => {
      // W4-N LOCK ORDER: the learner's review-item stream row FIRST.
      await lockReviewItemStream(tx, userId);
      return this.createSrItemInTransaction(tx, userId, input, eventContext, occurredAt);
    });
  }

  /**
   * W4-N — insert one SR item and emit its `review.item.changed` event inside the CALLER's transaction (createSrItem,
   * setTopicCompleted, createWrongAnswer). The caller has already locked the learner's review-item stream row.
   * W4-R: `causal` (setTopicCompleted, createWrongAnswer) receives the emitted event's position — always the caller's
   * own stream, since the item is inserted for `userId`.
   */
  private async createSrItemInTransaction(
    tx: postgres.TransactionSql,
    userId: string,
    input: { refType: SrRefType; topicId?: string; wrongAnswerId?: string; nextReviewDate: string },
    eventContext: StudySessionEventContext,
    occurredAt: string,
    causal?: CausalWriteRecorder,
  ): Promise<SrItemDto> {
    const waId = input.wrongAnswerId ? input.wrongAnswerId : null;

    const rows = await tx`
      INSERT INTO sr_items (
        user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count
      ) VALUES (
        ${userId}::uuid, ${input.refType}, ${input.topicId ?? null},
        ${waId},
        1, ${input.nextReviewDate}::date, 'aktif', 0
      )
      RETURNING *
    `;

    const events = await emitReviewItemChanges(tx, {
      userId,
      upsertedIds: [String(rows[0].id)],
      context: eventContext,
      occurredAt,
    });
    causal?.recordEvents(REVIEW_ITEMS_CAUSAL_STREAM, events);

    return mapSrItemRow(rows[0]);
  }

  async recordReview(
    userId: string,
    srItemId: string,
    result: SrReviewResult,
    today = new Date().toISOString().slice(0, 10),
    options?: ReviewItemMutationOptions,
  ): Promise<SubmitSrReviewResponse> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-N — the review history row, the SR item transition, the wrong-answer counter and the item's
    // `review.item.changed` event commit in ONE transaction; the item is read under its row lock.
    return this.sql.begin(async (tx) => {
      // W4-N LOCK ORDER: the learner's review-item stream row FIRST, then the item row.
      await lockReviewItemStream(tx, userId);

      const [itemRow] = await tx`
        SELECT * FROM sr_items
        WHERE id = ${srItemId}::uuid AND user_id = ${userId}::uuid AND status = 'aktif'
        FOR UPDATE
      `;

      if (!itemRow) {
        throw new Error("Aktif tekrar maddesi bulunamadı.");
      }

      // Only the fields the transition needs are read (not the DTO mapper: a legacy `next_review_date` such as
      // `infinity` / BC has no ISO form and must not block a review — W4-N lesson a).
      const item = {
        currentStep: Number(itemRow.current_step) as SrStep,
        refType: String(itemRow.ref_type),
        wrongAnswerId: itemRow.wrong_answer_id ? String(itemRow.wrong_answer_id) : null,
      };
      const transition = transitionSrItem({
        currentStep: item.currentStep,
        today,
        result,
      });

      // 1. Insert review history
      await tx`
        INSERT INTO sr_reviews (
          user_id, sr_item_id, result, step_before, step_after, reviewed_at
        ) VALUES (
          ${userId}::uuid, ${srItemId}::uuid, ${result}, ${item.currentStep}, ${transition.stepAfter}, NOW()
        )
      `;

      // 2. Update SR item
      await tx`
        UPDATE sr_items SET
          current_step = ${transition.stepAfter},
          next_review_date = ${transition.nextReviewDate}::date,
          status = ${transition.statusAfter},
          lapse_count = sr_items.lapse_count + ${transition.lapseCountDelta},
          updated_at = NOW()
        WHERE id = ${srItemId}::uuid
      `;

      // 3. If wrong answer, update consecutive correct count
      if (item.refType === "yanlis" && item.wrongAnswerId) {
        if (result === "hatirladim") {
          await tx`
            UPDATE wrong_answers SET
              consecutive_correct = wrong_answers.consecutive_correct + 1,
              status = CASE WHEN wrong_answers.consecutive_correct + 1 >= 2 THEN 'cozuldu' ELSE wrong_answers.status END,
              updated_at = NOW()
            WHERE id = ${item.wrongAnswerId}::uuid
          `;
        } else if (result === "unuttum") {
          await tx`
            UPDATE wrong_answers SET
              consecutive_correct = 0,
              status = 'acik',
              updated_at = NOW()
            WHERE id = ${item.wrongAnswerId}::uuid
          `;
        }
      }

      // 4. W4-N — the item's state after the transition.
      const events = await emitReviewItemChanges(tx, {
        userId,
        upsertedIds: [String(itemRow.id)],
        context: eventContext,
        occurredAt,
      });
      options?.causal?.recordEvents(REVIEW_ITEMS_CAUSAL_STREAM, events);

      const response: SubmitSrReviewResponse = {
        srItemId,
        stepBefore: item.currentStep,
        stepAfter: transition.stepAfter,
        statusAfter: transition.statusAfter,
        nextReviewDate: transition.nextReviewDate,
      };
      return response;
    });
  }

  // ==========================================
  // STUDY SESSIONS
  // ==========================================

  async listStudySessions(
    userId: string,
    options?: { limit?: number; date?: string; taskId?: string },
  ): Promise<StudySessionDto[]> {
    const limit = options?.limit && options.limit > 0 ? options.limit : 100;

    let rows: postgres.RowList<postgres.Row[]>;
    if (options?.date && options?.taskId) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND date = ${options.date}::date AND task_id = ${options.taskId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.date) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND date = ${options.date}::date
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else if (options?.taskId) {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid AND task_id = ${options.taskId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    } else {
      rows = await this.sql`
        SELECT * FROM study_sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY date DESC, created_at DESC
        LIMIT ${limit}
      `;
    }

    return rows.map(mapStudySessionRow);
  }

  async getTaskQuestionCount(userId: string, taskId: string): Promise<number> {
    const rows = await this.sql<{ sum: string }[]>`
      SELECT COALESCE(SUM(question_count), 0)::text as sum
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND task_id = ${taskId}::uuid
    `;
    return Number(rows[0]?.sum ?? 0);
  }

  async getBatchTaskQuestionCounts(userId: string, taskIds: string[]): Promise<Map<string, number>> {
    if (taskIds.length === 0) return new Map();
    const rows = await this.sql<{ taskId: string; sum: string }[]>`
      SELECT task_id as "taskId", COALESCE(SUM(question_count), 0)::text as sum
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND task_id = ANY(${taskIds}::uuid[])
      GROUP BY task_id
    `;
    const result = new Map<string, number>();
    for (const r of rows) {
      if (r.taskId) result.set(r.taskId, Number(r.sum));
    }
    return result;
  }

  async getDailyActivity(
    userId: string,
    throughDate: string,
  ): Promise<{ date: string; totalQuestions: number }[]> {
    const rows = await this.sql<{ date: string; total: string }[]>`
      SELECT date::text as date, COALESCE(SUM(question_count), 0)::text as total
      FROM study_sessions
      WHERE user_id = ${userId}::uuid AND date <= ${throughDate}::date
      GROUP BY date
      ORDER BY date ASC
    `;
    return rows.map((r) => ({ date: r.date, totalQuestions: Number(r.total) }));
  }

  async getDaySessionTotals(userId: string, date: string) {
    const [totals] = await this.sql<
      { q: string; c: string; w: string; b: string; m: string }[]
    >`
      SELECT
        coalesce(sum(question_count), 0)::text as q,
        coalesce(sum(correct), 0)::text as c,
        coalesce(sum(wrong), 0)::text as w,
        coalesce(sum(blank), 0)::text as b,
        coalesce(sum(duration_min), 0)::text as m
      FROM study_sessions WHERE user_id = ${userId}::uuid AND date = ${date}::date
    `;
    const bySubject = await this.sql<
      { subject_id: string; q: string; c: string; w: string; b: string }[]
    >`
      SELECT subject_id,
        coalesce(sum(question_count), 0)::text as q,
        coalesce(sum(correct), 0)::text as c,
        coalesce(sum(wrong), 0)::text as w,
        coalesce(sum(blank), 0)::text as b
      FROM study_sessions WHERE user_id = ${userId}::uuid AND date = ${date}::date
      GROUP BY subject_id
    `;
    const perSubject: Record<
      string,
      { questionCount: number; correct: number; wrong: number; blank: number }
    > = {};
    for (const r of bySubject) {
      perSubject[r.subject_id] = {
        questionCount: Number(r.q),
        correct: Number(r.c),
        wrong: Number(r.w),
        blank: Number(r.b),
      };
    }
    return {
      totalQuestions: Number(totals?.q ?? 0),
      totalCorrect: Number(totals?.c ?? 0),
      totalWrong: Number(totals?.w ?? 0),
      totalBlank: Number(totals?.b ?? 0),
      studyMinutes: Number(totals?.m ?? 0),
      perSubject,
    };
  }

  async createStudySession(
    userId: string,
    input: CreateStudySessionRequest,
    options?: CreateStudySessionOptions,
  ): Promise<CreateStudySessionResponse> {
    const now = options?.now;
    const sessionDate = input.date ?? getIstanbulDate(now);
    const taskId = input.taskId ? input.taskId : null;
    // §M9.3 — the business occurrence timestamp, captured ONCE before the outbox
    // insert; the relay never rewrites it with publish time.
    const occurredAt = (now ?? new Date()).toISOString();
    // §M9.3 (audit gap R3) — an HTTP request supplies its ingress lineage; a
    // direct / system / scheduled create is a genuine NEW root operation with a
    // freshly minted LineageId. The correlation id is NEVER the aggregate id.
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // §M9.3 + W4-A — the authoritative `study_sessions` mutation, the learner
    // stream-sequence allocation, the `study.session.completed` v2 occurrence event
    // AND the `study.session.changed` v1 state event commit in ONE local
    // transaction. If any step throws (incl. event materialization) everything
    // rolls back: the session, the sequence increment and both outbox rows.
    const row = await this.sql.begin(async (tx) => {
      // W4-A LOCK ORDER: the learner's stream row FIRST, then `study_sessions` rows.
      const sequence = await allocateStudySessionStreamSequences(tx, userId, 1);

      const inserted = await tx`
        INSERT INTO study_sessions (
          user_id, date, subject_id, topic_id, task_id,
          question_count, correct, wrong, blank, duration_min, source
        ) VALUES (
          ${userId}::uuid, ${sessionDate}::date, ${input.subjectId}, ${input.topicId},
          ${taskId},
          ${input.questionCount}, ${input.correct}, ${input.wrong}, ${input.blank},
          ${input.durationMin ?? null}, ${input.source ?? null}
        )
        RETURNING *, date::text AS date_text
      `;
      const sessionRow = inserted[0];

      const event = materializeStudySessionCompletedV2(
        {
          studySessionId: String(sessionRow.id),
          userId: String(sessionRow.user_id),
          subjectId: String(sessionRow.subject_id),
          topicId: String(sessionRow.topic_id),
          eventId: randomUUID(),
          occurredAt,
        },
        eventContext,
      );

      await tx`
        INSERT INTO domain_outbox (
          event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope
        ) VALUES (
          ${event.eventId}::uuid, ${event.type}, ${event.version},
          ${STUDY_SESSION_AGGREGATE_TYPE}, ${event.aggregateId}, ${JSON.stringify(event)}::jsonb
        )
      `;

      // W4-A — the projection-source state event, ordered by the learner stream.
      const changed = materializeStudySessionChangedV1(
        {
          userId: String(sessionRow.user_id),
          state: studySessionStateFromRow({ ...sessionRow, date: sessionRow.date_text }),
          deleted: false,
          streamSequence: sequence.last,
          eventId: randomUUID(),
          occurredAt,
        },
        eventContext,
      );
      await insertProgressOutboxEvent(tx, changed);
      options?.causal?.recordEvents(STUDY_SESSIONS_CAUSAL_STREAM, [changed]);

      return sessionRow;
    });

    const summary: StudySessionSummaryDto = {
      id: String(row.id),
      subjectId: String(row.subject_id),
      topicId: String(row.topic_id),
      taskId: row.task_id ? String(row.task_id) : null,
      questionCount: Number(row.question_count),
      correct: Number(row.correct),
      wrong: Number(row.wrong),
      blank: Number(row.blank),
    };

    const impact: StudySessionMutationImpact = {
      affectedTaskIds: taskId ? [taskId] : [],
      affectedDates: [sessionDate],
    };

    return { summary, impact };
  }

  async updateStudySession(
    userId: string,
    input: UpdateStudySessionRequest,
    options?: StudySessionMutationOptions,
  ): Promise<StudySessionMutationImpact> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();
    const taskId = input.taskId ? input.taskId : null;

    // W4-A — one authoritative transaction: stream sequence + row update +
    // `study.session.changed` v1. A missing target throws INSIDE the transaction, so
    // the sequence increment rolls back and no event persists.
    return this.sql.begin(async (tx) => {
      // W4-A LOCK ORDER: the learner's stream row FIRST, then the session row.
      const sequence = await allocateStudySessionStreamSequences(tx, userId, 1);

      const [existing] = await tx<{ date: string; task_id: string | null }[]>`
        SELECT date::text as date, task_id
        FROM study_sessions
        WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;

      if (!existing) {
        throw createNotFoundError("Kayıt bulunamadı.");
      }

      const rows = await tx`
        UPDATE study_sessions SET
          subject_id = ${input.subjectId},
          topic_id = ${input.topicId},
          task_id = ${taskId},
          question_count = ${input.questionCount},
          correct = ${input.correct},
          wrong = ${input.wrong},
          blank = ${input.blank},
          duration_min = ${input.durationMin ?? null},
          source = ${input.source ?? null}
        WHERE id = ${input.id}::uuid AND user_id = ${userId}::uuid
        RETURNING id, date::text AS date, subject_id, topic_id, task_id,
                  question_count, correct, wrong, blank, duration_min
      `;

      const updated = rows[0];

      const changed = materializeStudySessionChangedV1(
        {
          userId,
          state: studySessionStateFromRow(updated),
          deleted: false,
          streamSequence: sequence.last,
          eventId: randomUUID(),
          occurredAt,
        },
        eventContext,
      );
      await insertProgressOutboxEvent(tx, changed);
      options?.causal?.recordEvents(STUDY_SESSIONS_CAUSAL_STREAM, [changed]);

      const updatedTaskId = updated.task_id ? String(updated.task_id) : null;
      const updatedDate = String(updated.date);
      const affectedTaskIds = Array.from(
        new Set([existing.task_id, updatedTaskId].filter(Boolean) as string[]),
      );
      const affectedDates = Array.from(
        new Set([existing.date, updatedDate].filter(Boolean) as string[]),
      );

      return { affectedTaskIds, affectedDates };
    });
  }

  async deleteStudySession(
    userId: string,
    id: string,
    options?: StudySessionMutationOptions,
  ): Promise<StudySessionMutationImpact> {
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-A — one authoritative transaction: stream sequence + row delete +
    // `study.session.changed` v1 (`deleted: true`, carrying the session's LAST
    // state). A missing target throws inside the transaction: no committed sequence.
    return this.sql.begin(async (tx) => {
      // W4-A LOCK ORDER: the learner's stream row FIRST, then the session row.
      const sequence = await allocateStudySessionStreamSequences(tx, userId, 1);

      const [existing] = await tx`
        SELECT id, date::text AS date, subject_id, topic_id, task_id,
               question_count, correct, wrong, blank, duration_min
        FROM study_sessions
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;

      if (!existing) {
        throw createNotFoundError("Kayıt bulunamadı.");
      }

      await tx`
        DELETE FROM study_sessions
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      `;

      const changed = materializeStudySessionChangedV1(
        {
          userId,
          state: studySessionStateFromRow(existing),
          deleted: true,
          streamSequence: sequence.last,
          eventId: randomUUID(),
          occurredAt,
        },
        eventContext,
      );
      await insertProgressOutboxEvent(tx, changed);
      options?.causal?.recordEvents(STUDY_SESSIONS_CAUSAL_STREAM, [changed]);

      const affectedTaskIds = existing.task_id ? [String(existing.task_id)] : [];
      const affectedDates = existing.date ? [String(existing.date)] : [];

      return { affectedTaskIds, affectedDates };
    });
  }

  // ============================================================================
  // W4-A — SOURCE SNAPSHOT (`progress.getStudySessionSnapshot` v1, §R10)
  // ============================================================================

  async getStudySessionSnapshot(request: GetStudySessionSnapshotRequest): Promise<GetStudySessionSnapshotResponse> {
    const userId = request.userId;
    if (request.limit !== undefined && !isStudySessionSnapshotLimit(request.limit)) {
      throw createBadRequestError("limit 1-200 arasında bir tam sayı olmalıdır.");
    }
    const limit = request.limit ?? STUDY_SESSION_SNAPSHOT_MAX_LIMIT;
    // Strictly parse AND user-bind the cursor before touching the database.
    const cursor = request.cursor === undefined ? null : decodeStudySessionSnapshotCursor(request.cursor, userId);

    // Each page is ONE REPEATABLE READ READ ONLY transaction: the watermark W and the
    // page rows are read from the SAME MVCC snapshot. The learner stream sequence
    // commits atomically with every study-session mutation, so every mutation visible
    // in this snapshot has sequence <= W and every later one has sequence > W.
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const w = await readStudySessionStreamSequence(tx, userId);
      if (cursor !== null && cursor.w !== w) {
        // The stream moved since the snapshot began: never stitch pages from different states.
        throw new StudySessionSnapshotStaleError();
      }

      const rows =
        cursor === null
          ? await tx`
              SELECT id, date::text AS date, subject_id, topic_id,
                     question_count, correct, wrong, blank, duration_min
              FROM study_sessions
              WHERE user_id = ${userId}::uuid
              ORDER BY id ASC
              LIMIT ${limit + 1}
            `
          : await tx`
              SELECT id, date::text AS date, subject_id, topic_id,
                     question_count, correct, wrong, blank, duration_min
              FROM study_sessions
              WHERE user_id = ${userId}::uuid AND id > ${cursor.after}::uuid
              ORDER BY id ASC
              LIMIT ${limit + 1}
            `;

      const items = rows.slice(0, limit).map((r) => studySessionStateFromRow(r));
      for (const item of items) {
        if (!isStudySessionSnapshotItem(item)) {
          // Fail closed — never emit a row the neutral contract cannot represent.
          throw new Error("getStudySessionSnapshot: a study_sessions row is not representable under snapshot contract v1");
        }
      }
      const nextCursor =
        rows.length > limit
          ? encodeStudySessionSnapshotCursor({ userId, after: items[items.length - 1].studySessionId, w })
          : null;

      return { userId, streamSequence: w, items, nextCursor };
    });
  }

  // ============================================================================
  // W4-N — REVIEW-ITEM SOURCE SNAPSHOT (`progress.getReviewItemSnapshot` v1)
  // ============================================================================

  async getReviewItemSnapshot(request: ReviewItemSnapshotRequest): Promise<ReviewItemSnapshotResponse> {
    const userId = request.userId;
    if (request.limit !== undefined && !isReviewItemSnapshotLimit(request.limit)) {
      throw createBadRequestError("limit 1-200 arasında bir tam sayı olmalıdır.");
    }
    const limit = request.limit ?? REVIEW_ITEM_SNAPSHOT_MAX_LIMIT;
    // Strictly parse AND user-bind the cursor before touching the database.
    const cursor = request.cursor === undefined ? null : decodeReviewItemSnapshotCursor(request.cursor, userId);

    // Each page is ONE REPEATABLE READ READ ONLY transaction: the watermark W (the REVIEW-ITEM stream) and the page
    // rows come from the SAME MVCC snapshot; every review-item write commits its sequence with its rows.
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const w = await readReviewItemStreamSequence(tx, userId);
      if (cursor !== null && cursor.w !== w) {
        // The stream moved since the snapshot began: never stitch pages from different states.
        throw new ReviewItemSnapshotStaleError();
      }

      // Live, REPRESENTABLE items only (the same rule as the shared row mapping: a ladder step and a date in
      // 0001..9999); keyset on (next_review_date, id) ascending.
      const rows =
        cursor === null
          ? await tx`
              SELECT id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
                     to_char(next_review_date, 'YYYY-MM-DD') AS next_review_date,
                     status, lapse_count
              FROM sr_items
              WHERE user_id = ${userId}::uuid
                AND current_step IN (1, 3, 7, 14, 30)
                AND next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
              ORDER BY next_review_date ASC, id ASC
              LIMIT ${limit + 1}
            `
          : await tx`
              SELECT id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
                     to_char(next_review_date, 'YYYY-MM-DD') AS next_review_date,
                     status, lapse_count
              FROM sr_items
              WHERE user_id = ${userId}::uuid
                AND current_step IN (1, 3, 7, 14, 30)
                AND next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                AND (next_review_date, id) > (${cursor.date}::text::date, ${cursor.after}::uuid)
              ORDER BY next_review_date ASC, id ASC
              LIMIT ${limit + 1}
            `;

      const reviewItems: ReviewItemLiveState[] = [];
      for (const row of rows.slice(0, limit)) {
        const state = reviewItemStateFromRow(row);
        if (state.deleted) {
          // Unreachable: the WHERE clause above is exactly the mapping's representability rule.
          throw new Error("getReviewItemSnapshot: the snapshot filter and the row mapping disagree");
        }
        reviewItems.push(state);
      }
      const last = reviewItems[reviewItems.length - 1];
      const nextCursor =
        rows.length > limit && last
          ? encodeReviewItemSnapshotCursor({ userId, date: last.nextReviewDate, after: last.reviewItemId, w })
          : null;

      return { userId, streamSequence: w, reviewItems, nextCursor };
    });
  }

  // ============================================================================
  // CRON / MASTERY REFRESH & SR DEBT

  // ============================================================================

  async runCronMastery(userId: string): Promise<ProgressCronMasteryResponse> {
    const dirtyTopicRows = await this.sql<{ topic_id: string }[]>`
      SELECT topic_id FROM user_topic_progress
      WHERE user_id = ${userId}::uuid AND mastery_calculated_at IS NULL
      UNION
      SELECT topic_id FROM study_sessions
      WHERE user_id = ${userId}::uuid AND topic_id IS NOT NULL AND topic_id != ''
      UNION
      SELECT topic_id FROM sr_items
      WHERE user_id = ${userId}::uuid AND ref_type = 'konu' AND topic_id IS NOT NULL AND topic_id != ''
    `;

    if (dirtyTopicRows.length === 0) {
      return { evaluatedTopicIds: [], results: [] };
    }

    const topicIds = Array.from(new Set(dirtyTopicRows.map((r) => r.topic_id)));
    const results: ProgressCronMasteryTopicResultDto[] = [];

    for (const topicId of topicIds) {
      const sessionRows = await this.sql<{ correct: number; wrong: number; question_count: number }[]>`
        SELECT correct, wrong, question_count
        FROM study_sessions
        WHERE user_id = ${userId}::uuid AND topic_id = ${topicId}
        ORDER BY date DESC, created_at DESC
        LIMIT 50
      `;

      let totalQuestions = 0;
      let totalCorrect = 0;
      for (const s of sessionRows) {
        totalQuestions += Number(s.question_count ?? 0);
        totalCorrect += Number(s.correct ?? 0);
      }
      const last50AccuracyPct = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

      const srRows = await this.sql<{ current_step: number; status: string }[]>`
        SELECT current_step, status
        FROM sr_items
        WHERE user_id = ${userId}::uuid AND ref_type = 'konu' AND topic_id = ${topicId}
        ORDER BY updated_at DESC
        LIMIT 1
      `;
      const srLevelScore = srRows[0]
        ? srStepToLevelScore(Number(srRows[0].current_step) as SrStep, srRows[0].status as SrItemDto["status"])
        : 0;


      const { score, components } = calculateMasteryScore({
        last50AccuracyPct,
        srLevelScore,
        examNormPerf: null,
      });

      await this.sql`
        INSERT INTO user_topic_progress (
          user_id, topic_id, is_completed, mastery_score, mastery_components, mastery_calculated_at, mastery_input_version
        ) VALUES (
          ${userId}::uuid, ${topicId}, false, ${score}, ${JSON.stringify(components)}::jsonb, NOW(), 1
        )
        ON CONFLICT (user_id, topic_id) DO UPDATE SET
          mastery_score = EXCLUDED.mastery_score,
          mastery_components = EXCLUDED.mastery_components,
          mastery_calculated_at = NOW(),
          mastery_input_version = user_topic_progress.mastery_input_version + 1
      `;

      results.push({ topicId, masteryScore: score, accumulatedQuestions: totalQuestions, last50AccuracyPct });
    }

    return { evaluatedTopicIds: topicIds, results };
  }

  /**
   * INSIGHT-RULE-RESTORE-A — read-only aggregates for the nightly cron's R5 / R7
   * insight rules. Mirrors the pre-cutover cron SQL exactly: behavioral grouping
   * over `wrong_answers` in the last 14 days, all-time subject question totals
   * over `study_sessions`.
   */
  async getCronInsightInputs(userId: string, today: string): Promise<ProgressCronInsightInputsResponse> {
    const [behavioralRows, totalRows] = await Promise.all([
      this.sql<{ subject_id: string; mistake_reason: string; c: number }[]>`
        SELECT subject_id, mistake_reason, count(*)::int as c
        FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND created_at >= (${today}::date - 14)::timestamptz
        GROUP BY subject_id, mistake_reason
      `,
      this.sql<{ subject_id: string; total: number }[]>`
        SELECT subject_id, coalesce(sum(question_count), 0)::int as total
        FROM study_sessions
        WHERE user_id = ${userId}::uuid AND subject_id IS NOT NULL
        GROUP BY subject_id
      `,
    ]);

    const bySubject = new Map<string, Record<string, number>>();
    for (const row of behavioralRows) {
      const counts = bySubject.get(row.subject_id) ?? {};
      counts[row.mistake_reason] = Number(row.c);
      bySubject.set(row.subject_id, counts);
    }

    return {
      behavioralBySubject: [...bySubject.entries()].map(([subjectId, reasonCounts]) => ({ subjectId, reasonCounts })),
      subjectQuestionTotals: totalRows.map((r) => ({ subjectId: r.subject_id, totalQuestions: Number(r.total) })),
    };
  }

  async getSrDebt(userId: string, today: string): Promise<ProgressCronSrDebtResponse> {
    const rows = await this.sql<{ overdue_count: number; due_today_count: number }[]>`
      SELECT
        count(*) FILTER (WHERE next_review_date < ${today}::date)::int as overdue_count,
        count(*) FILTER (WHERE next_review_date = ${today}::date)::int as due_today_count
      FROM sr_items
      WHERE user_id = ${userId}::uuid AND status = 'aktif'
    `;
    return {
      overdueSrCount: Number(rows[0]?.overdue_count ?? 0),
      dueTodaySrCount: Number(rows[0]?.due_today_count ?? 0),
    };
  }

  // ============================================================================
  // BACKUP EXPORT & IMPORT
  // ============================================================================

  async exportBackup(userId: string): Promise<ProgressBackupDto> {
    const [topicRows, waRows, srItemRows, srReviewRows, sessionRows] = await Promise.all([
      this.sql<Record<string, unknown>[]>`
        SELECT * FROM user_topic_progress WHERE user_id = ${userId}::uuid ORDER BY topic_id ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT * FROM wrong_answers WHERE user_id = ${userId}::uuid ORDER BY created_at ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT * FROM sr_items WHERE user_id = ${userId}::uuid ORDER BY created_at ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT * FROM sr_reviews WHERE user_id = ${userId}::uuid ORDER BY reviewed_at ASC
      `,
      this.sql<Record<string, unknown>[]>`
        SELECT * FROM study_sessions WHERE user_id = ${userId}::uuid ORDER BY date ASC, created_at ASC
      `,
    ]);

    return {
      userId,
      exportedAt: new Date().toISOString(),
      userTopicProgress: topicRows.map(mapTopicProgressRow),
      wrongAnswers: waRows.map(mapWrongAnswerRow),
      srItems: srItemRows.map(mapSrItemRow),
      srReviews: srReviewRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        srItemId: String(r.sr_item_id),
        reviewedAt: r.reviewed_at instanceof Date ? r.reviewed_at.toISOString() : String(r.reviewed_at),
        result: String(r.result),
        stepBefore: Number(r.step_before),
        stepAfter: Number(r.step_after),
      })),
      studySessions: sessionRows.map(mapStudySessionRow),
    };
  }

  async importBackup(
    userId: string,
    data: ProgressImportRequest,
    options?: StudySessionMutationOptions,
  ): Promise<ProgressImportResponse> {
    const counts = {
      userTopicProgress: 0,
      wrongAnswers: 0,
      srItems: 0,
      srReviews: 0,
      studySessions: 0,
    };

    // W4-A — validate the incoming study sessions against the contract field domain
    // BEFORE any database work (a state the source contract cannot represent is rejected
    // up front). ONE root operation: every `study.session.changed` event of this
    // import shares one correlationId.
    const { providedIds } = validateImportedStudySessions(data.studySessions);
    const occurredAt = new Date().toISOString();
    const eventContext = options?.eventContext ?? createRootStudySessionEventContext();

    // W4-N §6 D2 — one attempt is one whole transaction; an owner-set change under the wrong-answer lock rolls it back
    // and retries it with the larger owner set (the counts restart with it).
    await withReviewItemOwnerRetry((knownOwners) => this.sql.begin(async (tx) => {
      counts.userTopicProgress = 0;
      counts.wrongAnswers = 0;
      counts.srItems = 0;
      counts.srReviews = 0;
      counts.studySessions = 0;

      // W4-A LOCK ORDER: the learner's stream row FIRST (it serializes every runtime
      // study-session writer of this learner), then `study_sessions` rows in ascending id.
      await lockStudySessionStream(tx, userId);
      // W4-N LOCK ORDER: then the review-item stream rows of the learner AND of every OTHER learner whose items link
      // to this learner's wrong answers (learned by a plain read, no lock), all in ascending order (§6 D2), before any
      // sr_items / wrong_answers row. (Only the import takes both stream kinds, always study-session first, so the two
      // never form a cycle; every multi-stream review-item writer locks in the same ascending order.)
      const linkedForeignOwners = await tx<{ user_id: string }[]>`
        SELECT DISTINCT s.user_id FROM sr_items s
        JOIN wrong_answers w ON w.id = s.wrong_answer_id
        WHERE w.user_id = ${userId}::uuid AND s.user_id <> ${userId}::uuid
      `;
      const lockedReviewStreams = await lockReviewItemStreams(tx, [
        userId,
        ...knownOwners,
        ...linkedForeignOwners.map((r) => String(r.user_id)),
      ]);

      // W4-A OWNER IMMUTABILITY: a session id that belongs to ANOTHER learner rejects the
      // WHOLE import — no delete, no insert, no owner change, no sequence, no outbox row
      // (this transaction rolls back). The guarded upsert below re-asserts it atomically.
      if (providedIds.length > 0) {
        const foreign = await tx`
          SELECT id FROM study_sessions
          WHERE user_id <> ${userId}::uuid
            AND id IN (SELECT jsonb_array_elements_text(${tx.json(providedIds)}::jsonb)::uuid)
          LIMIT 1
        `;
        if (foreign.length > 0) throw createStudySessionOwnershipConflictError();
      }

      // W4-A — the learner's authoritative study-session state BEFORE the replacement.
      const beforeRows = await tx`
        SELECT id, date::text AS date, subject_id, topic_id,
               question_count, correct, wrong, blank, duration_min
        FROM study_sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY id
        FOR UPDATE
      `;

      // 1. Delete in safe cascade order
      await tx`DELETE FROM sr_reviews WHERE user_id = ${userId}::uuid`;
      // W4-N — the learner's review items BEFORE the replacement, taken from the statement that removed them
      // (lessons h / i), with the shared state columns (see events/review-item-state.ts).
      const removedReviewItems = await tx`
        DELETE FROM sr_items WHERE user_id = ${userId}::uuid
        RETURNING id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
                  CASE WHEN next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                       THEN to_char(next_review_date, 'YYYY-MM-DD') END AS next_review_date,
                  status, lapse_count
      `;
      // W4-N — items of ANOTHER learner linked to this learner's wrong answers (legacy / out-of-band cross-learner
      // links; no runtime path creates one, §6 D1) are removed by the wrong-answer delete's ON DELETE CASCADE. Lock
      // the wrong answers first (no new link can appear), check every owner's stream was locked up front (else this
      // attempt is retried, §6 D2), then remove those items explicitly so the tombstone set comes from the removing
      // statement.
      await tx`SELECT id FROM wrong_answers WHERE user_id = ${userId}::uuid ORDER BY id FOR UPDATE`;
      const foreignOwnersNow = await tx<{ user_id: string }[]>`
        SELECT DISTINCT s.user_id FROM sr_items s
        JOIN wrong_answers w ON w.id = s.wrong_answer_id
        WHERE w.user_id = ${userId}::uuid
      `;
      assertReviewItemOwnersLocked(lockedReviewStreams, foreignOwnersNow.map((r) => String(r.user_id)));
      const removedForeignReviewItems = await tx<{ id: string; user_id: string }[]>`
        DELETE FROM sr_items
        WHERE wrong_answer_id IN (SELECT id FROM wrong_answers WHERE user_id = ${userId}::uuid)
        RETURNING id, user_id
      `;
      assertReviewItemOwnersLocked(lockedReviewStreams, removedForeignReviewItems.map((r) => String(r.user_id)));
      await tx`DELETE FROM wrong_answers WHERE user_id = ${userId}::uuid`;
      await tx`DELETE FROM study_sessions WHERE user_id = ${userId}::uuid`;
      await tx`DELETE FROM user_topic_progress WHERE user_id = ${userId}::uuid`;

      // 2. user_topic_progress
      if (data.userTopicProgress && data.userTopicProgress.length > 0) {
        for (const utp of data.userTopicProgress) {
          await tx`
            INSERT INTO user_topic_progress (
              user_id, topic_id, is_completed, mastery_score, mastery_components, mastery_calculated_at, mastery_input_version
            ) VALUES (
              ${userId}::uuid,
              ${utp.topicId},
              ${utp.isCompleted},
              ${utp.masteryScore ?? 0},
              ${utp.masteryComponents ? JSON.stringify(utp.masteryComponents) : null}::jsonb,
              ${utp.masteryCalculatedAt ? new Date(utp.masteryCalculatedAt) : null},
              ${utp.masteryInputVersion ?? 1}
            )
          `;
          counts.userTopicProgress++;
        }
      }

      // 3. study_sessions
      if (data.studySessions && data.studySessions.length > 0) {
        for (const ss of data.studySessions) {
          // The existing semantics are kept: a missing id is server-generated; a repeated id
          // inside one payload is resolved in array order (the later occurrence's fields win,
          // the first occurrence's created_at is kept). W4-A: the upsert never changes an
          // existing row's OWNER — a conflicting row of another learner updates nothing and
          // the whole import is rejected below.
          const inserted = await tx`
            INSERT INTO study_sessions (
              id, user_id, date, subject_id, topic_id, task_id, question_count, correct, wrong, blank, duration_min, source, created_at
            ) VALUES (
              ${ss.id ? ss.id : randomUUID()}::uuid,
              ${userId}::uuid,
              ${ss.date}::date,
              ${ss.subjectId},
              ${ss.topicId},
              ${ss.taskId ? String(ss.taskId) : null},
              ${ss.questionCount},
              ${ss.correct},
              ${ss.wrong},
              ${ss.blank},
              ${ss.durationMin ?? null},
              ${ss.source ?? null},
              ${ss.createdAt ? new Date(ss.createdAt) : new Date()}
            )
            ON CONFLICT (id) DO UPDATE SET
              date = EXCLUDED.date,
              subject_id = EXCLUDED.subject_id,
              topic_id = EXCLUDED.topic_id,
              task_id = EXCLUDED.task_id,
              question_count = EXCLUDED.question_count,
              correct = EXCLUDED.correct,
              wrong = EXCLUDED.wrong,
              blank = EXCLUDED.blank,
              duration_min = EXCLUDED.duration_min,
              source = EXCLUDED.source
            WHERE study_sessions.user_id = EXCLUDED.user_id
            RETURNING id
          `;
          if (inserted.length !== 1) throw createStudySessionOwnershipConflictError();
          counts.studySessions++;
        }
      }

      // 4. wrong_answers
      if (data.wrongAnswers && data.wrongAnswers.length > 0) {
        for (const wa of data.wrongAnswers) {
          // W4-N OWNER IMMUTABILITY (§6 D1): the upsert never changes an existing row's OWNER. It used to move another
          // learner's wrong answer here (`user_id = EXCLUDED.user_id`), leaving that learner's SR items linked to a
          // wrong answer of this learner — a later delete / import of this learner then cascaded through the link and
          // wiped the other learner's review items. A conflicting row of another learner updates nothing and the
          // WHOLE import is rejected (409, domain/review-item-import.ts). (This learner's own rows were deleted above.)
          const upsertedWrongAnswer = await tx`
            INSERT INTO wrong_answers (
              id, user_id, subject_id, topic_id, photo_path, source, difficulty, mistake_reason, correct_reasoning, tags, status, consecutive_correct, exam_id, created_at, updated_at
            ) VALUES (
              ${wa.id ? wa.id : this.sql`gen_random_uuid()`}::uuid,
              ${userId}::uuid,
              ${wa.subjectId},
              ${wa.topicId},
              ${wa.photoPath ?? null},
              ${wa.source ?? null},
              ${wa.difficulty ?? "orta"},
              ${wa.mistakeReason},
              ${wa.correctReasoning},
              ${wa.tags ?? []},
              ${wa.status ?? "acik"},
              ${wa.consecutiveCorrect ?? 0},
              ${wa.examId ? String(wa.examId) : null}::uuid,
              ${wa.createdAt ? new Date(wa.createdAt) : new Date()},
              ${wa.updatedAt ? new Date(wa.updatedAt) : new Date()}
            )
            ON CONFLICT (id) DO UPDATE SET
              subject_id = EXCLUDED.subject_id,
              topic_id = EXCLUDED.topic_id,
              photo_path = EXCLUDED.photo_path,
              source = EXCLUDED.source,
              difficulty = EXCLUDED.difficulty,
              mistake_reason = EXCLUDED.mistake_reason,
              correct_reasoning = EXCLUDED.correct_reasoning,
              tags = EXCLUDED.tags,
              status = EXCLUDED.status,
              consecutive_correct = EXCLUDED.consecutive_correct,
              exam_id = EXCLUDED.exam_id,
              updated_at = EXCLUDED.updated_at
            WHERE wrong_answers.user_id = EXCLUDED.user_id
            RETURNING id
          `;
          if (upsertedWrongAnswer.length !== 1) throw createWrongAnswerOwnershipConflictError();
          counts.wrongAnswers++;
        }
      }

      // 5. sr_items
      if (data.srItems && data.srItems.length > 0) {
        for (const si of data.srItems) {
          // W4-N OWNER IMMUTABILITY: the upsert never changes an existing row's OWNER (it used to move another
          // learner's item here silently, with no event on that learner's stream). A conflicting row of another
          // learner updates nothing and the WHOLE import is rejected (domain/review-item-import.ts).
          const upserted = await tx`
            INSERT INTO sr_items (
              id, user_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count, created_at
            ) VALUES (
              ${si.id ? si.id : this.sql`gen_random_uuid()`}::uuid,
              ${userId}::uuid,
              ${si.refType},
              ${si.topicId ? String(si.topicId) : null},
              ${si.wrongAnswerId ? String(si.wrongAnswerId) : null}::uuid,
              ${si.currentStep},
              ${si.nextReviewDate}::date,
              ${si.status ?? "aktif"},
              ${si.lapseCount ?? 0},
              ${si.createdAt ? new Date(si.createdAt) : new Date()}
            )
            ON CONFLICT (id) DO UPDATE SET
              ref_type = EXCLUDED.ref_type,
              topic_id = EXCLUDED.topic_id,
              wrong_answer_id = EXCLUDED.wrong_answer_id,
              current_step = EXCLUDED.current_step,
              next_review_date = EXCLUDED.next_review_date,
              status = EXCLUDED.status,
              lapse_count = EXCLUDED.lapse_count
            WHERE sr_items.user_id = EXCLUDED.user_id
            RETURNING id
          `;
          if (upserted.length !== 1) throw createReviewItemOwnershipConflictError();
          counts.srItems++;
        }

        // W4-N OWNER IMMUTABILITY (§6 D1): an imported SR item may link only to a wrong answer of THIS learner — a link
        // to another learner's wrong answer is exactly the cross-learner link a later delete of that wrong answer
        // would cascade through. Checked AFTER the inserts: each insert's FK check holds the linked wrong-answer row
        // (KEY SHARE) until commit, so the owner seen here cannot change and the row cannot disappear.
        const foreignLinks = await tx`
          SELECT 1 FROM sr_items s
          JOIN wrong_answers w ON w.id = s.wrong_answer_id
          WHERE s.user_id = ${userId}::uuid AND w.user_id <> ${userId}::uuid
          LIMIT 1
        `;
        if (foreignLinks.length > 0) throw createWrongAnswerOwnershipConflictError();
      }

      // 6. sr_reviews
      if (data.srReviews && data.srReviews.length > 0) {
        for (const sr of data.srReviews) {
          await tx`
            INSERT INTO sr_reviews (
              id, user_id, sr_item_id, reviewed_at, result, step_before, step_after
            ) VALUES (
              ${sr.id ? sr.id : this.sql`gen_random_uuid()`}::uuid,
              ${userId}::uuid,
              ${sr.srItemId}::uuid,
              ${sr.reviewedAt ? new Date(sr.reviewedAt) : new Date()},
              ${sr.result},
              ${sr.stepBefore},
              ${sr.stepAfter}
            )
            ON CONFLICT (id) DO UPDATE SET
              user_id = EXCLUDED.user_id,
              sr_item_id = EXCLUDED.sr_item_id,
              reviewed_at = EXCLUDED.reviewed_at,
              result = EXCLUDED.result,
              step_before = EXCLUDED.step_before,
              step_after = EXCLUDED.step_after
          `;
          counts.srReviews++;
        }
      }

      // W4-A — the NET DIFFERENCE between the learner's study sessions before and after this
      // replacement becomes one `study.session.changed` event per ACTUAL change (unchanged
      // sessions emit nothing), in ascending studySessionId order, each with its own
      // consecutive learner stream sequence, all in THIS transaction. An import is a state
      // reconciliation, not a replay of user actions: no `study.session.completed` is emitted.
      const afterRows = await tx`
        SELECT id, date::text AS date, subject_id, topic_id,
               question_count, correct, wrong, blank, duration_min
        FROM study_sessions
        WHERE user_id = ${userId}::uuid
        ORDER BY id
      `;
      const changes = computeStudySessionNetDifference(
        beforeRows.map((r) => studySessionStateFromRow(r)),
        afterRows.map((r) => studySessionStateFromRow(r)),
      );
      if (changes.length > 0) {
        const sequences = await allocateStudySessionStreamSequences(tx, userId, changes.length);
        for (let i = 0; i < changes.length; i++) {
          const event = materializeStudySessionChangedV1(
            {
              userId,
              state: changes[i].state,
              deleted: changes[i].deleted,
              streamSequence: sequences.first + i,
              eventId: randomUUID(),
              occurredAt,
            },
            eventContext,
          );
          await insertProgressOutboxEvent(tx, event);
        }
      }

      // W4-N — the NET DIFFERENCE of the learner's review items before and after the replacement: one
      // `review.item.changed` event per item whose wire state changed (tombstones for removed items first), each with
      // its own consecutive review-item stream sequence; unchanged items emit nothing. Then the tombstones of the
      // foreign items the wrong-answer cascade removed, on their owners' streams.
      const afterReviewItems = await tx`
        SELECT id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
               CASE WHEN next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                    THEN to_char(next_review_date, 'YYYY-MM-DD') END AS next_review_date,
               status, lapse_count
        FROM sr_items
        WHERE user_id = ${userId}::uuid
      `;
      const reviewItemDiff = computeReviewItemNetDifference(
        removedReviewItems.map((r) => reviewItemStateFromRow(r)),
        afterReviewItems.map((r) => reviewItemStateFromRow(r)),
      );
      await emitReviewItemChanges(tx, {
        userId,
        upsertedIds: reviewItemDiff.upsertedIds,
        deletedIds: reviewItemDiff.deletedIds,
        context: eventContext,
        occurredAt,
      });
      await emitForeignReviewItemTombstones(tx, userId, removedForeignReviewItems, eventContext, occurredAt);
    }));

    return { success: true, counts };
  }

  // ============================================================================
  // AI CONTEXT & CANDIDATES
  // ============================================================================

  async getAiContext(userId: string, today: string): Promise<ProgressAiContextDto> {
    const [studyRows, srRows, waGroupRows, waCountRows] = await Promise.all([
      this.sql<{
        today_questions: number;
        today_study_minutes: number;
        total_questions: number;
        total_correct: number;
        total_wrong: number;
        total_blank: number;
        total_study_minutes: number;
      }[]>`
        SELECT
          coalesce(sum(question_count) FILTER (WHERE date = ${today}::date), 0)::int as today_questions,
          coalesce(sum(duration_min) FILTER (WHERE date = ${today}::date), 0)::int as today_study_minutes,
          coalesce(sum(question_count), 0)::int as total_questions,
          coalesce(sum(correct), 0)::int as total_correct,
          coalesce(sum(wrong), 0)::int as total_wrong,
          coalesce(sum(blank), 0)::int as total_blank,
          coalesce(sum(duration_min), 0)::int as total_study_minutes
        FROM study_sessions
        WHERE user_id = ${userId}::uuid
      `,
      this.sql<{
        due_count: number;
        backlog_count: number;
      }[]>`
        SELECT
          count(*) FILTER (WHERE next_review_date <= ${today}::date)::int as due_count,
          count(*) FILTER (WHERE next_review_date < ${today}::date)::int as backlog_count
        FROM sr_items
        WHERE user_id = ${userId}::uuid AND status = 'aktif'
      `,
      this.sql<{ topic_id: string; wrong_count: number }[]>`
        SELECT
          topic_id,
          count(*)::int as wrong_count
        FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = 'acik'
        GROUP BY topic_id
        ORDER BY count(*) DESC
        LIMIT 10
      `,
      this.sql<{ total_open_wa: number }[]>`
        SELECT count(*)::int as total_open_wa
        FROM wrong_answers
        WHERE user_id = ${userId}::uuid AND status = 'acik'
      `,
    ]);

    const s = studyRows[0] ?? {
      today_questions: 0,
      today_study_minutes: 0,
      total_questions: 0,
      total_correct: 0,
      total_wrong: 0,
      total_blank: 0,
      total_study_minutes: 0,
    };

    const sr = srRows[0] ?? { due_count: 0, backlog_count: 0 };
    const waBacklogCount = Number(waCountRows[0]?.total_open_wa ?? 0);

    const priorityTopics = waGroupRows.slice(0, 5).map((r) => ({
      topicId: r.topic_id,
      wrongCount: Number(r.wrong_count),
    }));

    const weakTopics = waGroupRows.map((r) => ({
      topicId: r.topic_id,
      wrongCount: Number(r.wrong_count),
    }));

    return {
      todayQuestions: Number(s.today_questions),
      todayStudyMinutes: Number(s.today_study_minutes),
      dueReviewsCount: Number(sr.due_count),
      priorityTopics,
      weakTopics,
      srBacklogCount: Number(sr.backlog_count),
      waBacklogCount,
      studySummary: {
        totalQuestions: Number(s.total_questions),
        correctCount: Number(s.total_correct),
        wrongCount: Number(s.total_wrong),
        blankCount: Number(s.total_blank),
        totalStudyMinutes: Number(s.total_study_minutes),
      },
    };
  }

  async getPriorityCandidates(today: string): Promise<string[]> {
    const rows = await this.sql<{ user_id: string }[]>`
      SELECT DISTINCT user_id::text FROM (
        SELECT user_id FROM user_topic_progress WHERE mastery_calculated_at IS NULL
        UNION
        SELECT user_id FROM sr_items WHERE status = 'aktif' AND next_review_date <= ${today}::date
        UNION
        SELECT user_id FROM study_sessions WHERE date = ${today}::date
      ) u
    `;
    return rows.map((r) => r.user_id);
  }
}

export function createPostgresProgressRepositories(sql: postgres.Sql): ProgressRepositories {
  const repo = new PostgresProgressRepository(sql);
  return {
    progress: repo,
    wrongAnswers: repo,
    sr: repo,
    studySessions: repo,
    studySessionSource: repo,
    reviewItemSource: repo,
    learnerStateEvidence: createProgressLearnerStateEvidenceSource(sql),
    backup: repo,
    system: repo,
  };
}


