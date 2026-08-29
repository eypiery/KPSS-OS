import {
  AlpHimalayaMapDiagram,
  EpirojenezMapDiagram,
  FayHattilariMapDiagram,
  FinalDepremKusagiWorkedMapDiagram,
  IcKuvvetlerOverviewMapDiagram,
  IcKuvvetlerTuruDiagram,
  IcVsDisKuvvetTrapDiagram,
  KafEnAktifDiscoveryDiagram,
  OrojenezVsEpirojenezTrapDiagram,
  VolkanikDaglarMapDiagram,
  VolkanikVsKivrimTrapDiagram,
} from "../diagrams/cog-02-jeolojik-olusum-ic-kuvvetler-diagrams";
import type { LessonContent } from "../types";

/**
 * COG-02-jeolojik-olusum-ic-kuvvetler.md'den elle türetildi (bilgi kaybı yok),
 * Atlas Teaching System V2'ye göre genişletildi (bkz.
 * docs/architecture/atlas-teaching-system.md §10) — epirojenez artık kendi
 * harita bölümüne sahip; önceden dört iç kuvvet türünden yalnızca bu
 * kavramsal/haritasız kalıyordu.
 *
 * Premium Lesson Standard v1.2 — Coğrafya "ÖĞRETEN HARİTA" dersidir: fay
 * hatları, volkanik dağlar ve deprem kuşağı doğrudan harita üzerinde
 * gösterilir. Pattern sırası: rule-first(1) → discovery(2) → rule-first(3) →
 * misconception(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → discovery(9) → worked-question(10) — art arda en fazla
 * 2 aynı pattern.
 */
