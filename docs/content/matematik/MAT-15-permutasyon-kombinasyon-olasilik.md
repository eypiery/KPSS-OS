# Permütasyon, Kombinasyon ve Olasılık

## Konu Kimliği
MAT-15

## Ana Konu
Permütasyon, Kombinasyon ve Olasılık

## Alt Konular
- MAT-15.1 Sayma ve Permütasyon
- MAT-15.2 Kombinasyon
- MAT-15.3 Olasılık

## Öğrenme Hedefleri
- Sayma ilkelerini uygulamak
- Sıralı/sırasız seçim ayrımı yapmak
- Basit olasılık hesaplamak

## Ön Koşullar
- MAT-01.3 Faktöriyel
- MAT-14 Kümeler

## Sonraki Konular
- MAT-16 Sayı Dizileri ve Örüntüler

## KPSS Önemi
Orta

## Son 10+ Yıl Soru Eğilimi
Az sayıda ama düzenli; genellikle basit sayma/olasılık düzeyinde.

> Not: Eğilim, web araştırmasıyla derlenen nitel gözlemdir; kesin sayısal dağılım, Source Library'de Onaylı ÖSYM dağılım kaynağıyla doğrulanacaktır.

## Kullanılacak Kaynaklar
### Kitaplar
- Editorial Source Library'de bu konuya atanmış **Onaylı** T-3/T-5 kaynak(lar) — *Kaynak Sorumlusu tarafından doldurulacak (Zero Fabrication: bu belge gerçek kitap adı uydurmaz)*

### Video kaynakları
- Editorial Source Library'de bu konuya atanmış **Onaylı** T-6 kaynak(lar) — *doldurulacak*

### Mevzuat
- Gerekmiyor (Matematik)

