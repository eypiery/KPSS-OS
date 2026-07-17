import { describe, expect, it } from "vitest";
import {
  bumpPartForChange,
  nextVersion,
  triggersDependentReview,
  type ChangeType,
  type VersionBumpPart,
} from "../versioning";

describe("versioning (Content Spec §9.3)", () => {
  const table: readonly [ChangeType, VersionBumpPart][] = [
    ["meaning_breaking", "major"],
    ["meaning_preserving_addition", "minor"],
    ["formatting", "patch"],
  ];

  it.each(table)("değişim tipi %s -> segment %s", (changeType, expected) => {
    expect(bumpPartForChange(changeType)).toBe(expected);
  });

  it("MAJOR bump minor/patch'i sıfırlar", () => {
    expect(nextVersion("2.4.7", "meaning_breaking")).toBe("3.0.0");
  });

  it("MINOR bump patch'i sıfırlar, major korunur", () => {
    expect(nextVersion("2.4.7", "meaning_preserving_addition")).toBe("2.5.0");
  });

  it("PATCH bump yalnızca patch'i artırır", () => {
    expect(nextVersion("2.4.7", "formatting")).toBe("2.4.8");
  });

  it("geçersiz semver hata fırlatır (S-03 formatı)", () => {
    expect(() => nextVersion("2.4", "formatting")).toThrow(/geçersiz semver/);
    expect(() => nextVersion("v2.4.7", "formatting")).toThrow(/geçersiz semver/);
  });

  it("§9.3 sürüm bütünlüğü: yalnızca MAJOR bağımlı review tetikler", () => {
    expect(triggersDependentReview("major")).toBe(true);
    expect(triggersDependentReview("minor")).toBe(false);
    expect(triggersDependentReview("patch")).toBe(false);
  });
});
