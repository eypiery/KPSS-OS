import { describe, expect, it } from "vitest";
import { ValidationPipeline } from "../engine";
import { StaticRuleLoader } from "../loader";
import type { ValidationInput } from "../types";
import { aiOc07 } from "../rules/ai-rules";
import { makeBlockSnapshot, makeBlockSnapshotWithText, makeConceptSnapshot } from "./fixtures";

/**
 * Sprint 4, Görev #51 — motor bütünü (`ValidationPipeline`) için gerçek
 * kural fonksiyonlarına ve gerçek registry'ye karşı testler. Mock YOK
 * (yalnızca saf domain girdileri — snapshot fixture'ları).
 *
 * NOT (önemli davranış, bkz. Sprint 4 teslim raporu §8): `EG · F8`
 * (VAL-7008) ve `EG · ED-10` (VAL-7034) Mandatory kategoride ve İÇERİKTEN
 * BAĞIMSIZ olarak HER ZAMAN `passed:false` döner (kaynağın kendi "insan
 * onayı olmadan asla otomatik PASS yok" ilkesi, Editorial §12/§3.1 —
 * bkz. `rules/eg-rules.ts` dosya notları). Bu, L7'ye ulaşan HER varlığın
 * genel sonucunun `fail` olacağı anlamına gelir — motor hatası DEĞİL,
 * kaynağın kasıtlı, deterministik "insan reviewer onayı bekliyor" sinyalidir.
 * Bu yüzden "temiz PASS" senaryoları bu testte L7'siz fazlarla (draft) kurulur.
 */
