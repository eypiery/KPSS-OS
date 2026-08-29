import {
  CaliphateTransferVsAbolitionTrapDiagram,
  CapitulationStartVsEndTrapDiagram,
  FetretEndedDiagram,
  FinalPadishahTimelineWorkedDiagram,
  FoundingStepsDiagram,
  IIMuratBalkanDiagram,
  IKosovaVsIIKosovaTrapDiagram,
  IstanbulConquestCauseEffectDiagram,
  JanissaryAndKosovoDiagram,
  KanuniWidestBordersDiagram,
  KurulusYukselmeMasterTimelineDiagram,
  NigboluVsAnkaraTrapDiagram,
  YavuzEasternCampaignsDiagram,
  YildirimTwoFatesDiscoveryDiagram,
} from "../diagrams/osmanli-kurulus-yukselme-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-04-osmanli-kurulus-yukselme.md'den elle türetildi (bilgi kaybı yok).
 * 3 alt konu (Kuruluş, Yükselme, Savaşlar-Antlaşmalar) Osmanlı bloğunun
 * en yüksek ağırlıklı konusu olduğundan 13 bölümle işlendi. Pattern sırası:
 * rule-first(1) → rule-first(2) → discovery(3) → misconception(4) →
 * rule-first(5) → rule-first(6) → misconception(7) → rule-first(8) →
 * rule-first(9) → misconception(10) → rule-first(11) → misconception(12) →
 * worked-question(13) — art arda en fazla 2 aynı pattern (1,2 / 5,6 / 8,9).
 */
