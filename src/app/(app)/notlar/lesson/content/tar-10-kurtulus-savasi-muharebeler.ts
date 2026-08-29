import {
  BuyukTaarruzDiagram,
  FinalBattleTimelineWorkedDiagram,
  GumruTreatyDiagram,
  GumruVsAnkaraTrapDiagram,
  IIInonuDiagram,
  IInonuDiagram,
  IInonuVsIIInonuTrapDiagram,
  KutahyaEskisehirDiscoveryDiagram,
  MudanyaVeLozanDiagram,
  MuharebelerMasterTimelineDiagram,
  MudanyaVsLozanTrapDiagram,
  SakaryaDiagram,
  SakaryaVsBuyukTaarruzTrapDiagram,
  ThreeFrontsDiagram,
} from "../diagrams/kurtulus-savasi-muharebeler-diagrams";
import type { LessonContent } from "../types";

/**
 * TAR-10-kurtulus-savasi-muharebeler.md'den elle türetildi (bilgi kaybı
 * yok). 3 alt konu (Cepheler, Batı Cephesi Muharebeleri, Antlaşmalar)
 * Kurtuluş Savaşı'nın askerî çekirdeği olduğundan 13 bölümle işlendi.
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * rule-first(4) → rule-first(5) → misconception(6) → discovery(7) →
 * rule-first(8) → misconception(9) → rule-first(10) → rule-first(11) →
 * misconception(12) → worked-question(13) — art arda en fazla 2 aynı
 * pattern (1,2 / 4,5 / 10,11).
 */
