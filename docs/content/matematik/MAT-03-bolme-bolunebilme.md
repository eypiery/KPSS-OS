# Bölme ve Bölünebilme

## Konu Kimliği
MAT-03

## Ana Konu
Bölme ve Bölünebilme

## Alt Konular
- MAT-03.1 Kalanlı Bölme
- MAT-03.2 Bölünebilme Kuralları

## Öğrenme Hedefleri
- Bölme algoritmasını (bölünen = bölen·bölüm + kalan) uygulamak
- 2-11 arası bölünebilme kurallarını kullanmak

## Ön Koşullar
- MAT-01 Temel Kavramlar

## Sonraki Konular
- MAT-04 EBOB-EKOK
- MAT-25 Modüler Aritmetik

## KPSS Önemi
Yüksek

## Son 10+ Yıl Soru Eğilimi
Kalan bulma ve bölünebilme kuralı soruları istikrarlı biçimde her sınav döneminde görülür.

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
Kaynak tabanı: MEB notları + KPSS yayın anlatımları (çoklu kaynak; kurallar tüm kaynaklarda özdeş).

- Bölme algoritması: A = B·b + k (A bölünen, B bölen, b bölüm, k kalan); 0 ≤ k < B.
- Kalan bölenden küçüktür; kalan negatif olamaz.
- Bölen 0 olamaz. 0'ın 0'dan farklı her sayıya bölümü 0'dır (0/n = 0, n≠0).
- Tam bölünme: k = 0.
- 2 ile bölünebilme: son rakam çift (0,2,4,6,8).
- 3 ile: rakamları toplamı 3'ün katı. 3'e bölümden kalan = rakam toplamının 3'e bölümünden kalan.
- 4 ile: son iki basamağın oluşturduğu sayı 4'ün katı (00 dahil).
- 5 ile: son rakam 0 veya 5.
- 6 ile: hem 2 hem 3'e bölünme.
- 8 ile: son üç basamak 8'in katı.
- 9 ile: rakamları toplamı 9'un katı; kalan = rakam toplamının 9'a bölümünden kalan.
- 10 ile: son rakam 0.
- 11 ile: sağdan başlayarak rakamlara +,−,+,− işaretleri verilir; işaretli toplam 11'in katıysa bölünür.
- Bileşik bölenlere bölünme: aralarında asal çarpanlara ayır (12 = 3×4; hem 3'e hem 4'e bakılır; 2×6 kullanılmaz çünkü aralarında asal değil).
- Bir sayı hem a'ya hem b'ye bölünüyorsa ve EBOB(a,b)=1 ise a·b'ye de bölünür.
- Ardışık iki tam sayının çarpımı 2'ye, ardışık üç tam sayının çarpımı 6'ya daima bölünür.

## Çalışma Notu
### 1. Bölme Algoritması
- A = B·b + k, 0 ≤ k < B. "Kalan bölenden küçük" koşulu soruların gizli anahtarıdır.
- Bölen ile bölüm yer değiştirilebilen tiplerde iki denklem kurulur.

### 2. Bölünebilme Kuralları (tablo)
| Bölen | Kural |
|---|---|
| 2 | son rakam çift |
| 3 | rakam toplamı 3'ün katı |
| 4 | son İKİ basamak 4'ün katı |
| 5 | son rakam 0/5 |
| 6 | 2 VE 3 birlikte |
| 8 | son ÜÇ basamak 8'in katı |
| 9 | rakam toplamı 9'un katı |
| 10 | son rakam 0 |
| 11 | sağdan +,−,+,− işaretli toplam 11'in katı |

### 3. Kalan Hesabı
- 3 ve 9'da kalan, rakam toplamının kalanıdır (sayının kendisini bölmeye gerek yok).
- 2, 4, 5, 8, 10'da kalan yalnız son basamaklardan okunur.

### 4. Bileşik Bölen İlkesi
- n = a·b ve EBOB(a,b)=1 ise: n'e bölünme = a'ya VE b'ye bölünme (12→3 ve 4; 15→3 ve 5; 18→2 ve 9).
- Aralarında asal olmayan parçalama (12=2·6) geçersizdir.

### 5. Hazır Sonuçlar
- Ardışık 2 sayının çarpımı 2'ye, ardışık 3 sayının çarpımı 6'ya bölünür.
- Çift sayıların 4'e bölünüp bölünmediği son iki basamaktan anlaşılır; "sonu çift → 4'e bölünür" YANLIŞTIR (ör. 14).

## Konu Özeti
Bölme ve Bölünebilme, KPSS'de iki soru ailesiyle gelir: bölme algoritması (kalan) soruları ve bölünebilme kuralı soruları.

Bölme algoritması tek eşitliktir: Bölünen = Bölen × Bölüm + Kalan ve kalan daima bölenden küçük, en az 0'dır. Soruların gizli anahtarı bu aralık koşuludur: "bir sayı 7'ye bölününce kalan k ise k en çok 6'dır" gibi çıkarımlar doğrudan bu koşuldan gelir.

