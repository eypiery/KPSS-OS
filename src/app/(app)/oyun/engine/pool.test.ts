import { describe, expect, it } from "vitest";
import {
  buildLessonCandidates,
  buildPool,
  classifyShape,
  filterByScope,
  materializeRun,
  normalizeAnswer,
  timeLimitFor,
  type PlayableLesson,
  type PlayableSection,
} from "./pool";
import { RUN_LENGTH } from "./types";

function section(step: number, question: string, answer: string, extra: Partial<PlayableSection> = {}): PlayableSection {
  return {
    step,
    title: `Bölüm ${step}`,
    rule: `Kural ${step}`,
    challenge: { question, answer },
    whyWrong: null,
    ...extra,
  };
}

function lesson(sections: PlayableSection[], overrides: Partial<PlayableLesson> = {}): PlayableLesson {
  return {
    subjectSlug: "tarih",
    subjectLabel: "Tarih",
    topicSlug: "TAR-11-ataturk-inkilaplari",
    topicTitle: "Atatürk İnkılapları",
    sections,
    ...overrides,
  };
}

/** Gerçek içerikten (TAR-11) alınmış yıl cevaplı bölümler. */
const yearLesson = lesson([
  section(1, "Türk Dil Kurumu hangi yılda kurulmuştur?", "1932."),
  section(2, "Serbest Cumhuriyet Fırkası hangi yılda kurulmuştur?", "1930."),
  section(3, "Şapka Kanunu hangi yılda gerçekleşmiştir?", "1925."),
  section(4, "Türk Tarih Kurumu hangi yılda kurulmuştur?", "1931."),
  section(5, "Harf İnkılabı hangi yılda yapılmıştır?", "1928."),
]);

describe("normalizeAnswer", () => {
  it("noktalama, tırnak ve fazla boşluğu temizler", () => {
    expect(normalizeAnswer("  “Asya (Büyük) Hun Devleti.”  ")).toBe("asya büyük hun devleti");
  });

  it("Türkçe küçük harf kuralını uygular", () => {
    expect(normalizeAnswer("İSTANBUL")).toBe("istanbul");
  });
});

describe("classifyShape", () => {
  it.each([
    ["1932.", "yil"],
    ["1 Kasım 1922.", "tarih"],
    ["Yaklaşık 16 ay.", "sayi"],
    ["İzmir İktisat Kongresi.", "metin"],
    ["Kadın-erkek eşitliği (evlilik, boşanma, miras).", "metin"],
  ] as const)("%s → %s", (answer, expected) => {
    expect(classifyShape(answer)).toBe(expected);
  });
});

describe("timeLimitFor", () => {
  it("kısa sorularda alt sınırda kalır", () => {
    expect(timeLimitFor("1932?", ["a", "b", "c", "d"])).toBe(20_000);
  });

  it("uzun okumalı sorularda süreyi artırır ama tavanı aşmaz", () => {
    const long = "x".repeat(2000);
    expect(timeLimitFor(long, [long, long, long, long])).toBe(45_000);
  });

  it("orta uzunlukta okuma payı verir", () => {
    const limit = timeLimitFor("Tevhid-i Tedrisat Kanunu'nun temel işlevi nedir?", [
      "Tüm okulları Millî Eğitim'e bağlayarak öğretim birliğini sağlamak.",
      "Kadın-erkek eşitliğini sağlamak.",
      "Latin alfabesine geçişi hızlandırmak.",
      "Ekonomik yol haritasını belirlemek.",
    ]);
    expect(limit).toBeGreaterThan(20_000);
    expect(limit).toBeLessThanOrEqual(45_000);
  });
});