### ÖSYM çıkmış soruları
- Son 10+ yıl KPSS Önlisans GY çıkmış soruları — T-1, Primary (Library'de kayıtlanacak)

## Ham Not
Kaynak tabanı: MEB notları + KPSS yayın anlatımları (çoklu kaynak; formüller özdeş).

SAYMA
- Toplama ilkesi: bir iş A YA DA B yolla yapılıyorsa toplam = a + b (ayrık seçenekler).
- Çarpma ilkesi: bir iş önce A sonra B adımıyla yapılıyorsa toplam = a × b (ardışık adımlar).

PERMÜTASYON (sıralama önemli)
- n elemanın tümünün sıralanışı: n!.
- n elemandan r'li permütasyon: P(n, r) = n! / (n − r)!.
- Dairesel (yuvarlak masa) permütasyon: (n − 1)!.
- Tekrarlı (aynı harfler): n!/(a!·b!...) (a, b aynı olan grup sayıları). Örnek: "ELMA" 4!; "ANNE" 4!/2!.

KOMBİNASYON (sıralama önemsiz)
- n elemandan r'li seçim: C(n, r) = n! / (r!·(n − r)!).
- C(n, 0) = C(n, n) = 1; C(n, 1) = n; C(n, r) = C(n, n − r).
- P(n, r) = C(n, r) × r! (permütasyon = seçim × sıralama).

OLASILIK
- P(E) = istenen durum sayısı / tüm durum sayısı; 0 ≤ P(E) ≤ 1.
- İmkânsız olay 0, kesin olay 1.
- Tümleyen: P(E') = 1 − P(E).
- Ayrık (bağdaşmaz) olaylar: P(A∪B) = P(A) + P(B).
- Genel: P(A∪B) = P(A) + P(B) − P(A∩B).
- Bağımsız olaylar: P(A∩B) = P(A) × P(B).
- Örnek: 1 zar → 6 durum; çift gelme olasılığı 3/6 = 1/2.
- Örnek: torbadan çekme; "iade edilmeden" ardışık çekimlerde ikinci çekimde toplam azalır.

## Çalışma Notu
### 1. Sayma İlkeleri (her şeyin temeli)
- "ya/veya" → topla; "ve/sonra" → çarp.

### 2. Permütasyon vs Kombinasyon Kararı
- Sıra ÖNEMLİ mi? → Evet: permütasyon; Hayır: kombinasyon.
- Sinyaller: "sıraya dizme, koltuk, şifre, başkan-yardımcı" → permütasyon. "grup, ekip, komisyon, el (kağıt)" → kombinasyon.

### 3. Formüller
- P(n,r) = n!/(n−r)! · C(n,r) = n!/(r!(n−r)!) · P = C × r!.
- Dairesel: (n−1)! · Tekrarlı: n!/(tekrarların faktöriyelleri).
- Simetri: C(n,r) = C(n,n−r).

### 4. Olasılık
- P(E) = istenen/tüm; tümleyen P(E') = 1 − P(E) ("en az bir" sorularında kısa yol).
- Ayrık → topla; bağımsız → çarp.
- "İadeli" çekim durum sayısı sabit; "iadesiz" çekimde her adımda azalır.

### 5. Çözüm Refleksi
1. Sıra önemli mi? (P/C kararı)
2. Adımlar ardışık mı ayrık mı? (çarp/topla)
3. Olasılıksa "en az bir" görünce tümleyene bak.

## Konu Özeti
Permütasyon, Kombinasyon ve Olasılık, iki sayma ilkesi üzerine kurulur: bir iş "ya A ya B" yollarıyla yapılıyorsa yol sayıları toplanır, "önce A sonra B" adımlarıyla yapılıyorsa çarpılır.

Permütasyon ile kombinasyon arasındaki tek fark sıralamadır. Sıra önemliyse permütasyon kullanılır: n elemanın tümünün sıralanışı n!, r'lisi P(n,r) = n!/(n−r)!'dir. Yuvarlak masa (dairesel) permütasyonu (n−1)!'dir; aynı elemanlar varsa tekrarlı permütasyon n!/(tekrar edenlerin faktöriyelleri) ile bulunur ("ANNE" kelimesinin dizilişi 4!/2!). Sıra önemsizse kombinasyon kullanılır: C(n,r) = n!/(r!(n−r)!). İki formül P(n,r) = C(n,r)·r! ile bağlıdır (seçim çarpı sıralama) ve C(n,r) = C(n,n−r) simetrisi hesabı kısaltır. Karar sinyalleri: koltuk/şifre/başkan-yardımcı seçimi permütasyon; ekip/komisyon/grup kombinasyondur.

Olasılık, istenen durum sayısının tüm durum sayısına oranıdır ve daima 0 ile 1 arasındadır; imkânsız olay 0, kesin olay 1'dir. Tümleyen kuralı P(E') = 1 − P(E), özellikle "en az bir" sorularında kısa yoldur. Ayrık (bağdaşmaz) olaylarda olasılıklar toplanır; bağımsız olaylarda çarpılır. Torbadan çekme sorularında "iadeli" çekimde toplam sabit kalır, "iadesiz" çekimde her adımda azalır — bu ayrım hesabı belirler.

## Workbook Kartları
1. **S:** Sayma ilkelerinde "ya A ya B" ve "önce A sonra B" hangi işlemlere karşılık gelir? **C:** "Ya/veya" toplama, "ve/sonra" çarpma.
2. **S:** n elemandan r'li permütasyon formülü nedir? **C:** P(n, r) = n! / (n − r)!.
3. **S:** n elemandan r'li kombinasyon formülü nedir? **C:** C(n, r) = n! / (r! · (n − r)!).
4. **S:** Permütasyon mu kombinasyon mu kararını belirleyen tek ölçüt nedir? **C:** Sıralamanın önemli olup olmaması (önemliyse permütasyon).
5. **S:** Yuvarlak bir masaya n kişi kaç farklı şekilde oturur? **C:** (n − 1)! — dairesel permütasyon.
6. **S:** "ANNE" kelimesinin harfleri kaç farklı şekilde dizilir? **C:** 4!/2! = 12 (iki N aynı olduğundan tekrarlı permütasyon).
7. **S:** C(n, r) = C(n, n − r) eşitliği neyi ifade eder? **C:** r eleman seçmekle, dışarıda bırakılacak n−r elemanı seçmenin aynı sayıda olmasını (kombinasyon simetrisi).
8. **S:** Bir olayın olasılığı hangi aralıkta olabilir? **C:** 0 ile 1 arasında (imkânsız 0, kesin 1).
9. **S:** P(E') tümleyen olasılığı nasıl bulunur? **C:** 1 − P(E).
10. **S:** Bağımsız iki olayın birlikte gerçekleşme olasılığı nasıl bulunur? **C:** P(A) × P(B).
11. **S:** Bir zarın atılmasında çift sayı gelme olasılığı kaçtır? **C:** 3/6 = 1/2.
12. **S:** Permütasyon ile kombinasyon arasındaki bağıntı nedir? **C:** P(n, r) = C(n, r) × r! (seçim çarpı sıralama).

## Karıştırılan Bilgiler
- **Permütasyon vs kombinasyon:** tek ayırt edici sıralamadır; "başkan-yardımcı" (sıralı, P) ile "iki üyeli komisyon" (sırasız, C) klasik karışıklıktır.
- **Dairesel (n−1)! vs düz n!:** yuvarlak masada bir kişi sabitlenir; düz sıra formülü kullanmak fazla sayar.
- **Tekrarlı permütasyonda payda:** aynı elemanların faktöriyeline BÖLÜNÜR; bölmemek fazla sayıma yol açar.
- **Ayrık (topla) vs bağımsız (çarp) olaylar:** "veya" toplama, "ve" çarpma ile ilişkilidir ama bağdaşmazlık ile bağımsızlık farklı kavramlardır.
- **İadeli vs iadesiz çekim:** ikinci çekimin payda sayısı iadesizde 1 azalır; sabit tutmak hatadır.

## Dikkat Edilecek Noktalar
- "En az bir" içeren olasılık soruları neredeyse her zaman tümleyenle (1 − hiçbiri) daha kısa çözülür; doğrudan sayım vakit yedirir.
- Permütasyonda "belirli iki kişi yan yana" koşulu, ikisini tek blok sayıp (blok içinde 2! ile) çözülür; "yan yana olmama" ise tümleyenden bulunur.
- Kombinasyonda "en az k tane" ifadesi ayrı durumların TOPLAMIdır (k, k+1, ...); tek formülle geçilmez.
- Olasılıkta payda (tüm durumlar) ile payın (istenen) AYNI sayma yöntemiyle (ikisi de sıralı ya da ikisi de sırasız) hesaplanması şarttır; biri permütasyon biri kombinasyon olursa oran bozulur.
- 0! = 1 ve C(n,0) = 1 değerleri sınır durumlarında sık unutulur.

## Editör Kontrol Listesi
- [ ] Kaynak doğrulandı
- [ ] Alt konular tamam
- [ ] Eksik bilgi yok
- [ ] KPSS dışı bilgi yok
- [ ] Workbook üretimine hazır