export const cog02JeolojikOlusumIcKuvvetlerLesson: LessonContent = {
  hero: {
    title: "Türkiye'nin Jeolojik Oluşumu ve İç Kuvvetler",
    oneLiner: "Haritaya bak: kıvrım kuşağı, fay hatları ve volkanik dağlar Türkiye'nin genç ve depremsel yapısını anlatır.",
    importance: "Orta",
  },
  overviewDiagram: IcKuvvetlerOverviewMapDiagram(),
  sections: [
    {
      step: 1,
      title: "İç Kuvvetlerin Dört Türü",
      pattern: "rule-first",
      rule: "İÇ KUVVETLER'in kaynağı yerin içindeki magmadır ve genellikle YAPICIDIR: orojenez (dağ), epirojenez (kıta), volkanizma (volkanik arazi), deprem (ani kırılma).",
      why: [
        "Dördü de yer şekillerini oluşturur veya yükseltir.",
        "Kaynakları aynıdır: yerin içi (magma/enerji).",
      ],
      diagram: IcKuvvetlerTuruDiagram(),
      diagramCaption: "Orojenez, epirojenez, volkanizma, deprem — dördü de yapıcı.",
      badges: ["temel-kural"],
      example: {
        prompt: "İç kuvvetlerin enerji kaynağı nedir?",
        solutionLines: ["Bu kaynak yerin içindedir."],
        answer: "Magma (yer içi enerjisi).",
      },
      miniConclusion: "İç kuvvetler yapıcıdır. Şimdi Türkiye'nin bu kuvvetlerle nasıl oluştuğuna bakalım.",
      miniChallenge: {
        question: "İç kuvvetlerin genel etkisi nedir?",
        answer: "Yapıcıdır; yer şekillerini oluşturur/yükseltir.",
      },
    },
    {
      step: 2,
      title: "Keşif: Türkiye Neden Bu Kadar Dağlık?",
      pattern: "discovery",
      bridge: "Haritada Türkiye'yi baştan başa geçen bu kuşağa bak — bu ne anlama gelir?",
      rule: "Türkiye ALP-HİMALAYA KIVRIM KUŞAĞI'nda yer alan GENÇ bir arazidir; bu yüzden dağlık, yüksek, engebeli ve deprem riski yüksektir.",
      why: [
        "Genç arazide yükselti ve eğim fazladır.",
        "Bu kuşak dünyanın en aktif deprem kuşaklarından biridir.",
      ],
      diagram: AlpHimalayaMapDiagram(),
      diagramCaption: "Alp-Himalaya kuşağı → genç, yüksek, engebeli arazi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin dağlık ve engebeli olmasının temel nedeni nedir?",
        solutionLines: ["Bu neden arazinin yaşıyla ilgilidir."],
        answer: "Alp-Himalaya kıvrım kuşağında yer alan genç bir arazi olması.",
      },
      miniConclusion: "Genç kuşak → dağlık ve depremsel yapı. Şimdi bu kuşağın volkanik dağlarına bakalım.",
      miniChallenge: {
        question: "Türkiye hangi kıvrım kuşağında yer alır?",
        answer: "Alp-Himalaya kıvrım kuşağında.",
      },
    },
    {
      step: 3,
      title: "Volkanik Dağlar",
      pattern: "rule-first",
      bridge: "Haritada işaretli beş zirveye bak — hepsi aynı şekilde mi oluşmuş?",
      rule: "VOLKANİZMA, magmanın yüzeye çıkmasıyla oluşur; Türkiye'nin başlıca volkanik dağları AĞRI, NEMRUT, ERCİYES, SÜPHAN ve HASAN DAĞI'dır.",
      why: [
        "Bu dağlar magmanın soğuyup katılaşmasıyla oluşmuştur.",
        "Kapadokya'daki peribacaları volkanik tüflerin dış kuvvetlerle aşınmasıyla oluşur.",
      ],
      diagram: VolkanikDaglarMapDiagram(),
      diagramCaption: "Ağrı, Nemrut, Erciyes, Süphan, Hasan Dağı — volkanik kökenli.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin başlıca volkanik dağlarından üçünü say.",
        solutionLines: ["Bu dağlar magmanın yüzeye çıkmasıyla oluşmuştur."],
        answer: "Ağrı, Erciyes, Nemrut (Süphan, Hasan Dağı da doğru sayılır).",
      },
      miniConclusion: "Volkanik dağlar magma kökenlidir. Şimdi bunları kıvrım dağlarıyla karıştırmamaya bakalım.",
      miniChallenge: {
        question: "Volkanizma neyle oluşur?",
        answer: "Magmanın yüzeye çıkmasıyla.",
      },
    },
    {
      step: 4,
      title: "Volkanik Dağ vs Kıvrım Dağ",
      pattern: "misconception",
      bridge: "İkisi de 'dağ' — oluşum kaynakları da aynı mı?",
      rule: "VOLKANİK DAĞLAR (Ağrı, Erciyes) magmanın yüzeye çıkmasıyla; KIVRIM DAĞLARI (Toroslar, Kuzey Anadolu Dağları) tabakaların sıkışıp kıvrılmasıyla oluşur.",
      why: [
        "Volkanik dağ tek bir noktadan yükselir (koni biçimli).",
        "Kıvrım dağı geniş bir hat boyunca uzanır.",
      ],
      diagram: VolkanikVsKivrimTrapDiagram(),
      diagramCaption: "Volkanik dağ (magma) vs kıvrım dağ (sıkışma).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Türkiye'deki bütün büyük dağlar volkanik kökenlidir.\"",
        whyWrong: "Türkiye'deki dağların BÜYÜK ÇOĞUNLUĞU (Toroslar, Kuzey Anadolu Dağları) Alp-Himalaya orojenezi ile oluşmuş KIVRIM dağlarıdır; Ağrı, Erciyes gibi yalnızca belirli zirveler volkanik kökenlidir.",
      },
      example: {
        prompt: "Toroslar hangi tür dağdır?",
        solutionLines: ["Bu dağ tabakaların kıvrılmasıyla oluşmuştur."],
        answer: "Kıvrım dağı (Alp-Himalaya orojenezi).",
      },
      miniConclusion: "Volkanik ve kıvrım dağları farklı kökenlidir. Şimdi Türkiye'nin fay hatlarına bakalım.",
      miniChallenge: {
        question: "Ağrı Dağı hangi tür dağdır?",
        answer: "Volkanik dağ.",
      },
    },
    {
      step: 5,
      title: "Fay Hatları: KAF ve DAF",
      pattern: "rule-first",
      bridge: "Haritada Marmara'dan doğuya uzanan kalın çizgiye bak.",
      rule: "Türkiye'nin başlıca fay hatları KUZEY ANADOLU FAYI (KAF, en aktif) ve DOĞU ANADOLU FAYI'dır (DAF); ülkenin büyük bölümü 1. ve 2. derece deprem bölgesidir.",
      why: [
        "KAF, Marmara'dan doğuya batı-doğu yönünde uzanır.",
        "DAF, Doğu Anadolu'da farklı bir yönde uzanır.",
      ],
      diagram: FayHattilariMapDiagram(),
      diagramCaption: "KAF (en aktif, batı-doğu) ve DAF haritada.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Türkiye'nin en aktif fay hattı hangisidir?",
        solutionLines: ["Bu hat Marmara'dan doğuya uzanır."],
        answer: "Kuzey Anadolu Fayı (KAF).",
      },
      miniConclusion: "KAF en aktif fay hattıdır. Şimdi bu hattın neden bu kadar aktif olduğuna bakalım.",
      miniChallenge: {
        question: "Türkiye topraklarının büyük bölümü kaçıncı derece deprem bölgesidir?",
        answer: "1. ve 2. derece deprem bölgesi.",
      },
    },
    {
      step: 6,
      title: "Keşif: KAF Neden En Aktif Fay?",
      pattern: "discovery",
      bridge: "Bu hat sınavlarda en çok neden geçer?",
      rule: "KAF sürekli enerji biriktirip aniden boşalttığı için Türkiye'nin EN AKTİF ve en sık deprem üreten fay hattıdır.",
      why: [
        "Marmara bölgesindeki yoğun nüfus riski artırır.",
        "Bu yüzden deprem sorularında en sık KAF geçer.",
      ],
      diagram: KafEnAktifDiscoveryDiagram(),
      diagramCaption: "KAF → sürekli enerji birikimi → en aktif fay.",
      badges: ["kpss-sik"],
      example: {
        prompt: "KAF'ın en aktif fay olmasının nedeni nedir?",
        solutionLines: ["Bu neden enerji birikimiyle ilgilidir."],
        answer: "Sürekli enerji biriktirip aniden boşaltması.",
      },
      miniConclusion: "KAF sürekli enerji biriktirir. Şimdi iç kuvvetleri dış kuvvetlerden ayıralım.",
      miniChallenge: {
        question: "KAF hangi bölgeden başlayarak doğuya uzanır?",
        answer: "Marmara bölgesinden.",
      },
    },
    {
      step: 7,
      title: "İç Kuvvet vs Dış Kuvvet",
      pattern: "rule-first",
      bridge: "İç kuvvetler dağı oluşturuyorsa, o dağı kim aşındırıyor?",
      rule: "İÇ KUVVETLER yer şekillerini genellikle YÜKSELTİR/oluşturur (yapıcı); DIŞ KUVVETLER ise var olan yer şekillerini AŞINDIRIR (yıkıcı).",
      why: [
        "İç kuvvet kaynağı yerin içi, dış kuvvet kaynağı ise akarsu/rüzgar/buzuldur.",
        "Kapadokya, iç ve dış kuvvetin birlikte etkisinin örneğidir.",
      ],
      diagram: IcVsDisKuvvetTrapDiagram(),
      diagramCaption: "İç kuvvet (yapıcı) vs dış kuvvet (yıkıcı).",
      badges: ["temel-kural"],
      example: {
        prompt: "Kapadokya peribacaları hangi kuvvetlerin ortak etkisiyle oluşmuştur?",
        solutionLines: ["Malzeme volkanik, şekillendirme farklı bir kuvvetle olur."],
        answer: "İç kuvvet (volkanizma, malzeme) + dış kuvvet (aşınma, şekillendirme).",
      },
      miniConclusion: "İç kuvvet yapar, dış kuvvet aşındırır. Şimdi orojenez ile epirojenezin farkına bakalım.",
      miniChallenge: {
        question: "Dış kuvvetlerin genel etkisi nedir?",
        answer: "Yıkıcıdır; yer şekillerini aşındırır.",
      },
    },
    {
      step: 8,
      title: "Orojenez vs Epirojenez",
      pattern: "misconception",
      bridge: "İkisi de iç kuvvet — aynı ölçekte mi etki eder?",
      rule: "OROJENEZ dar bir alanda DAĞ oluştururken, EPİROJENEZ geniş bir KITA parçasının yükselmesi/alçalmasıdır.",
      why: [
        "Orojenez tabakaları kıvırır veya kırar.",
        "Epirojenez'e bağlı olarak deniz ilerler (transgresyon) ya da geriler (regresyon).",
      ],
      diagram: OrojenezVsEpirojenezTrapDiagram(),
      diagramCaption: "Orojenez (dağ, dar alan) vs epirojenez (kıta, geniş alan).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Orojenez ve epirojenez aynı ölçekte etki eden, birbirinin yerine kullanılabilecek kavramlardır.\"",
        whyWrong: "OROJENEZ dar bir hat boyunca dağ oluşturur (Toroslar gibi); EPİROJENEZ ise çok daha geniş bir kara parçasının tümünün yükselmesi/alçalmasıdır ve deniz ilerlemesi/gerilemesine yol açar. Ölçekleri ve sonuçları farklıdır.",
      },
      example: {
        prompt: "Deniz ilerlemesi (transgresyon) hangi iç kuvvetle ilişkilidir?",
        solutionLines: ["Bu iç kuvvet geniş bir alanı etkiler."],
        answer: "Epirojenez.",
      },
      miniConclusion: "Orojenez dar-dağ, epirojenez geniş-kıta ölçeklidir. Peki Anadolu'nun yükseldiğinin somut bir kanıtı var mı?",
      miniChallenge: {
        question: "Hangi iç kuvvet dağ oluşumuna yol açar?",
        answer: "Orojenez.",
      },
    },
    {
      step: 9,
      title: "Keşif: Epirojenez Haritada — Eski Bir Vadi Neden Deniz Altında?",
      pattern: "discovery",
      bridge: "İstanbul Boğazı ve Haliç aslında eski bir akarsu vadisiydi — şimdi neden deniz altında?",
      rule: "ANADOLU epirojenik olarak YÜKSELİRKEN bazı kıyı kesimleri epirojenik ÇÖKME ile deniz suları altında kalmıştır; İSTANBUL BOĞAZI ve HALİÇ, eski bir akarsu vadisinin epirojenik çökme sonucu sular altında kalmasıyla oluşmuş RIA KIYI TİPİNİN somut örneğidir.",
      why: [
        "Ria kıyı tipi, eski bir akarsu vadisinin epirojenik çökme ile deniz suları altında kalmasıyla oluşur.",
        "Bu, Bölüm 8'deki 'deniz ilerlemesi (transgresyon)' örneğinin haritadaki somut karşılığıdır.",
      ],
      diagram: EpirojenezMapDiagram(),
      diagramCaption: "İstanbul Boğazı/Haliç — epirojenik çökme ile oluşmuş ria kıyı tipi.",
      badges: ["kpss-sik"],
      example: {
        prompt: "İstanbul Boğazı ve Haliç'in oluşumunda hangi iç kuvvet etkili olmuştur?",
        solutionLines: ["Bu vadiler önce akarsu tarafından oyulmuş, sonra deniz suları basmıştır."],
        answer: "Epirojenez (çökme) — ria kıyı tipi oluşturmuştur.",
      },
      miniConclusion: "Epirojenez hem yükseltir hem çöktürür — İstanbul Boğazı bunun somut kanıtı. Şimdi tüm haritayı ve deprem kuşağını birlikte test edelim.",
      miniChallenge: {
        question: "Ria kıyı tipi nasıl oluşur?",
        answer: "Eski bir akarsu vadisinin epirojenik çökme ile deniz suları altında kalmasıyla.",
      },
    },
    {
      step: 10,
      title: "Genel Deprem Kuşağı Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Haritadaki fay hatları ve volkanik dağlarla Türkiye'nin deprem riskini açıklayabilir misin?",
      rule: "Türkiye'nin YÜKSEK DEPREM RİSKİ; Alp-Himalaya kuşağında yer alması, KAF/DAF fay hatları ve genç arazi yapısının BİRLİKTE sonucudur.",
      why: [
        "Genç kuşak + aktif fay hatları = yüksek risk.",
        "Bu üç etken haritada aynı anda okunur.",
      ],
      diagram: FinalDepremKusagiWorkedMapDiagram(),
      diagramCaption: "Kuşak + KAF/DAF + genç arazi = yüksek deprem riski.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Türkiye topraklarının büyük bölümünün 1.-2. derece deprem bölgesi olmasının temel nedeni nedir?",
        solutionLines: ["Bu neden arazinin kıvrım kuşağındaki konumuyla ilgilidir."],
        answer: "Alp-Himalaya kıvrım kuşağında yer alan genç ve aktif fay hatlarına sahip bir arazi olması.",
      },
      miniConclusion: "Türkiye'nin Jeolojik Oluşumu ve İç Kuvvetler konusunu tamamladın! Haritadaki kuşağın, fay hatlarının ve volkanik dağların birlikte Türkiye'nin genç ve depremsel yapısını oluşturduğunu gördün.",
      miniChallenge: {
        question: "İç kuvvetlerin dördünü sırala.",
        answer: "Orojenez, epirojenez, volkanizma, deprem.",
      },
    },
  ],
  finalSummary: [
    "İç kuvvetlerin kaynağı yerin içindeki magmadır ve genellikle yapıcıdır: orojenez (dağ), epirojenez (kıta), volkanizma (volkanik arazi), deprem (ani kırılma).",
    "Türkiye, Alp-Himalaya kıvrım kuşağında yer alan genç bir arazidir; bu yüzden dağlık, yüksek, engebeli ve deprem riski yüksektir.",
    "Volkanik dağlar (Ağrı, Nemrut, Erciyes, Süphan, Hasan Dağı) magma kökenlidir; Toroslar gibi kıvrım dağlarından farklıdır.",
    "Kuzey Anadolu Fayı (KAF) en aktif fay hattıdır, Doğu Anadolu Fayı (DAF) ile birlikte ülkenin büyük bölümünü 1.-2. derece deprem bölgesi yapar.",
    "Anadolu epirojenik olarak yükselirken bazı kıyı kesimleri epirojenik çökme ile deniz altında kalmıştır; İstanbul Boğazı ve Haliç bu çökmeyle oluşmuş ria kıyı tipinin somut kanıtıdır.",
    "İç kuvvetler yapıcıdır (yükseltir/oluşturur), dış kuvvetler yıkıcıdır (aşındırır); Kapadokya bu iki kuvvetin bir arada görüldüğü örnektir.",
  ],
};