describe("buildLessonCandidates — içerik sadakati", () => {
  it("her çeldirici, AYNI dersin gerçek bir cevabıdır (uydurma şık yok)", () => {
    const authored = new Set(yearLesson.sections.map((s) => s.challenge!.answer));
    const candidates = buildLessonCandidates(yearLesson);

    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(authored.has(candidate.correct)).toBe(true);
      for (const distractor of candidate.distractors) {
        expect(authored.has(distractor)).toBe(true);
      }
    }
  });

  it("soru ve doğru cevabı kaynaktan birebir alır", () => {
    const [first] = buildLessonCandidates(yearLesson);
    expect(first.prompt).toBe("Türk Dil Kurumu hangi yılda kurulmuştur?");
    expect(first.correct).toBe("1932.");
  });

  it("en az 3 uyumlu çeldirici yoksa soruyu havuza HİÇ eklemez", () => {
    const thin = lesson([
      section(1, "Saltanat hangi tarihte kaldırılmıştır?", "1 Kasım 1922."),
      section(2, "Bir yıl sorusu?", "1930."),
      section(3, "Uzun bir cevap gerektiren soru nedir?", "Tüm okulları Millî Eğitim'e bağlamak."),
    ]);
    expect(buildLessonCandidates(thin)).toEqual([]);
  });

  it("biçimi uymayan cevapları çeldirici olarak kullanmaz", () => {
    const mixed = lesson([
      section(1, "Türk Dil Kurumu hangi yılda kurulmuştur?", "1932."),
      section(2, "Bir yıl?", "1930."),
      section(3, "Başka bir yıl?", "1925."),
      section(4, "Başka bir yıl daha?", "1928."),
      section(5, "Medeni Kanun'un getirdiği yenilik nedir?", "Kadın-erkek eşitliği."),
    ]);

    const [first] = buildLessonCandidates(mixed);
    expect(first.distractors).not.toContain("Kadın-erkek eşitliği.");
    expect(first.distractors.every((text) => classifyShape(text) === "yil")).toBe(true);
  });

  it("aynı metinli cevabı çeldirici yapmaz (iki doğru şık olmaz)", () => {
    const duplicated = lesson([
      section(1, "Serbest Cumhuriyet Fırkası hangi yılda kurulmuştur?", "1930."),
      section(2, "Kadınlar hangi yıl belediye seçimine katıldı?", "1930"),
      section(3, "Bir yıl?", "1925."),
      section(4, "Başka bir yıl?", "1928."),
      section(5, "Başka bir yıl daha?", "1931."),
    ]);

    const [first] = buildLessonCandidates(duplicated);
    expect(first.distractors.map(normalizeAnswer)).not.toContain("1930");
  });

  it("açıklama olarak yazılmış 'sık yapılan hata'yı tercih eder, yoksa kuralı kullanır", () => {
    const withMisconception = lesson([
      section(1, "Türk Dil Kurumu hangi yılda kurulmuştur?", "1932.", { whyWrong: "TDK ile TTK karıştırılır." }),
      section(2, "Bir yıl?", "1930."),
      section(3, "Başka bir yıl?", "1925."),
      section(4, "Başka bir yıl daha?", "1928."),
    ]);

    const [first, second] = buildLessonCandidates(withMisconception);
    expect(first.explanation).toEqual({ kind: "hata", text: "TDK ile TTK karıştırılır." });
    expect(second.explanation).toEqual({ kind: "kural", text: "Kural 2" });
  });

  it("mini soru içermeyen bölümleri atlar", () => {
    const partial = lesson([
      { step: 1, title: "Anlatım", rule: "Kural 1", challenge: null, whyWrong: null },
      section(2, "Bir yıl?", "1930."),
      section(3, "Başka bir yıl?", "1925."),
      section(4, "Başka bir yıl daha?", "1928."),
      section(5, "Bir yıl daha?", "1931."),
    ]);
    expect(buildLessonCandidates(partial).map((c) => c.id)).not.toContain("TAR-11-ataturk-inkilaplari#1");
  });

  it("kararlı kimlik üretir", () => {
    expect(buildLessonCandidates(yearLesson)[0].id).toBe("TAR-11-ataturk-inkilaplari#1");
  });
});

