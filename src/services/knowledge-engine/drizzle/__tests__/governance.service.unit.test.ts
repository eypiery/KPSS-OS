import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { GovernanceRepository } from "@/repositories/knowledge-engine/governance.repository";
import type { GovernanceService } from "../../governance.service";
import { DrizzleGovernanceService } from "../governance.service";

/**
 * P2-B — `DrizzleGovernanceService`nin YENİ tamamlanan mantığının (P2-A
 * öncesi IMPLEMENTATION BLOCKED olan `advanceRfcStage`/`grantException`/
 * `grantOverride`) saf birim testleri. Gerçek DB'ye HİÇ dokunmaz (`test:unit`,
 * `vitest.config.ts`) — `GovernanceRepository` arayüzünün bellek-içi sahte
 * bir gerçeklemesiyle çalışır (constructor injection zaten destekliyor).
 * Gerçek DB round-trip'leri, FK/transaction davranışı ve fixture temizliği
 * `governance.integration.test.ts`/`review-governance.service.integration.
 * test.ts`tedir (izole TEST projesine karşı) — burada TEKRARLANMAZ.
 */

class NoopLogger implements Logger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
  child(): Logger {
    return this;
  }
}

class FakeGovernanceRepository implements GovernanceRepository {
  readonly rfcs = new Map<string, Rfc>();
  readonly rules = new Map<string, boolean>();
  readonly exceptions: ExceptionRecord[] = [];
  readonly overrides: OverrideRecord[] = [];
  readonly auditLogs: AuditLogEntry[] = [];
  readonly adrs: Adr[] = [];

  async findRfcById(id: RfcId) {
    return this.rfcs.get(id) ?? null;
  }
  async findAdrById(id: string) {
    return this.adrs.find((a) => a.id === id) ?? null;
  }
  async appendRfc(rfc: Rfc) {
    this.rfcs.set(rfc.id, rfc);
  }
  async appendAdr(adr: Adr) {
    this.adrs.push(adr);
  }
  async updateRfcStage(id: RfcId, stage: RfcStage) {
    const current = this.rfcs.get(id);
    if (current) this.rfcs.set(id, { ...current, stage });
  }
  async appendException(record: ExceptionRecord) {
    this.exceptions.push(record);
  }
  async appendOverride(record: OverrideRecord) {
    this.overrides.push(record);
  }
  async appendAuditLog(entry: AuditLogEntry) {
    this.auditLogs.push(entry);
  }
  async findExceptionById(id: string) {
    return this.exceptions.find((e) => e.id === id) ?? null;
  }
  async findOverrideById(id: string) {
    return this.overrides.find((o) => o.id === id) ?? null;
  }
  async listAuditLogByRuleRef(ruleRef: string) {
    return this.auditLogs.filter((a) => a.ruleRef === ruleRef);
  }
  async findAuditLogById(id: string) {
    return this.auditLogs.find((a) => a.id === id) ?? null;
  }
  async findValidationRuleOverridable(valId: string) {
    return this.rules.has(valId) ? this.rules.get(valId)! : null;
  }
}

function makeService(): { repo: FakeGovernanceRepository; service: GovernanceService } {
  const repo = new FakeGovernanceRepository();
  const service: GovernanceService = new DrizzleGovernanceService(repo, new NoopLogger());
  return { repo, service };
}