export const tar04OsmanliKurulusYukselmeLesson: LessonContent = {
  hero: {
    title: "Osmanlı Devleti Kuruluş ve Yükselme Dönemi",
    oneLiner:
      "Küçük bir Söğüt beyliğinden İstanbul'un fatihi ve halifenin efendisi olmaya — her padişah bir öncekinin bıraktığı yerden devam eden zincirleme bir yükseliş.",
    importance: "Yüksek",
  },
  overviewDiagram: KurulusYukselmeMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Osman Bey ve Orhan Bey: Kuruluşun İlk Adımları",
      pattern: "rule-first",
      rule: "Osman Bey, devleti SÖĞÜT merkezli olarak kurmuştur. Oğlu Orhan Bey, BURSA'yı başkent yapmış, ÇİMPE KALESİ ile Rumeli'ye (Avrupa'ya) İLK ADIMI atmış ve İZNİK'te İLK MEDRESEYİ, ayrıca İLK DÜZENLİ ORDUYU (yaya-müsellem) kurmuştur.",
      why: [
        "Osman Bey'in gaza anlayışı küçük beyliğin temelini attı.",
        "Çimpe Kalesi, Anadolu'dan Avrupa'ya ilk geçiş noktasıdır.",
      ],
      diagram: FoundingStepsDiagram(),
      diagramCaption: "Osman Bey (Söğüt, kurucu) → Orhan Bey (Bursa, Çimpe/Rumeli, ilk medrese, ilk ordu).",
      badges: ["temel-kural"],
      example: {
        prompt: "Rumeli'ye (Avrupa'ya) ilk kez geçişi sağlayan padişah ve kale hangisidir?",
        solutionLines: ["Bu geçiş Osman Bey'in oğlu döneminde gerçekleşmiştir."],
        answer: "Orhan Bey; Çimpe Kalesi.",
      },
      miniConclusion: "Osman kurdu, Orhan Avrupa'ya açıldı. Şimdi bir sonraki padişahın kurduğu köklü askeri teşkilata bakalım.",
      miniChallenge: {
        question: "Osmanlı Devleti'nin ilk başkenti neresidir, ilk merkezi neresidir?",
        answer: "Söğüt (Osman Bey merkezi); Bursa ilk gerçek başkenttir (Orhan Bey).",
      },
    },
    {
      step: 2,
      title: "I. Murat: Yeniçeri Ocağı ve I. Kosova",
      pattern: "rule-first",
      bridge: "Orhan Bey'in kurduğu ilk düzenli ordu, bir sonraki padişah döneminde nasıl kurumsallaştı?",
      rule: "I. Murat (Hüdavendigâr) döneminde YENİÇERİ OCAĞI ve DEVŞİRME sistemi teşkilatlanmıştır. 1389 I. KOSOVA SAVAŞI'nda Sırplara karşı zafer kazanılmış, ancak I. Murat savaş meydanında ŞEHİT olmuştur.",
      why: [
        "Devşirme, Hristiyan tebadan seçilen çocukları orduya kazandırır.",
        "I. Kosova zaferle bitti ama padişah savaş meydanında şehit oldu.",
      ],
      diagram: JanissaryAndKosovoDiagram(),
      diagramCaption: "I. Murat: Yeniçeri Ocağı kuruldu; I. Kosova (1389) zafer — ama padişah şehit oldu.",
      badges: ["kpss-sik"],
      example: {
        prompt: "I. Kosova Savaşı (1389) hangi padişah dönemine aittir ve o padişaha ne olmuştur?",
        solutionLines: ["Savaş kazanılmış ama padişah hayatını kaybetmiştir."],
        answer: "I. Murat dönemi; savaş kazanılmış ancak I. Murat şehit olmuştur.",
      },
      miniConclusion: "I. Murat hem kurumsallaştırdı hem şehit oldu. Şimdi bir sonraki padişahın zafer ve yenilgiyi aynı anda yaşadığı döneme geçelim.",
      miniChallenge: {
        question: "Yeniçeri Ocağı hangi padişah döneminde teşkilatlanmıştır?",
        answer: "I. Murat döneminde.",
      },
    },
    {
      step: 3,
      title: "Keşif: Yıldırım Bayezid'in İki Kaderi",
      pattern: "discovery",
      bridge: "Aynı padişah, birkaç yıl arayla hem büyük bir zafer hem büyük bir yenilgi yaşayabilir mi?",
      rule: "Yıldırım Bayezid, 1396'da NİĞBOLU'da Haçlıları yenmiştir; ancak 1402'de ANKARA SAVAŞI'nda Timur'a yenilmiş, bu yenilgi devleti FETRET DEVRİ'NE (1402-1413, taht kavgaları) sürüklemiştir.",
      why: [
        "Niğbolu, Haçlı ittifakına karşı Osmanlı gücünü kanıtladı.",
        "Timur karşısında ordu dağıldı, padişah esir düştü.",
      ],
      diagram: YildirimTwoFatesDiscoveryDiagram(),
      diagramCaption: "Niğbolu (1396, zafer) → Ankara Savaşı (1402, yenilgi) → Fetret Devri (1402-1413).",
      example: {
        prompt: "Ankara Savaşı (1402) kimler arasında olmuş ve sonucu ne olmuştur?",
        solutionLines: ["Bu yenilgi devleti yıkmamış, ama bir kriz dönemine sokmuştur."],
        answer: "Yıldırım Bayezid ile Timur arasında; Osmanlı yenilmiş, Fetret Devri başlamıştır.",
      },
      miniConclusion: "Yıldırım hem zafer hem yenilgi yaşadı. Şimdi bu iki savaşın nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Niğbolu Zaferi (1396) hangi güce karşı kazanılmıştır?",
        answer: "Haçlılara karşı.",
      },
    },
    {
      step: 4,
      title: "Niğbolu vs Ankara Savaşı",
      pattern: "misconception",
      bridge: "İkisi de Yıldırım Bayezid dönemine ait — aynı sonucu mu doğurdular?",
      rule: "Niğbolu (1396) Haçlılara karşı kazanılan bir ZAFERDİR; Ankara Savaşı (1402) ise Timur'a karşı alınan bir YENİLGİDİR. Aynı padişah döneminde olsalar da sonuçları TAM TERSİDİR.",
      why: [
        "Niğbolu'da rakip Haçlı ittifakıdır; Osmanlı kazanmıştır.",
        "Ankara'da rakip Timur'dur; yenilgi Fetret Devri'ni doğurdu.",
      ],
      diagram: NigboluVsAnkaraTrapDiagram(),
      diagramCaption: "Niğbolu (1396, zafer, Haçlı) vs Ankara Savaşı (1402, yenilgi, Timur) — aynı padişah, zıt sonuç.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Niğbolu ve Ankara Savaşı aynı sonucu (zafer ya da yenilgi) doğurmuştur, ikisi de Haçlılara karşıdır.\"",
        whyWrong: "Niğbolu Haçlılara karşı kazanılan bir ZAFERDİR; Ankara Savaşı ise Timur'a karşı alınan bir YENİLGİDİR ve Fetret Devri'ni başlatmıştır. Rakip ve sonuç bakımından ikisi tamamen farklıdır.",
      },
      example: {
        prompt: "Fetret Devri'ni başlatan savaş hangisidir?",
        solutionLines: ["Bu savaşın rakibi Haçlılar değil, Timur'dur."],
        answer: "Ankara Savaşı (1402).",
      },
      miniConclusion: "Niğbolu zafer, Ankara Savaşı yenilgidir. Şimdi Fetret Devri'ni sona erdiren padişaha bakalım.",
      miniChallenge: {
        question: "Ankara Savaşı'nda Osmanlı'yı kim yenmiştir?",
        answer: "Timur.",
      },
    },
    {
      step: 5,
      title: "I. Mehmet: Fetret Devrini Bitiren \"İkinci Kurucu\"",
      pattern: "rule-first",
      bridge: "Fetret Devri'ndeki taht kavgalarını kim, nasıl sona erdirdi?",
      rule: "I. Mehmet (Çelebi), Fetret Devri'ni (1402-1413) sona erdirerek devleti YENİDEN BİRLEŞTİRMİŞTİR; bu nedenle \"İKİNCİ KURUCU\" olarak anılır.",
      why: [
        "Fetret boyunca Bayezid'in oğulları taht için mücadele etti.",
        "I. Mehmet toparlamayı Osman Bey'in kuruluşuna benzer kıldı.",
      ],
      diagram: FetretEndedDiagram(),
      diagramCaption: "Fetret Devri (1402-1413) → I. Mehmet (Çelebi) devleti yeniden birleştirdi.",
      example: {
        prompt: "Fetret Devri'ni sona erdirip devleti yeniden birleştiren padişah kimdir?",
        solutionLines: ["Bu padişah \"ikinci kurucu\" olarak anılır."],
        answer: "I. Mehmet (Çelebi Mehmet).",
      },
      miniConclusion: "I. Mehmet devleti yeniden birleştirdi. Şimdi onun oğlu II. Murat'ın Balkanlardaki zaferlerine bakalım.",
      miniChallenge: {
        question: "\"İkinci kurucu\" olarak anılan padişah kimdir?",
        answer: "I. Mehmet (Çelebi).",
      },
    },
    {
      step: 6,
      title: "II. Murat: Varna ve II. Kosova",
      pattern: "rule-first",
      bridge: "Devlet yeniden birleşince, Balkanlardaki üstünlük nasıl pekiştirildi?",
      rule: "II. Murat, VARNA (1444) ve II. KOSOVA (1448) zaferleriyle Haçlılara karşı Balkanlarda Osmanlı üstünlüğünü pekiştirmiştir.",
      why: [
        "Varna zaferi Haçlı ittifakının bölgedeki gücünü kırdı.",
        "II. Kosova, İstanbul'un fethine giden yolu açtı.",
      ],
      diagram: IIMuratBalkanDiagram(),
      diagramCaption: "II. Murat: Varna (1444) ve II. Kosova (1448) — Balkanlarda Haçlılara karşı üstünlük.",
      badges: ["temel-kural"],
      example: {
        prompt: "II. Murat'ın Balkanlarda Osmanlı üstünlüğünü pekiştiren iki zaferi hangileridir?",
        solutionLines: ["İkisi de Haçlılara karşı kazanılmıştır."],
        answer: "Varna (1444) ve II. Kosova (1448).",
      },
      miniConclusion: "Varna ve II. Kosova Balkan üstünlüğünü pekiştirdi. Şimdi bu ikinci Kosova'nın, ilkiyle nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Varna Savaşı hangi yılda kazanılmıştır?",
        answer: "1444.",
      },
    },
    {
      step: 7,
      title: "I. Kosova vs II. Kosova",
      pattern: "misconception",
      bridge: "İsimleri neredeyse aynı — ama hangi padişaha, hangi tarihe ait?",
      rule: "I. KOSOVA (1389), I. MURAT dönemine aittir ve bu savaşta padişah şehit olmuştur. II. KOSOVA (1448) ise II. MURAT dönemine aittir ve Balkan üstünlüğünü pekiştirmiştir.",
      why: [
        "Aynı coğrafya (Kosova) isim benzerliği yaratıp karıştırır.",
        "I. Murat şehit oldu, II. Murat üstünlüğü pekiştirdi.",
      ],
      diagram: IKosovaVsIIKosovaTrapDiagram(),
      diagramCaption: "I. Kosova (1389, I. Murat, şehit) vs II. Kosova (1448, II. Murat, üstünlük) — farklı padişah ve tarih.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"I. Kosova ve II. Kosova aynı padişah döneminde, art arda yaşanan aynı savaşın devamıdır.\"",
        whyWrong: "I. Kosova (1389) I. Murat dönemine, II. Kosova (1448) ise II. Murat dönemine aittir; aralarında yaklaşık 60 yıl ve farklı bir padişah kuşağı vardır. İki ayrı savaştır.",
      },
      example: {
        prompt: "Hangi Kosova Savaşı'nda padişah şehit olmuştur?",
        solutionLines: ["Bu, iki savaştan daha erken olanıdır."],
        answer: "I. Kosova Savaşı (1389, I. Murat).",
      },
      miniConclusion: "I. Kosova I. Murat'a, II. Kosova II. Murat'a aittir. Şimdi Osmanlı tarihinin en büyük dönüm noktasına, İstanbul'un Fethi'ne geçelim.",
      miniChallenge: {
        question: "II. Kosova Savaşı hangi padişah döneminde kazanılmıştır?",
        answer: "II. Murat döneminde (1448).",
      },
    },
    {
      step: 8,
      title: "Fatih Sultan Mehmet: İstanbul'un Fethi",
      pattern: "rule-first",
      bridge: "II. Murat'ın oğlu, Osmanlı tarihinin en büyük dönüm noktasını nasıl gerçekleştirdi?",
      rule: "1453'te Fatih Sultan Mehmet (II. Mehmet), İSTANBUL'U FETHETMİŞTİR; bu olayla BİZANS sona ermiş, İstanbul başkent olmuş ve ORTA ÇAĞ KAPANIP YENİ ÇAĞ AÇILMIŞTIR.",
      why: [
        "Fetih, bin yıllık Bizans İmparatorluğu'nun sonunu getirdi.",
        "Bu, yalnızca Osmanlı için değil dünya tarihi için dönüm noktasıdır.",
      ],
      diagram: IstanbulConquestCauseEffectDiagram(),
      diagramCaption: "İstanbul'un Fethi (1453) → Bizans sona erdi, İstanbul başkent oldu → Orta Çağ kapandı, Yeni Çağ açıldı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "İstanbul'un fethinin çağlar açısından önemi nedir?",
        solutionLines: ["Bu olay dünya tarihi için de bir dönüm noktasıdır."],
        answer: "Orta Çağ'ı kapatıp Yeni Çağ'ı açmıştır; Bizans (Doğu Roma) sona ermiştir.",
      },
      miniConclusion: "İstanbul'un Fethi bir çağı kapatıp yenisini açtı. Şimdi Fatih'ten sonraki büyük fetih dalgasına, Yavuz'un doğu seferlerine bakalım.",
      miniChallenge: {
        question: "İstanbul'un fethi hangi yılda, hangi padişah tarafından gerçekleştirilmiştir?",
        answer: "1453, Fatih Sultan Mehmet (II. Mehmet).",
      },
    },
    {
      step: 9,
      title: "Yavuz Sultan Selim: Doğu Seferleri ve Halifelik",
      pattern: "rule-first",
      bridge: "Fatih'ten sonra Osmanlı, doğuya yönelerek İslam dünyasının liderliğine nasıl ulaştı?",
      rule: "Yavuz Sultan Selim, ÇALDIRAN'da (1514) Safevileri, MERCİDABIK (1516) ve RİDANİYE'DE (1517) Memlûkleri yenmiştir. Mısır seferiyle HALİFELİK OSMANLI'YA GEÇMİŞ, kutsal emanetler İstanbul'a getirilmiştir.",
      why: [
        "Çaldıran doğuda Safevi tehdidini bir süre sınırladı.",
        "Mercidabık/Ridaniye Memlûkleri sona erdirip halifeliği getirdi.",
      ],
      diagram: YavuzEasternCampaignsDiagram(),
      diagramCaption: "Çaldıran (Safevi) + Mercidabık/Ridaniye (Memlûk) → Halifelik Osmanlı'ya geçti (1517).",
      badges: ["temel-kural"],
      example: {
        prompt: "Halifelik Osmanlı Devleti'ne hangi padişah ve hangi seferle geçmiştir?",
        solutionLines: ["Bu sefer Memlûk Devleti'ni sona erdirmiştir."],
        answer: "Yavuz Sultan Selim; 1517 Mısır (Memlûk) seferiyle.",
      },
      miniConclusion: "Yavuz doğu seferleriyle halifeliği Osmanlı'ya kazandırdı. Şimdi bu kazanımın, 1924'teki kaldırılmayla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Çaldıran Savaşı hangi devlete karşı kazanılmıştır?",
        answer: "Safevi Devleti'ne (İran) karşı.",
      },
    },
    {
      step: 10,
      title: "Halifeliğin Geçişi vs Kaldırılması",
      pattern: "misconception",
      bridge: "Halifelik hem Osmanlı tarihinde hem Cumhuriyet tarihinde geçer — aynı yönde bir olay mı?",
      rule: "1517'de halifelik Osmanlı'ya GEÇMİŞTİR (Yavuz Sultan Selim, bir KAZANIM); 1924'te ise halifelik KALDIRILMIŞTIR (TBMM kararıyla, bir İNKILAP). İkisi TAM TERSİ yönde olaylardır.",
      why: [
        "1517 geçişi padişahın dinî otoritesini artıran bir kazanımdır.",
        "1924 kaldırılışı laik devlet kurma sürecinin bir inkılabıdır.",
      ],
      diagram: CaliphateTransferVsAbolitionTrapDiagram(),
      diagramCaption: "1517 halifeliğin geçişi (kazanım) vs 1924 kaldırılması (inkılap) — dört yüzyıllık fark.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Halifeliğin Osmanlı'ya geçmesi ile kaldırılması aynı dönemde, birbirine bağlı olaylardır.\"",
        whyWrong: "Halifelik 1517'de Yavuz Sultan Selim döneminde Osmanlı'ya GEÇMİŞ; 1924'te ise Türkiye Büyük Millet Meclisi kararıyla KALDIRILMIŞTIR. Aralarında yaklaşık 400 yıl vardır ve tamamen farklı siyasi bağlamlara aittir.",
      },
      example: {
        prompt: "Halifelik hangi yılda ve hangi kararla kaldırılmıştır?",
        solutionLines: ["Bu, Cumhuriyet döneminin bir inkılabıdır, Osmanlı dönemi değil."],
        answer: "1924, TBMM kararıyla.",
      },
      miniConclusion: "Halifeliğin geçişi kazanım, kaldırılması inkılaptır. Şimdi Osmanlı'nın en geniş sınırlarına ulaştığı döneme, Kanuni'ye bakalım.",
      miniChallenge: {
        question: "Halifelik Osmanlı'ya hangi yılda geçmiştir?",
        answer: "1517.",
      },
    },
    {
      step: 11,
      title: "Kanuni Sultan Süleyman: En Geniş Sınırlar",
      pattern: "rule-first",
      bridge: "Yavuz'un genişlettiği devlet, oğlu döneminde nereye ulaştı?",
      rule: "Kanuni Sultan Süleyman, en uzun saltanatı sürmüştür. MOHAÇ (1526) ile Macaristan'a üstünlük sağlamış, PREVEZE (1538, Barbaros) ile Akdeniz'de egemen olmuş; devlet EN GENİŞ SINIRLARINA ulaşmıştır.",
      why: [
        "Mohaç, Macaristan'ı Osmanlı etkisine soktu.",
        "Preveze (Barbaros) Osmanlı'yı Akdeniz'in en güçlü deniz gücü yaptı.",
      ],
      diagram: KanuniWidestBordersDiagram(),
      diagramCaption: "Mohaç (1526, Macaristan) + Preveze (1538, Barbaros) → en geniş sınırlar.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Preveze Deniz Zaferi (1538) hangi komutan ve padişah dönemine aittir?",
        solutionLines: ["Bu zafer Akdeniz'de Osmanlı egemenliğini sağlamıştır."],
        answer: "Barbaros Hayreddin Paşa; Kanuni Sultan Süleyman dönemi.",
      },
      miniConclusion: "Kanuni Mohaç ve Preveze ile en geniş sınırlara ulaştı. Şimdi onun döneminde başlayan bir ekonomik uygulamaya, kapitülasyonlara bakalım.",
      miniChallenge: {
        question: "Mohaç Meydan Muharebesi (1526) hangi padişah döneminde, kime karşı kazanılmıştır?",
        answer: "Kanuni Sultan Süleyman; Macaristan'a karşı.",
      },
    },
    {
      step: 12,
      title: "İlk Kapitülasyon vs Kapitülasyonların Kaldırılması",
      pattern: "misconception",
      bridge: "Kapitülasyonlar Osmanlı'yı hem güçlendirdi hem sonradan zayıflattı — bu nasıl mümkün?",
      rule: "1535'te Kanuni döneminde Fransa'ya verilen İLK KAPİTÜLASYON, SÜRELİ ve dostluk amaçlıydı. Ancak zamanla SÜREKLİ hâle gelen bu ayrıcalıklar devlete zarar vermiş, 1923'te LOZAN'DA KALDIRILMIŞTIR.",
      why: [
        "Kanuni döneminde bu, Fransa'yla geçici ticari bir ayrıcalıktı.",
        "Sonradan sürekli hâle gelip devlet ekonomisine zarar verdi.",
      ],
      diagram: CapitulationStartVsEndTrapDiagram(),
      diagramCaption: "1535 ilk kapitülasyon (süreli, dostluk) vs 1923 Lozan'da kaldırılması (sürekli hâle gelip zarar vermişti).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Kapitülasyonlar başından beri devlete zararlıydı ve bu yüzden hemen kaldırılmıştır.\"",
        whyWrong: "1535'teki ilk kapitülasyon SÜRELİ ve dostluk amaçlıydı, zararlı değildi. Zamanla SÜREKLİ hâle gelmesi devlete zarar vermeye başlamış ve ancak 1923'te Lozan'da kaldırılabilmiştir — aradan dört yüzyıla yakın süre geçmiştir.",
      },
      example: {
        prompt: "İlk kapitülasyonlar hangi padişah döneminde, hangi devlete verilmiştir?",
        solutionLines: ["Bu, dostluk amaçlı, süreli bir ayrıcalıktı."],
        answer: "Kanuni Sultan Süleyman döneminde Fransa'ya (1535).",
      },
      miniConclusion: "Kapitülasyonlar süreli başlayıp sürekli hâle geldi ve ancak Lozan'da kaldırıldı. Şimdi tüm kuruluş-yükselme dönemini kronolojik olarak test edelim.",
      miniChallenge: {
        question: "Kapitülasyonlar hangi antlaşmayla tamamen kaldırılmıştır?",
        answer: "1923 Lozan Antlaşması.",
      },
    },
    {
      step: 13,
      title: "Genel Padişah-Olay Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Ankara Savaşı'ndan Preveze'ye kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Kuruluş ve Yükselme dönemi KRONOLOJİK bir zincirdir; her padişah bir öncekinin bıraktığı yerden devam eder ve her olay FARKLI bir padişaha aittir.",
      why: [
        "1402 Ankara/Fetret → 1453 İstanbul Fethi arası bir toparlanma dönemidir.",
        "1517 Halifelik → 1526-38 Mohaç/Preveze ayrı padişahların başarısıdır.",
      ],
      diagram: FinalPadishahTimelineWorkedDiagram(),
      diagramCaption: "1402 Ankara/Fetret → 1453 İstanbul Fethi → 1517 Halifelik → 1526-38 Mohaç/Preveze.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "İstanbul'un Fethi ile halifeliğin Osmanlı'ya geçişi arasında hangi padişah hüküm sürmüştür?",
        solutionLines: ["Bu padişah Fatih ile Yavuz arasındadır."],
        answer: "II. Bayezid (Cem Sultan olayıyla anılır).",
      },
      miniConclusion: "Osmanlı Kuruluş ve Yükselme Dönemi konusunu tamamladın! Osman Bey'den Kanuni'ye kadar tüm padişah zincirini, her savaşın ve her dönüm noktasının FARKLI bir olaya ait olduğunu kurdun.",
      miniChallenge: {
        question: "Osmanlı Devleti en geniş sınırlarına hangi padişah döneminde ulaşmıştır?",
        answer: "Kanuni Sultan Süleyman döneminde.",
      },
    },
  ],
  finalSummary: [
    "Osman Bey Söğüt'te kurdu; Orhan Bey Bursa'yı başkent yaptı, Çimpe Kalesi ile Rumeli'ye geçti, ilk medrese ve ilk düzenli orduyu kurdu.",
    "I. Murat Yeniçeri Ocağı'nı kurdu; I. Kosova'da (1389) zafer kazandı ama şehit oldu. Yıldırım Bayezid Niğbolu'da (1396) kazandı, Ankara Savaşı'nda (1402) Timur'a yenilip Fetret Devri'ni başlattı.",
    "I. Mehmet Fetret'i bitirip devleti yeniden birleştirdi (\"ikinci kurucu\"); II. Murat Varna (1444) ve II. Kosova (1448) ile Balkan üstünlüğünü pekiştirdi.",
    "Fatih Sultan Mehmet 1453'te İstanbul'u fethetti — Bizans sona erdi, Orta Çağ kapanıp Yeni Çağ açıldı.",
    "Yavuz Sultan Selim Çaldıran (Safevi), Mercidabık ve Ridaniye (Memlûk) zaferleriyle 1517'de halifeliği Osmanlı'ya kazandırdı (1924'teki kaldırılmasıyla karıştırılmamalı).",
    "Kanuni Sultan Süleyman Mohaç (1526) ve Preveze (1538, Barbaros) ile devleti en geniş sınırlarına ulaştırdı; 1535'te Fransa'ya ilk (süreli) kapitülasyonu verdi.",
    "Kapitülasyonlar zamanla sürekli hâle gelip zarar vermiş, ancak 1923 Lozan'da kaldırılabilmiştir.",
  ],
};