describe("filterByScope", () => {
  const pool = buildPool([
    yearLesson,
    lesson(yearLesson.sections, {
      subjectSlug: "cografya",
      subjectLabel: "Coğrafya",
      topicSlug: "COG-06-turkiyede-nufus",
      topicTitle: "Türkiye'de Nüfus",
    }),
  ]);

  it("karışık modda tüm havuzu döndürür", () => {
    expect(filterByScope(pool, { mode: "karisik" })).toHaveLength(pool.length);
  });

  it("ders modunda yalnızca o dersi döndürür", () => {
    const scoped = filterByScope(pool, { mode: "ders", subjectSlug: "cografya" });
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((item) => item.subjectSlug === "cografya")).toBe(true);
  });

  it("konu modunda yalnızca o konuyu döndürür", () => {
    const scoped = filterByScope(pool, {
      mode: "konu",
      subjectSlug: "tarih",
      topicSlug: "TAR-11-ataturk-inkilaplari",
    });
    expect(scoped.every((item) => item.topicSlug === "TAR-11-ataturk-inkilaplari")).toBe(true);
  });
});

describe("materializeRun", () => {
  const wideLesson = lesson(
    Array.from({ length: 24 }, (_, i) => section(i + 1, `${1900 + i} yılında ne oldu?`, `${1900 + i}.`)),
  );
  const pool = buildPool([wideLesson]);

  it("turu tam olarak 10 soruyla sınırlar", () => {
    const run = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-a");
    expect(run.items).toHaveLength(RUN_LENGTH);
  });

  it("aynı tur içinde soru tekrarı olmaz", () => {
    const run = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-a");
    expect(new Set(run.items.map((item) => item.id)).size).toBe(RUN_LENGTH);
  });

  it("aynı runId aynı turu üretir (sunucu sonradan yeniden kurabilir)", () => {
    const a = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-a");
    const b = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-a");
    expect(b).toEqual(a);
  });

  it("farklı runId farklı tur üretir", () => {
    const a = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-a");
    const b = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-b");
    expect(b.items.map((i) => i.id)).not.toEqual(a.items.map((i) => i.id));
  });

  it("her soruda 4 benzersiz şık vardır ve correctIndex doğru metni gösterir", () => {
    const run = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-c");
    const byId = new Map(pool.map((candidate) => [candidate.id, candidate]));

    for (const item of run.items) {
      expect(item.options).toHaveLength(4);
      expect(new Set(item.options.map(normalizeAnswer)).size).toBe(4);
      expect(item.correctIndex).toBeGreaterThanOrEqual(0);
      expect(item.options[item.correctIndex]).toBe(byId.get(item.id)!.correct);
    }
  });

  it("her şık kaynak içerikte gerçekten yazılmış bir cevaptır", () => {
    const authored = new Set(wideLesson.sections.map((s) => s.challenge!.answer));
    const run = materializeRun(pool, { mode: "karisik" }, "Karışık", "run-d");

    for (const item of run.items) {
      for (const option of item.options) {
        expect(authored.has(option)).toBe(true);
      }
    }
  });

  it("havuz turdan küçükse eldeki kadarını döndürür, soru uydurmaz", () => {
    const small = buildPool([
      lesson(Array.from({ length: 4 }, (_, i) => section(i + 1, `${1900 + i}?`, `${1900 + i}.`))),
    ]);
    const run = materializeRun(small, { mode: "karisik" }, "Karışık", "run-e");
    expect(run.items).toHaveLength(4);
  });

  it("aynı konudan gelen sorular mümkün olduğunca ayrılır", () => {
    const many = buildPool([
      wideLesson,
      lesson(
        Array.from({ length: 24 }, (_, i) => section(i + 1, `${2000 + i}?`, `${2000 + i}.`)),
        { topicSlug: "TAR-12-ataturk-ilkeleri", topicTitle: "Atatürk İlkeleri" },
      ),
    ]);
    const run = materializeRun(many, { mode: "karisik" }, "Karışık", "run-f");

    let longestStreak = 1;
    let streak = 1;
    for (let i = 1; i < run.items.length; i += 1) {
      streak = run.items[i].topicSlug === run.items[i - 1].topicSlug ? streak + 1 : 1;
      longestStreak = Math.max(longestStreak, streak);
    }
    expect(longestStreak).toBeLessThanOrEqual(2);
  });

  it("kapsam etiketini ve konuya dönüş bağlantısını taşır", () => {
    const run = materializeRun(pool, { mode: "ders", subjectSlug: "tarih" }, "Tarih", "run-g");
    expect(run.scopeLabel).toBe("Tarih");
    expect(run.items[0].href).toBe("/notlar/tarih/TAR-11-ataturk-inkilaplari");
  });
});
