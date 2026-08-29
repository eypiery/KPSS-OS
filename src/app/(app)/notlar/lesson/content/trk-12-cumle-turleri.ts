import {
  ComplexSentenceTypesDiagram,
  CoordinateAndConjunctSentenceDiagram,
  CoordinateVsComplexTrapDiagram,
  FinalSentenceTypeWorkedDiagram,
  InvertedVsElatedTrapDiagram,
  MeaningTypesDiagram,
  PredicatePositionDiagram,
  SimpleSentenceDiagram,
  SimpleVsComplexTrapDiagram,
  VerbalNounTestDiscoveryDiagram,
  VerbNounSentenceDiagram,
} from "../diagrams/cumle-turleri-diagrams";
import type { LessonContent } from "../types";

/**
 * TRK-12-cumle-turleri.md'den elle türetildi (bilgi kaybı yok).
 * 2 alt konu (Yüklemine Göre, Yapısına/Anlamına Göre) 11 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → discovery(6) → rule-first(7) →
 * misconception(8) → rule-first(9) → misconception(10) →
 * worked-question(11) — art arda en fazla 2 aynı pattern (1,2 ve 4,5).
 */
export const trk12CumleTurleriLesson: LessonContent = {
  hero: {
    title: "Cümle Türleri",
    oneLiner:
      "Bir cümle DÖRT farklı ölçüte göre AYNI ANDA sınıflanabilir — ama KPSS'de en sık sorulan tek ölçüt, cümlenin fiilimsi içerip içermediğidir.",
    importance: "Düşük",
  },
  sections: [
    {
      step: 1,
      title: "Yüklemine Göre Cümleler: Fiil ve İsim Cümlesi",
      pattern: "rule-first",
      rule: "Yüklemine göre cümleler ikiye ayrılır: FİİL CÜMLESİ yüklemi çekimli bir fiildir (Çocuk uyudu). İSİM CÜMLESİ yüklemi ek fiil almış bir isim/isim soyludur (O, öğretmendir).",
      why: [
        "\"Çocuk uyudu\" cümlesinde yüklem \"uyudu\", doğrudan çekimli bir fiildir; bu FİİL CÜMLESİDİR.",
        "\"O, öğretmendir\" cümlesinde yüklem \"öğretmen\" bir isimdir, ek fiil (-dir) alarak yüklem olmuştur; bu İSİM CÜMLESİDİR.",
        "\"-dir/idi/imiş/ise\" gibi ek fiil izleri, bir cümlenin isim cümlesi olduğunun en hızlı işaretidir.",
      ],
      diagram: VerbNounSentenceDiagram(),
      diagramCaption: "Çocuk uyudu (fiil cümlesi) vs O, öğretmendir (isim cümlesi, ek fiilli).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Hava çok soğuktu.\" cümlesi fiil cümlesi midir isim cümlesi midir?",
        solutionLines: ["\"Soğuktu\" bir sıfata (soğuk) ek fiil (-tu) eklenmiş."],
        answer: "İsim cümlesi.",
      },
      miniConclusion: "Yüklem çekimli fiilse fiil cümlesi, ek fiilli isimse isim cümlesidir. Şimdi yüklemin cümledeki YERİNE göre sınıflamaya bakalım.",
      miniChallenge: {
        question: "\"Yarın toplantı var.\" cümlesi hangi türdür?",
        answer: "İsim cümlesi (\"var\" isim soylu bir yüklem).",
      },
    },
    {
      step: 2,
      title: "Yüklemin Yerine Göre Cümleler",
      pattern: "rule-first",
      bridge: "\"Ali okula gitti\", \"Gitti Ali okula\", \"Bahçede güzel çiçekler...\" — üçünde de yüklem aynı yerde mi?",
      rule: "Yüklemin cümledeki konumuna göre üç tür vardır: KURALLI (düz) cümlede yüklem SONDADIR (Ali okula gitti). DEVRİK cümlede yüklem sonda DEĞİLDİR (Gitti Ali okula). EKSİLTİLİ cümlede yüklem HİÇ YOKTUR, bağlam ya da üç noktayla tamamlanır (Bahçede güzel çiçekler...).",
      why: [
        "Türkçenin kurallı söz dizimi özne-tümleç-yüklem sırasıdır; yüklem sonda olunca cümle KURALLIDIR.",
        "Şiirde, konuşma dilinde veya vurgu amacıyla yüklem öne alınabilir; bu durumda cümle DEVRİK olur, ama yüklem hâlâ mevcuttur.",
        "Bazı cümlelerde ise yüklem tamamen yoktur ve okuyucu/dinleyici bağlamdan tamamlar; bu EKSİLTİLİ cümledir.",
      ],
      diagram: PredicatePositionDiagram(),
      diagramCaption: "Kurallı (yüklem sonda), devrik (yüklem başta), eksiltili (yüklem yok) — üç konum türü.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Çok yorgunum bugün.\" cümlesi kurallı mıdır devrik midir?",
        solutionLines: ["Yüklem (\"yorgunum\") sonda değil, başta."],
        answer: "Devrik cümle.",
      },
      miniConclusion: "Kurallıda yüklem sonda, devrikte başka yerde, eksiltilide hiç yok. Şimdi devrik ile eksiltilinin en sık karıştırıldığı noktaya bakalım.",
      miniChallenge: {
        question: "\"İçeri girdi aceleyle.\" cümlesi kurallı mıdır devrik midir?",
        answer: "Devrik (yüklem \"girdi\" sonda değil, \"aceleyle\" sözcüğünden önce gelmiş).",
      },
    },
    {
      step: 3,
      title: "Devrik vs Eksiltili Cümle",
      pattern: "misconception",
      bridge: "\"Gitti Ali okula\" ile \"Bahçede güzel çiçekler...\" ikisi de \"normal olmayan\" bir cümle gibi görünüyor — aynı tür müdür?",
      rule: "Devrik cümlede yüklem VARDIR, yalnızca sonda değildir. Eksiltili cümlede ise yüklem HİÇ YOKTUR. Bu, ikisi arasındaki tek ve kesin ayrımdır.",
      why: [
        "\"Gitti Ali okula\" cümlesinde \"gitti\" bir yüklemdir, sadece cümlenin başına alınmıştır — bu DEVRİKTİR.",
        "\"Bahçede güzel çiçekler...\" ifadesinde hiçbir çekimli fiil ya da ek fiilli isim yoktur; yargı tamamlanmamıştır — bu EKSİLTİLİDİR.",
        "Bu yüzden bir cümlenin devrik mi eksiltili mi olduğunu anlamak için önce \"yüklem var mı?\" diye sorulmalı, sonra konumuna bakılmalıdır.",
      ],
      diagram: InvertedVsElatedTrapDiagram(),
      diagramCaption: "Gitti Ali okula (yüklem var, başta → devrik) vs Bahçede çiçekler... (yüklem yok → eksiltili).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"'Normal' söz diziminden sapan her cümle devrik cümledir.\"",
        whyWrong: "Söz diziminden sapma iki farklı nedenle olabilir: yüklemin yeri değişmiştir (devrik) ya da yüklem tamamen EKSİKTİR (eksiltili). Yüklemin var olup olmadığı bakılmadan bu ikisi ayırt edilemez.",
      },
      example: {
        prompt: "\"Ne güzel bir sabah...\" cümlesi devrik midir eksiltili midir?",
        solutionLines: ["Çekimli bir fiil ya da ek fiilli isim yok, yargı tamamlanmamış."],
        answer: "Eksiltili cümle.",
      },
      miniConclusion: "Devrikte yüklem var ama yerinde değil, eksiltilide yüklem hiç yok. Şimdi cümlenin ANLAMINA göre sınıflamasına bakalım.",
      miniChallenge: {
        question: "\"Okudu kitabı dün.\" cümlesi devrik midir eksiltili midir?",
        answer: "Devrik (\"okudu\" yüklemi var ama başta).",
      },
    },
    {
      step: 4,
      title: "Anlamına Göre Cümleler",
      pattern: "rule-first",
      bridge: "\"Geldi\", \"Gelmedi\", \"Geldi mi?\", \"Ne güzel gün!\" — dördü de farklı bir anlam taşıyor.",
      rule: "Anlamına göre cümleler dört türdür: OLUMLU (yargı gerçekleşmiş: Geldi), OLUMSUZ (yargı gerçekleşmemiş: Gelmedi), SORU (Geldi mi?), ÜNLEM (duygu/heyecan: Ne güzel gün!). Önemli bir ayrıntı: bir cümle BİÇİMCE olumlu ama ANLAMCA olumsuz olabilir.",
      why: [
        "Olumlu ve olumsuz cümleler yargının gerçekleşip gerçekleşmediğini bildirir; soru cümlesi bir bilgi talep eder, ünlem cümlesi ise duygu yoğunluğu taşır.",
        "\"Sanki gelecek de görecek!\" cümlesinde hiçbir olumsuzluk eki (-me/-ma) yoktur, ama cümlenin gerçek anlamı \"gelmeyecek\"tir.",
        "Bu yüzden olumlu/olumsuz ayrımında yalnızca eke değil, cümlenin bağlamdaki GERÇEK anlamına bakılmalıdır.",
      ],
      diagram: MeaningTypesDiagram(),
      diagramCaption: "Olumlu, olumsuz, soru, ünlem + \"Sanki gelecek de görecek!\" (biçimce olumlu, anlamca olumsuz).",
      badges: ["en-cok-karistirilan"],
      example: {
        prompt: "\"Hiç mi anlamadın!\" cümlesi biçimce ve anlamca nasıldır?",
        solutionLines: ["Soru biçiminde ama aslında bir sitem/olumsuzluk vurgusu taşıyor."],
        answer: "Biçimce soru, anlamca sitem/olumsuzluk bildiren bir cümle.",
      },
      miniConclusion: "Biçim her zaman anlamla örtüşmez. Şimdi KPSS'de en sık sorulan ölçüte, yapısına göre sınıflamaya geçelim.",
      miniChallenge: {
        question: "\"Yağmur hiç durmayacak sanki!\" cümlesi biçimce olumlu mudur olumsuz mudur?",
        answer: "Biçimce olumsuz (\"durmayacak\" olumsuzluk eki taşıyor) ve anlamca da olumsuzluğu pekiştiriyor.",
      },
    },
    {
      step: 5,
      title: "Yapısına Göre: Basit Cümle",
      pattern: "rule-first",
      bridge: "\"Çocuklar bahçede oynuyor.\" cümlesi kaç yargı/eylem içeriyor?",
      rule: "Yapısına göre sınıflama KPSS'de EN SIK sorulan ölçüttür. BASİT CÜMLE tek yüklem içerir ve hiçbir YAN CÜMLECİK (fiilimsi) barındırmaz (Çocuklar bahçede oynuyor).",
      why: [
        "\"Çocuklar bahçede oynuyor\" cümlesinde tek bir yargı (\"oynuyor\") vardır ve cümlede hiçbir fiilimsi (isim-fiil/sıfat-fiil/zarf-fiil) yoktur.",
        "Cümledeki öge sayısı ya da uzunluğu önemli değildir; belirleyici tek ölçüt fiilimsi varlığıdır.",
        "Bu yüzden çok ögeli, uzun görünen bir cümle bile fiilimsi içermiyorsa BASİT sayılır.",
      ],
      diagram: SimpleSentenceDiagram(),
      diagramCaption: "Çocuklar bahçede oynuyor — tek yüklem, fiilimsi yok → basit cümle.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Öğretmen sınıfta yeni konuyu heyecanla anlattı.\" cümlesi basit midir?",
        solutionLines: ["Tek yüklem (\"anlattı\") var, hiçbir fiilimsi yok."],
        answer: "Evet, basit cümledir (uzun olsa da fiilimsi içermiyor).",
      },
      miniConclusion: "Basit cümlede fiilimsi yoktur. Şimdi bir cümlede fiilimsi bulununca ne olduğunu keşfedelim.",
      miniChallenge: {
        question: "Basit cümlenin en ayırt edici özelliği nedir?",
        answer: "Tek yüklemi vardır ve yan cümlecik (fiilimsi) içermez.",
      },
    },
    {
      step: 6,
      title: "Keşif: Fiilimsi Varsa Cümle Ne Olur?",
      pattern: "discovery",
      bridge: "\"Koşarak geldi.\" cümlesinde tek yüklem (\"geldi\") var — bu basit bir cümle midir?",
      rule: "\"Koşarak geldi\" cümlesinde \"koşarak\" bir zarf-fiildir (fiilimsi) ve kendi başına bir YAN CÜMLECİK kurar. Tek yüklem olsa da fiilimsi bulunduğu için bu cümle BASİT DEĞİLDİR — BİRLEŞİK bir cümledir (girişik birleşik).",
      why: [
        "\"Koşarak\" fiilden türemiştir ve \"nasıl geldi?\" sorusuna cevap veren bir zarf-fiildir; bu, TRK-10'daki fiilimsi bilgisiyle doğrudan bağlantılıdır.",
        "Bir fiilimsinin varlığı, cümlenin içinde GİZLİ bir ikinci yargı/ilişki olduğunu gösterir; bu da cümleyi birleşik yapar.",
        "Bu yüzden yapı belirlemenin anahtar sorusu şudur: cümlede fiilimsi (yan cümlecik) var mı? Varsa cümle basit değildir.",
      ],
      diagram: VerbalNounTestDiscoveryDiagram(),
      diagramCaption: "\"Koşarak geldi\": \"koşarak\" fiilimsi → yan cümlecik → girişik birleşik cümle.",
      example: {
        prompt: "\"Gülümseyerek baktı.\" cümlesi basit midir birleşik midir?",
        solutionLines: ["\"Gülümseyerek\" bir zarf-fiildir, yan cümlecik kurar."],
        answer: "Birleşik (girişik birleşik) cümle.",
      },
      miniConclusion: "Fiilimsi varlığı cümleyi birleşik yapar. Şimdi birleşik cümlenin dört alt türüne bakalım.",
      miniChallenge: {
        question: "\"Ağlayarak anlattı.\" cümlesi basit midir birleşik midir?",
        answer: "Birleşik (\"ağlayarak\" fiilimsisi yan cümlecik kuruyor).",
      },
    },
    {
      step: 7,
      title: "Birleşik Cümle Türleri",
      pattern: "rule-first",
      bridge: "\"Koşarak geldi\", \"Çalışırsan kazanırsın\", \"Ali 'gel' dedi\", \"Duydum ki gelmiş\" — dördü de birleşik ama aynı şekilde mi kuruluyor?",
      rule: "Birleşik cümle bir TEMEL cümle ve en az bir YAN CÜMLECİKTEN oluşur. Dört türü vardır: GİRİŞİK (fiilimsiyle: Koşarak geldi), ŞARTLI (-se ekiyle: Çalışırsan kazanırsın), İÇ İÇE (bir cümle diğerinin içinde: Ali \"gel\" dedi), Kİ'Lİ (bağlaç \"ki\" ile: Duydum ki gelmiş).",
      why: [
        "Girişik birleşikte yan cümlecik bir fiilimsiyle (isim-fiil/sıfat-fiil/zarf-fiil) kurulur.",
        "Şartlı birleşikte yan cümle şart ekini (-se/-sa) taşır ve bir koşul bildirir.",
        "İç içe birleşikte bir cümle (genelde tırnak içinde aktarılan) başka bir cümlenin öge yerine geçer; ki'li birleşikte ise iki cümle \"ki\" bağlacıyla birbirine bağlanır.",
      ],
      diagram: ComplexSentenceTypesDiagram(),
      diagramCaption: "Girişik (fiilimsi), şartlı (-se), iç içe (\"gel\" dedi), ki'li (Duydum ki) — dört birleşik tür.",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Öğretmen 'sınav yarın' dedi.\" cümlesi hangi birleşik cümle türüdür?",
        solutionLines: ["Bir cümle (\"sınav yarın\") başka bir cümlenin (\"dedi\") içinde/ögesi konumunda."],
        answer: "İç içe birleşik cümle.",
      },
      miniConclusion: "Dört birleşik cümle türü farklı biçimde kurulur ama hepsinde bir yan cümlecik vardır. Şimdi basit ile birleşiğin uzunlukla nasıl yanıltıcı karıştığına bakalım.",
      miniChallenge: {
        question: "\"Erken kalkarsan kahvaltı yapabilirsin.\" cümlesi hangi birleşik cümle türüdür?",
        answer: "Şartlı birleşik cümle (-arsan şart eki).",
      },
    },
    {
      step: 8,
      title: "Basit vs Birleşik Karışıklığı",
      pattern: "misconception",
      bridge: "\"Küçük kardeşim bahçede topla neşeyle oynuyor.\" uzun bir cümle; \"Gülerek geldi.\" ise kısa. Hangisi birleşik?",
      rule: "Cümle UZUNLUĞU yapı türünü BELİRLEMEZ. Tek ölçüt fiilimsi (yan cümlecik) varlığıdır: uzun bir cümle fiilimsi yoksa BASİTTİR; kısa bir cümle fiilimsi içeriyorsa BİRLEŞİKTİR.",
      why: [
        "\"Küçük kardeşim bahçede topla neşeyle oynuyor\" cümlesi çok ögeli ve uzun görünse de tek yüklemi (\"oynuyor\") vardır ve hiçbir fiilimsi barındırmaz — bu BASİTTİR.",
        "\"Gülerek geldi\" cümlesi yalnızca iki sözcükten oluşsa da \"gülerek\" bir zarf-fiildir ve yan cümlecik kurar — bu BİRLEŞİKTİR.",
        "Bu yüzden yapı sorularında ilk refleks \"cümle uzun mu kısa mı\" değil, \"fiilimsi var mı yok mu\" olmalıdır.",
      ],
      diagram: SimpleVsComplexTrapDiagram(),
      diagramCaption: "Uzun ama fiilimsisiz (basit) vs kısa ama fiilimsili (birleşik) — uzunluk yanıltır.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Uzun ve çok ögeli cümleler birleşiktir, kısa cümleler basittir.\"",
        whyWrong: "Yapı türünü öge sayısı ya da uzunluk değil, FİİLİMSİ varlığı belirler. Uzun bir cümle fiilimsisizse basit, kısa bir cümle fiilimsiliyse birleşiktir.",
      },
      example: {
        prompt: "\"Sabahları erkenden kalkıp kahvaltı hazırlıyorum.\" cümlesi basit midir birleşik midir?",
        solutionLines: ["\"Kalkıp\" bir zarf-fiildir, yan cümlecik kuruyor."],
        answer: "Birleşik (girişik birleşik) cümle.",
      },
      miniConclusion: "Fiilimsi testi uzunluktan daha güvenilirdir. Şimdi bağımsız cümlelerin bağlandığı sıralı ve bağlı cümleye bakalım.",
      miniChallenge: {
        question: "\"Bu sabah çok erken, üstelik de soğuk havada evden çıktım.\" cümlesi basit midir birleşik midir?",
        answer: "Basit (uzun olsa da hiçbir fiilimsi içermiyor).",
      },
    },
    {
      step: 9,
      title: "Sıralı ve Bağlı Cümle",
      pattern: "rule-first",
      bridge: "\"Kalktı, giyindi, çıktı.\" ile \"Geldi ama görmedi.\" ikisi de birden fazla cümle içeriyor — aynı şekilde mi bağlanıyorlar?",
      rule: "SIRALI CÜMLE, tek başına anlamlı/bağımsız cümlelerin virgül ya da noktalı virgülle bağlanmasıyla kurulur (Kalktı, giyindi, çıktı). BAĞLI CÜMLE ise cümlelerin bir bağlaçla (ve, ama, çünkü) bağlanmasıyla kurulur (Geldi ama görmedi).",
      why: [
        "Sıralı cümlede \"kalktı\", \"giyindi\", \"çıktı\" ifadelerinin her biri TEK BAŞINA tam bir yargı bildirir; aralarında yalnızca noktalama işareti vardır.",
        "Bağlı cümlede ise \"geldi\" ve \"görmedi\" yine bağımsız birer yargıdır ama aralarında bir BAĞLAÇ (ama) bulunur.",
        "İkisinin ortak noktası, birleşik cümleden farklı olarak, her iki tarafın da kendi başına tam bir cümle olmasıdır — biri diğerine bağımlı bir yan cümlecik değildir.",
      ],
      diagram: CoordinateAndConjunctSentenceDiagram(),
      diagramCaption: "Sıralı (virgülle: Kalktı, giyindi, çıktı) vs bağlı (bağlaçla: Geldi ama görmedi).",
      badges: ["temel-kural"],
      example: {
        prompt: "\"Yağmur yağdı çünkü bulutlar yoğunlaşmıştı.\" cümlesi sıralı mıdır bağlı mıdır?",
        solutionLines: ["İki bağımsız yargı \"çünkü\" bağlacıyla bağlanmış."],
        answer: "Bağlı cümle.",
      },
      miniConclusion: "Sıralıda virgül, bağlıda bağlaç vardır; ikisinde de cümleler bağımsızdır. Şimdi bu bağımsızlığın birleşik cümleyle nasıl karıştığına bakalım.",
      miniChallenge: {
        question: "\"Kitabı aldı, okudu, geri verdi.\" cümlesi hangi türdür?",
        answer: "Sıralı cümle (bağımsız yargılar virgülle bağlanmış).",
      },
    },
    {
      step: 10,
      title: "Sıralı/Bağlı vs Birleşik Cümle",
      pattern: "misconception",
      bridge: "\"Kalktı, giyindi.\" ile \"Koşarak geldi.\" ikisi de birden fazla eylem/fiil içeriyor gibi görünüyor — aynı yapı mıdır?",
      rule: "Sıralı/bağlı cümlede birleştirilen HER parça TEK BAŞINA bağımsız bir yargıdır. Birleşik cümlede ise yan cümlecik (fiilimsi/şart/ki) TEK BAŞINA bir yargı bildirmez, TEMEL cümleye BAĞIMLIDIR.",
      why: [
        "\"Kalktı\" ve \"giyindi\" ayrı ayrı söylense bile birer tam cümledir (\"Kalktı.\" \"Giyindi.\"); bu yüzden bağımsızdırlar — SIRALIDIR.",
        "\"Koşarak\" tek başına söylendiğinde (\"Koşarak.\") bir yargı bildirmez, eksik kalır; bu yüzden \"geldi\" temel cümlesine BAĞIMLIDIR — BİRLEŞİKTİR.",
        "Bu ayrım, bir cümledeki her parçanın kendi başına anlamlı bir cümle olup olmadığı test edilerek yapılır.",
      ],
      diagram: CoordinateVsComplexTrapDiagram(),
      diagramCaption: "Kalktı, giyindi (ikisi de bağımsız → sıralı) vs Koşarak geldi (\"koşarak\" bağımlı → birleşik).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Birden fazla fiil/eylem içeren her cümle sıralı cümledir.\"",
        whyWrong: "Birden fazla fiil içermek tek başına sıralı cümle yapmaz. Eğer fiillerden biri (fiilimsi gibi) tek başına bağımsız bir yargı bildiremiyorsa, cümle sıralı değil BİRLEŞİKTİR.",
      },
      example: {
        prompt: "\"Ders çalıştı, sınavı kazandı.\" ile \"Çalışarak sınavı kazandı.\" aynı yapı türü müdür?",
        solutionLines: ["Birincisinde iki bağımsız yargı var, ikincisinde \"çalışarak\" tek başına yargı bildirmiyor."],
        answer: "Hayır — ilki sıralı, ikincisi birleşik (girişik birleşik) cümledir.",
      },
      miniConclusion: "Bağımsız yargılar sıralı/bağlı, bağımlı yan cümlecik birleşik cümle yapar. Şimdi dört ölçütü bir arada test eden bir cümleye bakalım.",
      miniChallenge: {
        question: "\"Yağmur yağıyordu, sokaklar boştu.\" cümlesi sıralı mıdır birleşik midir?",
        answer: "Sıralı cümle (iki bağımsız yargı virgülle bağlanmış).",
      },
    },
    {
      step: 11,
      title: "Genel Cümle Türü Analizi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: \"Erken kalkan öğrenci mi başarılı olur?\" cümlesini dört ölçüte göre birden sınıflandırabilir misin?",
      rule: "Bir cümle DÖRT ölçüte göre AYNI ANDA sınıflandırılabilir; her ölçüt kendi sorusuyla BAĞIMSIZ olarak incelenir ve birbirini etkilemez.",
      why: [
        "Yüklemine göre: \"olur\" çekimli bir fiildir — FİİL CÜMLESİ.",
        "Yerine göre: yüklem sonda — KURALLI. Anlamına göre: \"mi\" soru eki var — SORU CÜMLESİ.",
        "Yapısına göre: \"kalkan\" bir sıfat-fiildir (fiilimsi), yan cümlecik kurar — BİRLEŞİK (girişik birleşik) cümle.",
      ],
      diagram: FinalSentenceTypeWorkedDiagram(),
      diagramCaption: "Fiil cümlesi + kurallı + soru + birleşik — dört ölçüt aynı cümlede birlikte sınıflanır.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "\"Ne kadar da güzel konuşuyor bu çocuk!\" cümlesini anlamına ve yerine göre sınıflandır.",
        solutionLines: ["\"Ne kadar da\" duygu/heyecan bildiriyor; yüklem (\"konuşuyor\") sonda değil."],
        answer: "Anlamına göre ünlem cümlesi, yerine göre devrik cümle.",
      },
      miniConclusion: "Cümle Türleri konusunu tamamladın! Yüklem türünden konumuna, anlamdan yapıya kadar dört ölçütü ayrı ayrı test etmeyi öğrendin — ve en kritik ölçütün her zaman fiilimsi varlığı olduğunu gördün.",
      miniChallenge: {
        question: "\"Gülerek anlattığı hikâye herkesi güldürdü.\" cümlesi yapısına göre nedir?",
        answer: "Birleşik cümle (\"gülerek\" ve \"anlattığı\" fiilimsileri yan cümlecik kuruyor).",
      },
    },
  ],
  finalSummary: [
    "Yüklemine göre: fiil cümlesi (çekimli fiil: uyudu) veya isim cümlesi (ek fiilli isim: öğretmendir).",
    "Yüklemin yerine göre: kurallı (yüklem sonda), devrik (yüklem var ama sonda değil), eksiltili (yüklem hiç yok).",
    "Anlamına göre: olumlu/olumsuz/soru/ünlem; biçimce olumlu bir cümle anlamca olumsuz olabilir.",
    "Yapısına göre (en sık soru): basit cümlede fiilimsi yok; birleşik cümlede en az bir fiilimsi/şart/ki'li yan cümlecik var.",
    "Yapı belirlemenin anahtarı fiilimsi testi: uzunluk değil, fiilimsi varlığı basit/birleşik ayrımını yapar.",
    "Birleşik cümle türleri: girişik (fiilimsi), şartlı (-se), iç içe (\"gel\" dedi), ki'li (Duydum ki).",
    "Sıralı (virgülle) ve bağlı (bağlaçla) cümlede birleştirilen her parça bağımsız bir yargıdır; birleşikte yan cümlecik bağımlıdır.",
    "Bir cümle dört ölçüte göre aynı anda sınıflanabilir; her ölçüt kendi sorusuyla bağımsız incelenir.",
  ],
};
