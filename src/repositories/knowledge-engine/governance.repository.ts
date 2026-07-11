import type {
  AdrId,
  AuditLogId,
  ExceptionRecordId,
  OverrideRecordId,
  RfcId,
} from "@/domain/knowledge-engine/shared/ids";
import type {
  Adr,
  AuditLogEntry,
  ExceptionRecord,
  OverrideRecord,
  Rfc,
} from "@/domain/knowledge-engine/shared/entities";
import type { KeTransaction } from "./transaction";

/**
 * `GovernanceRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: RFC/ADR/istisna/override/audit kayıtlarını ekle
 * (append-only — Governance §11, §14, §20).
 *
 * ASLA yapmaz: istisna/override tanımak — bu `GovernanceService`'in
 * sorumluluğudur ve non-overridable küme için asla yapılmaz
 * (Validation §12.2.1).
 */
export interface GovernanceRepository {
  findRfcById(id: RfcId, tx?: KeTransaction): Promise<Rfc | null>;
  findAdrById(id: AdrId, tx?: KeTransaction): Promise<Adr | null>;
  appendRfc(rfc: Rfc, tx?: KeTransaction): Promise<void>;
  appendAdr(adr: Adr, tx?: KeTransaction): Promise<void>;
  appendException(record: ExceptionRecord, tx?: KeTransaction): Promise<void>;
  appendOverride(record: OverrideRecord, tx?: KeTransaction): Promise<void>;
  appendAuditLog(entry: AuditLogEntry, tx?: KeTransaction): Promise<void>;
  findExceptionById(id: ExceptionRecordId, tx?: KeTransaction): Promise<ExceptionRecord | null>;
  findOverrideById(id: OverrideRecordId, tx?: KeTransaction): Promise<OverrideRecord | null>;
  listAuditLogByRuleRef(ruleRef: string, tx?: KeTransaction): Promise<readonly AuditLogEntry[]>;
  findAuditLogById(id: AuditLogId, tx?: KeTransaction): Promise<AuditLogEntry | null>;
}
