import {
  BorMapDiagram,
  DemirBakirTasKomuruMapDiagram,
  DisaBagimliDiscoveryDiagram,
  EnerjiKaynaklariDiagram,
  FinalMadenEnerjiWorkedMapDiagram,
  KromDiscoveryDiagram,
  MadenEnerjiOverviewMapDiagram,
  SantrallerMapDiagram,
  TasKomuruVsLinyitTrapDiagram,
  TermikVsHesTrapDiagram,
} from "../diagrams/cog-09-madenler-enerji-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-09-madenler-enerji.md'den elle türetildi (bilgi kaybı yok). Premium
 * Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: maden-yer
 * eşleştirmesi ve santral konumları doğrudan harita üzerinde gösterilir.
 * Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → worked-question(9).
 */
export const cog09MadenlerEnerjiLesson: LessonContent = {
  hero: {
    title: "Türkiye'de Madenler ve Enerji Kaynakları",
    oneLiner: "Haritaya bak: her maden sabit bir yerle eşleşir — bor Balıkesir'de, krom Elazığ'da, taş kömürü Zonguldak'ta.",
    importance: "Yüksek",
  },
  overviewDiagram: MadenEnerjiOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "Bor Madeni",
      pattern: "rule-first",
      rule: "Türkiye BOR rezervleri bakımından dünyada çok zengindir; başlıca BALIKESİR (Bigadiç), ESKİŞEHİR ve KÜTAHYA çevresinden çıkarılır.",
      why: [
        "Bor Türkiye'nin en güçlü maden avantajlarından biridir.",
        "Bu üç il haritada yakın bir bölgede kümelenir.",
      ],
      diagram: BorMapDiagram(),
      diagramCaption: "Bor → Balıkesir (Bigadiç), Eskişehir, Kütahya.",
      badges: ["temel-kural"],
      example: {
        prompt: "Türkiye hangi maden bakımından dünyada çok zengindir?",
        solutionLines: ["Bu maden Balıkesir, Eskişehir ve Kütahya'dan çıkarılır."],
        answer: "Bor.",
      },
      miniConclusion: "Bor Balıkesir-Eskişehir-Kütahya'da yoğunlaşır. Şimdi krom madenine bakalım.",
      miniChallenge: {
        question: "Bor madeninin en bilinen çıkarım ilçesi neresidir?",
        answer: "Bigadiç (Balıkesir).",
      },
    },
    {
      step: 2,
      title: "Keşif: Krom Nerede Yoğunlaşır?",
      pattern: "discovery",
      bridge: "Haritanın doğusundaki bu işaretli noktaya bak — burası hangi maden için ünlü?",
      rule: "KROM madeninin Türkiye'deki en önemli çıkarım alanı ELAZIĞ'dır (Guleman/Alacakaya); ayrıca Eskişehir ve Sivas'ta da bulunur.",
      why: [
        "Guleman/Alacakaya krom rezervi bakımından öne çıkar.",
        "Bor ile krom farklı illerde yoğunlaşan iki ayrı madendir.",
      ],
      diagram: KromDiscoveryDiagram(),
      diagramCaption: "Krom → Elazığ (Guleman/Alacakaya), en önemli alan.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Krom madeninin Türkiye'deki en önemli çıkarım alanı neresidir?",
        solutionLines: ["Bu alan Doğu Anadolu'da yer alır."],
        answer: "Elazığ (Guleman/Alacakaya).",
      },
      miniConclusion: "Krom Elazığ'da yoğunlaşır. Şimdi demir, bakır ve taş kömürünü haritada görelim.",
      miniChallenge: {
        question: "Krom hangi diğer illerde de bulunur?",
        answer: "Eskişehir ve Sivas'ta.",
      },
    },
    {
      step: 3,
      title: "Demir, Bakır ve Taş Kömürü",
      pattern: "rule-first",
      rule: "DEMİR en çok Doğu Anadolu'da (Sivas-Divriği); BAKIR Karadeniz'de (Artvin-Murgul, Kastamonu-Küre); TAŞ KÖMÜRÜ ise yalnızca ZONGULDAK havzasında önemli miktarda bulunur.",
      why: [
        "Demir demir-çelik sanayisinin ham maddesidir.",
        "Taş kömürü Türkiye'nin tek önemli taş kömürü alanına sahiptir.",
      ],
      diagram: DemirBakirTasKomuruMapDiagram(),
      diagramCaption: "Demir (Sivas-Divriği), bakır (Artvin-Murgul), taş kömürü (Zonguldak).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Taş kömürü Türkiye'de başlıca nereden çıkarılır?",
        solutionLines: ["Bu, Türkiye'nin tek önemli taş kömürü alanıdır."],
        answer: "Zonguldak havzasından.",
      },
      miniConclusion: "Her maden farklı bir bölgede yoğunlaşır. Şimdi taş kömürü ile linyitin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Demir madeni en çok hangi bölgeden çıkarılır?",
        answer: "Doğu Anadolu'dan (Sivas-Divriği).",
      },
    },
    {
      step: 4,
      title: "Taş Kömürü vs Linyit",
      pattern: "misconception",
      bridge: "İkisi de 'kömür' — aynı yerde ve aynı amaçla mı kullanılır?",
      rule: "TAŞ KÖMÜRÜ yalnızca ZONGULDAK'ta önemli miktarda bulunur ve demir-çelik sanayisinde kullanılır; LİNYİT ise ÇOK SAYIDA alanda bulunur ve TERMİK SANTRALLERDE yakılır.",
      why: [
        "Taş kömürü daha yüksek kalorili, linyit daha düşük kalorilidir.",
        "Bu farklılık kullanım alanlarını da ayırır.",
      ],
      diagram: TasKomuruVsLinyitTrapDiagram(),
      diagramCaption: "Taş kömürü (Zonguldak, demir-çelik) vs linyit (yaygın, termik).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Taş kömürü ve linyit aynı madendir, ikisi de Zonguldak'ta bulunur ve aynı amaçla kullanılır.\"",
        whyWrong: "TAŞ KÖMÜRÜ yalnızca ZONGULDAK'ta önemli miktarda bulunan, yüksek kalorili ve demir-çelik sanayisinde kullanılan bir kömür türüdür. LİNYİT ise Afşin-Elbistan, Soma gibi ÇOK SAYIDA alanda bulunan, düşük kalorili ve TERMİK SANTRALLERDE kullanılan farklı bir kömür türüdür.",
      },
      example: {
        prompt: "Linyit hangi tesislerde kullanılır?",
        solutionLines: ["Bu tesisler elektrik üretimi yapar."],
        answer: "Termik santrallerde.",
      },
      miniConclusion: "Taş kömürü tek yerde-yüksek kaliteli, linyit yaygın-düşük kalorilidir. Şimdi enerji kaynağı türlerine bakalım.",
      miniChallenge: {
        question: "Taş kömürü hangi sanayide kullanılır?",
        answer: "Demir-çelik sanayisinde.",
      },
    },
    {
      step: 5,
      title: "Enerji Kaynakları: Fosil ve Yenilenebilir",
      pattern: "rule-first",
      rule: "FOSİL (yenilenemeyen) kaynaklar kömür, petrol ve doğal gazdır (Türkiye petrol-doğal gazda dışa bağımlı); YENİLENEBİLİR kaynaklar hidroelektrik, jeotermal (Ege), rüzgâr ve güneştir (Güneydoğu-İç Anadolu).",
      why: [
        "Fosil kaynaklar tükenir, yenilenebilir kaynaklar sürekli yenilenir.",
        "Türkiye'nin coğrafi çeşitliliği farklı yenilenebilir kaynaklara imkân verir.",
      ],
      diagram: EnerjiKaynaklariDiagram(),
      diagramCaption: "Fosil (kömür, petrol, doğal gaz) vs yenilenebilir (HES, jeotermal, güneş).",
      badges: ["temel-kural"],
      example: {
        prompt: "Yenilenebilir enerji kaynaklarına örnekler nelerdir?",
        solutionLines: ["Bu kaynaklar tükenmez, sürekli yenilenir."],
        answer: "Hidroelektrik, jeotermal, rüzgâr, güneş ve biyokütle.",
      },
      miniConclusion: "Fosil tükenir, yenilenebilir sürekli yenilenir. Şimdi Türkiye'nin dışa bağımlılığına bakalım.",
      miniChallenge: {
        question: "Türkiye hangi enerji kaynaklarında dışa bağımlıdır?",
        answer: "Petrol ve doğal gazda.",
      },
    },
    {
      step: 6,
      title: "Keşif: Türkiye Neden Yenilenebilire Yönelir?",
      pattern: "discovery",
      bridge: "Türkiye petrol ve doğal gazı neden dışarıdan alır?",
      rule: "Türkiye'nin yeterli PETROL ve DOĞAL GAZ rezervi olmadığı için bu kaynaklarda DIŞA BAĞIMLIDIR; bu durum YENİLENEBİLİR kaynaklara yönelimi önemli kılar.",
      why: [
        "İthalat enerji maliyetini ve dışa bağımlılığı artırır.",
        "Yenilenebilir kaynaklar yerli ve sürdürülebilir bir alternatiftir.",
      ],
      diagram: DisaBagimliDiscoveryDiagram(),
      diagramCaption: "Yetersiz rezerv → dışa bağımlılık → yenilenebilire yönelim.",
      badges: ["kpss-sik"],
      example: {
        prompt: "'Türkiye petrol açısından zengindir' ifadesi doğru mudur?",
        solutionLines: ["Türkiye bu kaynağı büyük ölçüde ithal eder."],
        answer: "Yanlıştır; Türkiye petrolde dışa bağımlıdır.",
      },
      miniConclusion: "Dışa bağımlılık yenilenebilire yönelimi tetikler. Şimdi santral türlerine ve konumlarına bakalım.",
      miniChallenge: {
        question: "Türkiye'nin dışa bağımlı olduğu iki fosil kaynak nedir?",
        answer: "Petrol ve doğal gaz.",
      },
    },
    {
      step: 7,
      title: "Santraller",
      pattern: "rule-first",
      bridge: "Haritadaki üç farklı santral türü neden farklı yerlerde kurulmuş?",
      rule: "TERMİK santraller LİNYİT havzalarına yakın; HİDROELEKTRİK (HES) santraller akarsu BARAJLARINDA (Fırat'ta Atatürk, Keban); JEOTERMAL santraller Denizli ve Aydın (EGE) gibi illerde kurulur.",
      why: [
        "Linyitin taşınması pahalı olduğu için yerinde yakılır.",
        "HES akan suyun enerjisini kullanır, jeotermal yer altı sıcak suyunu kullanır.",
      ],
      diagram: SantrallerMapDiagram(),
      diagramCaption: "Termik (linyit yanı), HES (Fırat), jeotermal (Denizli-Aydın).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Termik santraller neden linyit havzalarına yakın kurulur?",
        solutionLines: ["Bu neden linyitin taşınmasıyla ilgilidir."],
        answer: "Linyit düşük kalorili ve taşınması pahalı olduğu için, çıkarıldığı yerde yakılması ekonomiktir.",
      },
      miniConclusion: "Her santral türü kendi kaynağının bulunduğu yere kurulur. Şimdi termik santral ile HES'i ayıralım.",
      miniChallenge: {
        question: "Jeotermal santraller Türkiye'de en çok hangi bölgede yoğunlaşır?",
        answer: "Ege (Denizli, Aydın çevresi).",
      },
    },
    {
      step: 8,
      title: "Termik Santral vs HES",
      pattern: "misconception",
      bridge: "İkisi de elektrik üretir — aynı kaynağı mı kullanır?",
      rule: "TERMİK santraller KÖMÜR/LİNYİT/doğal gaz yakarak; HES (Hidroelektrik) ise AKARSU'nun akış enerjisiyle elektrik üretir — kaynakları tamamen farklıdır.",
      why: [
        "Termik santral yanıcı bir madde tüketir (fosil kaynak).",
        "HES tükenmeyen bir doğal güçten (akan su) yararlanır.",
      ],
      diagram: TermikVsHesTrapDiagram(),
      diagramCaption: "Termik (linyit/kömür yakma) vs HES (akarsu barajı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Termik santraller de HES gibi akarsu enerjisiyle çalışır, ikisi de aynı kaynağı kullanır.\"",
        whyWrong: "TERMİK santraller KÖMÜR, LİNYİT ya da doğal gaz gibi yanıcı fosil kaynakları YAKARAK elektrik üretir. HES ise akarsuyun baraj üzerinden düşürülen suyunun mekanik enerjisiyle çalışır; hiçbir yanma süreci yoktur. İkisi tamamen farklı enerji kaynağı kategorisindedir.",
      },
      example: {
        prompt: "HES hangi enerji kaynağını kullanır?",
        solutionLines: ["Bu kaynak tükenmeyen, doğal bir güçtür."],
        answer: "Akarsuların (hidrolik) enerjisini.",
      },
      miniConclusion: "Termik yakar, HES suyun gücünü kullanır. Şimdi tüm maden ve enerji bilgisini haritada test edelim.",
      miniChallenge: {
        question: "Atatürk ve Keban santralleri hangi akarsu üzerindedir?",
        answer: "Fırat üzerinde.",
      },
    },
    {
      step: 9,
      title: "Genel Maden ve Enerji Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki madenleri ve enerji kaynaklarını yerleriyle eşleştirebilir misin?",
      rule: "Maden-yer eşleştirmesi (bor-Balıkesir, krom-Elazığ, taş kömürü-Zonguldak) ve enerji kaynağı-konum ilişkisi (HES-Fırat, jeotermal-Ege) KPSS'nin en klasik ezber-eşleştirme sorularıdır.",
      why: [
        "Her maden ve kaynağın haritada sabit bir konumu vardır.",
        "Bu eşleştirme ezber değil, konum mantığıyla öğrenilir.",
      ],
      diagram: FinalMadenEnerjiWorkedMapDiagram(),
      diagramCaption: "Bor, krom, taş kömürü, HES haritada bir arada.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Bor, krom ve taş kömürünü çıkarıldıkları illerle eşleştir.",
        solutionLines: ["Her maden farklı bir ilde yoğunlaşır."],
        answer: "Bor: Balıkesir; krom: Elazığ; taş kömürü: Zonguldak.",
      },
      miniConclusion: "Türkiye'de Madenler ve Enerji Kaynakları konusunu tamamladın! Haritadaki her madenin ve santralin sabit bir konuma bağlı olduğunu gördün.",
      miniChallenge: {
        question: "Türkiye'nin dünyada çok zengin olduğu maden hangisidir?",
        answer: "Bor.",
      },
    },
  ],
  finalSummary: [
    "Bor Balıkesir (Bigadiç), Eskişehir, Kütahya'da; krom Elazığ'da (Guleman); demir Doğu Anadolu'da (Sivas-Divriği); bakır Karadeniz'de (Artvin-Murgul, Kastamonu-Küre) çıkarılır.",
    "Taş kömürü yalnızca Zonguldak havzasında bulunur ve demir-çelikte kullanılır; linyit çok sayıda alanda bulunur ve termik santrallerde yakılır.",
    "Enerji kaynakları fosil (kömür, petrol, doğal gaz — petrol/doğal gazda Türkiye dışa bağımlı) ve yenilenebilir (HES, jeotermal, rüzgâr, güneş) olarak ikiye ayrılır.",
    "Termik santraller linyit havzalarına yakın, HES akarsu barajlarında (Fırat üzerinde Atatürk, Keban), jeotermal santraller Ege'de (Denizli, Aydın) kurulur.",
    "Türkiye petrol ve doğal gazda dışa bağımlıdır; bu durum yenilenebilir enerji kaynaklarına yönelimi önemli kılar.",
  ],
};
