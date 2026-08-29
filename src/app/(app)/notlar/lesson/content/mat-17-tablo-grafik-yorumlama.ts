import {
  AxisScaleTrapDiagram,
  GraphTypesDiagram,
  GrowthRateBaseTrapDiagram,
  GrowthRateFormulaDiagram,
  PercentagePointVsGrowthDiagram,
  PercentDegreeTrapDiagram,
  PieChartBridgeDiagram,
  SliceValueDiagram,
  TableReadingDiagram,
} from "../diagrams/tablo-grafik-yorumlama-diagrams";
import type { LessonContent } from "../types";

/**
 * MAT-17-tablo-grafik-yorumlama.md'den elle türetildi (bilgi kaybı yok).
 * Pattern sırası: rule-first(1) → rule-first(2) → misconception(3) →
 * worked-question(4) → rule-first(5) → misconception(6) → discovery(7) →
 * rule-first(8) → misconception(9) — art arda en fazla 2 aynı pattern (1,2).
 */
export const mat17TabloGrafikYorumlamaLesson: LessonContent = {
  hero: {
    title: "Tablo ve Grafik Yorumlama",
    oneLiner:
      "Yeni bir formül konusu değil; oran-yüzde araçlarının görsel veriye uygulanmasıdır. Doğru grafiği okumak, doğru köprüyü kurmak ve eksen tuzaklarına dikkat etmek konunun tamamıdır.",
    importance: "Orta",
  },
  sections: [
    {
      step: 1,
      title: "Grafik Türleri ve Amaçları",
      pattern: "rule-first",
      rule: "Tablo kesin değerleri ve çapraz okumayı, çubuk grafik kategori karşılaştırmasını, çizgi grafik zaman içindeki trendi, daire grafik ise parça-bütün oranını gösterir.",
      why: [
        "Her veri biçimi farklı bir soruyu cevaplamak için tasarlanmıştır; hangi sorunun sorulduğu, hangi grafiğin okunacağını belirler.",
        "Tablo, satır-sütun kesişimlerinden kesin sayısal değer okumaya izin verir.",
        "Çubuk kategorileri yan yana karşılaştırırken, çizgi zamanla değişimi, daire ise bütünün parçalara nasıl bölündüğünü gösterir.",
      ],
      diagram: GraphTypesDiagram(),
      diagramCaption: "Tablo: kesin değer. Çubuk: karşılaştırma. Çizgi: trend. Daire: parça-bütün oranı.",
      badges: ["temel-kural"],
      example: {
        prompt: "Beş yıllık nüfus artış trendini görmek için hangi grafik türü tercih edilmelidir?",
        solutionLines: ["Zaman içindeki değişim isteniyor."],
        answer: "Çizgi grafik.",
      },
      miniConclusion: "Sorunun türü hangi grafiğin okunacağını belirler. Şimdi en çok özel köprü gerektiren daire grafiğe odaklanalım.",
      miniChallenge: {
        question: "Bir sınıftaki not dağılımının parça-bütün oranını göstermek için hangi grafik uygundur?",
        answer: "Daire (pasta) grafik.",
      },
    },
    {
      step: 2,
      title: "Daire Grafik Köprüsü",
      pattern: "rule-first",
      bridge: "Daire grafikte bir dilimin büyüklüğü hem yüzde hem de derece cinsinden ifade edilebilir — bu ikisi nasıl birbirine bağlanır?",
      rule: "Tüm daire 360° ve %100'e karşılık gelir; bu yüzden %1 = 3,6°'dir. Bir dilimin merkez açısı = yüzdesi × 3,6.",
      why: [
        "Daire grafikte bütünün tamamı hem 360° hem de %100 olarak temsil edilir — bu iki ölçek aynı bütünü tanımlar.",
        "100 eşit yüzde birimi 360 dereceye karşılık geldiğinden, her 1 yüzde birimi 360/100=3,6 derecedir.",
        "Bu sabit oran, herhangi bir dilimin yüzdesini derecesine (veya tam tersini) çevirmeyi sağlar.",
      ],
      diagram: PieChartBridgeDiagram(),
      diagramCaption: "360°=%100 → %1=3,6°; dilim açısı=yüzde×3,6.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir dilimin yüzdesi %40 ise merkez açısı kaç derecedir?",
        solutionLines: ["40×3,6"],
        answer: "144°.",
      },
      miniConclusion: "%1=3,6° köprüsü tüm daire grafik sorularının temelidir. Şimdi bu köprünün en sık karıştırılan halini görelim.",
      miniChallenge: {
        question: "Merkez açısı 180° olan dilim, bütünün yüzde kaçıdır?",
        answer: "%50 (yarım daire).",
      },
    },
    {
      step: 3,
      title: "Yüzde vs Derece Tuzağı",
      pattern: "misconception",
      bridge: "Bir dilimin yüzdesi %25 ise, merkez açısı da doğrudan 25° midir?",
      rule: "Yüzde ile derece BİRBİRİNE EŞİT DEĞİLDİR; %25 = 25° yazmak yanlıştır. Doğrusu %25 × 3,6 = 90°'dir.",
      why: [
        "Yüzde ve derece aynı bütünü farklı ölçeklerle (100 birim ve 360 birim) ifade eder.",
        "Doğrudan sayısal eşitlik kurmak, 100 birimlik ölçeği 360 birimlik ölçekle karıştırmaktır.",
        "Doğru çeviri her zaman 3,6 çarpanı üzerinden yapılmalıdır: %25, çeyrek daire olan 90°'ye karşılık gelir.",
      ],
      diagram: PercentDegreeTrapDiagram(),
      diagramCaption: "%25 = 25° YANLIŞ; %25 × 3,6 = 90° DOĞRU (çeyrek daire).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Dilim yüzdesi %25 olduğuna göre merkez açısı da 25 derecedir, çünkü sayılar eşit.\"",
        whyWrong: "Yüzde 100 birimlik, derece 360 birimlik bir ölçektir. Doğru çeviri %25×3,6=90° işlemiyle yapılır; sayıları doğrudan eşitlemek 3,6 kat küçük bir açı verir.",
      },
      example: {
        prompt: "Merkez açısı 72° olan bir dilim, bütünün yüzde kaçıdır?",
        solutionLines: ["72/3,6"],
        answer: "%20.",
      },
      miniConclusion: "Yüzde-derece çevrimi her zaman 3,6 çarpanından geçer. Şimdi bir dilimin gerçek (sayısal) değerini bulan iki adımlı yöntemi görelim.",
      miniChallenge: {
        question: "Merkez açısı 36° olan dilim, bütünün yüzde kaçıdır?",
        answer: "%10 (36/3,6).",
      },
    },
    {
      step: 4,
      title: "Dilim Değeri Hesabı",
      pattern: "worked-question",
      bridge: "Bir KPSS sorusunu çözelim: merkez açısı 90° olan dilimin toplam 800 kişilik bir grupta gerçek değeri kaçtır?",
      rule: "Bir dilimin gerçek (sayısal) değerini bulmak İKİ ADIM gerektirir: (1) açıdan/verilen bilgiden yüzdeyi bul, (2) bu yüzdeyi TOPLAM ile çarp.",
      why: [
        "Merkez açısı doğrudan bir sayısal değer değildir; önce yüzdeye çevrilmelidir.",
        "90°'lik açı, 90/3,6=%25'e karşılık gelir.",
        "Bu yüzde toplam ile çarpılınca (800×0,25) dilimin gerçek değeri bulunur.",
      ],
      diagram: SliceValueDiagram(),
      diagramCaption: "90° → %25 (1. adım) → 800×0,25=200 (2. adım).",
      badges: ["kpss-sik"],
      example: {
        prompt: "Toplam 600 kişilik bir grupta merkez açısı 120° olan dilimin gerçek değeri kaçtır?",
        solutionLines: ["120/3,6 = %33,3...", "600×(1/3)"],
        answer: "200 kişi.",
      },
      miniConclusion: "İki adım atlanırsa (yalnız açı veya yalnız toplamla işlem yapılırsa) sonuç yanlış çıkar. Şimdi grafik sorularının bir diğer klasiği olan artış oranına bakalım.",
      miniChallenge: {
        question: "Toplam 400 kişilik bir grupta %25'lik dilimin gerçek değeri kaçtır?",
        answer: "100 kişi (400×0,25).",
      },
    },
    {
      step: 5,
      title: "Artış Oranı Formülü",
      pattern: "rule-first",
      bridge: "Bir grafikte bir değerin zamanla ne kadar arttığını yüzde olarak ifade etmek istediğimizde hangi formül kullanılır?",
      rule: "Artış oranı = (yeni değer − eski değer) / eski değer × 100.",
      why: [
        "Artışın büyüklüğü tek başına yeterli değildir; bu artışın BAŞLANGIÇ değerine göre ne kadar büyük olduğu sorulur.",
        "Pay, değişimin miktarını (yeni−eski) verir.",
        "Payda olarak ESKİ (başlangıç) değer alınır, çünkü artış oranı bu başlangıç noktasına göre ölçülür.",
      ],
      diagram: GrowthRateFormulaDiagram(),
      diagramCaption: "artış oranı=(yeni−eski)/eski×100; 200→250: (250−200)/200×100=%25.",
      badges: ["temel-kural"],
      example: {
        prompt: "Bir ürünün satışı 300'den 360'a çıkarsa artış yüzde kaçtır?",
        solutionLines: ["(360−300)/300×100"],
        answer: "%20.",
      },
      miniConclusion: "Artış oranı her zaman başlangıç değerine oranlanır. Şimdi bu formülde en sık yapılan payda hatasına bakalım.",
      miniChallenge: {
        question: "Bir değer 50'den 60'a çıkarsa artış yüzde kaçtır?",
        answer: "%20 ((60−50)/50×100).",
      },
    },
    {
      step: 6,
      title: "Artış Oranının Tabanı",
      pattern: "misconception",
      bridge: "Artış oranı hesaplanırken değişim miktarı hangi değere bölünmelidir — eskiye mi yeniye mi?",
      rule: "Artış oranında değişim miktarı daima ESKİ (başlangıç) değere bölünür; YENİ değere bölmek farklı ve YANLIŞ bir sonuç verir.",
      why: [
        "Artış oranı, 'başlangıca göre ne kadar büyüdü' sorusuna cevap verir; bu yüzden referans nokta eski değerdir.",
        "200'den 250'ye çıkışta değişim 50'dir; bu 50, eski değer olan 200'e bölünürse %25 çıkar.",
        "Aynı 50'yi yeni değer olan 250'ye bölmek farklı bir soruya (yeni değerin ne kadarı arttı) cevap verir ve %20 gibi yanlış bir sonuç üretir.",
      ],
      diagram: GrowthRateBaseTrapDiagram(),
      diagramCaption: "(250−200)/200=%25 doğru; (250−200)/250=%20 yanlış (yeniye bölünmüş).",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Artış oranını hesaplarken değişim miktarını yeni değere bölerim, çünkü sonuç değer odur.\"",
        whyWrong: "Artış oranı BAŞLANGIÇ noktasına göre ölçülür, bu yüzden payda her zaman ESKİ değerdir. Yeni değere bölmek, tamamen farklı (ve yanlış) bir oran verir.",
      },
      example: {
        prompt: "Bir fiyat 80 TL'den 100 TL'ye çıkarsa artış oranı yüzde kaçtır?",
        solutionLines: ["(100−80)/80×100"],
        answer: "%25.",
      },
      miniConclusion: "Payda daima eski (başlangıç) değerdir. Şimdi 'yüzde puan' ile 'yüzde artış' arasındaki farka bakalım.",
      miniChallenge: {
        question: "Bir değer 40'tan 50'ye çıkarsa artış oranı yüzde kaçtır?",
        answer: "%25 ((50−40)/40×100).",
      },
    },
    {
      step: 7,
      title: "Yüzde Puan vs Yüzde Artış",
      pattern: "discovery",
      bridge: "Bir oran %20'den %25'e çıkarsa, bu artışı hem '5 puan' hem de bir yüzde olarak ifade edebilir miyiz? İkisi aynı şey midir?",
      rule: "İki yüzde değeri arasındaki FARK 'yüzde puan' ile ifade edilir (25−20=5 puan); bu farkın başlangıç değerine oranı ise 'yüzde ARTIŞ'tır ((5/20)×100=%25).",
      why: [
        "Doğrudan çıkarma (25−20=5) yalnızca iki yüzde arasındaki mutlak farkı, yani 'puan' cinsinden değişimi verir.",
        "Bu 5 puanlık değişim, başlangıç yüzdesi olan 20'ye göre oranlanırsa gerçek 'yüzde artış' bulunur.",
        "5/20×100 işlemi %25 verir — yani oran 5 puan artmış ama %25 büyümüştür; bu iki ifade FARKLI şeyleri anlatır.",
      ],
      diagram: PercentagePointVsGrowthDiagram(),
      diagramCaption: "%20→%25: yüzde puan farkı=5; yüzde artış=(5/20)×100=%25 (5 puan DEĞİL).",
      example: {
        prompt: "Bir sınavda başarı oranı %40'tan %50'ye çıkarsa yüzde puan farkı ve yüzde artış kaçtır?",
        solutionLines: ["Yüzde puan: 50−40=10 puan", "Yüzde artış: (10/40)×100"],
        answer: "10 puan artış, %25 yüzde artış.",
      },
      miniConclusion: "Yüzde puan doğrudan fark, yüzde artış bu farkın başlangıca oranıdır. Şimdi tablo sorularında eksik bir değerin nasıl bulunduğuna bakalım.",
      miniChallenge: {
        question: "Bir oran %10'dan %15'e çıkarsa yüzde puan farkı kaçtır?",
        answer: "5 puan (15−10).",
      },
    },
    {
      step: 8,
      title: "Tablo Okuma ve Eksik Değer Bulma",
      pattern: "rule-first",
      bridge: "Bir tabloda bazı hücreler boş bırakılmışsa, bu eksik değer nasıl bulunur?",
      rule: "Tablolarda verilmeyen bir hücre değeri, ilgili TOPLAM satırı/sütunundan bilinen değerler ÇIKARILARAK bulunur.",
      why: [
        "Bir toplam satırı/sütunu, o kategorideki tüm alt değerlerin birleşimini temsil eder.",
        "Bilinen alt değerler toplamdan çıkarılırsa, geriye yalnızca eksik olan değer kalır.",
        "Bu yöntem, tabloların 'toplam' satır/sütununu bir kontrol ve tamamlama anahtarı hâline getirir.",
      ],
      diagram: TableReadingDiagram(),
      diagramCaption: "A=30, B=45, Toplam=100 → C=100−(30+45)=25.",
      example: {
        prompt: "Bir tabloda X=20, Y=35, Z bilinmiyor, toplam=80 ise Z kaçtır?",
        solutionLines: ["Z = 80−(20+35)"],
        answer: "25.",
      },
      miniConclusion: "Toplam satır/sütunu, eksik hücreyi bulmanın anahtarıdır. Son olarak grafik okurken gözü yanıltabilecek eksen tuzaklarına bakalım.",
      miniChallenge: {
        question: "Bir tabloda P=15, R=25, toplam=50 ise eksik değer Q kaçtır?",
        answer: "10 (50−(15+25)).",
      },
    },
    {
      step: 9,
      title: "Eksen Ölçeği ve Kesikli Eksen Tuzağı",
      pattern: "misconception",
      bridge: "Bir çubuk grafikte eksen sıfırdan başlamıyorsa, çubukların görsel boyu gerçek oranı yansıtır mı?",
      rule: "Eksen ölçeği mutlaka okunmalıdır: KESİKLİ veya sıfırdan başlamayan eksende çubukların görsel oranı gerçek değer oranını YANSITMAZ. Çizgi grafikte de dik eğim büyük değer değil, hızlı DEĞİŞİM anlamına gelir.",
      why: [
        "Eksen sıfırdan başlamazsa, küçük bir sayısal fark görsel olarak abartılı büyük gösterilebilir.",
        "Bu yüzden karşılaştırma yaparken çubukların uzunluğuna değil, eksendeki SAYISAL değere bakılmalıdır.",
        "Benzer şekilde çizgi grafikte dik bir eğim, değerin büyük olduğunu değil, kısa sürede hızlı değiştiğini gösterir.",
      ],
      diagram: AxisScaleTrapDiagram(),
      diagramCaption: "Kesikli eksen görsel oranı bozar; dik eğim büyük değil hızlı değişim demektir.",
      badges: ["en-cok-karistirilan"],
      misconception: {
        wrongAnswer: "\"Bir çubuk diğerinden görsel olarak iki kat uzunsa, değeri de kesinlikle iki katıdır.\"",
        whyWrong: "Eksen sıfırdan başlamıyorsa (kesikli eksen), görsel uzunluk oranı gerçek sayısal oranı YANSITMAZ. Karşılaştırma her zaman eksendeki sayısal değerlerle yapılmalıdır.",
      },
      example: {
        prompt: "Ekseni 0'dan değil 50'den başlayan bir grafikte 52 ve 54 değerindeki iki çubuk görsel olarak çok farklı görünüyorsa bu ne anlama gelir?",
        solutionLines: ["Gerçek fark yalnızca 2 birimdir."],
        answer: "Kesikli eksen görsel farkı abartmıştır, gerçek değerler yakındır.",
      },
      miniConclusion: "Tablo ve Grafik Yorumlama konusunu tamamladın! Grafik türlerinden daire grafik köprüsüne, artış oranından eksen tuzaklarına kadar tüm zinciri kurdun.",
      miniChallenge: {
        question: "Çizgi grafikte çok dik bir eğim neyi gösterir?",
        answer: "Hızlı bir değişimi (artış veya azalış), tek başına büyük bir değeri değil.",
      },
    },
  ],
  finalSummary: [
    "Tablo: kesin değer. Çubuk: karşılaştırma. Çizgi: trend. Daire: parça-bütün oranı.",
    "360°=%100 → %1=3,6°; dilim açısı=yüzde×3,6 (doğrudan eşitlemek yanlıştır).",
    "Dilim değeri iki adımda bulunur: açıdan yüzdeye, sonra yüzdeden gerçek değere.",
    "Artış oranı=(yeni−eski)/eski×100; payda daima ESKİ değerdir.",
    "Yüzde puan (doğrudan fark) ile yüzde artış (farkın başlangıca oranı) farklıdır.",
    "Tabloda eksik hücre, toplam satır/sütunundan bilinenler çıkarılarak bulunur.",
    "Kesikli eksen görsel oranı bozar; dik eğim büyük değeri değil hızlı değişimi gösterir.",
  ],
};
