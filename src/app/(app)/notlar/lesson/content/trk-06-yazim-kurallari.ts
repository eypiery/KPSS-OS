import {
  CapitalizationDiagram,
  CompoundWordDiagram,
  DeDaApostropheTrapDiagram,
  DeDaBaglacVsEkDiagram,
  DeDaWorkedDiagram,
  FinalWrongRightWorkedDiagram,
  KiBaglacVsEkDiagram,
  KiExceptionDiagram,
  ProperNounSuffixTrapDiagram,
  QuestionMiDiagram,
} from "../diagrams/yazim-kurallari-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-06-yazim-kurallari.md'den elle türetildi (bilgi kaybı yok).
 * 4 alt konu (TRK-06.1 Büyük Harfler, TRK-06.2 Birleşik Sözcükler,
 * TRK-06.3 'de/da' ve 'ki', TRK-06.4 Sayı ve Kısaltmalar).
 * Sprint direktifi: yanlış örnek → neden yanlış → doğrusu → mini challenge.
 * Pattern sırası: rule-first(1) → worked-question(2) → rule-first(3) →
 * misconception(4) → worked-question(5) → rule-first(6) → misconception(7)
 * → rule-first(8) → rule-first(9) → worked-question(10) — art arda en
 * fazla 2 aynı pattern (8,9).
 */
