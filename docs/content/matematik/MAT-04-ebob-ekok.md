# EBOB - EKOK

## Konu Kimliği
MAT-04

## Ana Konu
EBOB - EKOK

## Alt Konular
- Yok

## Öğrenme Hedefleri
- EBOB/EKOK hesaplamak
- Klasik EBOB-EKOK problemlerini (dizme, çakışma, havuz bağlantılı) çözmek

## Ön Koşullar
- MAT-03 Bölme ve Bölünebilme

## Sonraki Konular
- MAT-05 Rasyonel Sayılar

## KPSS Önemi
Yüksek

## Son 10+ Yıl Soru Eğilimi
Klasik problem kalıplarıyla düzenli olarak sorulur; işçi-havuz problemleriyle bağlantılıdır.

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
Kaynak tabanı: MEB notları + KPSS yayın anlatımları (çoklu kaynak; çelişki yok).

- EBOB: sayıları birlikte bölen en büyük doğal sayı. EKOK: sayıların ortak katlarının en küçüğü (pozitif).
- Asal çarpan yöntemi: sayılar asal çarpanlarına ayrılır; EBOB = ORTAK asalların KÜÇÜK üsleri; EKOK = TÜM asalların BÜYÜK üsleri.
- Örnek: 12 = 2²·3, 18 = 2·3². EBOB = 2·3 = 6; EKOK = 2²·3² = 36.
- İki sayı için: EBOB × EKOK = sayıların çarpımı (12·18 = 216 = 6·36). Üç ve daha çok sayıda bu özellik geçerli DEĞİLDİR.
- Aralarında asal sayılarda EBOB = 1, EKOK = çarpımları.
- Küçük sayı ile EBOB ilişkisi: EBOB ≤ küçük sayı; EKOK ≥ büyük sayı.
- EBOB problem sinyali: "eşit parçalara ayırmak, en büyük boyutta paketlemek, hiç artmadan bölmek" → EBOB.
- EKOK problem sinyali: "birlikte tekrar, aynı anda yanıp sönme, tekrar buluşma/çakışma" → EKOK.
- Kalanlı tip: hangi sayıya bölünse k kalanı veren sayılar = EKOK'un katı + k.
- Fark tipli: a'ya bölününce a−1, b'ye bölününce b−1 kalanını verenler = EKOK'un katı − 1.
- Kesirli tip: a/b ve c/d kesirlerinin her ikisini de TAM SAYI yapacak en küçük kesirle çarpma → EKOK(payda)/EBOB(pay) ile çarpılır; her iki kesri de tam bölen en büyük kesir = EBOB(pay)/EKOK(payda).

## Çalışma Notu
### 1. Hesaplama (asal çarpan yöntemi)
- 12 = 2²·3 ve 18 = 2·3² → EBOB: ortak asallar (2,3) küçük üslerle = 6 · EKOK: tüm asallar büyük üslerle = 36.
- Doğrulama aracı (yalnız İKİ sayıda): EBOB × EKOK = çarpım.

### 2. Sınır İlişkileri
- EBOB, sayıların hepsini böler → küçük sayıdan büyük olamaz.
- EKOK, sayıların hepsinin katı → büyük sayıdan küçük olamaz.
- Aralarında asal → EBOB 1, EKOK çarpım.

### 3. Problem Sinyalleri
| Sinyal | Araç |
|---|---|
| eşit böl, en büyük paket/karo, hiç artmasın | EBOB |
| birlikte tekrar, çakışma, yeniden buluşma | EKOK |
| "kaç kalanını veriyor" + birden çok bölen | EKOK·t + kalan |
| her bölende "1 eksik" kalıyor | EKOK·t − 1 |

### 4. Kesir Kalıpları
- İki kesri de tam sayı yapan EN KÜÇÜK kesir: EKOK(paydalar)/EBOB(paylar).
- İki kesri de tam bölen EN BÜYÜK kesir: EBOB(paylar)/EKOK(paydalar).
- Kod: "tam yapacaksan payda EKOK üste".

## Konu Özeti
EBOB-EKOK, hem doğrudan hesap hem de klasik problem kalıplarıyla KPSS'nin en istikrarlı konularındandır.

Hesap tek yöntemle yapılır: sayılar asal çarpanlarına ayrılır; EBOB ortak asal çarpanların küçük üslerle çarpımı, EKOK tüm asal çarpanların büyük üslerle çarpımıdır. 12 ve 18 için EBOB 6, EKOK 36'dır. İki sayıda EBOB × EKOK sayıların çarpımına eşittir — bu hem doğrulama hem de "çarpımları ve EBOB'u verilen sayılar" tipinin anahtarıdır; ancak üç ve daha fazla sayıda bu özellik geçerli değildir. Aralarında asal sayılarda EBOB 1, EKOK çarpımın kendisidir.

