import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestAuthUser,
  deleteTestAuthUser,
  tryConnect,
} from "@/db/__tests__/test-db";
import {
  askAiCoachCore,
  createAiThreadCore,
  deleteAiThreadCore,
  getAiThreadMessagesCore,
} from "../coach";
import { AiThreadNotFoundError } from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { startAiTestHarness, type AiHarness } from "@/test/ai-integration-harness";

let dbAvailable = false;
let userA: string;
let userB: string;
let h: AiHarness;

beforeAll(async () => {
  const s = await tryConnect();
  dbAvailable = s !== null;
  if (!dbAvailable) return;
  await s?.end({ timeout: 1 });

  h = await startAiTestHarness();
  userA = await createTestAuthUser();
  userB = await createTestAuthUser();
});

afterAll(async () => {
  if (h) await h.close();
  if (userA) await deleteTestAuthUser(userA).catch(() => {});
  if (userB) await deleteTestAuthUser(userB).catch(() => {});
});

describe("AI Coach Auth, IDOR & Boundary Integration Tests", () => {
  it("kullanıcı A başka bir kullanıcının (B) thread'ini okuyamaz (IDOR koruması)", async () => {
    if (!dbAvailable) return;

    // User B thread oluşturur
    const threadB = await createAiThreadCore(userB, "User B Özel Konuşması");

    // User A User B'nin thread mesajlarını okumayı dener -> Hata almalıdır
    await expect(
      getAiThreadMessagesCore(userA, threadB.id),
    ).rejects.toThrow(AiThreadNotFoundError);
  });

  it("kullanıcı A başka bir kullanıcının (B) thread'ine mesaj gönderemez", async () => {
    if (!dbAvailable) return;

    const threadB = await createAiThreadCore(userB, "User B Thread");
    const fakeProvider = new FakeAiProvider();

    // User A User B'nin thread'ine soru sormayı dener
    await expect(
      askAiCoachCore(
        userA,
        { threadId: threadB.id, message: "Araya sızma mesajı" },
        fakeProvider,
      ),
    ).rejects.toThrow(AiThreadNotFoundError);
  });

  it("kullanıcı A başka bir kullanıcının (B) thread'ini silemez", async () => {
    if (!dbAvailable) return;

    const threadB = await createAiThreadCore(userB, "User B Thread 2");

    await expect(
      deleteAiThreadCore(userA, threadB.id),
    ).rejects.toThrow(AiThreadNotFoundError);
  });
});
