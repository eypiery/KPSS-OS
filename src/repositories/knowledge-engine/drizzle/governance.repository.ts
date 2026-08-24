import { and, asc, eq } from "drizzle-orm";
import { adr, auditLog, exceptionRecord, governanceEvent, overrideRecord, rfc, validationRule } from "@/db/schema";
import {
  AdrId,
  AuditLogId,
  ExceptionRecordId,
  GovernanceEventId,
  OverrideRecordId,
  RfcId,
  UserId,
} from "@/domain/knowledge-engine/shared/ids";
import type { RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type {
  Adr,
  AuditLogEntry,
  ExceptionRecord,
  GovernanceEvent,
  OverrideRecord,
  Rfc,
} from "@/domain/knowledge-engine/shared/entities";
import type { GovernanceRepository } from "../governance.repository";
import type { KeTransaction } from "../transaction";
import { resolveExecutor } from "./executor";

type RfcRow = typeof rfc.$inferSelect;
type AdrRow = typeof adr.$inferSelect;
type ExceptionRecordRow = typeof exceptionRecord.$inferSelect;
type OverrideRecordRow = typeof overrideRecord.$inferSelect;
type AuditLogRow = typeof auditLog.$inferSelect;

function toRfcDomain(row: RfcRow): Rfc {
  return { id: RfcId(row.id), stage: row.stage, proposedBy: UserId(row.proposedBy), createdAt: row.createdAt };
}

function toAdrDomain(row: AdrRow): Adr {
  return { id: AdrId(row.id), rfcId: RfcId(row.rfcId), createdAt: row.createdAt };
}

function toExceptionDomain(row: ExceptionRecordRow): ExceptionRecord {
  return {
    id: ExceptionRecordId(row.id),
    rule: row.rule,
    scope: row.scope,
    reason: row.reason,
    approverId: UserId(row.approverId),
    reviewDate: row.reviewDate,
  };
}

function toOverrideDomain(row: OverrideRecordRow): OverrideRecord {
  return {
    id: OverrideRecordId(row.id),
    rule: row.rule,
    scope: row.scope,
    reason: row.reason,
    approverId: UserId(row.approverId),
    reviewDate: row.reviewDate,
  };
}

function toAuditLogDomain(row: AuditLogRow): AuditLogEntry {
  return {
    id: AuditLogId(row.id),
    ruleRef: row.ruleRef,
    actorId: UserId(row.actorId),
    action: row.action,
    createdAt: row.createdAt,
  };
}

type GovernanceEventRow = typeof governanceEvent.$inferSelect;

function toGovernanceEventDomain(row: GovernanceEventRow): GovernanceEvent {
  return {
    id: GovernanceEventId(row.id),
    eventType: row.eventType,
    entityRef: row.entityRef,
    actorUserId: UserId(row.actorUserId),
    actorRole: row.actorRole,
    payload: row.payload as Readonly<Record<string, unknown>>,
    createdAt: row.createdAt,
  };
}

/**
 * `DrizzleGovernanceRepository` — `GovernanceRepository`in (Sprint 0,
 * frozen) Drizzle/PostgreSQL gerçeklemesi. İstisna/override TANIMAZ
 * (`GovernanceService`'in işidir); tüm kayıtlar append-only (Governance
 * §11, §14, §20) — `update`/`delete` metodu kasıtlı olarak YOKTUR.
 */
export class DrizzleGovernanceRepository implements GovernanceRepository {
  async findRfcById(id: RfcId, tx?: KeTransaction): Promise<Rfc | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(rfc).where(eq(rfc.id, id)).limit(1);
    return rows[0] ? toRfcDomain(rows[0]) : null;
  }

  async findAdrById(id: AdrId, tx?: KeTransaction): Promise<Adr | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(adr).where(eq(adr.id, id)).limit(1);
    return rows[0] ? toAdrDomain(rows[0]) : null;
  }

  async appendRfc(entity: Rfc, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor
      .insert(rfc)
      .values({ id: entity.id, stage: entity.stage, proposedBy: entity.proposedBy, createdAt: entity.createdAt });
  }

  /**
   * Yalnızca `GovernanceService.advanceRfcStage`in zaten doğruladığı bir
   * geçişi kalıcı kılar. KOŞULLU (compare-and-swap): `WHERE id=... AND
   * stage=expectedStage` — DB'deki güncel stage `expectedStage`ten
   * FARKLIYSA (başka bir yazar araya girmiş) hiçbir satır etkilenmez,
   * `false` döner. Bu, `advanceRfcStage`in oku→doğrula→yaz aralığındaki
   * TOCTOU/lost-update rekabetini repository seviyesinde kapatır.
   */
  async updateRfcStage(id: RfcId, expectedStage: RfcStage, newStage: RfcStage, tx?: KeTransaction): Promise<boolean> {
    const executor = resolveExecutor(tx);
    const updated = await executor
      .update(rfc)
      .set({ stage: newStage })
      .where(and(eq(rfc.id, id), eq(rfc.stage, expectedStage)))
      .returning({ id: rfc.id });
    return updated.length > 0;
  }

  async appendAdr(entity: Adr, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(adr).values({ id: entity.id, rfcId: entity.rfcId, createdAt: entity.createdAt });
  }

  async appendException(record: ExceptionRecord, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(exceptionRecord).values({
      id: record.id,
      rule: record.rule,
      scope: record.scope,
      reason: record.reason,
      approverId: record.approverId,
      reviewDate: record.reviewDate,
    });
  }

  async appendOverride(record: OverrideRecord, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(overrideRecord).values({
      id: record.id,
      rule: record.rule,
      scope: record.scope,
      reason: record.reason,
      approverId: record.approverId,
      reviewDate: record.reviewDate,
    });
  }

  /** Append-only (Governance §20; Validation §7.0.1) — `VAL-####`e değişmez referans. */
  async appendAuditLog(entry: AuditLogEntry, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(auditLog).values({
      id: entry.id,
      ruleRef: entry.ruleRef,
      actorId: entry.actorId,
      action: entry.action,
      createdAt: entry.createdAt,
    });
  }

  async findExceptionById(id: ExceptionRecordId, tx?: KeTransaction): Promise<ExceptionRecord | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(exceptionRecord).where(eq(exceptionRecord.id, id)).limit(1);
    return rows[0] ? toExceptionDomain(rows[0]) : null;
  }

  async findOverrideById(id: OverrideRecordId, tx?: KeTransaction): Promise<OverrideRecord | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(overrideRecord).where(eq(overrideRecord.id, id)).limit(1);
    return rows[0] ? toOverrideDomain(rows[0]) : null;
  }

  async listAuditLogByRuleRef(ruleRef: string, tx?: KeTransaction): Promise<readonly AuditLogEntry[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(auditLog)
      .where(eq(auditLog.ruleRef, ruleRef))
      .orderBy(asc(auditLog.createdAt));
    return rows.map(toAuditLogDomain);
  }

  async findAuditLogById(id: AuditLogId, tx?: KeTransaction): Promise<AuditLogEntry | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor.select().from(auditLog).where(eq(auditLog.id, id)).limit(1);
    return rows[0] ? toAuditLogDomain(rows[0]) : null;
  }

  async findValidationRuleOverridable(valId: string, tx?: KeTransaction): Promise<boolean | null> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select({ overridable: validationRule.overridable })
      .from(validationRule)
      .where(eq(validationRule.valId, valId))
      .limit(1);
    return rows[0] ? rows[0].overridable : null;
  }

  /** Append-only (P2-F, migration 0036) — bkz. arayüz doc'u. */
  async appendGovernanceEvent(event: GovernanceEvent, tx?: KeTransaction): Promise<void> {
    const executor = resolveExecutor(tx);
    await executor.insert(governanceEvent).values({
      id: event.id,
      eventType: event.eventType,
      entityRef: event.entityRef,
      actorUserId: event.actorUserId,
      actorRole: event.actorRole,
      payload: event.payload,
      createdAt: event.createdAt,
    });
  }

  async listGovernanceEventsByEntityRef(entityRef: string, tx?: KeTransaction): Promise<readonly GovernanceEvent[]> {
    const executor = resolveExecutor(tx);
    const rows = await executor
      .select()
      .from(governanceEvent)
      .where(eq(governanceEvent.entityRef, entityRef))
      .orderBy(asc(governanceEvent.createdAt));
    return rows.map(toGovernanceEventDomain);
  }
}