describe("ValidationPipeline", () => {
  const registry = new StaticRuleLoader().load();
  const engine = new ValidationPipeline();

  it("draft fazı (L1+L2+L8): iyi-biçimli bir Block PASS döner, hiç ihlal/not-evaluated yok", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = engine.run(input, "draft", registry);

    expect(result.kind).toBe("pass");
    expect(result.violations).toEqual([]);
    expect(result.notEvaluated).toEqual([]);
    expect(result.registryVersion).toBe(registry.version);
  });

  it("determinizm (Validation §9.1.3/§11.4): aynı girdi + aynı registry ⇒ bayt-eşit sonuç", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const first = engine.run(input, "review", registry);
    const second = engine.run(input, "review", registry);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it("batch reporting (§9.1.2): boş status hem S-01 HEM S-05'i AYNI ANDA, bağımsız biçimde ihlal olarak raporlar", () => {
    const snapshot = makeBlockSnapshot({
      block: { ...makeBlockSnapshot().block, status: "" as never },
    });
    const input: ValidationInput = { entityRef: "block:bad-status", entityData: snapshot };
    const result = engine.run(input, "draft", registry);

    expect(result.kind).toBe("fail");
    const codes = result.violations.map((v) => v.code).sort();
    expect(codes).toEqual(["VAL-1001", "VAL-1005"]);
    expect(result.violations.every((v) => v.category === "mandatory")).toBe(true);
  });

  it("L1 kısa-devresi (§9.1.4 tablo satır 2): S-01 FAIL, review fazında L2/L4/L5/L3/L6/L7/L8'in TAMAMINI 'not-evaluated (blocked by VAL-1001)' yapar", () => {
    const snapshot = makeBlockSnapshot({
      block: { ...makeBlockSnapshot().block, status: "" as never },
    });
    const input: ValidationInput = { entityRef: "block:bad-status", entityData: snapshot };
    const result = engine.run(input, "review", registry);

    expect(result.kind).toBe("fail");
    // Yalnızca L1'in ihlalleri raporlanır — L2 ve sonrası HİÇ ÇALIŞMADI.
    expect(result.violations.every((v) => v.level === "L1_SYNTAX")).toBe(true);
    const blockedLevels = result.notEvaluated.map((n) => n.level).sort();
    expect(blockedLevels).toEqual(
      ["L2_STRUCTURE", "L3_SEMANTIC", "L4_REFERENCE", "L5_GRAPH", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI"].sort(),
    );
    expect(result.notEvaluated.every((n) => n.blockedBy === "VAL-1001")).toBe(true);
  });

  it("L4 kısa-devresi (§9.1.4 tablo satır 1): BT·SUP-02 FAIL yalnızca L5 ve L3'ü bloklar; L6 hâlâ çalışır", () => {
    const good = makeBlockSnapshot();
    const snapshot = makeBlockSnapshot({
      block: { ...good.block, type: "tip", supportsRef: good.block.id },
      supportsRefTargetStatus: "draft", // published/approved DEĞİL → SUP-02 FAIL
    });
    const input: ValidationInput = { entityRef: "block:sup02-fail", entityData: snapshot };
    const result = engine.run(input, "review", registry);

    // L4: yalnızca BT·SUP-02 (VAL-4004) FAIL.
    const l4Violations = result.violations.filter((v) => v.level === "L4_REFERENCE");
    expect(l4Violations.map((v) => v.code)).toEqual(["VAL-4004"]);

    // L5 ve L3 bloklandı; L6/L7/L8 BLOKLANMADI (fiilen çalıştı — L7'nin F8/ED-10 nedeniyle
    // kendi ihlalleri olacaktır ama bu "not evaluated" DEĞİL, gerçek bir çalışma sonucudur).
    const blockedLevels = result.notEvaluated.map((n) => n.level).sort();
    expect(blockedLevels).toEqual(["L3_SEMANTIC", "L5_GRAPH"].sort());
    expect(result.notEvaluated.every((n) => n.blockedBy === "VAL-4004")).toBe(true);

    // L6 gerçekten ÇALIŞTI (not-evaluated değil) — P-01..06 için sıfır ihlal bekleniyor (temiz fixture).
    expect(result.violations.some((v) => v.level === "L6_PEDAGOGICAL")).toBe(false);
    expect(result.notEvaluated.some((n) => n.level === "L6_PEDAGOGICAL")).toBe(false);
  });

  it("phase level-set (§5/§8.7): draft fazında L3/L4/L5/L6/L7 hiç çalışmaz VE not-evaluated olarak da görünmez (kapsam dışı, kısa-devre DEĞİL)", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = engine.run(input, "draft", registry);
    const touchedLevels = new Set([
      ...result.violations.map((v) => v.level),
      ...result.notEvaluated.map((n) => n.level),
    ]);
    expect(touchedLevels.has("L3_SEMANTIC")).toBe(false);
    expect(touchedLevels.has("L4_REFERENCE")).toBe(false);
    expect(touchedLevels.has("L5_GRAPH")).toBe(false);
    expect(touchedLevels.has("L6_PEDAGOGICAL")).toBe(false);
    expect(touchedLevels.has("L7_EDITORIAL")).toBe(false);
  });

  it("L8 AI kapısı: AI-üretimi OLMAYAN içerik için tüm L8 kuralları yapısal PASS döner (draft fazı)", () => {
    const input: ValidationInput = {
      entityRef: "block:1",
      entityData: makeBlockSnapshot({ isAiGenerated: false, learningObjectiveIds: [] }),
    };
    const result = engine.run(input, "draft", registry);
    // isAiGenerated=false olduğu için AI · OC-7 (LO bağı) dahi devre dışı geçer (yapısal), boş LO'ya rağmen FAIL yok.
    expect(result.violations).toEqual([]);
  });

  it("L8 AI kapısı: AI · OC-7 (LO bağı yok, AI-üretimi içerik) doğrudan kural fonksiyonu düzeyinde FAIL verir", () => {
    // Tam motor üzerinden test EDİLEMEZ: aynı seviyedeki AI · DERIV/GROUND/PRE-*/OC-1..6
    // (hepsi `blockedForAiContext`) `isAiGenerated:true` için KOŞULSUZ throw eder — kanonik
    // sourceCode sırasında OC-7'den ÖNCE gelirler (bkz. bir alttaki test, bu durumun kendisini
    // kanıtlar). Bu yüzden OC-7'nin İÇERİK mantığı burada izole birim testiyle doğrulanır.
    const input: ValidationInput = {
      entityRef: "block:1",
      entityData: makeBlockSnapshot({ isAiGenerated: true, learningObjectiveIds: [] }),
    };
    const outcome = aiOc07(input, registry);
    expect(outcome).toEqual({ valId: "AI · OC-7", passed: false, locus: "block:1" });
  });

  it("L8 gerçek AI-üretimi içerik için TAM motor üzerinden HER ZAMAN IMPLEMENTATION BLOCKED fırlatır (AI · DERIV/GROUND/OC-*/PRE-* üretim-bağlamı verisi yok)", () => {
    const input: ValidationInput = {
      entityRef: "block:1",
      entityData: makeBlockSnapshot({ isAiGenerated: true }),
    };
    expect(() => engine.run(input, "draft", registry)).toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("review fazı, METİNSİZ Block: L7 F8/ED-10 nedeniyle daima FAIL — motor throw ETMEZ, tamamlanır", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = engine.run(input, "review", registry);
    expect(result.kind).toBe("fail");
    expect(result.violations.map((v) => v.code)).toEqual(expect.arrayContaining(["VAL-7008", "VAL-7034"]));
  });

  it("review fazı, GERÇEK editoryal metin: EG · F6/SPELLING/TERM IMPLEMENTATION BLOCKED fırlatır (uydurma geçiş YOK)", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshotWithText() };
    expect(() => engine.run(input, "review", registry)).toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("concept snapshot: L1 S-04/S-03 gibi Block-özel alanlara bağlı kurallar yapısal PASS döner", () => {
    const input: ValidationInput = { entityRef: "concept:1", entityData: makeConceptSnapshot() };
    const result = engine.run(input, "draft", registry);
    expect(result.kind).toBe("pass");
  });

  it("deprecate fazı: yalnızca L4 çalışır (GOV·DEPRECATE kayıtsız/etkisiz)", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = engine.run(input, "deprecate", registry);
    expect(result.violations.every((v) => v.level === "L4_REFERENCE")).toBe(true);
    expect(result.notEvaluated).toEqual([]);
  });
});