Bölünebilme kuralları üç gruba ayrılarak öğrenilir. Son basamağa bakılanlar: 2 (çift), 5 (0/5), 10 (0). Son iki/üç basamağa bakılanlar: 4 (son iki), 8 (son üç). Rakam toplamına bakılanlar: 3 ve 9. 11'in kuralı özeldir: sağdan başlayarak rakamlara dönüşümlü +, − işareti verilir; işaretli toplam 11'in katıysa sayı 11'e bölünür. Kalan soruları da aynı yolla çözülür: 3 ve 9'da kalan, rakam toplamının kalanına eşittir — sayının kendisini bölmek gerekmez.

Bileşik bölenlere bölünme, aralarında asal parçalama ilkesine dayanır: 12'ye bölünme "hem 3'e hem 4'e", 15'e bölünme "hem 3'e hem 5'e" bölünmedir; 12 = 2×6 gibi aralarında asal olmayan parçalama kural olarak kullanılamaz.

Hazır iki sonuç sınavda zaman kazandırır: ardışık iki tam sayının çarpımı daima 2'ye, ardışık üç tam sayının çarpımı daima 6'ya bölünür.

## Workbook Kartları
1. **S:** Bölme algoritmasının eşitliği nedir? **C:** Bölünen = Bölen × Bölüm + Kalan (0 ≤ kalan < bölen).
2. **S:** Bir bölme işleminde kalan en çok kaç olabilir? **C:** Bölenin 1 eksiği. (Kalan daima bölenden küçüktür.)
3. **S:** Bir sayının 4'e bölünüp bölünmediği neye bakılarak anlaşılır? **C:** Son İKİ basamağın oluşturduğu sayıya (4'ün katıysa bölünür).
4. **S:** Bir sayının 8'e bölünüp bölünmediği neye bakılarak anlaşılır? **C:** Son ÜÇ basamağın oluşturduğu sayıya.
5. **S:** 3 ile bölünebilme kuralı nedir? **C:** Rakamları toplamı 3'ün katı olmalıdır.
6. **S:** Bir sayının 9'a bölümünden kalan pratik olarak nasıl bulunur? **C:** Rakamları toplamının 9'a bölümünden kalan alınır.
7. **S:** 6 ile bölünebilmenin koşulu nedir? **C:** Hem 2'ye hem 3'e bölünmek.
8. **S:** 11 ile bölünebilme kuralı nedir? **C:** Sağdan başlayarak rakamlara +, −, +, − işaretleri verilir; işaretli toplam 11'in katıysa sayı 11'e bölünür.
9. **S:** 12'ye bölünme hangi iki bölene bakılarak kontrol edilir ve neden 2×6 kullanılmaz? **C:** 3 ve 4'e bakılır; parçaların aralarında asal olması gerekir, 2 ile 6 aralarında asal değildir.
10. **S:** Ardışık üç tam sayının çarpımı daima hangi sayıya bölünür? **C:** 6'ya. (Ardışık iki sayının çarpımı da daima 2'ye bölünür.)
11. **S:** 0 sayısı 7'ye bölününce bölüm ve kalan nedir? **C:** Bölüm 0, kalan 0 — sıfır, sıfırdan farklı her sayıya tam bölünür.
12. **S:** Sonu çift rakamla biten her sayı 4'e bölünür mü? **C:** Hayır — 14 çifttir ama 4'e bölünmez; 4 için son iki basamağa bakılır.

## Karıştırılan Bilgiler
- **3 kuralı vs 9 kuralı:** ikisi de rakam toplamı ama katlık farklı; 3'e bölünen her sayı 9'a bölünmez (ör. 12), 9'a bölünen her sayı 3'e bölünür.
- **4 (son iki) vs 8 (son üç):** hangi bölenin kaç basamağa baktığı sık karışır; "bölen büyüdükçe bakılan basamak artar" diye kodlanır (2→1, 4→2, 8→3).
- **Çift olmak vs 4'e bölünmek:** çiftlik yalnız 2'yi garanti eder.
- **12 = 3×4 (geçerli) vs 12 = 2×6 (geçersiz):** bileşik bölen parçalaması yalnız aralarında asal çiftlerle yapılır.
- **Kalan vs bölüm:** algoritma sorularında hangisinin sorulduğu dikkatle okunmalı; kalan aralığı (0 ≤ k < bölen) yalnız kalana aittir.

## Dikkat Edilecek Noktalar
- "Kalan bölenden küçüktür" koşulu, çok sorulan "k'nin alabileceği en büyük değer" sorularının tek anahtarıdır.
- Rakamları verilmeyen (harfli) sayılarda 9'a bölünme sorusu, rakam toplamını 9'un katına tamamlama sorusudur — eksik rakam böyle bulunur.
- 11 kuralında işaretlemeye SAĞDAN başlanır; soldan başlanırsa basamak sayısı çiftken işaretler kayar ve yanlış sonuç çıkar.
- "Hem 2'ye hem 4'e bölünen" ifadesi 8'e bölünmeyi GEREKTİRMEZ (4 zaten 2'yi kapsar; ör. 12).
- Bölen-bölüm yer değiştirme tipli sorularda iki ayrı algoritma denklemi yazıp ortak çözmek gerekir; tek denklemle gidilmez.

## Editör Kontrol Listesi
- [ ] Kaynak doğrulandı
- [ ] Alt konular tamam
- [ ] Eksik bilgi yok
- [ ] KPSS dışı bilgi yok
- [ ] Workbook üretimine hazır
