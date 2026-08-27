import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createNotesApp, type NotesAppInstance } from "../app.js";
import { InMemoryNotesRepository } from "../adapters/in-memory-notes-adapter.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type { NoteDto, NoteListResponse, NotesMetaDto } from "@kpss/contracts";

describe("NOTES-SERVICE-EXTRACT-A: Personal Study Notes API Independent Tests", () => {
  let app: NotesAppInstance;
  let inMemoryRepo: InMemoryNotesRepository;
  let testVerifier: TestTokenVerifier;
  let baseUrl: string;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";

  const tokenA = "test-jwt-token-notes-user-a-111";
  const tokenB = "test-jwt-token-notes-user-b-222";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(tokenA, {
      sub: USER_A_ID,
      email: "student_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(tokenB, {
      sub: USER_B_ID,
      email: "student_b@kpss.test",
      role: "authenticated",
    });

    inMemoryRepo = new InMemoryNotesRepository();

    app = createNotesApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-notes-api-test",
      },
      verifier: testVerifier,
      repository: inMemoryRepo,
    });

    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    inMemoryRepo.clear();
  });

  it("1. Health & Meta endpoints work properly", async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("notes-api");

    const liveRes = await fetch(`${baseUrl}/health/live`);
    expect(liveRes.status).toBe(200);

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    expect(readyRes.status).toBe(200);

    const metaRes = await fetch(`${baseUrl}/v1/meta`);
    expect(metaRes.status).toBe(200);
    const metaJson = (await metaRes.json()) as NotesMetaDto;
    expect(metaJson.service).toBe("kpss-notes-api");
    expect(metaJson.capabilities.notesCrud).toBe(true);
  });

  it("2. Protected endpoints reject unauthenticated requests", async () => {
    const listRes = await fetch(`${baseUrl}/v1/notes`);
    expect(listRes.status).toBe(401);

    const postRes = await fetch(`${baseUrl}/v1/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Deneme", content: "Not içeriği" }),
    });
    expect(postRes.status).toBe(401);
  });

  it("3. User A can create a personal note with subject, topic, and tags", async () => {
    const postRes = await fetch(`${baseUrl}/v1/notes`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Tarih - İnkılap Tarihi Notları",
        content: "Amasya Genelgesi maddeleri ve önemi...",
        subjectId: "tarih",
        topicId: "TAR-05",
        tags: ["tarih", "genelgeler", "onemli"],
        isPinned: true,
      }),
    });

    expect(postRes.status).toBe(200);
    const note = (await postRes.json()) as NoteDto;
    expect(note.id).toBeDefined();
    expect(note.userId).toBe(USER_A_ID);
    expect(note.title).toBe("Tarih - İnkılap Tarihi Notları");
    expect(note.subjectId).toBe("tarih");
    expect(note.topicId).toBe("TAR-05");
    expect(note.tags).toEqual(["tarih", "genelgeler", "onemli"]);
    expect(note.isPinned).toBe(true);
  });

  it("4. User A can read own note by ID", async () => {
    const created = await inMemoryRepo.createNote(USER_A_ID, {
      title: "Matematik Formülleri",
      content: "Temel kavramlar formül dökümü",
      subjectId: "matematik",
    });

    const getRes = await fetch(`${baseUrl}/v1/notes/${created.id}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(getRes.status).toBe(200);
    const note = (await getRes.json()) as NoteDto;
    expect(note.id).toBe(created.id);
    expect(note.title).toBe("Matematik Formülleri");
  });

  it("5. IDOR Protection: User B cannot read, update, or delete User A note", async () => {
    const userANote = await inMemoryRepo.createNote(USER_A_ID, {
      title: "Özel Not User A",
      content: "Gizli çalışma notu",
    });

    // User B attempts to read User A's note
    const readRes = await fetch(`${baseUrl}/v1/notes/${userANote.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(readRes.status).toBe(404);

    // User B attempts to update User A's note
    const updateRes = await fetch(`${baseUrl}/v1/notes/${userANote.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokenB}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Hacklendi" }),
    });
    expect(updateRes.status).toBe(404);

    // User B attempts to delete User A's note
    const deleteRes = await fetch(`${baseUrl}/v1/notes/${userANote.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(deleteRes.status).toBe(404);

    // Verify note is intact
    const original = await inMemoryRepo.getNoteById(USER_A_ID, userANote.id);
    expect(original).not.toBeNull();
    expect(original!.title).toBe("Özel Not User A");
  });

  it("6. User A can update own note", async () => {
    const created = await inMemoryRepo.createNote(USER_A_ID, {
      title: "Eski Başlık",
      content: "Eski İçerik",
      isPinned: false,
    });

    const patchRes = await fetch(`${baseUrl}/v1/notes/${created.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Yeni Başlık",
        isPinned: true,
      }),
    });

    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as NoteDto;
    expect(updated.title).toBe("Yeni Başlık");
    expect(updated.content).toBe("Eski İçerik");
    expect(updated.isPinned).toBe(true);
  });

  it("7. User A can delete own note", async () => {
    const created = await inMemoryRepo.createNote(USER_A_ID, {
      title: "Silinecek Not",
      content: "Silinecek içerik",
    });

    const deleteRes = await fetch(`${baseUrl}/v1/notes/${created.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    expect(deleteRes.status).toBe(200);
    const delJson = await deleteRes.json();
    expect(delJson.success).toBe(true);

    const check = await inMemoryRepo.getNoteById(USER_A_ID, created.id);
    expect(check).toBeNull();
  });

  it("8. Filtering, search, and pagination in listNotes", async () => {
    await inMemoryRepo.createNote(USER_A_ID, {
      title: "Türkçe Ses Bilgisi",
      content: "Ünlü düşmesi kuralları",
      subjectId: "turkce",
      tags: ["turkce", "gramer"],
      isPinned: true,
    });
    await inMemoryRepo.createNote(USER_A_ID, {
      title: "Matematik Problemler",
      content: "Hız ve hareket problemleri",
      subjectId: "matematik",
      tags: ["matematik", "problem"],
      isPinned: false,
    });
    await inMemoryRepo.createNote(USER_A_ID, {
      title: "Tarih Osmanlı",
      content: "Kuruluş dönemi padişahları",
      subjectId: "tarih",
      tags: ["tarih"],
      isPinned: false,
    });

    // Subject filter
    const subRes = await fetch(`${baseUrl}/v1/notes?subjectId=turkce`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const subJson = (await subRes.json()) as NoteListResponse;
    expect(subJson.items.length).toBe(1);
    expect(subJson.items[0].subjectId).toBe("turkce");

    // Search
    const searchRes = await fetch(`${baseUrl}/v1/notes?search=hareket`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const searchJson = (await searchRes.json()) as NoteListResponse;
    expect(searchJson.items.length).toBe(1);
    expect(searchJson.items[0].title).toBe("Matematik Problemler");

    // Pinned sorting
    const allRes = await fetch(`${baseUrl}/v1/notes`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const allJson = (await allRes.json()) as NoteListResponse;
    expect(allJson.totalCount).toBe(3);
    expect(allJson.items[0].isPinned).toBe(true);
  });

  it("9. Input validation rejects invalid payloads", async () => {
    // Empty title
    const emptyTitleRes = await fetch(`${baseUrl}/v1/notes`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "", content: "abc" }),
    });
    expect(emptyTitleRes.status).toBe(400);

    // Too many tags (> 10)
    const tooManyTagsRes = await fetch(`${baseUrl}/v1/notes`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenA}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Test",
        content: "abc",
        tags: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"],
      }),
    });
    expect(tooManyTagsRes.status).toBe(400);
  });
});
