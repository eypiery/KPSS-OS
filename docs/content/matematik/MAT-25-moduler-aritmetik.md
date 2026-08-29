# Modüler Aritmetik

## Konu Kimliği
MAT-25

## Ana Konu
Modüler Aritmetik

## Alt Konular
- Yok

## Öğrenme Hedefleri
- Kalan sınıflarıyla temel işlem yapmak
- Periyodik kalan (gün/saat) problemlerini çözmek

## Ön Koşullar
- MAT-03 Bölme ve Bölünebilme

## Sonraki Konular
- MAT-26 Sayısal Mantık

## KPSS Önemi
Düşük

## Son 10+ Yıl Soru Eğilimi
Yayımlanan önlisans konu listelerinde ayrı başlık olarak doğrulandı (Master Topic List'e araştırma sonucu eklendi); az sayıda sorulur.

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

- Modüler aritmetik: bir sayının belirli bir sayıya (modül) bölümünden kalan üzerinden işlem.
- a ≡ b (mod m): a ve b'nin m'ye bölümünden kalanları aynı (a − b, m'ye tam bölünür).
- Kalan daima 0 ≤ kalan < m aralığındadır (MAT-03 ile bağlantılı).
- Toplama: (a + b) mod m = ((a mod m) + (b mod m)) mod m.
- Çarpma: (a × b) mod m = ((a mod m) × (b mod m)) mod m.
- Üs: büyük üslerde taban önce mod'a indirgenir, sonra üssün periyodu bulunur (MAT-08 birler basamağı mantığı).
- Devirli (periyodik) problemler modüler aritmetiğin ana kullanım alanıdır:
  - Gün problemi: bugünden n gün sonra hangi gün → n mod 7.
  - Saat problemi: şu andan n saat sonra → n mod 12 (veya 24).
  - Örüntüde n. terim: periyot mod ile bulunur.
- Bir sayının 9'a/3'e bölümünden kalan = rakam toplamının kalanı (MAT-03).
- Negatif sayıda mod: kalan pozitif alınır (−7 mod 5 = 3, çünkü −7 = 5·(−2) + 3).
- KPSS Önlisans'ta temel kalan/devir mantığı; ileri sayı teorisi (kongrüans denklemleri) kapsam dışı.

## Çalışma Notu
### 1. Temel Kavram
- a ≡ b (mod m): kalanları eşit; a−b, m'ye tam bölünür.
- Kalan aralığı: 0 ≤ kalan < m; negatiflerde de kalan pozitif.

### 2. İşlem Kuralları
- Toplama/çarpma önce mod'a indirgenip yapılır: (a·b) mod m = (a mod m · b mod m) mod m.
- Büyük hesabı küçültmenin yolu: her adımı mod'la.

### 3. Üs Alma (periyot)
- Taban mod'a indir; üssün periyodunu bul (MAT-08 birler basamağıyla aynı mantık).

### 4. Devir Problemleri (ana kullanım)
| Problem | Mod |
|---|---|
| Gün (haftanın günü) | mod 7 |
| Saat (12'lik) | mod 12 |
| Örüntü periyodu | mod (periyot) |
- "n gün sonra hangi gün" → n mod 7, sonuç kadar ileri say.

### 5. Kalan Kısayolları
- 9/3'e bölümde kalan = rakam toplamının kalanı.
- Negatif: kalanı pozitif tamamla (−7 mod 5 = 3).

## Konu Özeti
Modüler Aritmetik, sayıların belirli bir modüle (bölene) göre kalanları üzerinden yapılan işlemdir ve KPSS Önlisans'ta temel kalan ile devir (periyot) mantığı düzeyinde sorulur.

Temel gösterim a ≡ b (mod m)'dir: a ile b'nin m'ye bölümünden kalanları eşit demektir (fark m'ye tam bölünür). Kalan daima 0 ile m−1 arasındadır; negatif sayılarda bile kalan pozitif alınır — örneğin −7'nin 5'e göre kalanı 3'tür, çünkü −7 = 5·(−2) + 3.

İşlemlerin gücü büyük hesapları küçültmesidir: toplama ve çarpmada sayılar önce mod'a indirgenip işlenebilir, çünkü (a×b) mod m = ((a mod m)×(b mod m)) mod m'dir. Büyük üslü ifadelerde taban önce mod'a indirilir, sonra üssün periyodu bulunur — bu, üslü sayılardaki birler basamağı mantığının (MAT-08) aynısıdır.

Konunun ana kullanım alanı devirli (periyodik) problemlerdir: "bugünden n gün sonra hangi gün" sorusu n'nin 7'ye göre kalanıyla, saat problemleri 12'ye (veya 24'e) göre kalanla, örüntü sorularında n. terim periyodun moduyla çözülür. Ayrıca bir sayının 3'e veya 9'a bölümünden kalanın, rakamları toplamının kalanına eşit olması (MAT-03) modüler aritmetiğin bölünebilmeyle köprüsüdür.

## Workbook Kartları
1. **S:** a ≡ b (mod m) ifadesi ne anlama gelir? **C:** a ile b'nin m'ye bölümünden kalanları aynıdır (a − b, m'ye tam bölünür).
2. **S:** Bir sayının m'ye göre kalanı hangi aralıkta olur? **C:** 0 ile m − 1 arasında (0 ≤ kalan < m).
3. **S:** Bugün Pazartesi ise 100 gün sonra hangi güne denk gelinir, hangi işlemle bulunur? **C:** 100 mod 7 = 2 → Pazartesi'den 2 gün ileri = Çarşamba.
4. **S:** −7 sayısının 5'e göre kalanı (−7 mod 5) kaçtır? **C:** 3 (kalan pozitif alınır: −7 = 5·(−2) + 3).
5. **S:** (a × b) mod m ifadesi işlemi kolaylaştırmak için nasıl yazılır? **C:** ((a mod m) × (b mod m)) mod m.
6. **S:** Bir sayının 9'a bölümünden kalan pratik olarak nasıl bulunur? **C:** Rakamları toplamının 9'a bölümünden kalanı alınır.
7. **S:** Büyük üslü bir ifadenin mod'a göre kalanı bulunurken hangi özellik kullanılır? **C:** Kalanların periyodikliği — taban mod'a indirilir, üssün periyodu bulunur.
8. **S:** Devirli (periyodik) problemler modüler aritmetikle nasıl çözülür? **C:** Toplam ilerleme, periyoda (gün için 7, saat için 12) bölünür; kalan kadar ileri sayılır.

## Karıştırılan Bilgiler
- **Bölüm vs kalan:** modüler aritmetik BÖLÜMLE değil KALANLA ilgilenir; bölümü hesaplamak gereksizdir.
- **Negatif sayıda kalan:** kalan daima pozitif tamamlanır; −7 mod 5 = −2 demek yanlıştır (doğrusu 3).
- **Kalan aralığı:** 0 dahil, m hariç; "kalan m olabilir" hatalıdır (o durumda kalan 0'dır).
- **Gün problemi başlangıcı:** "100 gün sonra" ile "100. gün" farklıdır; kalan hesabından sonra başlangıç gününden mi ertesinden mi sayıldığı okunmalı.
- **mod 7 vs mod 12:** gün için 7, saat için 12/24 — problem türüne göre modül seçimi karışır.

## Dikkat Edilecek Noktalar
- Gün/saat problemlerinde "sonra" ve "önce" yönü kalanın ileri mi geri mi sayılacağını belirler; "önce" sorularında geri sayılır.
- Büyük üslü mod sorularında tabanın periyodunu bulmadan doğrudan hesaplamaya çalışmak imkânsızdır; periyot şarttır.
- Kalan 0 çıktığında (tam bölünme) devir problemi başlangıç noktasına döner; "aynı gün/saat" cevabı gözden kaçırılmamalı.
- Negatif kalanı pozitife çevirirken modül eklenir (−2 + 5 = 3); çıkarmak yanlış yön.
- Bu konu MAT-03 (bölünebilme) ve MAT-08 (üslü birler basamağı) ile iç içedir; o konuların kalan kısayolları burada doğrudan kullanılır.

## Editör Kontrol Listesi
- [ ] Kaynak doğrulandı
- [ ] Alt konular tamam
- [ ] Eksik bilgi yok
- [ ] KPSS dışı bilgi yok
- [ ] Workbook üretimine hazır
