import { describe, expect, it } from "vitest";
import { DrizzleSignalEmitter } from "../signals";
import { AI_SIGNAL_VALUES } from "@/domain/knowledge-engine/shared/ai-signals";

describe("DrizzleSignalEmitter (AI Contract §21)", () => {
  const emitter = new DrizzleSignalEmitter();

  it.each(AI_SIGNAL_VALUES)("kapalı kümenin her üyesini (%s) AiFailure şekline sarar", (signal) => {
    const failure = emitter.emit(signal, "test detayı");
    expect(failure).toEqual({ signal, detail: "test detayı" });
  });

  it("serbest-metin bir 'hata' üretmez — yalnızca kapalı kümeden gelen sinyali taşır", () => {
    const failure = emitter.emit("INSUFFICIENT_INPUT", "hedef LO için Fact Node yok");
    expect(failure.signal).toBe("INSUFFICIENT_INPUT");
    expect(failure.detail).toBe("hedef LO için Fact Node yok");
  });
});
