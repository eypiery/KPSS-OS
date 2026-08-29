import {
  BalkanWarsDiscoveryDiagram,
  CanakkaleVictoryDiagram,
  FinalWarTimelineWorkedDiagram,
  FrontTypesDiagram,
  IBalkanVsIIBalkanTrapDiagram,
  IzmirOccupationDiscoveryDiagram,
  IzmirVsSamsunTrapDiagram,
  MondrosDiagram,
  MondrosVsSevrTrapDiagram,
  SocietiesDiagram,
  TaarruzVsSavunmaTrapDiagram,
  TrablusgarpDiagram,
  WWIEntryDiagram,
  YuzyilBasindaMasterTimelineDiagram,
} from "../diagrams/yirminci-yuzyil-basinda-osmanli-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-08-yirminci-yuzyil-basinda-osmanli.md'den elle türetildi (bilgi
 * kaybı yok). 4 alt konu (Trablusgarp-Balkan, I. Dünya Savaşı, Mondros-
 * İşgaller, Cemiyetler) İnkılap bloğunun girişi olduğundan 13 bölümle
 * işlendi. Pattern sırası: rule-first(1) → discovery(2) →
 * misconception(3) → rule-first(4) → rule-first(5) → misconception(6) →
 * rule-first(7) → rule-first(8) → misconception(9) → discovery(10) →
 * rule-first(11) → misconception(12) → worked-question(13) — art arda
 * en fazla 2 aynı pattern (4,5 ve 7,8).
 */
