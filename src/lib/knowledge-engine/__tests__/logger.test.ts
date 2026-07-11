import { describe, expect, it, vi } from "vitest";
import { ConsoleLogger } from "../logger";

describe("ConsoleLogger", () => {
  it("her seviyeyi doğru console metoduna, yapılandırılmış JSON ile yazar", () => {
    const sink = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const logger = new ConsoleLogger({}, sink);

    logger.info("merhaba", { requestId: "abc" });

    expect(sink.info).toHaveBeenCalledTimes(1);
    const [payload] = sink.info.mock.calls[0] as [string];
    const parsed = JSON.parse(payload);
    expect(parsed.level).toBe("info");
    expect(parsed.message).toBe("merhaba");
    expect(parsed.requestId).toBe("abc");
    expect(typeof parsed.time).toBe("string");
  });

  it("child() bağlamaları birleştirir ve üst logger'ı etkilemez", () => {
    const sink = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const parent = new ConsoleLogger({ module: "knowledge-engine" }, sink);
    const child = parent.child({ requestId: "xyz" });

    child.warn("dikkat");
    parent.warn("üst seviye");

    const childPayload = JSON.parse(sink.warn.mock.calls[0][0] as string);
    const parentPayload = JSON.parse(sink.warn.mock.calls[1][0] as string);

    expect(childPayload.requestId).toBe("xyz");
    expect(childPayload.module).toBe("knowledge-engine");
    expect(parentPayload.requestId).toBeUndefined();
  });
});