describe("DrizzleGovernanceService (P2-B, saf birim — DB yok)", () => {
  describe("advanceRfcStage", () => {
    it("geçerli sıradaki geçiş: ok(...) döner, repository'de kalıcı kılınır", async () => {
      const { repo, service } = makeService();
      const rfc: Rfc = { id: RfcId(randomUUID()), stage: "draft", proposedBy: UserId(randomUUID()), createdAt: new Date() };
      repo.rfcs.set(rfc.id, rfc);

      const result = await service.advanceRfcStage(rfc.id, "review", "governance_board");
      expect(result).toEqual({ ok: true, value: { ...rfc, stage: "review" } });
      expect(repo.rfcs.get(rfc.id)?.stage).toBe("review");
    });

    it("sıra dışı geçiş: err(invalid_stage_transition) döner, repository DEĞİŞMEZ", async () => {
      const { repo, service } = makeService();
      const rfc: Rfc = { id: RfcId(randomUUID()), stage: "draft", proposedBy: UserId(randomUUID()), createdAt: new Date() };
      repo.rfcs.set(rfc.id, rfc);

      const result = await service.advanceRfcStage(rfc.id, "decision", "governance_board");
      expect(result).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "draft", to: "decision" } });
      expect(repo.rfcs.get(rfc.id)?.stage).toBe("draft");
    });

    it("var olmayan RFC: throw eder (missing referenced entity)", async () => {
      const { service } = makeService();
      await expect(service.advanceRfcStage(RfcId(randomUUID()), "review", "governance_board")).rejects.toThrow();
    });
  });

  describe("grantException", () => {
    it("overridable kural: ok(...) döner, exception + audit log eklenir (approverId server-derived olarak taşınır)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9001";
      repo.rules.set(valId, true);
      const approverId = UserId(randomUUID());

      const result = await service.grantException(
        { rule: valId, scope: "block:x", reason: "test", approverId, reviewDate: new Date() },
        "governance_board",
      );
      expect(result.ok).toBe(true);
      expect(repo.exceptions).toHaveLength(1);
      expect(repo.exceptions[0]?.approverId).toBe(approverId);
      expect(repo.auditLogs).toHaveLength(1);
      expect(repo.auditLogs[0]?.action).toBe("grant_exception");
    });

    it("non-overridable kural: err(non_overridable_rule) döner, HİÇBİR satır eklenmez (domain invariant rejection, güvenlik-kritik)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9002";
      repo.rules.set(valId, false);

      const result = await service.grantException(
        { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "non_overridable_rule", rule: valId } });
      expect(repo.exceptions).toHaveLength(0);
      expect(repo.auditLogs).toHaveLength(0);
    });

    it("var olmayan kural: err(rule_not_found) döner, sessizce onaylanmaz (missing referenced entity)", async () => {
      const { repo, service } = makeService();
      const result = await service.grantException(
        { rule: "VAL-9003", scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      );
      expect(result).toEqual({ ok: false, error: { reason: "rule_not_found", rule: "VAL-9003" } });
      expect(repo.exceptions).toHaveLength(0);
    });
  });

  describe("grantOverride", () => {
    it("overridable kural: kayıt döner, override + audit log eklenir", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9004";
      repo.rules.set(valId, true);
      const approverId = UserId(randomUUID());

      const created = await service.grantOverride(
        { rule: valId, scope: "block:x", reason: "test", approverId, reviewDate: new Date() },
        "governance_board",
      );
      expect(created.rule).toBe(valId);
      expect(repo.overrides).toHaveLength(1);
      expect(repo.auditLogs[0]?.action).toBe("grant_override");
    });

    it("non-overridable kural: throw eder (frozen dönüş tipi Result sarmalamıyor, zayıflatılmadı)", async () => {
      const { repo, service } = makeService();
      const valId = "VAL-9005";
      repo.rules.set(valId, false);

      await expect(
        service.grantOverride(
          { rule: valId, scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/non-overridable/);
      expect(repo.overrides).toHaveLength(0);
    });

    it("var olmayan kural: throw eder", async () => {
      const { service } = makeService();
      await expect(
        service.grantOverride(
          { rule: "VAL-9006", scope: "block:x", reason: "test", approverId: UserId(randomUUID()), reviewDate: new Date() },
          "governance_board",
        ),
      ).rejects.toThrow(/bulunamadı/);
    });
  });

  describe("transferOwnership (P2-B'de kasıtlı olarak hâlâ blocked)", () => {
    it("her zaman throw eder — entityRef routing + haleftiyet uyumsuzluğu çözülmeden fake bir başarı ÜRETİLMEZ", async () => {
      const { service } = makeService();
      await expect(
        service.transferOwnership("block:x", UserId(randomUUID()), UserId(randomUUID()), "governance_board"),
      ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
    });
  });
});