export const tar08YirminciYuzyilBasindaOsmanliLesson: LessonContent = {
  hero: {
    title: "XX. Yüzyıl Başında Osmanlı",
    oneLiner:
      "İnkılap Tarihi'nin girişi — Trablusgarp'tan Mondros'a, her savaş bir öncekinin bıraktığı yaradan devam eder ve sonunda İzmir'in işgaliyle bir kıvılcım çakar.",
    importance: "Yüksek",
  },
  overviewDiagram: YuzyilBasindaMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Trablusgarp Savaşı: Kuzey Afrika'nın Kaybı",
      pattern: "rule-first",
      rule: "1911-1912 Trablusgarp Savaşı'nda Osmanlı İTALYA'ya karşı savaşmış ve Kuzey Afrika'daki SON toprağını (Trablusgarp/Libya) kaybetmiştir. Savaş, Balkan Savaşı çıkınca aceleyle USİ ANTLAŞMASI ile bitirilmiştir.",
      why: [
        "Mustafa Kemal Derne-Tobruk'ta ilk askeri deneyimini yaşadı.",
        "Balkan tehlikesi belirince savaş aceleyle bitirildi.",
      ],
      diagram: TrablusgarpDiagram(),
      diagramCaption: "Trablusgarp Savaşı (1911-12, İtalya) → Kuzey Afrika'nın son toprağı kayboldu → Uşi Antlaşması.",
      badges: ["temel-kural"],
      example: {
        prompt: "Trablusgarp Savaşı (1911-1912) hangi devlete karşı yapılmış ve sonucu ne olmuştur?",
        solutionLines: ["Bu savaşta Mustafa Kemal de görev almıştır."],
        answer: "İtalya'ya karşı; Osmanlı Kuzey Afrika'daki son toprağını kaybetmiştir.",
      },
      miniConclusion: "Trablusgarp, Osmanlı'nın Kuzey Afrika'daki son toprağının kaybıdır. Şimdi hemen ardından patlak veren Balkan Savaşları'nın iki farklı yüzünü keşfedelim.",
      miniChallenge: {
        question: "Trablusgarp Savaşı'nı sona erdiren antlaşma hangisidir?",
        answer: "Uşi Antlaşması.",
      },
    },
    {
      step: 2,
      title: "Keşif: Balkan Savaşları'nın İki Aşaması",
      pattern: "discovery",
      bridge: "Edirne bir savaşta kaybedilip başka bir savaşta nasıl geri alınabildi?",
      rule: "I. BALKAN SAVAŞI'nda Osmanlı, Balkan devletlerine (Yunanistan, Bulgaristan, Sırbistan, Karadağ) karşı YENİLMİŞ ve Edirne dahil toprakların çoğunu kaybetmiştir. II. BALKAN SAVAŞI'nda ise Balkan devletleri KENDİ ARALARINDA savaşmış, bu karışıklıktan yararlanan Osmanlı Edirne'yi GERİ ALMIŞTIR.",
      why: [
        "Birleşen Balkan devletleri zayıf Osmanlı'ya hızlı zafer kazandı.",
        "Paylaşım kavgası çıkınca Osmanlı Edirne'yi geri aldı.",
      ],
      diagram: BalkanWarsDiscoveryDiagram(),
      diagramCaption: "I. Balkan (Osmanlı yenildi, Edirne kayboldu) → II. Balkan (Balkanlılar kendi arasında) → Edirne geri alındı.",
      example: {
        prompt: "Balkan Savaşları sonucunda bağımsızlığını kazanan devlet hangisidir?",
        solutionLines: ["Bu devlet Osmanlı'dan değil, Balkan karmaşasından doğmuştur."],
        answer: "Arnavutluk.",
      },
      miniConclusion: "Edirne bir savaşta kaybedildi, diğerinde geri alındı. Şimdi bu iki Balkan savaşının nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "II. Balkan Savaşı kimler arasında yaşanmıştır?",
        answer: "Balkan devletlerinin kendi aralarında.",
      },
    },
    {
      step: 3,
      title: "I. Balkan vs II. Balkan Savaşı",
      pattern: "misconception",
      bridge: "İkisi de \"Balkan Savaşı\" adını taşıyor — aynı taraflar arasında mı?",
      rule: "I. Balkan Savaşı OSMANLI ile Balkan devletleri arasındadır ve Edirne KAYBEDİLMİŞTİR. II. Balkan Savaşı ise Balkan devletlerinin KENDİ ARASINDADIR ve bu sırada Osmanlı Edirne'yi GERİ ALMIŞTIR.",
      why: [
        "I. Balkan'da taraf doğrudan Osmanlı'dır, toprak kaybetti.",
        "II. Balkan'da Osmanlı taraf değildir, Balkanlılar kendi arasındadır.",
      ],
      diagram: IBalkanVsIIBalkanTrapDiagram(),
      diagramCaption: "I. Balkan (Osmanlı-Balkanlılar, Edirne kayboldu) vs II. Balkan (Balkanlılar arası, Edirne geri alındı).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"I. ve II. Balkan Savaşı aynı taraflar arasında, art arda yaşanan tek bir savaşın devamıdır.\"",
        whyWrong: "I. Balkan Savaşı Osmanlı ile Balkan devletleri arasındadır (Osmanlı yenilmiştir). II. Balkan Savaşı ise Balkan devletlerinin KENDİ ARASINDADIR; Osmanlı bu savaşta taraf değildir, yalnızca ortaya çıkan fırsattan yararlanarak Edirne'yi geri almıştır.",
      },
      example: {
        prompt: "Edirne hangi Balkan Savaşı'nda kaybedilmiş, hangisinde geri alınmıştır?",
        solutionLines: ["Kayıp Osmanlı'nın doğrudan taraf olduğu savaştadır."],
        answer: "I. Balkan Savaşı'nda kaybedilmiş, II. Balkan Savaşı'nda geri alınmıştır.",
      },
      miniConclusion: "I. Balkan Osmanlı'nın kaybı, II. Balkan Balkanlıların kendi arasıdır. Şimdi Osmanlı'yı çok daha büyük bir savaşa, I. Dünya Savaşı'na taşıyalım.",
      miniChallenge: {
        question: "I. Balkan Savaşı'nda Osmanlı'ya karşı savaşan devletlerden ikisini say.",
        answer: "Örnek: Yunanistan ve Bulgaristan (veya Sırbistan, Karadağ).",
      },
    },
    {
      step: 4,
      title: "I. Dünya Savaşı'na Giriş",
      pattern: "rule-first",
      bridge: "Balkan Savaşları'ndan yorgun çıkan Osmanlı, dünya çapında bir savaşa neden ve nasıl girdi?",
      rule: "Osmanlı, I. Dünya Savaşı'na (1914-1918) ALMANYA'nın yanında, İTTİFAK DEVLETLERİ saflarında girmiştir. Bu tercih, savaşın SONUCUNU belirleyen kritik bir karardır.",
      why: [
        "Almanya'yla yakınlaşma askeri danışman ilişkisinden gelir.",
        "İttifak Devletleri savaşı kaybetti; bu Mondros'a giden yoldur.",
      ],
      diagram: WWIEntryDiagram(),
      diagramCaption: "Osmanlı, Almanya'nın yanında İttifak Devletleri saflarında savaşa girdi (1914-1918).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Osmanlı I. Dünya Savaşı'na hangi devletin yanında girmiştir?",
        solutionLines: ["Bu ittifak İttifak Devletleri olarak anılır."],
        answer: "Almanya'nın yanında (İttifak Devletleri).",
      },
      miniConclusion: "Bu tercih Osmanlı'nın savaş sonunu belirledi. Şimdi Osmanlı'nın bu savaşta çarpıştığı farklı cephe türlerine bakalım.",
      miniChallenge: {
        question: "İttifak Devletleri I. Dünya Savaşı'nı kazandı mı, kaybetti mi?",
        answer: "Kaybetti.",
      },
    },
    {
      step: 5,
      title: "Cephe Türleri: Taarruz, Savunma, Yardım",
      pattern: "rule-first",
      bridge: "Osmanlı bu geniş savaşta hangi amaçlarla, hangi cephelerde savaştı?",
      rule: "Osmanlı cepheleri üçe ayrılır: TAARRUZ cepheleri (Kafkas-Ruslara karşı, Kanal-İngiltere/Mısır'a karşı), SAVUNMA cepheleri (Çanakkale, Irak, Filistin-Suriye, Hicaz-Yemen) ve YARDIM cepheleri (Galiçya, Makedonya, Romanya — müttefiklere destek).",
      why: [
        "Taarruz cephelerinde Osmanlı düşman topraklarına ilerledi.",
        "Savunma cephelerinde kendi topraklarını korudu (en ünlüsü Çanakkale).",
      ],
      diagram: FrontTypesDiagram(),
      diagramCaption: "Taarruz (Kafkas, Kanal), savunma (Çanakkale, Irak, Filistin, Hicaz), yardım (Galiçya, Makedonya, Romanya).",
      example: {
        prompt: "I. Dünya Savaşı'nda Osmanlı'nın müttefiklerine yardım amacıyla savaştığı cepheler hangileridir?",
        solutionLines: ["Bu cepheler Osmanlı topraklarında değildir."],
        answer: "Galiçya, Makedonya ve Romanya cepheleri.",
      },
      miniConclusion: "Üç cephe türü de farklı bir amaca hizmet eder. Şimdi bu türlerin en sık karıştırılan ikisine, taarruz ve savunmaya bakalım.",
      miniChallenge: {
        question: "Kafkas Cephesi'nde ağır kayıpla sonuçlanan harekât hangisidir?",
        answer: "Sarıkamış Harekâtı.",
      },
    },
    {
      step: 6,
      title: "Taarruz vs Savunma Cephesi",
      pattern: "misconception",
      bridge: "Kafkas ve Çanakkale ikisi de büyük cepheler — aynı amaçla mı savaşıldı?",
      rule: "Kafkas ve Kanal cepheleri TAARRUZ cepheleridir; Osmanlı burada SALDIRIYA geçmiştir. Çanakkale ve Irak ise SAVUNMA cepheleridir; Osmanlı burada kendi topraklarını KORUMUŞTUR.",
      why: [
        "Kafkas'ta Osmanlı ilerlemeyi hedefledi, Sarıkamış'ta ağır kayıp verdi.",
        "Çanakkale'de İtilaf donanmasının İstanbul'a ulaşması engellendi.",
      ],
      diagram: TaarruzVsSavunmaTrapDiagram(),
      diagramCaption: "Kafkas+Kanal (taarruz, saldırı) vs Çanakkale+Irak (savunma, koruma).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Çanakkale de Kafkas gibi bir taarruz cephesidir, çünkü ikisi de büyük çaplı bir savaştır.\"",
        whyWrong: "Çanakkale bir SAVUNMA cephesidir; Osmanlı burada İtilaf donanmasının İstanbul'a ulaşmasını ENGELLEMEYE çalışmıştır. Kafkas ise bir TAARRUZ cephesidir; Osmanlı burada Rusya'ya karşı SALDIRIYA geçmiştir. Yön (saldırı/koruma) cephe türünü belirler.",
      },
      example: {
        prompt: "Çanakkale Cephesi taarruz mudur savunma mıdır?",
        solutionLines: ["Osmanlı burada kendi boğazlarını korumuştur."],
        answer: "Savunma cephesidir.",
      },
      miniConclusion: "Taarruz saldırı, savunma koruma cephesidir. Şimdi savunma cephelerinin en büyük zaferine, Çanakkale'ye yakından bakalım.",
      miniChallenge: {
        question: "Kanal Cephesi hangi ülkeye karşı bir taarruz cephesidir?",
        answer: "İngiltere'ye (Mısır'a) karşı.",
      },
    },
    {
      step: 7,
      title: "Çanakkale Cephesi: Büyük Zafer",
      pattern: "rule-first",
      bridge: "Savunma cepheleri arasında en çok hatırlanan zafer hangisidir?",
      rule: "Çanakkale Cephesi, İtilaf donanmasına karşı kazanılan BÜYÜK BİR SAVUNMA ZAFERİDİR. Mustafa Kemal, bu cephede ANAFARTALAR'daki başarısıyla öne çıkmıştır.",
      why: [
        "İtilaf'ın İstanbul'u ele geçirme planı Çanakkale'de durduruldu.",
        "Mustafa Kemal'in liderliği burada ilk kez öne çıktı.",
      ],
      diagram: CanakkaleVictoryDiagram(),
      diagramCaption: "Çanakkale: İtilaf donanmasına karşı büyük zafer — Mustafa Kemal Anafartalar'da öne çıktı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Çanakkale Cephesi'nin önemi ve Mustafa Kemal'in rolü nedir?",
        solutionLines: ["Bu cephe İtilaf Devletleri'nin İstanbul planını bozmuştur."],
        answer: "İtilaf Devletleri'ne karşı kazanılan büyük savunma zaferidir; Mustafa Kemal Anafartalar'da öne çıkmıştır.",
      },
      miniConclusion: "Çanakkale zaferi Mustafa Kemal'i öne çıkardı, ama savaşın genel sonucunu değiştirmedi. Şimdi savaşın Osmanlı için nasıl bittiğine, Mondros'a bakalım.",
      miniChallenge: {
        question: "Çanakkale Cephesi'nde Mustafa Kemal hangi bölgede öne çıkmıştır?",
        answer: "Anafartalar.",
      },
    },
    {
      step: 8,
      title: "Mondros Ateşkes Antlaşması",
      pattern: "rule-first",
      bridge: "İttifak Devletleri savaşı kaybedince Osmanlı'nın kaderi nasıl mühürlendi?",
      rule: "30 Ekim 1918'de imzalanan MONDROS ATEŞKES ANTLAŞMASI ile Osmanlı FİİLEN TESLİM olmuştur; ordular terhis edilmiş, boğazlar açılmış ve özellikle 7. MADDE ile İtilaf Devletleri'ne istediği yeri işgal etme hakkı tanınmıştır.",
      why: [
        "Ordunun terhisi Osmanlı'yı fiilen savunmasız bıraktı.",
        "7. madde işgale açık bir izin gibiydi, en ağır maddedir.",
      ],
      diagram: MondrosDiagram(),
      diagramCaption: "Mondros (30 Ekim 1918): ordular terhis, boğazlar açık, 7. madde ile işgale zemin.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Mondros Ateşkes Antlaşması hangi tarihte imzalanmış ve önemi nedir?",
        solutionLines: ["Bu antlaşmanın bir maddesi doğrudan işgallere zemin hazırlamıştır."],
        answer: "30 Ekim 1918; Osmanlı fiilen teslim olmuş, işgallere zemin hazırlanmıştır (7. madde).",
      },
      miniConclusion: "Mondros, Osmanlı'nın fiilen teslim olduğu belgedir. Şimdi bu ateşkesin, iki yıl sonraki bir başka antlaşmayla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Mondros'un işgallere zemin hazırlayan maddesi kaçıncı maddedir?",
        answer: "7. madde.",
      },
    },
    {
      step: 9,
      title: "Mondros vs Sevr",
      pattern: "misconception",
      bridge: "İkisi de Osmanlı'nın sonunu getiren belgeler — aynı türde mi?",
      rule: "Mondros (1918) bir ATEŞKES antlaşmasıdır; savaşı durdurur ve teslimi belgeler. Sevr (1920) ise bir BARIŞ (paylaşım) TASARISIDIR; Osmanlı topraklarının kalıcı olarak paylaşılmasını öngörür.",
      why: [
        "Mondros savaşın sona erdiğini gösteren geçici bir belgedir.",
        "Sevr toprakların kalıcı paylaşımını öngören bir tasarıdır.",
      ],
      diagram: MondrosVsSevrTrapDiagram(),
      diagramCaption: "Mondros (1918, ateşkes) vs Sevr (1920, barış/paylaşım tasarısı) — iki yıl arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Mondros ve Sevr aynı belgedir, Osmanlı'nın teslim olduğu tek antlaşmadır.\"",
        whyWrong: "Mondros (1918) yalnızca bir ATEŞKESTİR, savaşı durdurur. Sevr (1920) ise toprakların kalıcı PAYLAŞIMINI öngören bir barış tasarısıdır. İki belge farklı tarihlerde imzalanmış, farklı hukuki niteliğe sahiptir.",
      },
      example: {
        prompt: "Osmanlı topraklarının kalıcı paylaşımını öngören belge hangisidir?",
        solutionLines: ["Bu belge Mondros'tan iki yıl sonradır."],
        answer: "Sevr Antlaşması (1920).",
      },
      miniConclusion: "Mondros ateşkes, Sevr paylaşım tasarısıdır. Şimdi Mondros sonrası başlayan işgallerin ilk büyük kıvılcımına, İzmir'e bakalım.",
      miniChallenge: {
        question: "Mondros Ateşkes Antlaşması hangi tarihte imzalanmıştır?",
        answer: "30 Ekim 1918.",
      },
    },
    {
      step: 10,
      title: "Keşif: İzmir'in İşgali Neden Bir Kıvılcım?",
      pattern: "discovery",
      bridge: "Mondros'un 7. maddesi ilk kez hangi işgalle somutlaştı ve nasıl bir tepki doğurdu?",
      rule: "15 MAYIS 1919'da YUNANİSTAN, İzmir'i işgal etmiştir. Bu işgal, halkın ilk örgütlü tepkisini doğurarak MİLLÎ MÜCADELE'NİN KIVILCIMI olmuştur.",
      why: [
        "İzmir gibi önemli bir şehrin işgali derin bir infial yarattı.",
        "\"Kıvılcım\", sürecin ilk tepkisi olduğunu, başlatanı değil vurgular.",
      ],
      diagram: IzmirOccupationDiscoveryDiagram(),
      diagramCaption: "İzmir'in işgali (15 Mayıs 1919, Yunanistan) → Millî Mücadele'nin kıvılcımı.",
      example: {
        prompt: "İzmir'in işgali hangi tarihte, hangi devlet tarafından yapılmıştır?",
        solutionLines: ["Bu işgal büyük bir halk tepkisi doğurmuştur."],
        answer: "15 Mayıs 1919; Yunanistan tarafından.",
      },
      miniConclusion: "İzmir'in işgali direniş bilincini uyandıran kıvılcımdır. Şimdi bu direnişin örgütlü biçimine, cemiyetlere bakalım.",
      miniChallenge: {
        question: "İzmir'in işgalinin Millî Mücadele açısından önemi nedir?",
        answer: "Millî Mücadele'nin (silahlı direnişin) kıvılcımı/başlangıç etkeni olmuştur.",
      },
    },
    {
      step: 11,
      title: "Cemiyetler: Millî (Yararlı) vs Zararlı",
      pattern: "rule-first",
      bridge: "İşgallere karşı halk nasıl örgütlendi, kimler bu direnişe karşıydı?",
      rule: "MİLLÎ (YARARLI) CEMİYETLER, işgale karşı bölgesel direniş amacıyla kurulmuştur (Redd-i İlhak, Müdafaa-i Hukuk). ZARARLI CEMİYETLER ise ya azınlık amaçlı (Mavri Mira, Pontus) ya da Millî Mücadele KARŞITIdır (İngiliz Muhipleri).",
      why: [
        "Millî cemiyetler yerel halkın kurduğu direniş örgütleridir.",
        "Azınlık cemiyetleri (Mavri Mira) ayrı devlet kurmayı amaçlar.",
      ],
      diagram: SocietiesDiagram(),
      diagramCaption: "Millî (yararlı): bölgesel direniş — Zararlı: azınlık amaçlı veya Millî Mücadele karşıtı.",
      badges: ["temel-kural"],
      example: {
        prompt: "Millî (yararlı) cemiyetler ile zararlı cemiyetler arasındaki temel fark nedir?",
        solutionLines: ["Fark amaçlarındadır: direniş mi, bölünme/karşıtlık mı?"],
        answer: "Millî cemiyetler işgale karşı bölgesel direniş kurar; zararlı cemiyetler azınlık amaçlarını güder veya Millî Mücadele'ye karşıdır.",
      },
      miniConclusion: "Millî cemiyetler direniş, zararlı cemiyetler bölünme/karşıtlık amaçlıdır. Şimdi İzmir'in işgalinin, birkaç gün sonraki bir başka tarihle nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Redd-i İlhak ve Müdafaa-i Hukuk hangi tür cemiyetlerdendir?",
        answer: "Millî (yararlı) cemiyetler.",
      },
    },
    {
      step: 12,
      title: "İzmir İşgali vs Samsun'a Çıkış",
      pattern: "misconception",
      bridge: "Sadece dört gün arayla gerçekleşen bu iki olay aynı anlama mı gelir?",
      rule: "15 Mayıs 1919 İZMİR'İN İŞGALİ Millî Mücadele'nin KIVILCIMIDIR (bir tepki uyandırmıştır). 19 Mayıs 1919 MUSTAFA KEMAL'İN SAMSUN'A ÇIKIŞI ise Millî Mücadele'nin ÖRGÜTLÜ BAŞLANGICI kabul edilir (bkz. TAR-09).",
      why: [
        "İzmir'in işgali tepki uyandırdı ama henüz örgütlü değildi.",
        "Samsun, bu tepkiyi tek liderlik altında toplayacak başlangıçtır.",
      ],
      diagram: IzmirVsSamsunTrapDiagram(),
      diagramCaption: "15 Mayıs İzmir işgali (kıvılcım) vs 19 Mayıs Samsun'a çıkış (örgütlü başlangıç) — 4 gün arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"İzmir'in işgali ile Mustafa Kemal'in Samsun'a çıkışı aynı olayın iki farklı adıdır.\"",
        whyWrong: "İzmir'in işgali (15 Mayıs 1919) halkta tepki uyandıran bir KIVILCIMDIR. Mustafa Kemal'in Samsun'a çıkışı (19 Mayıs 1919) ise Millî Mücadele'nin ÖRGÜTLÜ, planlı BAŞLANGICI olarak kabul edilir. Aralarında yalnızca 4 gün olsa da anlamları farklıdır.",
      },
      example: {
        prompt: "Millî Mücadele'nin örgütlü başlangıcı kabul edilen olay hangisidir?",
        solutionLines: ["Bu olay İzmir'in işgalinden birkaç gün sonradır."],
        answer: "Mustafa Kemal'in Samsun'a çıkışı (19 Mayıs 1919).",
      },
      miniConclusion: "İzmir kıvılcım, Samsun örgütlü başlangıçtır. Şimdi tüm bu XX. yüzyıl başı olaylarını kronolojik olarak test edelim.",
      miniChallenge: {
        question: "İzmir'in işgali ile Samsun'a çıkış arasında kaç gün vardır?",
        answer: "4 gün (15 Mayıs → 19 Mayıs).",
      },
    },
    {
      step: 13,
      title: "Genel Savaş-Cephe-Cemiyet Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: Trablusgarp'tan İzmir'in işgaline kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "XX. yüzyıl başındaki tüm olaylar KRONOLOJİK bir zincirdir; her savaş, her antlaşma ve her cemiyet FARKLI bir aşamaya işaret eder.",
      why: [
        "1911-13 Trablusgarp/Balkan ile toprak küçülmesi sürdü.",
        "1918 Mondros → 1919 İzmir işgali çöküşten işgale geçiştir.",
      ],
      diagram: FinalWarTimelineWorkedDiagram(),
      diagramCaption: "1911-13 Trablusgarp/Balkan → 1914-18 I. Dünya Savaşı → 1918 Mondros → 1919 İzmir işgali.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Çanakkale Cephesi ile Mondros Ateşkesi arasında geçen sürede Osmanlı'nın genel durumu nasıldı?",
        solutionLines: ["Çanakkale bir zaferdir ama savaşın genel gidişatını değiştirmemiştir."],
        answer: "Diğer cephelerde alınan yenilgilerle Osmanlı zayıflamış, sonunda Mondros'u imzalamak zorunda kalmıştır.",
      },
      miniConclusion: "XX. Yüzyıl Başında Osmanlı konusunu tamamladın! Trablusgarp'tan Balkan Savaşları'na, I. Dünya Savaşı'ndan Mondros'a ve İzmir'in işgaline kadar tüm zinciri kurdun — her olayın Millî Mücadele'ye giden yolda FARKLI bir basamak olduğunu gördün.",
      miniChallenge: {
        question: "Osmanlı'nın I. Dünya Savaşı'ndaki en büyük savunma zaferi hangisidir?",
        answer: "Çanakkale Cephesi.",
      },
    },
  ],
  finalSummary: [
    "Trablusgarp Savaşı (1911-12, İtalya) ile Osmanlı Kuzey Afrika'daki son toprağını kaybetti; Balkan Savaşları'nda (1912-13) Edirne önce kaybedildi (I. Balkan) sonra geri alındı (II. Balkan, Balkanlılar kendi arasında).",
    "Osmanlı, I. Dünya Savaşı'na (1914-18) Almanya'nın yanında girdi; cepheler taarruz (Kafkas, Kanal), savunma (Çanakkale, Irak, Filistin, Hicaz) ve yardım (Galiçya, Makedonya, Romanya) olarak ayrılır.",
    "Çanakkale Cephesi büyük bir savunma zaferidir; Mustafa Kemal burada Anafartalar'da öne çıkmıştır.",
    "30 Ekim 1918 Mondros Ateşkes Antlaşması ile Osmanlı fiilen teslim oldu (7. madde işgallere zemin hazırladı) — bu, 1920 Sevr'den (barış/paylaşım tasarısı) farklıdır.",
    "15 Mayıs 1919 İzmir'in işgali (Yunanistan) Millî Mücadele'nin kıvılcımıdır; 19 Mayıs'taki Samsun'a çıkış ise örgütlü başlangıçtır (bkz. TAR-09).",
    "Millî (yararlı) cemiyetler bölgesel direniş kurar (Redd-i İlhak, Müdafaa-i Hukuk); zararlı cemiyetler azınlık amaçlı (Mavri Mira, Pontus) veya Millî Mücadele karşıtıdır (İngiliz Muhipleri).",
  ],
};