export const trk06YazimKurallariLesson: LessonContent = {
  hero: {
    title: "Yazım Kuralları",
    oneLiner:
      "TDK Yazım Kılavuzu'na dayanan, pratikle kolay kazanılan bir konu. Her kuralın anahtarı aynı: yanlış yazımı gör, nedenini anla, doğrusunu üret.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Büyük Harf Kullanımı",
      pattern: "rule-first",
      rule: "Cümle başı ve ÖZEL ADLAR büyük harfle başlar (Ahmet, Ankara, Türkçe). Özel ada gelen ÇEKİM eki kesme işaretiyle ayrılır (Ankara'da, Ahmet'in).",
      why: [
        "Özel adlar, genel bir kavramı değil belirli, tek bir varlığı gösterdiği için büyük harfle yazılarak cümledeki diğer sözcüklerden ayırt edilir.",
        "Özel ada bir çekim eki (durum, iyelik gibi) eklendiğinde, adın kendisiyle ekin karışmaması için araya kesme işareti konur.",
        "Kurum ve kuruluş adlarının her sözcüğü de aynı mantıkla büyük harfle başlar (Türk Dil Kurumu).",
      ],
      diagram: CapitalizationDiagram(),
      diagramCaption: "Cümle başı ve özel adlar büyük harf; özel ada gelen çekim eki kesmeyle ayrılır (Ankara'da).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"türk dil kurumu\" ifadesi doğru yazılmış mıdır?",
        solutionLines: ["Kurum adının her sözcüğü büyük harfle başlamalıdır."],
        answer: "Hayır, doğrusu \"Türk Dil Kurumu\"dur.",
      },
      miniConclusion: "Özel adlar büyük harfle başlar, çekim eki kesmeyle ayrılır. Şimdi bu kesme kuralının bir istisnasına, yapım ekine bakalım.",
      miniChallenge: {
        question: "\"ankara'da\" ifadesindeki eksik nedir?",
        answer: "\"Ankara\" büyük harfle başlamalıydı: \"Ankara'da\".",
      },
    },
    {
      step: 2,
      title: "Özel Ad Ekleri Tuzağı",
      pattern: "worked-question",
      bridge: "\"Türk'çe\" mi yoksa \"Türkçe\" mi doğrudur? İkisi de özel bir addan türüyor gibi görünüyor.",
      rule: "\"Türk'çe\" YANLIŞTIR. Doğrusu \"Türkçe\"dir — çünkü \"-çe\" bir YAPIM ekidir (yeni bir sözcük türetir) ve yapım ekleri kesme İLE AYRILMAZ; yalnızca ÇEKİM ekleri (Ankara'da gibi) kesme alır.",
      why: [
        "\"Türk\" özel bir addır, ama \"-çe\" eklenince \"Türkçe\" artık bir dilin adı olan YENİ bir sözcüktür — bu bir yapım ekidir.",
        "Yapım ekleri, kelimenin anlamını temelden değiştirdiği için kesmeyle ayrılmaz; sanki kelimenin kalıcı bir parçası hâline gelir.",
        "Çekim ekleri ise (Ankara'da, Ahmet'in gibi) kelimenin anlamını değiştirmez, yalnızca durumunu belirtir; bu yüzden kesmeyle ayrılır.",
      ],
      diagram: ProperNounSuffixTrapDiagram(),
      diagramCaption: "\"Türk'çe\" yanlış (yapım eki, kesme yok). \"Türkçe\" doğru.",
      badges: ["en-cok-karistirilan"],
      example: {
        prompt: "\"Avrupa'lı\" mı yoksa \"Avrupalı\" mı doğrudur?",
        solutionLines: ["\"-lı\" bir yapım ekidir, yeni bir sözcük (kişi/millet adı) türetir."],
        answer: "\"Avrupalı\" doğrudur (kesme yok).",
      },
      miniConclusion: "Yapım eki kesme almaz, yalnızca çekim eki alır. Şimdi konunun en kritik kuralına, \"de/da\" yazımına geçelim.",
      miniChallenge: {
        question: "\"İstanbul'lu\" mu \"İstanbullu\" mu doğrudur?",
        answer: "\"İstanbullu\" doğrudur (yapım eki, kesme yok).",
      },
    },
    {
      step: 3,
      title: "\"de/da\" Bağlaç mı Ek mi?",
      pattern: "rule-first",
      bridge: "\"Sen de gel\" ile \"evde\" içindeki \"de\" aynı şey midir?",
      rule: "Sözcük cümleden ÇIKARILDIĞINDA anlam BOZULMUYORSA \"de/da\" BAĞLAÇTIR (ayrı yazılır). Anlam BOZULUYORSA bulunma durumu EKİDİR (bitişik yazılır).",
      why: [
        "\"Sen de gel\" cümlesinden \"de\" çıkarılırsa \"Sen gel\" kalır — anlam bozulmaz, bu yüzden \"de\" bir BAĞLAÇTIR.",
        "\"evde\" sözcüğünden \"-de\" çıkarılırsa yalnızca \"ev\" kalır ve cümledeki KONUM bilgisi kaybolur — bu yüzden bu bir EKTİR.",
        "Bu çıkarma testi, \"de/da\"nın bağlaç mı ek mi olduğunu belirlemenin en güvenilir yoludur.",
      ],
      diagram: DeDaBaglacVsEkDiagram(),
      diagramCaption: "\"Sen de gel\"→\"Sen gel\" (bozulmaz, bağlaç). \"evde\"→\"ev\" (bozulur, ek).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Kitap da güzeldi.\" cümlesinden \"da\" çıkarılırsa anlam bozulur mu?",
        solutionLines: ["\"Kitap güzeldi\" hâlâ anlamlı bir cümledir."],
        answer: "Hayır, bozulmaz — \"da\" bağlaçtır, ayrı yazılır.",
      },
      miniConclusion: "Çıkarma testi bağlaç-ek ayrımını netleştirir. Şimdi bağlaç \"de/da\"nın kesme işareti ve benzeşme konusundaki iki tuzağına bakalım.",
      miniChallenge: {
        question: "\"Sınıfta\" sözcüğündeki \"-ta\" bağlaç mıdır, ek midir?",
        answer: "Ek (bitişik yazılır; çıkarılırsa \"sınıf\" kalır, konum bilgisi kaybolur).",
      },
    },
    {
      step: 4,
      title: "\"de/da\" Kesme İşareti ve Benzeşme Tuzağı",
      pattern: "misconception",
      bridge: "\"Ali'de geldi\" ve \"kitap ta güzel\" — bu iki yazım doğru mudur?",
      rule: "İkisi de YANLIŞTIR. Bağlaç \"de/da\" KESME İŞARETİYLE AYRILMAZ (\"Ali de geldi\" doğrudur) ve ASLA \"te/ta\" OLMAZ (\"kitap da güzel\" doğrudur, sertleşmez).",
      why: [
        "\"Ali'de geldi\" yazımı, bağlacı özel ada bitişik bir ek gibi göstererek kesme işareti kullanır — ama bağlaç özel adın eki DEĞİLDİR.",
        "Bağlaç \"de/da\" yalnızca BÜYÜK ünlü uyumuna (kalınlık-incelik) uyar; ünsüz benzeşmesine (sertleşmeye) uğramadığından \"te/ta\" biçimini ASLA almaz.",
        "Bu iki kural, bağlacın bir EK olmadığını, bağımsız bir sözcük olduğunu gösteren en güçlü kanıtlardır.",
      ],
      diagram: DeDaApostropheTrapDiagram(),
      diagramCaption: "\"Ali'de geldi\" ve \"kitap ta\" yanlış; \"Ali de geldi\" ve \"kitap da\" doğru.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'de/da' bağlacı da diğer ekler gibi kesme alabilir ve sert ünsüzden sonra 'te/ta' olarak sertleşebilir.\"",
        whyWrong: "Bağlaç \"de/da\" bir EK DEĞİLDİR, bağımsız bir sözcüktür. Bu yüzden ne kesme işareti alır ne de ünsüz benzeşmesine (sertleşmeye) uğrar; her zaman \"de\" veya \"da\" biçiminde, ayrı ve kesmesiz yazılır.",
      },
      example: {
        prompt: "\"Ahmet te geldi.\" yazımı doğru mudur?",
        solutionLines: ["Bağlaç \"te/ta\" biçimini almaz."],
        answer: "Hayır, doğrusu \"Ahmet de geldi\"dir.",
      },
      miniConclusion: "Bağlaç \"de/da\" kesme almaz ve asla sertleşmez. Şimdi bu ayrımı tam bir cümlede birlikte uygulayalım.",
      miniChallenge: {
        question: "\"Çocuk ta geldi.\" yazımı doğru mudur?",
        answer: "Hayır, doğrusu \"Çocuk da geldi\"dir (bağlaç sertleşmez).",
      },
    },
    {
      step: 5,
      title: "\"de/da\" Ayrımını Cümlede Uygulama",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Ahmet de sınıfta ödevini yaptı.\" cümlesinde iki farklı \"de/da\" türü bir arada mı?",
      rule: "Aynı cümlede birden fazla \"de/da\" geçebilir ve her biri AYRI AYRI test edilmelidir; biri bağlaç biri ek olabilir.",
      why: [
        "\"Ahmet DE\" ifadesindeki \"de\" çıkarılırsa \"Ahmet sınıfta ödevini yaptı\" kalır — anlam bozulmaz, bu bir BAĞLAÇTIR.",
        "\"sınıf-TA\" ifadesindeki \"-ta\" çıkarılırsa \"sınıf ödevini yaptı\" kalır — konum bilgisi kaybolur, bu bir EKTİR.",
        "Bu örnek, aynı cümlede geçen her \"de/da\"nın kendi başına, bağımsız olarak test edilmesi gerektiğini gösterir.",
      ],
      diagram: DeDaWorkedDiagram(),
      diagramCaption: "\"Ahmet de\" (çıkar, bozulmaz → bağlaç) + \"sınıfta\" (çıkar, bozulur → ek).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Biz de evde film izledik.\" cümlesindeki iki \"de\"den hangisi bağlaç, hangisi ektir?",
        solutionLines: ["\"Biz de\" çıkarılınca bozulmaz (bağlaç); \"ev-de\" çıkarılınca konum bilgisi kaybolur (ek)."],
        answer: "\"Biz de\" bağlaç (ayrı); \"evde\" ek (bitişik).",
      },
      miniConclusion: "Her \"de/da\" cümlede ayrı ayrı test edilmelidir. Şimdi benzer bir ayrımı \"ki\" için yapalım.",
      miniChallenge: {
        question: "\"Sen de kitapta yazdıklarını okudun mu?\" cümlesindeki iki \"de/da\"dan hangisi ayrı yazılır?",
        answer: "\"Sen de\" ayrı yazılır (bağlaç); \"kitapta\" bitişik yazılır (ek).",
      },
    },
    {
      step: 6,
      title: "\"ki\" Bağlaç mı Ek mi?",
      pattern: "rule-first",
      bridge: "\"Duydum ki gelmişsin\" ile \"seninki\" içindeki \"ki\" aynı işlevi mi görür?",
      rule: "Bağlaç olan \"ki\" AYRI yazılır (\"Duydum ki gelmişsin\"). İlgi zamiri/sıfat yapan \"-ki\" ise BİTİŞİK yazılır (seninki, akşamki).",
      why: [
        "\"Duydum ki gelmişsin\" cümlesinde \"ki\" iki ayrı yargıyı (duydum / gelmişsin) birbirine BAĞLAR — bu bir bağlaçtır.",
        "\"seninki\" sözcüğünde ise \"-ki\", \"senin\" zamirine eklenerek yeni bir kelime oluşturur — bu bir EKTİR ve isme/zamire bitişir.",
        "Bağlaç cümleler arasında bir köprü kurarken, ek doğrudan bir sözcüğün parçası hâline gelir.",
      ],
      diagram: KiBaglacVsEkDiagram(),
      diagramCaption: "\"Duydum ki\" bağlaç, ayrı. \"seninki, akşamki\" ek, bitişik.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Sınavı geçen sınıfınki daha çalışkandı.\" cümlesindeki \"-ki\" bağlaç mıdır, ek midir?",
        solutionLines: ["\"Sınıfın\" zamirine/adına eklenmiş, yeni bir kavram oluşturmuş."],
        answer: "Ek (bitişik) — ilgi zamiri işlevindedir.",
      },
      miniConclusion: "Bağlaç \"ki\" ayrı, ilgi zamiri \"-ki\" bitişiktir. Şimdi bu genel kuralın kalıplaşmış istisnalarına bakalım.",
      miniChallenge: {
        question: "\"Öyle yoruldum ki uyuyakaldım.\" cümlesindeki \"ki\" nasıl yazılır?",
        answer: "Ayrı yazılır (bağlaçtır, iki yargıyı bağlıyor).",
      },
    },
    {
      step: 7,
      title: "Kalıplaşmış \"ki\"ler İstisnası",
      pattern: "misconception",
      bridge: "\"Bağlaç ki her zaman ayrı yazılır\" kuralına \"çünkü\", \"belki\", \"sanki\" de uyar mı?",
      rule: "\"Çünkü, belki, sanki, halbuki, mademki, oysaki\" KALIPLAŞMIŞ birleşik sözcüklerdir ve her zaman BİTİŞİK yazılır; bu, \"bağlaç ki ayrı yazılır\" kuralının İSTİSNASIDIR.",
      why: [
        "Bu sözcükler tarihsel olarak \"ki\" ile birleşip ayrı bir sözcük hâline gelmiştir; artık bağımsız bir \"ki\" bağlacı olarak ele alınmazlar.",
        "\"Genel kuralın istisnası olan kalıp\" olduklarından, bunlarda \"çıkarma testi\" ya da \"bağlaç mı ek mi\" analizi UYGULANMAZ — doğrudan ezberlenmesi gereken bir liste gibi ele alınırlar.",
        "\"Bağlaç ki her zaman ayrı yazılır\" genellemesini bu altı kalıba uygulamaya çalışmak yanlış sonuç verir.",
      ],
      diagram: KiExceptionDiagram(),
      diagramCaption: "Çünkü, belki, sanki, halbuki, mademki, oysaki — kalıcı olarak bitişik (istisna).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Ki' bağlacı her zaman ayrı yazıldığına göre 'çünkü' de aslında 'çün kü' şeklinde ayrı yazılmalıdır.\"",
        whyWrong: "\"Çünkü\" ve benzerleri (belki, sanki, halbuki, mademki, oysaki) KALIPLAŞMIŞ birleşik sözcüklerdir; bağlaç \"ki\" kuralının kapsamına GİRMEZLER ve her zaman bitişik yazılırlar.",
      },
      example: {
        prompt: "\"Mademki\" sözcüğü nasıl yazılır?",
        solutionLines: ["Kalıplaşmış bir birleşik sözcüktür."],
        answer: "Bitişik: \"mademki\".",
      },
      miniConclusion: "Altı kalıp bitişik yazılır, genel kuralın istisnasıdır. Şimdi soru eki \"mi\"nin yazımına bakalım.",
      miniChallenge: {
        question: "\"Halbuki\" ayrı mı bitişik mi yazılır?",
        answer: "Bitişik (kalıplaşmış istisna).",
      },
    },
    {
      step: 8,
      title: "Soru Eki \"mi\"",
      pattern: "rule-first",
      bridge: "\"Güzelmi?\" mi yoksa \"Güzel mi?\" mi doğrudur?",
      rule: "Soru eki \"mi/mı/mu/mü\" HER ZAMAN AYRI yazılır ve kendinden ÖNCEKİ sözcüğün ünlüsüne uyar; ama kendinden SONRAKİ kişi ekiyle BİTİŞİR (\"Gelecek misin?\").",
      why: [
        "\"Güzelmi\" yazımı, soru ekini sanki sözcüğün bir parçasıymış gibi bitiştirir — ama \"mi\" her zaman kendi başına bir sözcüktür.",
        "\"Mi\"nin hangi biçimde (mı/mi/mu/mü) yazılacağı, önceki sözcüğün SON ünlüsüne göre büyük ünlü uyumuyla belirlenir.",
        "Ancak \"mi\"den SONRA bir kişi eki (-sin, -sınız gibi) geliyorsa, bu ek doğrudan \"mi\"ye bitişir: \"gelecek mi-sin\" değil \"gelecek misin\".",
      ],
      diagram: QuestionMiDiagram(),
      diagramCaption: "\"güzelmi\" yanlış; \"güzel mi\" doğru. \"Gelecek misin?\" (sonraki kişi ekiyle bitişir).",
      badges: ["kpss-sik"],
      example: {
        prompt: "\"Okudun mu?\" ifadesi doğru yazılmış mıdır?",
        solutionLines: ["Soru eki ayrı yazılmış ve önceki sözcüğe (okudun) ünlü uyumuyla uymuş."],
        answer: "Evet, doğrudur.",
      },
      miniConclusion: "Soru eki daima ayrı yazılır, yalnızca sonraki kişi ekine bitişir. Şimdi birleşik sözcüklerin ne zaman bitişik yazıldığına bakalım.",
      miniChallenge: {
        question: "\"Yorulduun mu\" mu yoksa \"yorgun musun\" mu doğru yazımdır?",
        answer: "\"Yorgun musun\" (mi ayrı, sonraki kişi ekiyle bitişik).",
      },
    },
    {
      step: 9,
      title: "Birleşik Sözcükler",
      pattern: "rule-first",
      bridge: "\"Kahve altı\" mı yoksa \"kahvaltı\" mı, \"yardım etmek\" mi yoksa \"yardımetmek\" mi doğrudur?",
      rule: "SES OLAYI (düşme, türeme) veya ANLAM KAYMASI olan birleşik sözcükler BİTİŞİK yazılır (kahvaltı, hissetmek). Böyle bir değişim yoksa sözcükler AYRI yazılır (yardım etmek, terk etmek).",
      why: [
        "\"Kahvaltı\" sözcüğünde \"kahve+altı\" birleşirken bir ses düşmesi (e düşer) yaşanmıştır; bu ses değişimi bitişik yazımı gerektirir.",
        "\"Hissetmek\" sözcüğünde ise \"his\" ile \"etmek\" birleşirken bir ünsüz türemesi (ikizleşme) olur; bu da bitişik yazımın işaretidir.",
        "\"Yardım etmek\" ise hiçbir ses değişimine uğramaz; iki sözcük kendi seslerini korur, bu yüzden AYRI yazılır.",
      ],
      diagram: CompoundWordDiagram(),
      diagramCaption: "Ses olayı/anlam kayması var → bitişik (kahvaltı). Yok → ayrı (yardım etmek).",
      example: {
        prompt: "\"Hanımeli\" (bir çiçek adı) neden bitişik yazılır?",
        solutionLines: ["Anlamı, kelimelerin tek tek anlamlarının toplamından kaymıştır (bir çiçek türü)."],
        answer: "Anlam kayması olduğu için bitişik yazılır.",
      },
      miniConclusion: "Ses olayı ya da anlam kayması bitişik yazımı gerektirir. Son olarak birden fazla kuralı bir arada test eden bir örneğe bakalım.",
      miniChallenge: {
        question: "\"Terk etmek\" ayrı mı bitişik mi yazılır?",
        answer: "Ayrı (ses olayı yok, anlam kayması yok).",
      },
    },
    {
      step: 10,
      title: "Genel Yazım Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Ankarada'ki hava güzelmi?\" cümlesindeki hataları bulabilir misin?",
      rule: "Bir cümlede BİRDEN FAZLA yazım kuralı aynı anda test edilebilir; her sözcük kendi kuralına göre AYRI AYRI kontrol edilmelidir.",
      why: [
        "\"Ankarada'ki\" ifadesinde önce özel ada gelen çekim eki kesmesiz yazılmış (Ankarada yerine Ankara'da olmalı), sonra \"-ki\" eki yanlışlıkla kesmeyle ayrılmış.",
        "\"güzelmi\" ifadesinde soru eki \"mi\" bitişik yazılmış; bu, soru ekinin HER ZAMAN ayrı yazılması kuralına aykırıdır.",
        "Doğru cümle, her bir hatanın kendi kuralına göre düzeltilmesiyle elde edilir: \"Ankara'daki hava güzel mi?\".",
      ],
      diagram: FinalWrongRightWorkedDiagram(),
      diagramCaption: "\"Ankarada'ki hava güzelmi?\" → 3 hata → \"Ankara'daki hava güzel mi?\" doğru.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Bu kalem senin ki mi?\" cümlesindeki hata nedir?",
        solutionLines: ["\"-ki\" burada ilgi zamiridir (ek) ve bitişik yazılmalıdır."],
        answer: "\"Bu kalem seninki mi?\" olmalıdır (\"-ki\" bitişik).",
      },
      miniConclusion: "Yazım Kuralları konusunu tamamladın! Büyük harften \"de/da\" ve \"ki\" ayrımına, soru ekinden birleşik sözcüklere kadar tüm zinciri kurdun — her biri aynı yöntemle: yanlışı gör, nedenini anla, doğrusunu üret.",
      miniChallenge: {
        question: "\"Sizin ki de mi bozuldu?\" cümlesinde \"-ki\" ve \"de\" nasıl yazılmalıdır?",
        answer: "\"Sizinki de mi bozuldu?\" (\"-ki\" ek olduğundan bitişik, \"de\" bağlaç olduğundan ayrı).",
      },
    },
  ],
  finalSummary: [
    "Cümle başı ve özel adlar büyük harf; özel ada gelen çekim eki kesmeyle ayrılır (Ankara'da).",
    "Yapım eki (Türkçe, Avrupalı) kesme ALMAZ; yalnızca çekim eki kesme alır.",
    "\"de/da\": çıkarınca anlam bozulmuyorsa bağlaç (ayrı); bozuluyorsa ek (bitişik).",
    "Bağlaç \"de/da\" kesme almaz ve asla \"te/ta\" olmaz (sertleşmez).",
    "\"ki\": bağlaç ayrı (Duydum ki), ilgi zamiri/sıfat yapan ek bitişik (seninki).",
    "Çünkü, belki, sanki, halbuki, mademki, oysaki — kalıplaşmış, her zaman bitişik (istisna).",
    "Soru eki \"mi\" her zaman ayrı yazılır, yalnızca sonraki kişi ekine bitişir (Gelecek misin?).",
    "Birleşik sözcükler ses olayı/anlam kayması varsa bitişik (kahvaltı), yoksa ayrı (yardım etmek).",
  ],
};