Problemlerde karar tek soruya iner: parçalama mı, buluşma mı? "En büyük boyutta eşit parçalara ayırma, hiç artmadan paketleme" EBOB'dur; "aynı anda tekrar başlamа, yeniden çakışma/buluşma" EKOK'tur. Kalanlı tipte, hangi bölene bölünürse bölünsün k kalanını veren sayılar EKOK'un katının k fazlasıdır; her bölende "1 eksik" kalan tipte ise EKOK'un katının 1 eksiğidir.

Kesir kalıbı iki formülle kapanır: iki kesri de tam sayı yapan en küçük kesir EKOK(paydalar)/EBOB(paylar); iki kesri de tam bölen en büyük kesir EBOB(paylar)/EKOK(paydalar) biçimindedir.

## Workbook Kartları
1. **S:** Asal çarpan yönteminde EBOB nasıl bulunur? **C:** Yalnız ORTAK asal çarpanlar, KÜÇÜK üsleriyle çarpılır.
2. **S:** Asal çarpan yönteminde EKOK nasıl bulunur? **C:** TÜM asal çarpanlar, BÜYÜK üsleriyle çarpılır.
3. **S:** EBOB(12, 18) ve EKOK(12, 18) kaçtır? **C:** EBOB 6, EKOK 36.
4. **S:** İki sayının EBOB'u ile EKOK'unun çarpımı neye eşittir? **C:** İki sayının çarpımına. (Bu özellik yalnız İKİ sayı için geçerlidir.)
5. **S:** Aralarında asal iki sayının EBOB'u ve EKOK'u nedir? **C:** EBOB = 1, EKOK = sayıların çarpımı.
6. **S:** İki sayının EBOB'u, sayıların küçüğünden büyük olabilir mi? **C:** Hayır — EBOB her sayıyı böldüğü için en çok küçük sayı kadar olur.
7. **S:** "En büyük boyutlu eşit paketlere hiç artmadan ayırma" problemi EBOB ile mi EKOK ile mi çözülür? **C:** EBOB ile — parçalama/bölme sinyali EBOB'dur.
8. **S:** "İki lamba aynı anda yandıktan sonra tekrar ilk kez birlikte yanma" problemi hangi araçla çözülür? **C:** EKOK ile — birlikte tekrar/çakışma sinyali EKOK'tur.
9. **S:** Hangi sayıya bölünürse bölünsün 3 kalanını veren sayılar nasıl ifade edilir? **C:** Bölenlerin EKOK'unun katı + 3 (EKOK·t + 3).
10. **S:** a/b ve c/d kesirlerinin her ikisini de tam sayı yapan en küçük kesir nedir? **C:** EKOK(b, d) / EBOB(a, c) — paydaların EKOK'u payda değil PAYA yazılır (çarpınca paydalar sadeleşsin diye).
11. **S:** Üç sayıda "EBOB × EKOK = çarpım" özelliği kullanılabilir mi? **C:** Hayır — özellik yalnız iki sayı için geçerlidir.

## Karıştırılan Bilgiler
- **EBOB küçük üs / EKOK büyük üs:** hangi tarafın hangi üsü aldığı en klasik karışıklıktır; "Bölen küçülür, Kat büyür" diye kodlanır.
- **EBOB problemi vs EKOK problemi:** parçalamak-EBOB, buluşmak-EKOK; soru fiiline bakılır ("bölmek/paketlemek" vs "tekrar/çakışmak").
- **Kesir formüllerinin yönü:** "tam sayı YAPAN en küçük kesir" (EKOK payda→pay) ile "tam BÖLEN en büyük kesir" (EBOB pay/EKOK payda) ters yönlüdür.
- **EBOB×EKOK=çarpım özelliğinin kapsamı:** yalnız iki sayı; üç sayıya genellemek sık yapılan hatadır.

## Dikkat Edilecek Noktalar
- Kalanlı EKOK problemlerinde "en küçük üç basamaklı" gibi ek koşul varsa, EKOK·t + k ifadesinde t değerleri denenerek koşulu sağlayan ilk değer alınır.
- "Her bölende 2 eksik kalan" tipinde sayı EKOK·t − 2'dir; kalan k eklemek yerine eksiği çıkarma yönü karıştırılmamalıdır.
- Karo/kutu problemlerinde önce EBOB bulunur, sonra "kaç parça" sorusu için alan/uzunluk EBOB'a bölünür — soru çoğu zaman EBOB'un kendisini değil parça sayısını ister.
- EBOB'u verilen iki sayı x = EBOB·m, y = EBOB·n (m, n aralarında asal) biçiminde yazılır; toplamları verildiğinde m+n üzerinden olası çiftler taranır.

## Editör Kontrol Listesi
- [ ] Kaynak doğrulandı
- [ ] Alt konular tamam
- [ ] Eksik bilgi yok
- [ ] KPSS dışı bilgi yok
- [ ] Workbook üretimine hazır