export const tar10KurtulusSavasiMuharebelerLesson: LessonContent = {
  hero: {
    title: "Kurtuluş Savaşı: Muharebeler ve Antlaşmalar",
    oneLiner:
      "Üç cepheden Lozan'a — her muharebe bir öncekinin bıraktığı yerden devam eder, her antlaşma bir öncekinin kazanımını uluslararası düzeye taşır.",
    importance: "Yüksek",
  },
  overviewDiagram: MuharebelerMasterTimelineDiagram(),
  sections: [
    {
      step: 1,
      title: "Üç Cephe: Doğu, Güney, Batı",
      pattern: "rule-first",
      rule: "Kurtuluş Savaşı üç cephede yürütülmüştür: DOĞU (Kâzım Karabekir komutasında Ermenilere karşı), GÜNEY (Fransa ve Ermenilere karşı, düzenli ordu değil HALK DİRENİŞİ — Kuvâ-yı Milliye) ve BATI (Yunanistan'a karşı, ASIL cephe, DÜZENLİ ORDUNUN kurulduğu cephe).",
      why: [
        "Doğu'da Kâzım Karabekir'in düzenli kuvvetleri Ermeni tehdidini bertaraf etti.",
        "Güney'de henüz ordu yoktu, halk direnişi (Kuvâ-yı Milliye) belirleyiciydi.",
      ],
      diagram: ThreeFrontsDiagram(),
      diagramCaption: "Doğu (Ermeni, Kâzım Karabekir), Güney (Fransa, halk direnişi), Batı (Yunan, düzenli ordu).",
      badges: ["temel-kural"],
      example: {
        prompt: "Kurtuluş Savaşı'nda düzenli ordunun kurulduğu asıl cephe hangisidir?",
        solutionLines: ["Bu cephede Yunanistan'a karşı savaşılmıştır."],
        answer: "Batı Cephesi.",
      },
      miniConclusion: "Doğu ve Güney'de kısmi başarılar sağlandı, asıl mücadele Batı'da verildi. Şimdi Doğu Cephesi'nin TBMM'ye kazandırdığı ilk antlaşmaya bakalım.",
      miniChallenge: {
        question: "Güney Cephesi'nde düzenli ordu yerine hangi direniş gücü etkili olmuştur?",
        answer: "Kuvâ-yı Milliye (halk direnişi — Antep, Maraş, Urfa).",
      },
    },
    {
      step: 2,
      title: "Gümrü Antlaşması: TBMM'nin İlk Antlaşması",
      pattern: "rule-first",
      bridge: "Doğu Cephesi'ndeki başarı, TBMM'ye diplomatik alanda ne kazandırdı?",
      rule: "3 Aralık 1920'de imzalanan GÜMRÜ ANTLAŞMASI, TBMM'nin İLK SİYASİ/ASKERÎ BAŞARISI ve İLK ANTLAŞMASIDIR. Ermenistan, Misak-ı Millî'yi tanımış; doğu sınırı güvence altına alınmıştır.",
      why: [
        "Karabekir'in başarısı Ermenistan'ı masaya oturmaya zorladı.",
        "TBMM böylece ilk kez meşru bir taraf olarak tanındı.",
      ],
      diagram: GumruTreatyDiagram(),
      diagramCaption: "Gümrü Antlaşması (3 Aralık 1920): TBMM'nin ilk antlaşması — Ermenistan Misak-ı Millî'yi tanıdı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "TBMM'nin imzaladığı ilk antlaşma hangisidir ve hangi cephededir?",
        solutionLines: ["Bu antlaşma Kâzım Karabekir'in başarısının ürünüdür."],
        answer: "Gümrü Antlaşması (1920); Doğu Cephesi (Ermenistan'a karşı).",
      },
      miniConclusion: "Gümrü, TBMM'nin ilk diplomatik zaferidir. Şimdi bu antlaşmanın, Güney Cephesi'ndeki bir başka antlaşmayla nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Gümrü Antlaşması'nda Ermenistan neyi tanımıştır?",
        answer: "Misak-ı Millî'yi.",
      },
    },
    {
      step: 3,
      title: "Gümrü vs Ankara Antlaşması",
      pattern: "misconception",
      bridge: "İkisi de savaş döneminin antlaşmaları — aynı cephe, aynı taraf mı?",
      rule: "Gümrü Antlaşması DOĞU Cephesi'nde, ERMENİSTAN ile imzalanmıştır (TBMM'nin ilk antlaşması). Ankara Antlaşması ise GÜNEY Cephesi'nde, FRANSA ile imzalanmış ve Fransa'nın bölgeden çekilmesini sağlamıştır.",
      why: [
        "Gümrü, Doğu'daki askeri başarının ürünü ve TBMM'nin ilkidir.",
        "Ankara Antlaşması, Güney'deki halk direnişinin sonucudur.",
      ],
      diagram: GumruVsAnkaraTrapDiagram(),
      diagramCaption: "Gümrü (Doğu, Ermenistan, ilk antlaşma) vs Ankara Antlaşması (Güney, Fransa).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Gümrü Antlaşması ve Ankara Antlaşması aynı cephede, aynı devletle imzalanmış antlaşmalardır.\"",
        whyWrong: "Gümrü Antlaşması DOĞU Cephesi'nde ERMENİSTAN ile imzalanmıştır ve TBMM'nin İLK antlaşmasıdır. Ankara Antlaşması ise GÜNEY Cephesi'nde FRANSA ile imzalanmıştır ve Fransa'nın bölgeden çekilmesini sağlamıştır. Cephe ve taraf devlet bakımından farklıdırlar.",
      },
      example: {
        prompt: "Fransa'nın Güney Cephesi'nden çekilmesini sağlayan antlaşma hangisidir?",
        solutionLines: ["Bu antlaşma Gümrü'den farklı bir cepheye aittir."],
        answer: "Ankara Antlaşması (1921).",
      },
      miniConclusion: "Gümrü Doğu'nun, Ankara Antlaşması Güney'in belgesidir. Şimdi asıl mücadelenin verildiği Batı Cephesi'nin ilk büyük zaferine bakalım.",
      miniChallenge: {
        question: "Ankara Antlaşması hangi cephede, hangi devletle imzalanmıştır?",
        answer: "Güney Cephesi'nde, Fransa ile.",
      },
    },
    {
      step: 4,
      title: "I. İnönü Muharebesi: Düzenli Ordunun İlk Zaferi",
      pattern: "rule-first",
      bridge: "Batı Cephesi'nde yeni kurulan düzenli ordu, ilk sınavını nasıl verdi?",
      rule: "I. İnönü Muharebesi (6-10 Ocak 1921), DÜZENLİ ORDUNUN İLK ZAFERİDİR. Bu dönemde 1921 ANAYASASI (Teşkilat-ı Esasiye) ve İSTİKLAL MARŞI (12 Mart 1921) kabul edilmiştir.",
      why: [
        "Zafer, yeni düzenli ordunun etkili olduğunu kanıtladı.",
        "Bu moralle 1921 Anayasası ve İstiklal Marşı kabul edildi.",
      ],
      diagram: IInonuDiagram(),
      diagramCaption: "I. İnönü (6-10 Ocak 1921): düzenli ordunun ilk zaferi — 1921 Anayasası ve İstiklal Marşı bu dönemde.",
      badges: ["kpss-sik"],
      example: {
        prompt: "1921 Anayasası (Teşkilat-ı Esasiye) ve İstiklal Marşı hangi muharebe döneminde kabul edilmiştir?",
        solutionLines: ["Bu dönem düzenli ordunun ilk zaferiyle çakışır."],
        answer: "I. İnönü Muharebesi döneminde.",
      },
      miniConclusion: "I. İnönü hem askeri hem kurumsal bir zaferdir. Şimdi Yunanistan'ın ikinci saldırısına, II. İnönü'ye bakalım.",
      miniChallenge: {
        question: "Kurtuluş Savaşı'nda düzenli ordunun ilk zaferi hangi muharebedir?",
        answer: "I. İnönü Muharebesi (Ocak 1921).",
      },
    },
    {
      step: 5,
      title: "II. İnönü Muharebesi: Yunan Taarruzu Püskürtüldü",
      pattern: "rule-first",
      bridge: "Yunanistan ilk yenilgisinin ardından tekrar saldırınca ne oldu?",
      rule: "II. İnönü Muharebesi (23 Mart - 1 Nisan 1921) ile Yunan taarruzu YENİDEN PÜSKÜRTÜLMÜŞ, düzenli ordu daha da GÜÇ KAZANMIŞTIR.",
      why: [
        "Yunanistan I. İnönü yenilgisinden sonra tekrar saldırdı.",
        "İkinci püskürtme ordunun gerçekten güçlü olduğunu kanıtladı.",
      ],
      diagram: IIInonuDiagram(),
      diagramCaption: "II. İnönü (23 Mart - 1 Nisan 1921): Yunan taarruzu püskürtüldü, düzenli ordu güç kazandı.",
      example: {
        prompt: "II. İnönü Muharebesi'nin sonucu ne olmuştur?",
        solutionLines: ["Bu muharebe I. İnönü'den yaklaşık iki ay sonradır."],
        answer: "Yunan taarruzu püskürtülmüş, düzenli ordu güç kazanmıştır.",
      },
      miniConclusion: "İki İnönü zaferi de düzenli orduyu güçlendirdi ama farklı katkılar sundu. Şimdi bu iki muharebenin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "II. İnönü Muharebesi hangi tarihler arasında yaşanmıştır?",
        answer: "23 Mart - 1 Nisan 1921.",
      },
    },
    {
      step: 6,
      title: "I. İnönü vs II. İnönü",
      pattern: "misconception",
      bridge: "İkisi de aynı yerde (İnönü) kazanılan zaferler — aynı önemde midirler?",
      rule: "I. İnönü hem İLK ASKERÎ ZAFER hem de 1921 ANAYASASI ve İSTİKLAL MARŞI'nın kabul edildiği dönemdir. II. İnönü ise YALNIZCA ASKERÎ bir sonuç doğurmuş, Yunan taarruzunu püskürtmüştür.",
      why: [
        "1921 Anayasası ve Marş yalnızca I. İnönü dönemine denk gelir.",
        "II. İnönü'nün katkısı yalnızca askeri güç kazanımıdır.",
      ],
      diagram: IInonuVsIIInonuTrapDiagram(),
      diagramCaption: "I. İnönü (ilk zafer + Anayasa/Marş) vs II. İnönü (yalnızca askerî püskürtme).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"1921 Anayasası ve İstiklal Marşı, II. İnönü Muharebesi döneminde kabul edilmiştir.\"",
        whyWrong: "1921 Anayasası (Teşkilat-ı Esasiye) ve İstiklal Marşı (12 Mart 1921), I. İNÖNÜ Muharebesi (Ocak 1921) dönemine aittir. II. İnönü (Mart-Nisan 1921) ise yalnızca askerî bir sonuç (Yunan taarruzunun püskürtülmesi) doğurmuştur.",
      },
      example: {
        prompt: "Hangi İnönü Muharebesi döneminde İstiklal Marşı kabul edilmiştir?",
        solutionLines: ["Bu muharebe düzenli ordunun ilk zaferidir."],
        answer: "I. İnönü Muharebesi.",
      },
      miniConclusion: "I. İnönü kurumsal+askeri, II. İnönü yalnız askeri bir zaferdir. Şimdi bu zaferlerin ardından gelen geçici bir yenilgiyi keşfedelim.",
      miniChallenge: {
        question: "II. İnönü Muharebesi'nin katkısı yalnızca hangi alandadır?",
        answer: "Askerî alanda (Yunan taarruzunun püskürtülmesi).",
      },
    },
    {
      step: 7,
      title: "Keşif: Kütahya-Eskişehir Sonrası Ne Değişti?",
      pattern: "discovery",
      bridge: "İki zaferden sonra gelen bir yenilgi, orduyu nasıl kökten değiştirdi?",
      rule: "Temmuz 1921'deki KÜTAHYA-ESKİŞEHİR MUHAREBELERİ'nde Yunanlar üstün gelmiş, ordu Sakarya'nın doğusuna çekilmiştir (geçici yenilgi). Bunun üzerine MUSTAFA KEMAL BAŞKOMUTAN yapılmış (5 Ağustos 1921) ve TEKÂLİF-İ MİLLİYE emirleri yayımlanmıştır.",
      why: [
        "Yenilgi, ordunun tek elden yönetilmesi gerektiğini gösterdi.",
        "Tekâlif-i Milliye halktan topladığı kaynaklarla orduyu güçlendirdi.",
      ],
      diagram: KutahyaEskisehirDiscoveryDiagram(),
      diagramCaption: "Kütahya-Eskişehir (Temmuz 1921, geçici yenilgi) → Mustafa Kemal başkomutan + Tekâlif-i Milliye.",
      example: {
        prompt: "Kütahya-Eskişehir Muharebeleri'nin sonucu ne olmuştur?",
        solutionLines: ["Bu sonuç Mustafa Kemal'in yetkisini artırmıştır."],
        answer: "Ordu geçici olarak yenilmiş, Sakarya'nın doğusuna çekilmiş; Mustafa Kemal başkomutan yapılmıştır.",
      },
      miniConclusion: "Geçici yenilgi, Mustafa Kemal'i başkomutan yaptı. Şimdi bu yeni yetkiyle kazanılan büyük savunma zaferine, Sakarya'ya bakalım.",
      miniChallenge: {
        question: "Mustafa Kemal hangi tarihte başkomutan yapılmıştır?",
        answer: "5 Ağustos 1921.",
      },
    },
    {
      step: 8,
      title: "Sakarya Meydan Muharebesi: Son Savunma Zaferi",
      pattern: "rule-first",
      bridge: "Başkomutan Mustafa Kemal, geri çekilmeyi nasıl durdurdu?",
      rule: "Sakarya Meydan Muharebesi (23 Ağustos - 13 Eylül 1921), \"HATTI MÜDAFAA YOKTUR, SATHI MÜDAFAA VARDIR\" anlayışıyla kazanılan büyük bir SAVUNMA zaferidir; 1683'ten beri süren geri çekilme SONA ERMİŞ, Mustafa Kemal'e \"GAZİ\" ve \"MAREŞAL\" unvanları verilmiştir.",
      why: [
        "Sathi müdafaa, tek hat yerine tüm alanın savunulmasıdır.",
        "1683'ten beri süren geri çekilme burada son bulmuştur.",
      ],
      diagram: SakaryaDiagram(),
      diagramCaption: "Sakarya (23 Ağustos-13 Eylül 1921): 1683'ten beri süren geri çekilme sona erdi — Mustafa Kemal'e Gazi ve Mareşal unvanı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Sakarya Meydan Muharebesi'nin tarih açısından önemi nedir?",
        solutionLines: ["Bu önem çok eski bir tarihe kadar uzanır."],
        answer: "1683 Viyana'dan beri süren geri çekilmeyi sona erdiren büyük savunma zaferidir (son savunma savaşı).",
      },
      miniConclusion: "Sakarya son savunma zaferidir, geri çekilmeyi durdurmuştur. Şimdi bu zaferin, kesin sonucu getiren Büyük Taarruz ile nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "\"Hattı müdafaa yoktur, sathı müdafaa vardır\" sözü hangi muharebeye aittir?",
        answer: "Sakarya Meydan Muharebesi.",
      },
    },
    {
      step: 9,
      title: "Sakarya vs Büyük Taarruz",
      pattern: "misconception",
      bridge: "İkisi de büyük zaferler — ama ikisi de aynı türde bir zafer mi?",
      rule: "Sakarya, geri çekilmeyi durduran SON SAVUNMA zaferidir; Yunan ordusunu durdurmuş ama Anadolu'dan ATMAMIŞTIR. Büyük Taarruz ise İLK BÜYÜK SALDIRI ve KESİN zaferdir; Yunan ordusunu Anadolu'dan tamamen çıkarmıştır.",
      why: [
        "Sakarya'da amaç düşmanı durdurmaktır, ilerlemek değil.",
        "Büyük Taarruz'da ordu saldırıya geçip kesin yenilgiye uğrattı.",
      ],
      diagram: SakaryaVsBuyukTaarruzTrapDiagram(),
      diagramCaption: "Sakarya (son savunma, durdurur) vs Büyük Taarruz (ilk büyük saldırı, kesin zafer).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Sakarya Meydan Muharebesi de Büyük Taarruz gibi Yunan ordusunu Anadolu'dan tamamen çıkarmıştır.\"",
        whyWrong: "Sakarya bir SAVUNMA zaferidir; Yunan taarruzunu durdurmuş ama düşmanı Anadolu'dan çıkarmamıştır. Yunan ordusunun Anadolu'yu tamamen terk etmesi, bir yıl sonraki Büyük Taarruz (1922) ile gerçekleşmiştir.",
      },
      example: {
        prompt: "Kurtuluş Savaşı'nın kesin sonucunu belirleyen taarruz ve kesin zafer yeri neresidir?",
        solutionLines: ["Bu taarruz Sakarya'dan bir yıl sonradır."],
        answer: "Büyük Taarruz (1922); kesin zafer Dumlupınar'da kazanılmıştır.",
      },
      miniConclusion: "Sakarya durdurdu, Büyük Taarruz kesin olarak bitirdi. Şimdi bu son ve kesin zafere yakından bakalım.",
      miniChallenge: {
        question: "Sakarya Zaferi'nden sonra ordu Anadolu'yu tamamen mi kurtarmıştır?",
        answer: "Hayır — yalnızca geri çekilmeyi durdurmuştur; kesin kurtuluş Büyük Taarruz'ladır.",
      },
    },
    {
      step: 10,
      title: "Büyük Taarruz: Kesin Zafer",
      pattern: "rule-first",
      bridge: "Bir yıllık hazırlığın ardından ordu, savaşı bitirmek için ne yaptı?",
      rule: "Büyük Taarruz / Başkomutanlık Meydan Muharebesi (26-30 Ağustos 1922) ile KESİN SALDIRIYA geçilmiş; 30 Ağustos'ta DUMLUPINAR'da kesin zafer kazanılmış, 9 Eylül'de İZMİR'E girilmiş ve Yunan ordusu Anadolu'yu tamamen terk etmiştir.",
      why: [
        "Bir yıllık hazırlık bu kesin saldırıyı mümkün kılmıştır.",
        "İzmir'e giriş, işgalin başladığı yerde bittiğini simgeler.",
      ],
      diagram: BuyukTaarruzDiagram(),
      diagramCaption: "Büyük Taarruz (26-30 Ağustos 1922): 30 Ağustos Dumlupınar kesin zafer → 9 Eylül İzmir'e giriş.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Büyük Taarruz'da kesin zafer nerede kazanılmıştır?",
        solutionLines: ["Bu zafer 30 Ağustos Zafer Bayramı olarak kutlanır."],
        answer: "Dumlupınar'da (Başkomutanlık Meydan Muharebesi).",
      },
      miniConclusion: "Büyük Taarruz savaşı fiilen bitirdi. Şimdi bu askeri zaferin diplomatik sonuçlarına, Mudanya ve Lozan'a bakalım.",
      miniChallenge: {
        question: "İzmir'e hangi tarihte girilmiştir?",
        answer: "9 Eylül 1922.",
      },
    },
    {
      step: 11,
      title: "Mudanya Ateşkesi ve Lozan Barışı",
      pattern: "rule-first",
      bridge: "Askeri zafer, nasıl bir diplomatik sonuca dönüştürüldü?",
      rule: "11 Ekim 1922'deki MUDANYA ATEŞKES ANTLAŞMASI ile silahlı çatışma bitmiş, İstanbul ve Doğu Trakya savaşsız geri alınmıştır. 24 Temmuz 1923'teki LOZAN BARIŞ ANTLAŞMASI ise Kurtuluş Savaşı'nı RESMEN bitiren, yeni Türk devletini uluslararası alanda tanıtan barıştır; KAPİTÜLASYONLAR kaldırılmıştır.",
      why: [
        "Mudanya, zaferin ardından çatışmaları durduran ilk adımdır.",
        "Lozan sınırları ve uluslararası statüyü kalıcı olarak belirler.",
      ],
      diagram: MudanyaVeLozanDiagram(),
      diagramCaption: "Mudanya (11 Ekim 1922, ateşkes) → Lozan (24 Temmuz 1923, barış) — kapitülasyonlar kalktı.",
      badges: ["kpss-sik"],
      example: {
        prompt: "Kurtuluş Savaşı'nı resmen bitiren ve yeni Türk devletini uluslararası alanda tanıtan barış antlaşması hangisidir?",
        solutionLines: ["Bu antlaşma Mudanya'dan yaklaşık 9 ay sonradır."],
        answer: "Lozan Barış Antlaşması (24 Temmuz 1923).",
      },
      miniConclusion: "Mudanya çatışmayı durdurdu, Lozan savaşı resmen bitirdi. Şimdi bu iki belgenin nasıl karıştırıldığına bakalım.",
      miniChallenge: {
        question: "Silahlı çatışmayı sona erdiren ve İstanbul ile Doğu Trakya'yı savaşsız geri kazandıran ateşkes hangisidir?",
        answer: "Mudanya Ateşkes Antlaşması (11 Ekim 1922).",
      },
    },
    {
      step: 12,
      title: "Mudanya vs Lozan",
      pattern: "misconception",
      bridge: "İkisi de savaşın bitişiyle ilgili — aynı hukuki niteliğe mi sahipler?",
      rule: "Mudanya bir ATEŞKESTİR; yalnızca silahlı çatışmayı durdurur. Lozan ise bir BARIŞ ANTLAŞMASIDIR; savaşı hukuken KESİN olarak bitirir ve yeni devletin uluslararası tanınmasını sağlar.",
      why: [
        "Mudanya'dan sonra savaş hukuken sona ermiş sayılmaz.",
        "Lozan sınırları ve kapitülasyonları kesin olarak netleştirir.",
      ],
      diagram: MudanyaVsLozanTrapDiagram(),
      diagramCaption: "Mudanya (1922, ateşkes) vs Lozan (1923, barış) — 9 ay arayla.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Mudanya Ateşkes Antlaşması, Kurtuluş Savaşı'nı resmen sona erdiren barış antlaşmasıdır.\"",
        whyWrong: "Mudanya (1922) yalnızca bir ATEŞKESTİR; silahlı çatışmayı durdurur ama savaşı hukuken bitirmez. Kurtuluş Savaşı'nı RESMEN bitiren ve yeni Türk devletini uluslararası alanda tanıtan belge, 1923'teki LOZAN Barış Antlaşması'dır.",
      },
      example: {
        prompt: "Lozan Antlaşması'yla kaldırılan, Osmanlı'dan kalan ekonomik ayrıcalıklar nelerdir?",
        solutionLines: ["Bu ayrıcalıklar yüzyıllardır Osmanlı ekonomisine zarar veriyordu."],
        answer: "Kapitülasyonlar.",
      },
      miniConclusion: "Mudanya ateşkes, Lozan barıştır. Şimdi tüm bu muharebe ve antlaşma zincirini kronolojik olarak test edelim.",
      miniChallenge: {
        question: "Mudanya Ateşkes Antlaşması hangi tarihte imzalanmıştır?",
        answer: "11 Ekim 1922.",
      },
    },
    {
      step: 13,
      title: "Genel Muharebe-Antlaşma Eşleştirme Testi",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: I. İnönü'den Lozan'a kadar olan olayları kronolojik sırayla eşleştirebilir misin?",
      rule: "Kurtuluş Savaşı'nın muharebe ve antlaşma zinciri KRONOLOJİKTİR; her muharebe bir öncekinin doğal devamı, her antlaşma bir öncekinin diplomatik kazanımıdır.",
      why: [
        "Oca 1921 I. İnönü → Tem 1921 Kütahya-Eskişehir geçici sarsıntıdır.",
        "Ağu-Eyl 1921 Sakarya → Ağu 1922 Büyük Taarruz bir yıllık hazırlıktır.",
      ],
      diagram: FinalBattleTimelineWorkedDiagram(),
      diagramCaption: "Ocak 1921 I. İnönü → Temmuz 1921 Kütahya-Eskişehir → Ağustos-Eylül 1921 Sakarya → Ağustos 1922 Büyük Taarruz.",
      badges: ["ezber-mantik"],
      example: {
        prompt: "Sakarya Zaferi ile Büyük Taarruz arasında ordu ne yapmıştır?",
        solutionLines: ["Bu süre bir yıla yakındır ve hazırlık dönemidir."],
        answer: "Tekâlif-i Milliye ile kaynak toplamış, orduyu yeniden güçlendirip kesin saldırıya hazırlanmıştır.",
      },
      miniConclusion: "Kurtuluş Savaşı: Muharebeler ve Antlaşmalar konusunu tamamladın! Üç cepheden İnönü zaferlerine, Sakarya'dan Büyük Taarruz'a ve Mudanya'dan Lozan'a kadar tüm zinciri kurdun — her adımın bir öncekinin doğal devamı olduğunu gördün.",
      miniChallenge: {
        question: "Kurtuluş Savaşı'nı resmen bitiren antlaşma hangisidir?",
        answer: "Lozan Barış Antlaşması (24 Temmuz 1923).",
      },
    },
  ],
  finalSummary: [
    "Doğu (Ermeni, Kâzım Karabekir), Güney (Fransa, halk direnişi) ve Batı (Yunan, asıl cephe/düzenli ordu) olmak üzere üç cephede savaşıldı.",
    "Gümrü Antlaşması (1920, Doğu) TBMM'nin ilk antlaşmasıdır; Ankara Antlaşması (1921, Güney) ile Fransa çekildi.",
    "I. İnönü (Ocak 1921) düzenli ordunun ilk zaferidir ve 1921 Anayasası ile İstiklal Marşı bu dönemde kabul edildi; II. İnönü (Mart-Nisan 1921) Yunan taarruzunu püskürttü.",
    "Kütahya-Eskişehir'deki (Temmuz 1921) geçici yenilgi Mustafa Kemal'i başkomutan yaptı (Tekâlif-i Milliye); Sakarya (Ağustos-Eylül 1921) 1683'ten beri süren geri çekilmeyi bitiren son savunma zaferidir (Gazi/Mareşal unvanı).",
    "Büyük Taarruz (Ağustos 1922) ile Dumlupınar'da kesin zafer kazanıldı, İzmir'e girildi — Yunan ordusu Anadolu'yu tamamen terk etti.",
    "Mudanya Ateşkesi (Ekim 1922) çatışmayı durdurdu; Lozan Barış Antlaşması (Temmuz 1923) savaşı resmen bitirdi ve kapitülasyonları kaldırdı (Boğazlar, Musul gibi bazı sorunlar sonraya kaldı).",
  ],
};
